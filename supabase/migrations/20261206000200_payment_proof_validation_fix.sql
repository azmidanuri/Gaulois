-- Tighten payment proof validation: reject missing Storage objects as well as invalid MIME types.
begin;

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

  if v_mimetype is null or v_mimetype not in ('image/jpeg', 'image/png') then
    raise exception 'The uploaded payment screenshot could not be found or is not a JPG/PNG image.';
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

commit;
