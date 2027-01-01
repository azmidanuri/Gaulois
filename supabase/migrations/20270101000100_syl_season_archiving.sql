-- Automatically archive the previous active SYL season when a new
-- competition is created for the same age group and division.
-- Historical competition, standings and match rows are never deleted.

create or replace function public.archive_previous_syl_season()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.is_active, true) then
    -- Serialize season creation for the same age group + division.
    perform pg_advisory_xact_lock(
      hashtextextended(
        lower(trim(new.age_group)) || '|' || lower(trim(new.division)),
        0
      )
    );

    update public.syl_competitions
    set is_active = false,
        updated_at = now()
    where lower(trim(age_group)) = lower(trim(new.age_group))
      and lower(trim(division)) = lower(trim(new.division))
      and is_active = true;
  end if;

  return new;
end;
$$;

drop trigger if exists syl_archive_previous_season on public.syl_competitions;
create trigger syl_archive_previous_season
before insert on public.syl_competitions
for each row execute function public.archive_previous_syl_season();

-- Archived competition data remains readable to staff, but standings and
-- match records cannot be inserted, edited or deleted once their season closes.
drop policy if exists "syl_standings_staff_insert" on public.syl_standings;
create policy "syl_standings_staff_insert" on public.syl_standings
for insert to authenticated
with check (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
);

drop policy if exists "syl_standings_staff_update" on public.syl_standings;
create policy "syl_standings_staff_update" on public.syl_standings
for update to authenticated
using (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
)
with check (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
);

drop policy if exists "syl_standings_staff_delete" on public.syl_standings;
create policy "syl_standings_staff_delete" on public.syl_standings
for delete to authenticated
using (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
);

drop policy if exists "syl_matches_staff_insert" on public.syl_matches;
create policy "syl_matches_staff_insert" on public.syl_matches
for insert to authenticated
with check (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
);

drop policy if exists "syl_matches_staff_update" on public.syl_matches;
create policy "syl_matches_staff_update" on public.syl_matches
for update to authenticated
using (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
)
with check (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
);

drop policy if exists "syl_matches_staff_delete" on public.syl_matches;
create policy "syl_matches_staff_delete" on public.syl_matches
for delete to authenticated
using (
  public.is_ga_syl_staff()
  and exists (
    select 1 from public.syl_competitions c
    where c.id = competition_id and c.is_active = true
  )
);
