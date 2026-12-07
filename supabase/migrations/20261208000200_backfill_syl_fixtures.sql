-- Backfill existing SYL League Centre matches into Fixtures & Results.
-- Requires 20261208000100_two_way_syl_fixture_sync.sql to be applied first.
-- Safe to rerun: already-linked matches are skipped; ambiguous matches are left untouched.

do $$
declare
  v_match record;
  v_comp public.syl_competitions%rowtype;
  v_candidate_ids uuid[];
  v_fixture_id uuid;
  v_ga_home boolean;
  v_ga_away boolean;
  v_opponent text;
  v_home_away text;
  v_our_score integer;
  v_opponent_score integer;
  v_created integer := 0;
  v_linked integer := 0;
  v_skipped integer := 0;
begin
  for v_match in
    select sm.*
    from public.syl_matches sm
    where sm.academy_fixture_id is null
      and (
        lower(trim(coalesce(sm.home_team, ''))) like 'gaulois aerion%'
        or lower(trim(coalesce(sm.away_team, ''))) like 'gaulois aerion%'
      )
    order by sm.match_date, sm.id
  loop
    v_ga_home := lower(trim(coalesce(v_match.home_team, ''))) like 'gaulois aerion%';
    v_ga_away := lower(trim(coalesce(v_match.away_team, ''))) like 'gaulois aerion%';

    if v_ga_home = v_ga_away then
      v_skipped := v_skipped + 1;
      raise notice 'Skipped SYL match %: Gaulois Aerion must appear on exactly one side.', v_match.id;
      continue;
    end if;

    select * into v_comp
    from public.syl_competitions
    where id = v_match.competition_id;

    if not found then
      v_skipped := v_skipped + 1;
      raise notice 'Skipped SYL match %: competition % was not found.', v_match.id, v_match.competition_id;
      continue;
    end if;

    if v_ga_home then
      v_opponent := v_match.away_team;
      v_home_away := 'Home';
      v_our_score := v_match.home_score;
      v_opponent_score := v_match.away_score;
    else
      v_opponent := v_match.home_team;
      v_home_away := 'Away';
      v_our_score := v_match.away_score;
      v_opponent_score := v_match.home_score;
    end if;

    select array_agg(f.id order by f.id)
    into v_candidate_ids
    from public.fixtures f
    where upper(trim(coalesce(f.age_group, ''))) = upper(trim(v_comp.age_group))
      and lower(trim(coalesce(f.opponent, ''))) = lower(trim(v_opponent))
      and lower(trim(coalesce(f.home_away, 'Home'))) = lower(v_home_away)
      and f.fixture_date = v_match.match_date
      and f.home_score is not distinct from v_our_score
      and f.away_score is not distinct from v_opponent_score
      and f.syl_competition_id is null;

    if coalesce(cardinality(v_candidate_ids), 0) = 1 then
      v_fixture_id := v_candidate_ids[1];
      update public.syl_matches
      set academy_fixture_id = v_fixture_id
      where id = v_match.id and academy_fixture_id is null;
      if found then
        v_linked := v_linked + 1;
      end if;
    elsif coalesce(cardinality(v_candidate_ids), 0) > 1 then
      v_skipped := v_skipped + 1;
      raise notice 'Skipped SYL match %: multiple existing academy fixtures match; manual review required.', v_match.id;
    else
      insert into public.fixtures (
        age_group, competition, opponent, home_away, fixture_date,
        home_score, away_score, is_published, created_by
      ) values (
        v_comp.age_group,
        v_comp.division || ' · ' || v_comp.season,
        v_opponent,
        v_home_away,
        v_match.match_date,
        v_our_score,
        v_opponent_score,
        true,
        v_match.created_by
      )
      returning id into v_fixture_id;

      update public.syl_matches
      set academy_fixture_id = v_fixture_id
      where id = v_match.id and academy_fixture_id is null;

      if found then
        v_created := v_created + 1;
      end if;
    end if;
  end loop;

  raise notice 'League Centre backfill complete. New fixtures: %, existing fixtures linked: %, skipped for review: %.',
    v_created, v_linked, v_skipped;
end;
$$;
