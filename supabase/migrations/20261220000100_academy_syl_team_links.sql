-- Permanent academy-team to SYL-team links and mapped two-way fixture sync.
-- Links are keyed by the immutable academy teams.id, so renaming an academy team
-- does not break its League Centre identity.

create table if not exists public.academy_syl_team_links (
  team_id uuid primary key references public.teams(id) on delete cascade,
  syl_team_name text not null,
  syl_age_group text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academy_syl_team_links_name_not_blank check (length(trim(syl_team_name)) > 0),
  constraint academy_syl_team_links_age_not_blank check (length(trim(syl_age_group)) > 0)
);

create unique index if not exists academy_syl_team_links_unique_syl_name
  on public.academy_syl_team_links (upper(trim(syl_age_group)), upper(trim(syl_team_name)));

alter table public.academy_syl_team_links enable row level security;

drop policy if exists "Admins manage academy SYL team links" on public.academy_syl_team_links;
create policy "Admins manage academy SYL team links"
  on public.academy_syl_team_links for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "Staff read academy SYL team links" on public.academy_syl_team_links;
create policy "Staff read academy SYL team links"
  on public.academy_syl_team_links for select to authenticated
  using (public.current_user_role() in ('admin', 'coach'));

grant select, insert, update, delete on public.academy_syl_team_links to authenticated;

create or replace function public.set_academy_syl_team_link_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists academy_syl_team_links_updated_at on public.academy_syl_team_links;
create trigger academy_syl_team_links_updated_at
before update on public.academy_syl_team_links
for each row execute function public.set_academy_syl_team_link_updated_at();

-- Seed the four requested mappings by academy team row identity. The U8 B team
-- is accepted under its current 8B label or its planned U8 WARRIORS label.
insert into public.academy_syl_team_links (team_id, syl_team_name, syl_age_group)
select t.id, mapping.syl_team_name, mapping.syl_age_group
from (values
  ('U8 RAIDERS', 'Gaulois Aerion Raiders', 'U8'),
  ('8B', 'Gaulois Aerion Warriors', 'U8'),
  ('U8 WARRIORS', 'Gaulois Aerion Warriors', 'U8'),
  ('U9 CHARGERS', 'Gaulois Aerion Chargers', 'U9'),
  ('U9 RANGERS', 'Gaulois Aerion Rangers', 'U9')
) as mapping(academy_name, syl_team_name, syl_age_group)
join public.teams t on upper(trim(t.name)) = mapping.academy_name
where mapping.academy_name <> '8B'
   or not exists (select 1 from public.teams renamed where upper(trim(renamed.name)) = 'U8 WARRIORS')
on conflict (team_id) do update
set syl_team_name = excluded.syl_team_name,
    syl_age_group = excluded.syl_age_group;

-- Academy Fixtures & Results -> SYL League Centre.
create or replace function public.sync_ga_fixture_to_syl_match()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comp public.syl_competitions%rowtype;
  v_link public.academy_syl_team_links%rowtype;
  v_match_id uuid;
  v_home_team text;
  v_away_team text;
  v_home_score integer;
  v_away_score integer;
