-- Expand the existing U12 photo pilot into academy-wide media.
-- Existing Drive assets and Veo video URLs remain in place; videos gain assignment metadata only.

alter table public.media_match_folders drop constraint if exists media_match_folders_fixture_age_group_check;

create or replace function public.validate_media_match_folder_fixture()
returns trigger language plpgsql security definer
set search_path = public set row_security = off
as $$
begin
  if not exists (
    select 1 from public.fixtures f
    where f.id = new.fixture_id and f.age_group in ('U8','U9','U10','U11','U12','U15')
  ) then
    raise exception 'Match folders can only be linked to a supported academy fixture.';
  end if;
  return new;
end;
$$;

create or replace function public.media_can_view_asset(p_asset_id uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off
as $$
  select exists (
    select 1
    from public.media_assets a
    join public.teams t on t.id = a.team_id
    join public.fixtures f on f.id = a.fixture_id
    join public.profiles viewer on viewer.id = auth.uid()
    where a.id = p_asset_id
      and f.age_group in ('U8','U9','U10','U11','U12','U15')
      and t.name = f.age_group
      and t.is_active = true
      and viewer.is_active = true
      and (
        viewer.role = 'admin'
        or (
          viewer.role = 'coach'
          and exists (
            select 1 from public.team_coaches tc
            where tc.coach_user_id = auth.uid() and tc.team_id = a.team_id
          )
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
              and p.age_group = f.age_group
              and (a.player_id is null or a.player_id = p.id)
          )
        )
      )
  );
$$;

create or replace function public.validate_media_asset_player_team()
returns trigger language plpgsql security definer
set search_path = public set row_security = off
as $$
declare
  fixture_age_group text;
begin
  select f.age_group into fixture_age_group
  from public.fixtures f where f.id = new.fixture_id;

  if fixture_age_group is null or fixture_age_group not in ('U8','U9','U10','U11','U12','U15')
     or not exists (
       select 1 from public.teams t
       where t.id = new.team_id and t.name = fixture_age_group and t.is_active = true
     ) then
    raise exception 'Media must belong to the active team for a supported fixture age group.';
  end if;

  if new.player_id is not null and not exists (
    select 1 from public.players p
    where p.id = new.player_id and p.age_group = fixture_age_group
  ) then
    raise exception 'The selected player does not belong to the fixture age group.';
  end if;
  return new;
end;
$$;

-- Add assignment fields to the existing Veo link records. Do not recreate or rewrite video_url.
alter table public.videos add column if not exists age_group text;
alter table public.videos add column if not exists fixture_id uuid references public.fixtures(id) on delete set null;

update public.videos
set age_group = team_name
where age_group is null
  and team_name in ('U8','U9','U10','U11','U12','U15');

create index if not exists videos_age_group_fixture_idx
  on public.videos(age_group, fixture_id, recorded_on desc);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'videos_age_group_supported_check'
      and conrelid = 'public.videos'::regclass
  ) then
    alter table public.videos
      add constraint videos_age_group_supported_check
      check (age_group is null or age_group in ('U8','U9','U10','U11','U12','U15'));
  end if;
end $$;

create or replace function public.validate_academy_video_assignment()
returns trigger language plpgsql security definer
set search_path = public set row_security = off
as $$
declare
  fixture_age_group text;
begin
  if new.age_group is null and new.team_name in ('U8','U9','U10','U11','U12','U15') then
    new.age_group := new.team_name;
  end if;

  if new.age_group is null or new.age_group not in ('U8','U9','U10','U11','U12','U15') then
    raise exception 'Choose a supported academy age group for this video.';
  end if;

  if new.fixture_id is not null then
    select f.age_group into fixture_age_group
    from public.fixtures f where f.id = new.fixture_id;
    if fixture_age_group is distinct from new.age_group then
      raise exception 'The selected matchday must belong to the selected age group.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists videos_validate_media_assignment on public.videos;
create trigger videos_validate_media_assignment
before insert or update of age_group, fixture_id, team_name on public.videos
for each row execute function public.validate_academy_video_assignment();

revoke all on function public.validate_academy_video_assignment() from public, anon;
