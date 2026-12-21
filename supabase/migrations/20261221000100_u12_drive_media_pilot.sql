-- Gaulois U12 media pilot: private media metadata + access-controlled storage.
-- Existing auth, player, parent, team, and video tables are not modified.

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid null references public.players(id) on delete set null,
  drive_file_id text not null unique,
  drive_file_name text not null,
  title text not null,
  description text,
  category text not null default 'team'
    check (category in ('training','match','tournament','team','player')),
  mime_type text not null default 'image/jpeg',
  storage_path text not null unique,
  is_published boolean not null default false,
  imported_by uuid references public.profiles(id) on delete set null,
  recorded_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_assets_title_not_blank check (length(trim(title)) > 0)
);

create index if not exists media_assets_team_published_idx
  on public.media_assets(team_id, is_published, created_at desc);
create index if not exists media_assets_player_idx
  on public.media_assets(player_id) where player_id is not null;

alter table public.media_assets enable row level security;

-- SECURITY DEFINER helpers avoid recursive RLS when Storage checks an asset.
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
    where a.id = p_asset_id
      and (
        public.current_user_role() = 'admin'
        or (
          public.current_user_role() = 'coach'
          and public.coach_can_access_age_group(t.name)
        )
        or (
          public.current_user_role() = 'parent'
          and a.is_published = true
          and exists (
            select 1
            from public.parent_players pp
            join public.players p on p.id = pp.player_id
            where pp.parent_id = auth.uid()
              and p.age_group = t.name
              and (a.player_id is null or a.player_id = p.id)
          )
        )
      )
  );
$$;

create or replace function public.media_can_view_storage_object(p_bucket_id text, p_name text)
returns boolean
language sql stable security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1 from public.media_assets a
    where a.storage_path = p_name
      and p_bucket_id = 'ga-academy-media'
      and public.media_can_view_asset(a.id)
  );
$$;

revoke all on function public.media_can_view_asset(uuid) from public, anon;
revoke all on function public.media_can_view_storage_object(text,text) from public, anon;
grant execute on function public.media_can_view_asset(uuid) to authenticated;
grant execute on function public.media_can_view_storage_object(text,text) to authenticated;

drop policy if exists "Media visible to authorised academy users" on public.media_assets;
create policy "Media visible to authorised academy users"
  on public.media_assets for select to authenticated
  using (public.media_can_view_asset(id));

drop policy if exists "Admins manage academy media" on public.media_assets;
create policy "Admins manage academy media"
  on public.media_assets for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

grant select, insert, update, delete on public.media_assets to authenticated;

-- Private bucket. Objects are copied from Drive by the server-side importer.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ga-academy-media', 'ga-academy-media', false, 15728640,
        array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Authorised users can view academy media objects" on storage.objects;
create policy "Authorised users can view academy media objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'ga-academy-media'
    and public.media_can_view_storage_object(bucket_id, name)
  );

-- Only the Edge Function service role writes to this bucket; no client insert/update/delete policy.


-- Keep player/team consistency in a trigger (PostgreSQL CHECK constraints
-- cannot contain subqueries).
create or replace function public.validate_media_asset_player_team()
returns trigger language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  if new.player_id is not null and not exists (
    select 1 from public.players p
    join public.teams t on t.id = new.team_id
    where p.id = new.player_id and p.age_group = t.name
  ) then
    raise exception 'The selected player does not belong to the selected team.';
  end if;
  return new;
end;
$$;

drop trigger if exists media_assets_validate_player_team on public.media_assets;
create trigger media_assets_validate_player_team
before insert or update of team_id, player_id on public.media_assets
for each row execute function public.validate_media_asset_player_team();

revoke all on function public.validate_media_asset_player_team() from public, anon;
