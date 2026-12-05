-- Gaulois Aerion payment management
-- Creates private invoice/proof storage and role-scoped payment records.

begin;

create or replace function public.ga_payment_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.is_active = true
  );
$$;

create or replace function public.ga_payment_parent_has_player_access(p_player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.parent_players pp on pp.parent_id = p.id
    where p.id = auth.uid()
      and p.role = 'parent'
      and p.is_active = true
      and pp.player_id = p_player_id
  );
$$;

revoke all on function public.ga_payment_is_admin() from public;
revoke all on function public.ga_payment_parent_has_player_access(uuid) from public;
grant execute on function public.ga_payment_is_admin() to authenticated;
grant execute on function public.ga_payment_parent_has_player_access(uuid) to authenticated;

create table public.payment_invoices (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete restrict,
  invoice_number text,
  title text not null check (length(trim(title)) between 1 and 150),
  description text,
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'SGD' check (currency = 'SGD'),
  invoice_date date not null default current_date,
  due_date date,
  file_path text,
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'submitted', 'paid')),
  paid_at timestamptz,
  paid_by uuid references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date is null or due_date >= invoice_date),
  check (file_path is null or file_path ~ ('^' || id::text || '/[^/]+[.]pdf$'))
);

create index payment_invoices_player_idx on public.payment_invoices(player_id);
create index payment_invoices_status_idx on public.payment_invoices(payment_status);
create index payment_invoices_created_idx on public.payment_invoices(created_at desc);

create table public.payment_submissions (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.payment_invoices(id) on delete restrict,
  parent_id uuid not null references public.profiles(id) on delete restrict,
  file_path text not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'rejected')),
  rejection_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (status = 'rejected' and nullif(trim(rejection_reason), '') is not null)
    or (status <> 'rejected' and rejection_reason is null)
  ),
  check (file_path ~ ('^' || invoice_id::text || '/' || parent_id::text || '/[^/]+[.](jpg|jpeg|png)$'))
);

create index payment_submissions_invoice_idx on public.payment_submissions(invoice_id, created_at desc);
create index payment_submissions_parent_idx on public.payment_submissions(parent_id, created_at desc);
create unique index payment_one_pending_submission_per_invoice
  on public.payment_submissions(invoice_id) where status = 'pending';

alter table public.payment_invoices enable row level security;
alter table public.payment_submissions enable row level security;

create policy "Admins view all payment invoices"
on public.payment_invoices for select to authenticated
using (public.ga_payment_is_admin());

create policy "Admins create payment invoices"
on public.payment_invoices for insert to authenticated
with check (public.ga_payment_is_admin() and created_by = auth.uid());

create policy "Admins update payment invoices"
on public.payment_invoices for update to authenticated
using (public.ga_payment_is_admin())
with check (public.ga_payment_is_admin());

create policy "Admins delete payment invoices"
on public.payment_invoices for delete to authenticated
using (public.ga_payment_is_admin());

create policy "Parents view linked player invoices"
on public.payment_invoices for select to authenticated
using (public.ga_payment_parent_has_player_access(player_id));

grant select, insert, update, delete on public.payment_invoices to authenticated;
grant select on public.payment_submissions to authenticated;

create policy "Admins view all payment submissions"
on public.payment_submissions for select to authenticated
using (public.ga_payment_is_admin());

create policy "Parents view own payment submissions"
on public.payment_submissions for select to authenticated
using (parent_id = auth.uid());

-- Payment status may only change inside the trusted review/submission functions.
create or replace function public.ga_payment_guard_invoice_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.payment_status is distinct from old.payment_status
     and current_setting('ga.payment_status_write', true) is distinct from 'allowed' then
    raise exception 'Payment status can only be changed through the payment workflow.';
  end if;

  if new.payment_status = 'paid'
     and (new.paid_at is null or new.paid_by is null) then
    raise exception 'Paid invoices must include reviewer details.';
  end if;

  if new.payment_status <> 'paid' then
    new.paid_at := null;
    new.paid_by := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger ga_payment_invoice_status_guard
before update on public.payment_invoices
for each row execute function public.ga_payment_guard_invoice_status();

-- Private buckets. Invoice PDFs: 10 MB. Proof images: 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('ga-payment-invoices', 'ga-payment-invoices', false, 10485760, array['application/pdf']),
  ('ga-payment-proofs', 'ga-payment-proofs', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Invoice path: <invoice UUID>/<unique filename>.pdf
create policy "Admins upload payment invoice PDFs"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'ga-payment-invoices'
  and public.ga_payment_is_admin()
  and name ~ '^[0-9a-fA-F-]{36}/[^/]+[.]pdf$'
  and exists (
    select 1 from public.payment_invoices i
    where i.id::text = (storage.foldername(name))[1]
      and i.file_path is null
  )
);

