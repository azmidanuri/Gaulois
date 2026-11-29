-- Allow an authenticated user to clear only their own first-login password flag.
-- This avoids relying on client-side UPDATE permissions for profiles.

create or replace function public.clear_my_password_change_flag()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  update public.profiles
  set must_change_password = false
  where id = auth.uid();

  if not found then
    raise exception 'Your portal profile could not be found.';
  end if;
end;
$$;

revoke all on function public.clear_my_password_change_flag() from public;
grant execute on function public.clear_my_password_change_flag() to authenticated;
