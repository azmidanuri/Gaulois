-- Gaulois Aerion tournament automation and resources.
-- Run after the three payment-management migrations and the original tournament schema.

begin;

-- Link a payment invoice to a tournament so tournament pages can show
-- the actual invoice payment state for each registered player.
alter table public.payment_invoices
  add column if not exists tournament_id uuid
  references public.tournaments(id) on delete set null;

create index if not exists payment_invoices_tournament_player_idx
  on public.payment_invoices(tournament_id, player_id)
  where tournament_id is not null;

-- A date-aware closure operation. The portal calls this on each tournament
-- page load; the registration RPC also enforces the deadline server-side.
create or replace function public.tournament_close_expired_registrations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_closed integer;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in.';
  end if;

  update public.tournaments
  set status = 'closed',
      updated_at = now()
  where status = 'published'
    and registration_deadline is not null
    and registration_deadline < (now() at time zone 'Asia/Singapore')::date;

  get diagnostics v_closed = row_count;
  return v_closed;
end;
$$;

revoke all on function public.tournament_close_expired_registrations() from public;
grant execute on function public.tournament_close_expired_registrations() to authenticated;

-- Keep registration and availability checks aligned to the academy's Singapore
-- calendar date, rather than the database server's UTC date.
create or replace function public.tournament_register_player(
  p_tournament_id uuid,
  p_player_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $
declare
  v_id uuid;
  v_t public.tournaments%rowtype;
  v_age text;
  v_today date := (now() at time zone 'Asia/Singapore')::date;
begin
  if auth.uid() is null
    or not public.ga_is_parent_of_player(p_player_id) then
    raise exception 'You are not authorised to register this player.';
  end if;

  select * into v_t
  from public.tournaments
  where id = p_tournament_id;

  if not found or v_t.status <> 'published' then
    raise exception 'This tournament is not open for registration.';
  end if;

  if v_t.registration_deadline is not null
    and v_today > v_t.registration_deadline then
    raise exception 'The registration deadline has passed.';
  end if;

  select age_group into v_age
  from public.players
  where id = p_player_id;

  if not exists (
    select 1 from public.tournament_age_groups
    where tournament_id = p_tournament_id and age_group = v_age
  ) then
    raise exception 'This player is not eligible for this tournament.';
  end if;

  insert into public.tournament_registrations (
    tournament_id, player_id, parent_id, availability
  )
  values (p_tournament_id, p_player_id, auth.uid(), 'available')
  returning id into v_id;

  return v_id;
end;
$;

create or replace function public.tournament_update_availability(
  p_tournament_id uuid,
  p_player_id uuid,
  p_availability text
)
returns void
language plpgsql
security definer
set search_path = public
as $
declare
  v_deadline date;
  v_status text;
  v_today date := (now() at time zone 'Asia/Singapore')::date;
begin
  if p_availability not in ('available','unavailable') then
    raise exception 'Invalid availability.';
  end if;

  if not public.ga_is_parent_of_player(p_player_id) then
    raise exception 'You are not authorised to update this player.';
  end if;

  select status, registration_deadline
  into v_status, v_deadline
  from public.tournaments
  where id = p_tournament_id;

  if v_status <> 'published'
    or (v_deadline is not null and v_today > v_deadline) then
    raise exception 'Availability can no longer be changed.';
  end if;

  update public.tournament_registrations
  set availability = p_availability,
      updated_at = now()
  where tournament_id = p_tournament_id
    and player_id = p_player_id
    and parent_id = auth.uid();

  if not found then
    raise exception 'Registration not found.';
  end if;
end;
$;


-- Staff access is limited to active coach/admin accounts.
create or replace function public.ga_is_tournament_staff()
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'coach')
      and p.is_active = true
  );
$$;

-- Security-definer helper avoids recursive parent/player RLS joins in policies.
create or replace function public.ga_parent_can_view_tournament(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1
    from public.profiles p
    join public.parent_players pp on pp.parent_id = p.id
    join public.players pl on pl.id = pp.player_id
    join public.tournament_age_groups ag on ag.age_group = pl.age_group
    where p.id = auth.uid()
      and p.role = 'parent'
      and p.is_active = true
      and ag.tournament_id = p_tournament_id
  );
$$;

