-- Automatic SYL round archives. The first fixture entered for a new round
-- freezes the previous round's fixtures/results and the competition table.
-- Existing fixtures without a round label are preserved and remain unassigned.

alter table public.syl_matches add column if not exists round_label text;

create table if not exists public.syl_competition_rounds (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.syl_competitions(id) on delete cascade,
  round_label text not null,
  round_order integer not null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  matches_snapshot jsonb,
  standings_snapshot jsonb,
  constraint syl_competition_rounds_label_nonblank check (length(trim(round_label)) > 0),
  constraint syl_competition_rounds_order_positive check (round_order > 0),
  constraint syl_competition_rounds_comp_label_key unique (competition_id, round_label),
  constraint syl_competition_rounds_comp_order_key unique (competition_id, round_order)
);

create index if not exists syl_competition_rounds_archive_idx
  on public.syl_competition_rounds (archived_at desc, round_order desc);

alter table public.syl_competition_rounds enable row level security;
drop policy if exists "Authenticated users can view SYL round archives" on public.syl_competition_rounds;
create policy "Authenticated users can view SYL round archives"
  on public.syl_competition_rounds for select to authenticated using (true);

create or replace function public.capture_syl_round_archive()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_label text;
  v_previous public.syl_competition_rounds%rowtype;
  v_order integer;
begin
  v_label := nullif(trim(new.round_label), '');
  if v_label is null then return new; end if;

  perform 1 from public.syl_competitions where id = new.competition_id for update;
  if not found then raise exception 'The selected SYL competition does not exist.'; end if;

  if exists (select 1 from public.syl_competition_rounds
    where competition_id = new.competition_id and lower(trim(round_label)) = lower(v_label)) then
    return new;
  end if;

  select * into v_previous
  from public.syl_competition_rounds
  where competition_id = new.competition_id and archived_at is null
  order by round_order desc limit 1 for update;

  if found then
    update public.syl_competition_rounds r
    set archived_at = now(),
      matches_snapshot = coalesce((
        select jsonb_agg(to_jsonb(m) order by m.match_date, m.created_at, m.id)
        from public.syl_matches m
        where m.competition_id = new.competition_id
          and lower(trim(m.round_label)) = lower(trim(v_previous.round_label))
      ), '[]'::jsonb),
      standings_snapshot = coalesce((
        select jsonb_agg(to_jsonb(s) order by
          case when s.played > 0 then s.points::numeric / s.played else 0 end desc,
          s.points desc,
          coalesce(h.h2h_points, 0) desc,
          coalesce(h.h2h_goal_difference, 0) desc,
          s.goal_difference desc, s.goals_for desc, s.team_name)
        from public.syl_standings s
        left join lateral (
          select
            coalesce(sum(case
              when (m.home_team = s.team_name and m.home_score > m.away_score)
                or (m.away_team = s.team_name and m.away_score > m.home_score) then 3
              when m.home_score = m.away_score then 1
              else 0
            end), 0) as h2h_points,
            coalesce(sum(case
              when m.home_team = s.team_name then m.home_score - m.away_score
              else m.away_score - m.home_score
            end), 0) as h2h_goal_difference
          from public.syl_matches m
          join public.syl_standings opponent
            on opponent.competition_id = m.competition_id
           and opponent.team_name = case
             when m.home_team = s.team_name then m.away_team
             else m.home_team
           end
          where m.competition_id = s.competition_id
            and m.home_score is not null and m.away_score is not null
            and opponent.team_name <> s.team_name
            and opponent.points = s.points
            and (case when opponent.played > 0 then opponent.points::numeric / opponent.played else 0 end)
              = (case when s.played > 0 then s.points::numeric / s.played else 0 end)
        ) h on true
        where s.competition_id = new.competition_id
      ), '[]'::jsonb)
    where r.id = v_previous.id;
  end if;

  select coalesce(max(round_order), 0) + 1 into v_order
  from public.syl_competition_rounds where competition_id = new.competition_id;

  insert into public.syl_competition_rounds (competition_id, round_label, round_order)
  values (new.competition_id, v_label, v_order);
  return new;
end;
$$;

drop trigger if exists syl_matches_capture_round_archive on public.syl_matches;
create trigger syl_matches_capture_round_archive
before insert or update of round_label on public.syl_matches
for each row execute function public.capture_syl_round_archive();

revoke all on function public.capture_syl_round_archive() from public, anon, authenticated;
