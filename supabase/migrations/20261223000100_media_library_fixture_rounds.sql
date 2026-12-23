-- Add a round / stage label for grouping media library fixtures.
alter table public.fixtures
  add column if not exists round text;

create index if not exists fixtures_competition_year_age_round_idx
  on public.fixtures (competition, fixture_date, age_group, round);
