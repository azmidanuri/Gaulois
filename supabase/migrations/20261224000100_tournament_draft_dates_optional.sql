-- Allow staff to create tournament drafts before dates are confirmed.
-- Published tournaments must still have a start date (enforced by the app).
alter table public.tournaments
  alter column start_date drop not null;

alter table public.tournaments
  drop constraint if exists tournaments_dates_check;

alter table public.tournaments
  add constraint tournaments_dates_check
  check (
    start_date is null
    or end_date is null
    or end_date >= start_date
  );
