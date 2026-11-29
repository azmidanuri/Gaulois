-- Restrict coach data visibility to the teams assigned in team_coaches.
-- Trial applications are intentionally unchanged by this migration.

create or replace function public.coach_can_access_age_group(p_age_group text)
returns boolean language sql stable security definer
set search_path = public set row_security = off
as $$
  select case
    when coalesce(public.current_user_role(), '') <> 'coach' then true
    when p_age_group is null then false
    else exists (
      select 1 from public.team_coaches tc
      join public.teams t on t.id = tc.team_id
      where tc.coach_user_id = auth.uid()
        and t.name = p_age_group
        and t.is_active = true
    )
  end;
$$;

create or replace function public.coach_can_access_team(p_team_id uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off
as $$
  select coalesce(public.current_user_role(), '') <> 'coach'
    or exists (
      select 1 from public.team_coaches tc
      join public.teams t on t.id = tc.team_id
      where tc.team_id = p_team_id and tc.coach_user_id = auth.uid()
        and t.is_active = true
    );
$$;

create or replace function public.coach_can_access_player(p_player_id uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off
as $$
  select coalesce(public.current_user_role(), '') <> 'coach'
    or exists (
      select 1 from public.players p
      where p.id = p_player_id and public.coach_can_access_age_group(p.age_group)
    );
$$;

create or replace function public.coach_can_access_fixture(p_fixture_id uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off
as $$
  select coalesce(public.current_user_role(), '') <> 'coach'
    or exists (
      select 1 from public.fixtures f
      where f.id = p_fixture_id and f.age_group is not null
        and public.coach_can_access_age_group(f.age_group)
    );
$$;

create or replace function public.coach_can_access_tournament(p_tournament_id uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off
as $$
  select coalesce(public.current_user_role(), '') <> 'coach'
    or exists (
      select 1 from public.tournament_age_groups tg
      where tg.tournament_id = p_tournament_id
        and public.coach_can_access_age_group(tg.age_group)
    );
$$;

revoke all on function public.coach_can_access_age_group(text) from public;
revoke all on function public.coach_can_access_team(uuid) from public;
revoke all on function public.coach_can_access_player(uuid) from public;
revoke all on function public.coach_can_access_fixture(uuid) from public;
revoke all on function public.coach_can_access_tournament(uuid) from public;
grant execute on function public.coach_can_access_age_group(text) to authenticated;
grant execute on function public.coach_can_access_team(uuid) to authenticated;
grant execute on function public.coach_can_access_player(uuid) to authenticated;
grant execute on function public.coach_can_access_fixture(uuid) to authenticated;
grant execute on function public.coach_can_access_tournament(uuid) to authenticated;

-- Restrictive policies are ANDed with the existing access policies. They narrow
-- coaches without changing parent, administrator, or other staff permissions.
alter table public.teams enable row level security;
drop policy if exists coach_team_read_scope on public.teams;
create policy coach_team_read_scope on public.teams
  as restrictive for select to authenticated
  using (public.coach_can_access_team(id));
drop policy if exists coach_team_no_insert on public.teams;
create policy coach_team_no_insert on public.teams as restrictive
  for insert to authenticated with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_team_no_update on public.teams;
create policy coach_team_no_update on public.teams as restrictive
  for update to authenticated using (coalesce(public.current_user_role(), '') <> 'coach')
  with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_team_no_delete on public.teams;
create policy coach_team_no_delete on public.teams as restrictive
  for delete to authenticated using (coalesce(public.current_user_role(), '') <> 'coach');

alter table public.players enable row level security;
drop policy if exists coach_player_team_scope on public.players;
create policy coach_player_team_scope on public.players as restrictive
  for all to authenticated using (public.coach_can_access_age_group(age_group))
  with check (public.coach_can_access_age_group(age_group));

alter table public.activities enable row level security;
drop policy if exists coach_activity_team_scope on public.activities;
create policy coach_activity_team_scope on public.activities as restrictive
  for all to authenticated using (age_group is null or public.coach_can_access_age_group(age_group))
  with check (age_group is null or public.coach_can_access_age_group(age_group));

alter table public.fixtures enable row level security;
drop policy if exists coach_fixture_team_scope on public.fixtures;
create policy coach_fixture_team_scope on public.fixtures as restrictive
  for all to authenticated using (age_group is null or public.coach_can_access_age_group(age_group))
  with check (age_group is null or public.coach_can_access_age_group(age_group));

alter table public.announcements enable row level security;
drop policy if exists coach_announcement_team_scope on public.announcements;
create policy coach_announcement_team_scope on public.announcements as restrictive
  for all to authenticated using (age_group is null or public.coach_can_access_age_group(age_group))
  with check (age_group is null or public.coach_can_access_age_group(age_group));

alter table public.responses enable row level security;
drop policy if exists coach_response_player_scope on public.responses;
create policy coach_response_player_scope on public.responses as restrictive
  for all to authenticated using (public.coach_can_access_player(player_id))
  with check (public.coach_can_access_player(player_id));

alter table public.fixture_squad_players enable row level security;
drop policy if exists coach_fixture_squad_scope on public.fixture_squad_players;
create policy coach_fixture_squad_scope on public.fixture_squad_players as restrictive
  for all to authenticated
  using (public.coach_can_access_fixture(fixture_id) and public.coach_can_access_player(player_id))
  with check (public.coach_can_access_fixture(fixture_id) and public.coach_can_access_player(player_id));

alter table public.videos enable row level security;
drop policy if exists coach_video_team_scope on public.videos;
create policy coach_video_team_scope on public.videos as restrictive
  for all to authenticated using (public.coach_can_access_age_group(team_name))
  with check (public.coach_can_access_age_group(team_name));

alter table public.tournaments enable row level security;
drop policy if exists coach_tournament_read_scope on public.tournaments;
create policy coach_tournament_read_scope on public.tournaments as restrictive
  for select to authenticated using (public.coach_can_access_tournament(id));
drop policy if exists coach_tournament_no_insert on public.tournaments;
create policy coach_tournament_no_insert on public.tournaments as restrictive
  for insert to authenticated with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_tournament_no_update on public.tournaments;
create policy coach_tournament_no_update on public.tournaments as restrictive
  for update to authenticated using (coalesce(public.current_user_role(), '') <> 'coach')
  with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_tournament_no_delete on public.tournaments;
create policy coach_tournament_no_delete on public.tournaments as restrictive
  for delete to authenticated using (coalesce(public.current_user_role(), '') <> 'coach');

alter table public.tournament_age_groups enable row level security;
drop policy if exists coach_tournament_age_group_scope on public.tournament_age_groups;
create policy coach_tournament_age_group_scope on public.tournament_age_groups as restrictive
  for all to authenticated using (public.coach_can_access_age_group(age_group))
  with check (public.coach_can_access_age_group(age_group));

alter table public.tournament_registrations enable row level security;
drop policy if exists coach_tournament_registration_scope on public.tournament_registrations;
create policy coach_tournament_registration_scope on public.tournament_registrations as restrictive
  for all to authenticated using (public.coach_can_access_player(player_id))
  with check (public.coach_can_access_player(player_id));

alter table public.tournament_squad_players enable row level security;
drop policy if exists coach_tournament_squad_scope on public.tournament_squad_players;
create policy coach_tournament_squad_scope on public.tournament_squad_players as restrictive
  for all to authenticated using (public.coach_can_access_player(player_id))
  with check (public.coach_can_access_player(player_id));

-- Coaches can read the SYL centre but cannot change competitions, tables or results.
alter table public.syl_competitions enable row level security;
alter table public.syl_standings enable row level security;
alter table public.syl_matches enable row level security;

drop policy if exists coach_syl_competitions_no_insert on public.syl_competitions;
create policy coach_syl_competitions_no_insert on public.syl_competitions as restrictive
  for insert to authenticated with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_syl_competitions_no_update on public.syl_competitions;
create policy coach_syl_competitions_no_update on public.syl_competitions as restrictive
  for update to authenticated using (coalesce(public.current_user_role(), '') <> 'coach')
  with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_syl_competitions_no_delete on public.syl_competitions;
create policy coach_syl_competitions_no_delete on public.syl_competitions as restrictive
  for delete to authenticated using (coalesce(public.current_user_role(), '') <> 'coach');

drop policy if exists coach_syl_standings_no_insert on public.syl_standings;
create policy coach_syl_standings_no_insert on public.syl_standings as restrictive
  for insert to authenticated with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_syl_standings_no_update on public.syl_standings;
create policy coach_syl_standings_no_update on public.syl_standings as restrictive
  for update to authenticated using (coalesce(public.current_user_role(), '') <> 'coach')
  with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_syl_standings_no_delete on public.syl_standings;
create policy coach_syl_standings_no_delete on public.syl_standings as restrictive
  for delete to authenticated using (coalesce(public.current_user_role(), '') <> 'coach');

drop policy if exists coach_syl_matches_no_insert on public.syl_matches;
create policy coach_syl_matches_no_insert on public.syl_matches as restrictive
  for insert to authenticated with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_syl_matches_no_update on public.syl_matches;
create policy coach_syl_matches_no_update on public.syl_matches as restrictive
  for update to authenticated using (coalesce(public.current_user_role(), '') <> 'coach')
  with check (coalesce(public.current_user_role(), '') <> 'coach');
drop policy if exists coach_syl_matches_no_delete on public.syl_matches;
create policy coach_syl_matches_no_delete on public.syl_matches as restrictive
  for delete to authenticated using (coalesce(public.current_user_role(), '') <> 'coach');
