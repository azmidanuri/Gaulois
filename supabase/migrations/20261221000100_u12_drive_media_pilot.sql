-- U12 match media pilot. Google Drive originals remain private; Supabase stores metadata only.
-- This migration is deliberately limited to the existing active U12 team.

create table if not exists public.media_match_folders (
  id uuid primary key default gen_random_uuid(),
  fixture_id uuid not null unique references public.fixtures(id) on delete cascade,
  drive_folder_id text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  fixture_id uuid not null references public.fixtures(id) on delete cascade,
  player_id uuid null references public.players(id) on delete set null,
  drive_file_id text not null unique,
  drive_file_name text not null,
  title text not null,
  description text,
  mime_type text not null default 'image/jpeg',
  is_published boolean not null default false,
  imported_by uuid references public.profiles(id) on delete set null,
  recorded_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_assets_title_not_blank check (length(trim(title)) > 0)
);

create index if not exists media_assets_fixture_idx
  on public.media_assets(fixture_id, is_published, created_at desc);
create index if not exists media_assets_team_published_idx
  on public.media_assets(team_id, is_published, created_at desc);
create index if not exists media_assets_player_idx
  on public.media_assets(player_id) where player_id is not null;

alter table public.media_match_folders enable row level security;
alter table public.media_assets enable row level security;

drop policy if exists "Admins manage media match folders" on public.media_match_folders;
create policy "Admins manage media match folders"
  on public.media_match_folders for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

create or replace function public.validate_media_match_folder_fixture()
returns trigger language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  if not exists (
    select 1 from public.fixtures f
    where f.id = new.fixture_id and f.age_group = 'U12'
  ) then
    raise exception 'Match folders can only be linked to an existing U12 fixture.';
  end if;
  return new;
end;
$$;

drop trigger if exists media_match_folders_validate_fixture on public.media_match_folders;
create trigger media_match_folders_validate_fixture
before insert or update of fixture_id on public.media_match_folders
for each row execute function public.validate_media_match_folder_fixture();

revoke all on function public.validate_media_match_folder_fixture() from public, anon;

create or replace function public.media_can_view_asset(p_asset_id uuid)
returns boolean
language sql stable security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1
    from public.media_assets a
    join public.teams t on t.id = a.team_id
    join public.fixtures f on f.id = a.fixture_id
    join public.profiles viewer on viewer.id = auth.uid()
    where a.id = p_asset_id
      and t.name = 'U12'
      and t.is_active = true
      and f.age_group = 'U12'
      and viewer.is_active = true
      and (
        viewer.role = 'admin'
        or (
          viewer.role = 'coach'
          and public.coach_can_access_age_group('U12')
        )
        or (
          viewer.role = 'parent'
          and a.is_published = true
          and f.is_published = true
          and exists (
            select 1
            from public.parent_players pp
            join public.players p on p.id = pp.player_id
            where pp.parent_id = auth.uid()
              and p.age_group = 'U12'
              and (a.player_id is null or a.player_id = p.id)
          )
        )
      )
  );
$$;

revoke all on function public.media_can_view_asset(uuid) from public, anon;
grant execute on function public.media_can_view_asset(uuid) to authenticated;

drop policy if exists "Authorised users can view match media" on public.media_assets;
create policy "Authorised users can view match media"
  on public.media_assets for select to authenticated
  using (public.media_can_view_asset(id));

drop policy if exists "Admins manage match media metadata" on public.media_assets;
create policy "Admins manage match media metadata"
  on public.media_assets for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

grant select, insert, update, delete on public.media_assets to authenticated;
grant select, insert, update, delete on public.media_match_folders to authenticated;

create or replace function public.validate_media_asset_player_team()
returns trigger language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  if not exists (
    select 1
    from public.fixtures f
    join public.teams t on t.name = f.age_group
    where f.id = new.fixture_id
      and f.age_group = 'U12'
      and t.id = new.team_id
      and t.name = 'U12'
      and t.is_active = true
  ) then
    raise exception 'Media pilot only supports fixtures belonging to the active U12 team.';
  end if;

  if new.player_id is not null and not exists (
    select 1
    from public.players p
    where p.id = new.player_id
      and p.age_group = 'U12'
  ) then
    raise exception 'The selected player does not belong to U12.';
  end if;
  return new;
end;
$$;

drop trigger if exists media_assets_validate_player_team on public.media_assets;
create trigger media_assets_validate_player_team
before insert or update of team_id, fixture_id, player_id on public.media_assets
for each row execute function public.validate_media_asset_player_team();

revoke all on function public.validate_media_asset_player_team() from public, anon;

-- No Storage bucket is created. Drive originals remain private and are served by the authenticated Edge Function proxy.
