-- Recalculate SYL tables from completed match results.
-- Run after supabase/syl-league-standings.sql has been applied.

create or replace function public.recalculate_syl_competition_standings(p_competition_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Ensure every team appearing in a fixture/result has a standings row.
  insert into public.syl_standings (competition_id, team_name)
  select p_competition_id, team_name
  from (
    select home_team as team_name
    from public.syl_matches
    where competition_id = p_competition_id
    union
    select away_team as team_name
    from public.syl_matches
    where competition_id = p_competition_id
  ) teams
  where nullif(trim(team_name), '') is not null
  on conflict (competition_id, team_name) do nothing;

  -- Rebuild every statistic from completed matches, so edits and deletions
  -- cannot leave stale totals behind.
  with team_appearances as (
    select home_team as team_name,
           home_score as goals_for,
           away_score as goals_against
    from public.syl_matches
    where competition_id = p_competition_id
      and home_score is not null and away_score is not null
    union all
    select away_team as team_name,
           away_score as goals_for,
           home_score as goals_against
    from public.syl_matches
    where competition_id = p_competition_id
      and home_score is not null and away_score is not null
  ),
  totals as (
    select team_name,
           count(*)::integer as played,
           count(*) filter (where goals_for > goals_against)::integer as won,
           count(*) filter (where goals_for = goals_against)::integer as drawn,
           count(*) filter (where goals_for < goals_against)::integer as lost,
           coalesce(sum(goals_for), 0)::integer as goals_for,
           coalesce(sum(goals_against), 0)::integer as goals_against,
           coalesce(sum(goals_for - goals_against), 0)::integer as goal_difference,
           coalesce(sum(case
             when goals_for > goals_against then 3
             when goals_for = goals_against then 1
             else 0
           end), 0)::integer as points
    from team_appearances
    group by team_name
  )
  update public.syl_standings s
  set played = coalesce(t.played, 0),
      won = coalesce(t.won, 0),
      drawn = coalesce(t.drawn, 0),
      lost = coalesce(t.lost, 0),
      goals_for = coalesce(t.goals_for, 0),
      goals_against = coalesce(t.goals_against, 0),
      goal_difference = coalesce(t.goal_difference, 0),
      points = coalesce(t.points, 0),
      updated_at = now()
  from (select s2.id, totals.*
        from public.syl_standings s2
        left join totals on totals.team_name = s2.team_name
        where s2.competition_id = p_competition_id) t
  where s.id = t.id;
end;
$$;

revoke all on function public.recalculate_syl_competition_standings(uuid) from public;
revoke all on function public.recalculate_syl_competition_standings(uuid) from anon;
revoke all on function public.recalculate_syl_competition_standings(uuid) from authenticated;

create or replace function public.handle_syl_match_standings_recalculation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.recalculate_syl_competition_standings(old.competition_id);
    return old;
  elsif tg_op = 'UPDATE' then
    if old.competition_id is distinct from new.competition_id then
      perform public.recalculate_syl_competition_standings(old.competition_id);
    end if;
    perform public.recalculate_syl_competition_standings(new.competition_id);
    return new;
  else
    perform public.recalculate_syl_competition_standings(new.competition_id);
    return new;
  end if;
end;
$$;

drop trigger if exists syl_matches_recalculate_standings on public.syl_matches;
create trigger syl_matches_recalculate_standings
after insert or update or delete on public.syl_matches
for each row execute function public.handle_syl_match_standings_recalculation();

-- Recalculate existing competitions once when this migration is applied.
do $$
declare
  competition record;
begin
  for competition in select id from public.syl_competitions loop
    perform public.recalculate_syl_competition_standings(competition.id);
  end loop;
end;
$$;