create or replace function public.ga_tournament_feature_window_open(
  p_tournament_id uuid,
  p_days_before integer
)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1
    from public.tournaments t
    where t.id = p_tournament_id
      and t.status <> 'completed'
      and (now() at time zone 'Asia/Singapore')::date >= (t.start_date - p_days_before)
  );
$$;

revoke all on function public.ga_parent_can_view_tournament(uuid) from public;
revoke all on function public.ga_tournament_feature_window_open(uuid, integer) from public;
grant execute on function public.ga_parent_can_view_tournament(uuid) to authenticated;
grant execute on function public.ga_tournament_feature_window_open(uuid, integer) to authenticated;

-- Tournament itinerary: one current PDF per tournament, replaceable by staff.
create table if not exists public.tournament_itineraries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null unique
    references public.tournaments(id) on delete cascade,
  file_path text not null unique,
  file_name text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (file_path ~ ('^' || tournament_id::text || '/[^/]+[.]pdf$'))
);

create table if not exists public.tournament_announcements (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null
    references public.tournaments(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 150),
  message text not null check (length(trim(message)) between 1 and 3000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists tournament_announcements_tournament_created_idx
  on public.tournament_announcements(tournament_id, created_at desc);

alter table public.tournament_itineraries enable row level security;
alter table public.tournament_announcements enable row level security;

drop policy if exists "Tournament staff manage itineraries"
  on public.tournament_itineraries;
create policy "Tournament staff manage itineraries"
  on public.tournament_itineraries
  for all to authenticated
  using (public.ga_is_tournament_staff())
  with check (
    public.ga_is_tournament_staff()
    and uploaded_by = auth.uid()
    and public.ga_tournament_feature_window_open(tournament_id, 14)
  );

drop policy if exists "Parents view relevant tournament itineraries"
  on public.tournament_itineraries;
create policy "Parents view relevant tournament itineraries"
  on public.tournament_itineraries
  for select to authenticated
  using (public.ga_parent_can_view_tournament(tournament_id));

drop policy if exists "Tournament staff manage announcements"
  on public.tournament_announcements;
drop policy if exists "Tournament staff view announcements"
  on public.tournament_announcements;
drop policy if exists "Tournament staff post announcements"
  on public.tournament_announcements;
drop policy if exists "Tournament staff delete announcements"
  on public.tournament_announcements;
create policy "Tournament staff view announcements"
  on public.tournament_announcements
  for select to authenticated
  using (public.ga_is_tournament_staff());

create policy "Tournament staff post announcements"
  on public.tournament_announcements
  for insert to authenticated
  with check (
    public.ga_is_tournament_staff()
    and created_by = auth.uid()
    and public.ga_tournament_feature_window_open(tournament_id, 21)
  );

create policy "Tournament staff delete announcements"
  on public.tournament_announcements
  for delete to authenticated
  using (public.ga_is_tournament_staff());

drop policy if exists "Parents view relevant tournament announcements"
  on public.tournament_announcements;
create policy "Parents view relevant tournament announcements"
  on public.tournament_announcements
  for select to authenticated
  using (public.ga_parent_can_view_tournament(tournament_id));

grant select, insert, update, delete
  on public.tournament_itineraries, public.tournament_announcements
  to authenticated;

-- Private itinerary bucket. Parents can read only an itinerary attached to
-- a tournament that includes one of their linked players' age groups.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ga-tournament-itineraries',
  'ga-tournament-itineraries',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Tournament staff upload itinerary PDFs"
  on storage.objects;
create policy "Tournament staff upload itinerary PDFs"
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ga-tournament-itineraries'
    and public.ga_is_tournament_staff()
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+[.]pdf$'
    and public.ga_tournament_feature_window_open(
      (storage.foldername(name))[1]::uuid,
      14
    )
  );

drop policy if exists "Staff and eligible parents view tournament itineraries"
  on storage.objects;
create policy "Staff and eligible parents view tournament itineraries"
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ga-tournament-itineraries'
    and (
      public.ga_is_tournament_staff()
      or exists (
        select 1
        from public.tournament_itineraries ti
        where ti.file_path = storage.objects.name
          and public.ga_parent_can_view_tournament(ti.tournament_id)
      )
    )
  );

drop policy if exists "Tournament staff delete itinerary PDFs"
  on storage.objects;
create policy "Tournament staff delete itinerary PDFs"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ga-tournament-itineraries'
    and public.ga_is_tournament_staff()
  );

commit;
