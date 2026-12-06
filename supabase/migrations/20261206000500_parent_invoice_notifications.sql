-- Notify every active parent linked to a player when an invoice PDF is issued.
-- The notification is created only after the invoice PDF path is successfully saved.

begin;

create table if not exists public.ga_user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null check (notification_type in ('invoice_issued')),
  title text not null,
  body text not null,
  related_id uuid not null references public.payment_invoices(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint ga_user_notifications_invoice_unique
    unique (user_id, notification_type, related_id)
);

create index if not exists ga_user_notifications_user_created_idx
  on public.ga_user_notifications(user_id, created_at desc);

alter table public.ga_user_notifications enable row level security;

drop policy if exists "Users view their own portal notifications"
  on public.ga_user_notifications;
create policy "Users view their own portal notifications"
  on public.ga_user_notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users mark their own portal notifications read"
  on public.ga_user_notifications;
create policy "Users mark their own portal notifications read"
  on public.ga_user_notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.ga_user_notifications from public, anon;
grant select on public.ga_user_notifications to authenticated;
grant update (read_at) on public.ga_user_notifications to authenticated;

create or replace function public.ga_notify_parents_of_issued_invoice()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player_name text;
begin
  -- An invoice is considered issued only after its private PDF is uploaded
  -- and the file path is committed to the invoice record.
  if old.file_path is not null or new.file_path is null then
    return new;
  end if;

  select p.name
    into v_player_name
  from public.players p
  where p.id = new.player_id;

  insert into public.ga_user_notifications (
    user_id,
    notification_type,
    title,
    body,
    related_id
  )
  select
    pp.parent_id,
    'invoice_issued',
    'New invoice issued',
    'A new invoice (' || new.title || ') has been issued for ' ||
      coalesce(v_player_name, 'your linked player') ||
      '. Open Payments to view the PDF and payment details.',
    new.id
  from public.parent_players pp
  join public.profiles parent_profile
    on parent_profile.id = pp.parent_id
   and parent_profile.role = 'parent'
   and parent_profile.is_active = true
  where pp.player_id = new.player_id
  on conflict (user_id, notification_type, related_id) do nothing;

  return new;
end;
$$;

drop trigger if exists ga_notify_parents_after_invoice_pdf_issued
  on public.payment_invoices;

create trigger ga_notify_parents_after_invoice_pdf_issued
after update of file_path on public.payment_invoices
for each row
when (old.file_path is null and new.file_path is not null)
execute function public.ga_notify_parents_of_issued_invoice();

revoke all on function public.ga_notify_parents_of_issued_invoice() from public, anon, authenticated;

commit;
