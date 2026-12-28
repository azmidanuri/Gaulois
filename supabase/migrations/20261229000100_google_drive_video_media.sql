-- Add private Google Drive video records to the existing Academy Media library.
-- Existing Veo links remain visible and unchanged. New Drive videos are hidden until published.

alter table public.videos
  alter column video_url drop not null,
  add column if not exists drive_file_id text,
  add column if not exists mime_type text,
  add column if not exists file_size_bytes bigint,
  add column if not exists is_published boolean not null default true;

create unique index if not exists videos_drive_file_id_unique
  on public.videos (drive_file_id)
  where drive_file_id is not null;

alter table public.videos
  drop constraint if exists videos_source_check;

alter table public.videos
  add constraint videos_source_check
  check (
    (drive_file_id is not null and mime_type like 'video/%' and video_url is null)
    or
    (drive_file_id is null and video_url is not null and video_url ~ '^https://')
  );

-- Preserve the current Veo visibility while requiring explicit publication for Drive imports.
update public.videos
set is_published = true
where drive_file_id is null and is_published is distinct from true;

drop policy if exists "Parents can view videos for linked teams" on public.videos;
create policy "Parents can view videos for linked teams"
on public.videos
for select
to authenticated
using (
  is_published = true
  and exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'parent'
      and p.is_active = true
  )
  and exists (
    select 1
    from public.parent_players pp
    join public.players pl on pl.id = pp.player_id
    where pp.parent_id = auth.uid()
      and pl.age_group = coalesce(videos.age_group, videos.team_name)
  )
  and (
    -- Preserve the original Veo-link visibility rules. Only private Drive imports
    -- require explicit publication and a published matching fixture.
    videos.drive_file_id is null
    or (
      videos.is_published = true
      and (
        videos.fixture_id is null
        or exists (
          select 1 from public.fixtures f
          where f.id = videos.fixture_id
            and f.is_published = true
            and f.age_group = coalesce(videos.age_group, videos.team_name)
        )
      )
    )
  )
);

create index if not exists videos_published_age_date_idx
  on public.videos (is_published, age_group, recorded_on desc);
