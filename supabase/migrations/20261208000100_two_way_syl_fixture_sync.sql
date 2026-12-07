-- Two-way SYL fixture synchronisation.
-- Gaulois Fixtures & Results and League Centre share one linked match record.
-- Existing records are not auto-matched: staff explicitly link a fixture by selecting its SYL competition.

alter table public.fixtures
  add column if not exists syl_competition_id uuid
    references public.syl_competitions(id) on delete set null;

alter table public.syl_matches
  add column if not exists academy_fixture_id uuid
    references public.fixtures(id) on delete cascade;

create unique index if not exists syl_matches_academy_fixture_uidx
  on public.syl_matches(academy_fixture_id)
  where academy_fixture_id is not null;

create index if not exists fixtures_syl_competition_idx
  on public.fixtures(syl_competition_id)
  where syl_competition_id is not null;

-- Fixtures -> SYL match. Only fixtures explicitly assigned to an SYL competition sync.
create or replace function public.sync_ga_fixture_to_syl_match()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comp public.syl_competitions%rowtype;
  v_match_id uuid;
  v_home_team text;
  v_away_team text;
  v_home_score integer;
  v_away_score integer;
begin
  -- Avoid the reciprocal trigger firing when the other side updates this row.
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    delete from public.syl_matches where academy_fixture_id = old.id;
    return old;
  end if;

  if new.syl_competition_id is null then
    delete from public.syl_matches where academy_fixture_id = new.id;
    return new;
  end if;

  select * into v_comp
  from public.syl_competitions
  where id = new.syl_competition_id and is_active = true;

  if not found then
    raise exception 'The selected SYL competition is unavailable or inactive.';
  end if;

  if upper(trim(coalesce(new.age_group, ''))) <> upper(trim(v_comp.age_group)) then
    raise exception 'The fixture age group (%) does not match the selected SYL competition age group (%).',
      new.age_group, v_comp.age_group;
  end if;

  if (new.home_score is null) <> (new.away_score is null) then
    raise exception 'Enter both scores, or leave both blank for an upcoming fixture.';
  end if;

  if upper(coalesce(new.home_away, 'Home')) = 'AWAY' then
    v_home_team := new.opponent;
    v_away_team := 'Gaulois Aerion';
    v_home_score := new.away_score;
    v_away_score := new.home_score;
  else
    -- Home and Neutral fixtures use Gaulois as the listed home team.
    v_home_team := 'Gaulois Aerion';
    v_away_team := new.opponent;
    v_home_score := new.home_score;
    v_away_score := new.away_score;
  end if;

  insert into public.syl_matches (
    competition_id, match_date, home_team, away_team,
    home_score, away_score, created_by, academy_fixture_id
  ) values (
    new.syl_competition_id, new.fixture_date, v_home_team, v_away_team,
    v_home_score, v_away_score, new.created_by, new.id
  )
  on conflict (academy_fixture_id) where academy_fixture_id is not null
  do update set
    competition_id = excluded.competition_id,
    match_date = excluded.match_date,
    home_team = excluded.home_team,
    away_team = excluded.away_team,
    home_score = excluded.home_score,
    away_score = excluded.away_score
  returning id into v_match_id;

  return new;
end;
$$;

drop trigger if exists ga_fixture_sync_syl_match on public.fixtures;
create trigger ga_fixture_sync_syl_match
after insert or update or delete on public.fixtures
for each row execute function public.sync_ga_fixture_to_syl_match();

-- League Centre -> Fixtures & Results. A League Centre match involving Gaulois
-- automatically creates a linked academy fixture if one does not exist.
create or replace function public.sync_syl_match_to_ga_fixture()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comp public.syl_competitions%rowtype;
  v_fixture_id uuid;
  v_ga_home boolean;
  v_ga_away boolean;
  v_opponent text;
  v_home_away text;
  v_our_score integer;
  v_opponent_score integer;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    if old.academy_fixture_id is not null then
      update public.fixtures
      set syl_competition_id = null
      where id = old.academy_fixture_id;
    end if;
    return old;
  end if;

  if new.academy_fixture_id is not null then
    select * into v_comp
    from public.syl_competitions
    where id = new.competition_id;

    v_ga_home := lower(trim(new.home_team)) like 'gaulois aerion%';
    v_ga_away := lower(trim(new.away_team)) like 'gaulois aerion%';

    if v_ga_home = v_ga_away then
      raise exception 'A linked SYL match must have Gaulois Aerion on exactly one side. Remove the academy link before changing both teams.';
    end if;

    if v_ga_home then
      v_opponent := new.away_team;
      v_home_away := 'Home';
      v_our_score := new.home_score;
      v_opponent_score := new.away_score;
    else
      v_opponent := new.home_team;
      v_home_away := 'Away';
      v_our_score := new.away_score;
      v_opponent_score := new.home_score;
    end if;

    update public.fixtures
    set age_group = v_comp.age_group,
        competition = v_comp.division || ' · ' || v_comp.season,
        opponent = v_opponent,
        home_away = v_home_away,
        fixture_date = new.match_date,
        home_score = v_our_score,
        away_score = v_opponent_score,
        syl_competition_id = new.competition_id
    where id = new.academy_fixture_id;

    return new;
  end if;

  -- Create a Fixtures & Results entry only for matches involving Gaulois Aerion.
  v_ga_home := lower(trim(new.home_team)) like 'gaulois aerion%';
  v_ga_away := lower(trim(new.away_team)) like 'gaulois aerion%';

  if v_ga_home = v_ga_away then
    return new;
  end if;

  select * into v_comp
  from public.syl_competitions
  where id = new.competition_id;

  if v_ga_home then
    v_opponent := new.away_team;
    v_home_away := 'Home';
    v_our_score := new.home_score;
    v_opponent_score := new.away_score;
  else
    v_opponent := new.home_team;
    v_home_away := 'Away';
    v_our_score := new.away_score;
    v_opponent_score := new.home_score;
  end if;

  insert into public.fixtures (
    age_group, competition, opponent, home_away, fixture_date,
    home_score, away_score, is_published, created_by, syl_competition_id
  ) values (
    v_comp.age_group, v_comp.division || ' · ' || v_comp.season,
    v_opponent, v_home_away, new.match_date,
    v_our_score, v_opponent_score, true, new.created_by, new.competition_id
  )
  returning id into v_fixture_id;

  update public.syl_matches
  set academy_fixture_id = v_fixture_id
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists syl_match_sync_ga_fixture on public.syl_matches;
create trigger syl_match_sync_ga_fixture
after insert or update or delete on public.syl_matches
for each row execute function public.sync_syl_match_to_ga_fixture();

-- Trigger functions run as the table owner so existing RLS policies remain
-- unchanged for ordinary clients. Only authenticated staff can write either table.
revoke all on function public.sync_ga_fixture_to_syl_match() from public, anon;
revoke all on function public.sync_syl_match_to_ga_fixture() from public, anon;
