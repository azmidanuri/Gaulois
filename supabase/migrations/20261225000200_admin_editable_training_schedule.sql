create table if not exists public.academy_training_schedule (
  id boolean primary key default true check (id = true),
  sessions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table public.academy_training_schedule enable row level security;

drop policy if exists "Authenticated users can view training schedule" on public.academy_training_schedule;
create policy "Authenticated users can view training schedule"
  on public.academy_training_schedule for select
  to authenticated
  using (true);

drop policy if exists "Admins can insert training schedule" on public.academy_training_schedule;
create policy "Admins can insert training schedule"
  on public.academy_training_schedule for insert
  to authenticated
  with check (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );

drop policy if exists "Admins can update training schedule" on public.academy_training_schedule;
create policy "Admins can update training schedule"
  on public.academy_training_schedule for update
  to authenticated
  using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  )
  with check (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );

insert into public.academy_training_schedule (id, sessions)
values (
  true,
  '[
    {"day":"Tuesday","time":"5:00–6:30 PM","boys":"Boys U8, U9, U10 & U11","girls":"Girls — all age groups","goalkeeper":"Goalkeeper training","note":"Development pathway: EXECUTE"},
    {"day":"Tuesday","time":"6:30–8:00 PM","boys":"Boys U12, U13, U14, U15 & U17","girls":"Girls — all age groups","goalkeeper":"Goalkeeper training","note":"Development pathway: EXECUTE"},
    {"day":"Wednesday","time":"4:00–5:00 PM","boys":"Player Masterclass","girls":"Goalkeeper Masterclass (maximum 5 players per group)","goalkeeper":"","note":""},
    {"day":"Wednesday","time":"5:00–6:30 PM","boys":"Girls Only — all age groups","girls":"Goalkeeper training","goalkeeper":"","note":""},
    {"day":"Wednesday","time":"6:30–8:00 PM","boys":"Boys U17 Game Preparation","girls":"Goalkeeper training","goalkeeper":"","note":""},
    {"day":"Thursday","time":"5:00–6:30 PM","boys":"Boys U8, U9, U10 & U11","girls":"Girls — all age groups","goalkeeper":"Goalkeeper training","note":"Development pathway: DECIDE"},
    {"day":"Thursday","time":"6:30–8:00 PM","boys":"Boys U12, U13, U14, U15 & U17","girls":"Girls — all age groups","goalkeeper":"Goalkeeper training","note":"Development pathway: DECIDE"},
    {"day":"Friday","time":"5:00–6:30 PM","boys":"Boys U8, U9, U10 & U11","girls":"Girls — all age groups","goalkeeper":"Goalkeeper training","note":"Development pathway: PREPARE"},
    {"day":"Friday","time":"6:30–8:00 PM","boys":"Boys U12, U13, U14 & U15","girls":"Girls — all age groups","goalkeeper":"Goalkeeper training","note":"Development pathway: PREPARE"},
    {"day":"Saturday & Sunday","time":"10:00–11:00 AM","boys":"Ages 3–6","girls":"Weekend class","goalkeeper":"","note":"Recreational \"Week-End\" Program"},
    {"day":"Saturday & Sunday","time":"10:00–11:00 AM","boys":"Ages 6–10","girls":"Weekend class","goalkeeper":"","note":"Recreational \"Week-End\" Program"}
  ]'::jsonb
)
on conflict (id) do nothing;