create policy "Admins and linked parents view invoice PDFs"
on storage.objects for select to authenticated
using (
  bucket_id = 'ga-payment-invoices'
  and (
    public.ga_payment_is_admin()
    or exists (
      select 1 from public.payment_invoices i
      where i.id::text = (storage.foldername(name))[1]
        and i.file_path = name
        and public.ga_payment_parent_has_player_access(i.player_id)
    )
  )
);

-- Proof path: <invoice UUID>/<parent UUID>/<unique filename>.jpg|.jpeg|.png
create policy "Parents upload linked-player payment proofs"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'ga-payment-proofs'
  and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+[.](jpg|jpeg|png)$'
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1 from public.payment_invoices i
    where i.id::text = (storage.foldername(name))[1]
      and i.payment_status = 'unpaid'
      and public.ga_payment_parent_has_player_access(i.player_id)
  )
);

create policy "Admins and submitting parents view payment proofs"
on storage.objects for select to authenticated
using (
  bucket_id = 'ga-payment-proofs'
  and (
    public.ga_payment_is_admin()
    or exists (
      select 1 from public.payment_submissions s
      where s.file_path = name and s.parent_id = auth.uid()
    )
  )
);

-- Permit a parent to clean up an uploaded file only if submission creation failed.
create policy "Parents delete unsubmitted payment proof uploads"
on storage.objects for delete to authenticated
using (
  bucket_id = 'ga-payment-proofs'
  and (storage.foldername(name))[2] = auth.uid()::text
  and not exists (
    select 1 from public.payment_submissions s where s.file_path = name
  )
);

create or replace function public.ga_submit_payment_proof(
  p_invoice_id uuid,
  p_file_path text
)
returns uuid
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  v_parent_id uuid := auth.uid();
  v_submission_id uuid;
  v_mimetype text;
begin
  if v_parent_id is null then
    raise exception 'You must be logged in.';
  end if;

  if p_file_path is null
     or p_file_path !~ ('^' || p_invoice_id::text || '/' || v_parent_id::text || '/[^/]+[.](jpg|jpeg|png)$') then
    raise exception 'Invalid payment proof file path.';
  end if;

  if not exists (
    select 1 from public.payment_invoices i
    where i.id = p_invoice_id
      and i.payment_status = 'unpaid'
      and public.ga_payment_parent_has_player_access(i.player_id)
  ) then
    raise exception 'This invoice is not available for payment submission.';
  end if;

  select coalesce(o.metadata ->> 'mimetype', o.metadata ->> 'contentType')
  into v_mimetype
  from storage.objects o
  where o.bucket_id = 'ga-payment-proofs'
    and o.name = p_file_path;

  if v_mimetype not in ('image/jpeg', 'image/png') then
    raise exception 'Only JPG and PNG payment screenshots are accepted.';
  end if;

  insert into public.payment_submissions (invoice_id, parent_id, file_path)
  values (p_invoice_id, v_parent_id, p_file_path)
  returning id into v_submission_id;

  perform set_config('ga.payment_status_write', 'allowed', true);
  update public.payment_invoices
  set payment_status = 'submitted'
  where id = p_invoice_id;

  return v_submission_id;
end;
$$;

create or replace function public.ga_review_payment_submission(
  p_submission_id uuid,
  p_decision text,
  p_rejection_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_submission public.payment_submissions%rowtype;
begin
  if not public.ga_payment_is_admin() then
    raise exception 'Only administrators can review payments.';
  end if;

  if p_decision not in ('confirmed', 'rejected') then
    raise exception 'Invalid review decision.';
  end if;

  if p_decision = 'rejected'
     and nullif(trim(p_rejection_reason), '') is null then
    raise exception 'A rejection reason is required.';
  end if;

  select * into v_submission
  from public.payment_submissions
  where id = p_submission_id
  for update;

  if not found then
    raise exception 'Payment submission not found.';
  end if;

  if v_submission.status <> 'pending' then
    raise exception 'This payment submission has already been reviewed.';
  end if;

  update public.payment_submissions
  set
    status = p_decision,
    rejection_reason = case when p_decision = 'rejected' then trim(p_rejection_reason) else null end,
    reviewed_by = auth.uid(),
    reviewed_at = now()
  where id = p_submission_id;

  perform set_config('ga.payment_status_write', 'allowed', true);

  if p_decision = 'confirmed' then
    update public.payment_invoices
    set payment_status = 'paid', paid_at = now(), paid_by = auth.uid()
    where id = v_submission.invoice_id;
  else
    update public.payment_invoices
    set payment_status = 'unpaid', paid_at = null, paid_by = null
    where id = v_submission.invoice_id;
  end if;
end;
$$;

revoke all on function public.ga_submit_payment_proof(uuid, text) from public;
revoke all on function public.ga_review_payment_submission(uuid, text, text) from public;
grant execute on function public.ga_submit_payment_proof(uuid, text) to authenticated;
grant execute on function public.ga_review_payment_submission(uuid, text, text) to authenticated;

commit;