begin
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

  select * into v_comp from public.syl_competitions where id = new.syl_competition_id;
  if not found then raise exception 'The selected SYL competition is unavailable.'; end if;

  select l.* into v_link
  from public.academy_syl_team_links l
  join public.teams t on t.id = l.team_id
  where t.name = new.age_group
  limit 1;

  if found then
    if upper(trim(v_link.syl_age_group)) <> upper(trim(v_comp.age_group)) then
      raise exception 'The linked team age group (%) does not match the selected SYL competition (%).',
        v_link.syl_age_group, v_comp.age_group;
    end if;
    if upper(coalesce(new.home_away, 'Home')) = 'AWAY' then
      v_home_team := new.opponent;
      v_away_team := v_link.syl_team_name;
      v_home_score := new.away_score;
      v_away_score := new.home_score;
    else
      v_home_team := v_link.syl_team_name;
      v_away_team := new.opponent;
      v_home_score := new.home_score;
      v_away_score := new.away_score;
    end if;
  else
    if upper(trim(coalesce(new.age_group, ''))) <> upper(trim(v_comp.age_group)) then
      raise exception 'The fixture age group (%) does not match the selected SYL competition age group (%).',
        new.age_group, v_comp.age_group;
    end if;
    if upper(coalesce(new.home_away, 'Home')) = 'AWAY' then
      v_home_team := new.opponent; v_away_team := 'Gaulois Aerion';
      v_home_score := new.away_score; v_away_score := new.home_score;
    else
      v_home_team := 'Gaulois Aerion'; v_away_team := new.opponent;
      v_home_score := new.home_score; v_away_score := new.away_score;
    end if;
  end if;

  if (new.home_score is null) <> (new.away_score is null) then
    raise exception 'Enter both scores, or leave both blank for an upcoming fixture.';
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

-- SYL League Centre -> Academy Fixtures & Results.
create or replace function public.sync_syl_match_to_ga_fixture()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comp public.syl_competitions%rowtype;
  v_link public.academy_syl_team_links%rowtype;
  v_fixture_id uuid;
  v_ga_home boolean := false;
  v_ga_away boolean := false;
  v_opponent text;
  v_home_away text;
  v_our_score integer;
  v_opponent_score integer;
  v_academy_team_name text;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    if old.academy_fixture_id is not null then
      update public.fixtures set syl_competition_id = null
      where id = old.academy_fixture_id;
    end if;
    return old;
  end if;

  select * into v_comp from public.syl_competitions where id = new.competition_id;
  if not found then raise exception 'The selected SYL competition is unavailable.'; end if;

  -- Resolve a mapped academy team by its stable link row, not by its current
  -- academy display name. Legacy "Gaulois Aerion" rows remain supported.
  select l.* into v_link
  from public.academy_syl_team_links l
  where upper(trim(l.syl_age_group)) = upper(trim(v_comp.age_group))
    and (
      lower(trim(l.syl_team_name)) = lower(trim(new.home_team))
      or lower(trim(l.syl_team_name)) = lower(trim(new.away_team))
    )
  limit 1;

  if found then
    select t.name into v_academy_team_name
    from public.teams t
    where t.id = v_link.team_id;
    v_ga_home := lower(trim(v_link.syl_team_name)) = lower(trim(new.home_team));
    v_ga_away := lower(trim(v_link.syl_team_name)) = lower(trim(new.away_team));
  else
    v_ga_home := lower(trim(new.home_team)) like 'gaulois aerion%';
    v_ga_away := lower(trim(new.away_team)) like 'gaulois aerion%';
  end if;

  if v_ga_home = v_ga_away then
    if new.academy_fixture_id is not null then
      raise exception 'A linked SYL match must contain exactly one linked Gaulois team.';
    end if;
    return new;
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

  if new.academy_fixture_id is not null then
    update public.fixtures
    set age_group = case when v_academy_team_name is not null then v_academy_team_name else v_comp.age_group end,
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

  insert into public.fixtures (
    age_group, competition, opponent, home_away, fixture_date,
    home_score, away_score, is_published, created_by, syl_competition_id
  ) values (
    coalesce(v_academy_team_name, v_comp.age_group),
    v_comp.division || ' · ' || v_comp.season,
    v_opponent, v_home_away, new.match_date,
    v_our_score, v_opponent_score, true, new.created_by, new.competition_id
  )
  returning id into v_fixture_id;

  update public.syl_matches set academy_fixture_id = v_fixture_id where id = new.id;
  return new;
end;
$$;

revoke all on function public.sync_ga_fixture_to_syl_match() from public, anon;
revoke all on function public.sync_syl_match_to_ga_fixture() from public, anon;
revoke all on function public.set_academy_syl_team_link_updated_at() from public, anon;
