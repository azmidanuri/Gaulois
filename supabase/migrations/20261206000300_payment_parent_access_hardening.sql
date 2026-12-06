-- Tighten parent access to payment submissions and proof objects.
-- A former parent account must lose access immediately if its role is changed
-- or its portal account is deactivated.

begin;

drop policy if exists "Parents view own payment submissions"
on public.payment_submissions;

create policy "Active parents view linked payment submissions"
on public.payment_submissions
for select
to authenticated
using (
  parent_id = auth.uid()
  and exists (
    select 1
    from public.payment_invoices i
    where i.id = payment_submissions.invoice_id
      and public.ga_payment_parent_has_player_access(i.player_id)
  )
);

drop policy if exists "Admins and submitting parents view payment proofs"
on storage.objects;

create policy "Admins and active submitting parents view payment proofs"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'ga-payment-proofs'
  and (
    public.ga_payment_is_admin()
    or exists (
      select 1
      from public.payment_submissions s
      join public.payment_invoices i on i.id = s.invoice_id
      where s.file_path = storage.objects.name
        and s.parent_id = auth.uid()
        and public.ga_payment_parent_has_player_access(i.player_id)
    )
  )
);

drop policy if exists "Parents delete unsubmitted payment proof uploads"
on storage.objects;

create policy "Active linked parents delete unsubmitted proof uploads"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'ga-payment-proofs'
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.payment_invoices i
    where i.id::text = (storage.foldername(name))[1]
      and i.payment_status = 'unpaid'
      and public.ga_payment_parent_has_player_access(i.player_id)
  )
  and not exists (
    select 1
    from public.payment_submissions s
    where s.file_path = storage.objects.name
  )
);

commit;
