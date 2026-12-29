-- Gaulois Aerion direct parent/staff messaging.
-- Conversations are one-to-one. Admins can audit all history; only participants can reply.

create table if not exists public.ga_conversations (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references public.players(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz
);

create table if not exists public.ga_conversation_members (
  conversation_id uuid not null references public.ga_conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null check (member_role in ('parent','coach','admin')),
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.ga_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ga_conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (char_length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists ga_conversations_last_message_idx
  on public.ga_conversations(last_message_at desc nulls last);
create index if not exists ga_conversations_player_idx
  on public.ga_conversations(player_id);
create index if not exists ga_conversation_members_user_idx
  on public.ga_conversation_members(user_id, conversation_id);
create index if not exists ga_messages_conversation_created_idx
  on public.ga_messages(conversation_id, created_at);

alter table public.ga_conversations enable row level security;
alter table public.ga_conversation_members enable row level security;
alter table public.ga_messages enable row level security;

drop policy if exists ga_conversations_read_scope on public.ga_conversations;
create policy ga_conversations_read_scope on public.ga_conversations
  for select to authenticated
  using (
    public.current_user_role() = 'admin'
    or exists (
      select 1 from public.ga_conversation_members m
      where m.conversation_id = id and m.user_id = auth.uid()
    )
  );

drop policy if exists ga_members_read_scope on public.ga_conversation_members;
create policy ga_members_read_scope on public.ga_conversation_members
  for select to authenticated
  using (
    public.current_user_role() = 'admin'
    or user_id = auth.uid()
  );

drop policy if exists ga_messages_read_scope on public.ga_messages;
create policy ga_messages_read_scope on public.ga_messages
  for select to authenticated
  using (
    public.current_user_role() = 'admin'
    or exists (
      select 1 from public.ga_conversation_members m
      where m.conversation_id = ga_messages.conversation_id
        and m.user_id = auth.uid()
    )
  );

grant select on public.ga_conversations to authenticated;
grant select on public.ga_conversation_members to authenticated;
grant select on public.ga_messages to authenticated;

-- The directory returns only people the signed-in user is allowed to contact.
create or replace function public.ga_messaging_directory()
returns table (
  user_id uuid,
  full_name text,
  role text,
  player_id uuid,
  player_name text,
  age_group text
)
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  with me as (
    select auth.uid() as id, coalesce(public.current_user_role(), '') as role
  ),
  directory_rows(user_id, full_name, role, player_id, player_name, age_group) as (
    -- Administrators can start a conversation with any active parent or coach.
    select p.id, p.full_name, p.role, pl.id, pl.name, pl.age_group
    from me
    join public.profiles p on p.id <> me.id
      and p.is_active is distinct from false
      and p.role in ('parent','coach')
    left join public.parent_players pp on pp.parent_id = p.id
    left join public.players pl on pl.id = pp.player_id
    where me.role = 'admin'

    union all

    -- Parents can contact administrators and coaches assigned to their linked players.
    select a.id, a.full_name, a.role, null::uuid, null::text, null::text
    from me
    join public.profiles a on a.role = 'admin' and a.is_active is distinct from false
    where me.role = 'parent'

    union all

    select c.id, c.full_name, c.role, pl.id, pl.name, pl.age_group
    from me
    join public.parent_players pp on pp.parent_id = me.id
    join public.players pl on pl.id = pp.player_id
    join public.teams t on t.name = pl.age_group and t.is_active = true
    join public.team_coaches tc on tc.team_id = t.id
    join public.profiles c on c.id = tc.coach_user_id
      and c.role = 'coach' and c.is_active is distinct from false
    where me.role = 'parent'

    union all

    -- Coaches can contact administrators and parents linked to their assigned teams.
    select a.id, a.full_name, a.role, null::uuid, null::text, null::text
    from me
    join public.profiles a on a.role = 'admin' and a.is_active is distinct from false
    where me.role = 'coach'

    union all

    select par.id, par.full_name, par.role, pl.id, pl.name, pl.age_group
    from me
    join public.team_coaches tc on tc.coach_user_id = me.id
    join public.teams t on t.id = tc.team_id and t.is_active = true
    join public.players pl on pl.age_group = t.name
    join public.parent_players pp on pp.player_id = pl.id
    join public.profiles par on par.id = pp.parent_id
      and par.role = 'parent' and par.is_active is distinct from false
    where me.role = 'coach'
  )
  select distinct
    directory_rows.user_id,
    coalesce(directory_rows.full_name, 'Gaulois member'),
    directory_rows.role,
    directory_rows.player_id,
    directory_rows.player_name,
    directory_rows.age_group
  from directory_rows
  order by directory_rows.role, directory_rows.full_name, directory_rows.age_group, directory_rows.player_name;
$$;

-- Start or resume a private conversation after validating the relationship.
create or replace function public.ga_messaging_start_conversation(
  p_target_user_id uuid,
  p_player_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_sender_id uuid := auth.uid();
  v_sender_role text;
  v_target_role text;
  v_conversation_id uuid;
begin
  if v_sender_id is null then
    raise exception 'You must be signed in to start a conversation.';
  end if;

  select p.role into v_sender_role
  from public.profiles p
  where p.id = v_sender_id and p.is_active is distinct from false;

  select p.role into v_target_role
  from public.profiles p
  where p.id = p_target_user_id and p.is_active is distinct from false;

  if coalesce(v_sender_role, '') not in ('parent','coach','admin') or v_target_role is null
     or p_target_user_id = v_sender_id then
    raise exception 'This recipient is not available.';
  end if;

  if v_sender_role = 'parent' then
    if v_target_role not in ('coach','admin') then
      raise exception 'Parents can contact assigned coaches or academy administrators.';
    end if;
    if p_player_id is not null and not exists (
      select 1 from public.parent_players pp
      where pp.parent_id = v_sender_id and pp.player_id = p_player_id
    ) then
      raise exception 'You can only start a conversation about your linked player.';
    end if;
    if v_target_role = 'coach' and not exists (
      select 1
      from public.parent_players pp
      join public.players pl on pl.id = pp.player_id
      join public.teams t on t.name = pl.age_group and t.is_active = true
      join public.team_coaches tc on tc.team_id = t.id
      where pp.parent_id = v_sender_id
        and tc.coach_user_id = p_target_user_id
        and (p_player_id is null or pl.id = p_player_id)
    ) then
      raise exception 'You can only contact a coach assigned to your linked player.';
    end if;
  elsif v_sender_role = 'coach' then
    if v_target_role not in ('parent','admin') then
      raise exception 'Coaches can contact parents in their assigned teams or academy administrators.';
    end if;
    if v_target_role = 'parent' and not exists (
      select 1
      from public.parent_players pp
      join public.players pl on pl.id = pp.player_id
      join public.teams t on t.name = pl.age_group and t.is_active = true
      join public.team_coaches tc on tc.team_id = t.id
      where pp.parent_id = p_target_user_id
        and tc.coach_user_id = v_sender_id
        and (p_player_id is null or pl.id = p_player_id)
    ) then
      raise exception 'You can only contact a parent linked to one of your assigned teams.';
    end if;
    if p_player_id is not null and not public.coach_can_access_player(p_player_id) then
      raise exception 'You cannot start a conversation about a player outside your assigned teams.';
    end if;
  elsif v_sender_role = 'admin' then
    if v_target_role not in ('parent','coach') then
      raise exception 'Administrators can start conversations with parents and coaches.';
    end if;
    if p_player_id is not null and v_target_role = 'parent' and not exists (
      select 1 from public.parent_players pp
      where pp.parent_id = p_target_user_id and pp.player_id = p_player_id
    ) then
      raise exception 'The selected player is not linked to this parent.';
    end if;
  end if;

  select c.id into v_conversation_id
  from public.ga_conversations c
  join public.ga_conversation_members m1
    on m1.conversation_id = c.id and m1.user_id = v_sender_id
  join public.ga_conversation_members m2
    on m2.conversation_id = c.id and m2.user_id = p_target_user_id
  where c.player_id is not distinct from p_player_id
    and (select count(*) from public.ga_conversation_members mx
         where mx.conversation_id = c.id) = 2
  order by c.updated_at desc
  limit 1;

  if v_conversation_id is not null then
    return v_conversation_id;
  end if;

  insert into public.ga_conversations(player_id, created_by)
  values (p_player_id, v_sender_id)
  returning id into v_conversation_id;

  insert into public.ga_conversation_members(conversation_id, user_id, member_role)
  values
    (v_conversation_id, v_sender_id, v_sender_role),
    (v_conversation_id, p_target_user_id, v_target_role);

  return v_conversation_id;
end;
$$;

create or replace function public.ga_messaging_inbox()
returns table (
  conversation_id uuid,
  player_id uuid,
  player_name text,
  age_group text,
  participant_names text,
  participant_roles text,
  last_message text,
  last_message_at timestamptz,
  unread_count bigint,
  is_participant boolean
)
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select
    c.id,
    c.player_id,
    pl.name,
    pl.age_group,
    coalesce((
      select string_agg(coalesce(p.full_name, 'Gaulois member'), ', ' order by p.full_name)
      from public.ga_conversation_members m
      join public.profiles p on p.id = m.user_id
      where m.conversation_id = c.id
    ), 'Conversation'),
    coalesce((
      select string_agg(m.member_role, ', ' order by m.member_role)
      from public.ga_conversation_members m
      where m.conversation_id = c.id
    ), ''),
    latest.body,
    c.last_message_at,
    case when my_member.user_id is null then 0
      else (
        select count(*)
        from public.ga_messages unread
        where unread.conversation_id = c.id
          and unread.sender_id <> auth.uid()
          and (my_member.last_read_at is null or unread.created_at > my_member.last_read_at)
      )
    end,
    my_member.user_id is not null
  from public.ga_conversations c
  left join public.players pl on pl.id = c.player_id
  left join public.ga_conversation_members my_member
    on my_member.conversation_id = c.id and my_member.user_id = auth.uid()
  left join lateral (
    select m.body from public.ga_messages m
    where m.conversation_id = c.id
    order by m.created_at desc
    limit 1
  ) latest on true
  where public.current_user_role() = 'admin'
     or my_member.user_id = auth.uid()
  order by c.last_message_at desc nulls last, c.created_at desc;
$$;

create or replace function public.ga_messaging_messages(p_conversation_id uuid)
returns table (
  message_id uuid,
  sender_id uuid,
  sender_name text,
  sender_role text,
  body text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
begin
  if coalesce(public.current_user_role(), '') <> 'admin'
     and not exists (
       select 1 from public.ga_conversation_members m
       where m.conversation_id = p_conversation_id and m.user_id = auth.uid()
     ) then
    raise exception 'You do not have access to this conversation.';
  end if;

  return query
    select msg.id, msg.sender_id, p.full_name, p.role, msg.body, msg.created_at
    from public.ga_messages msg
    join public.profiles p on p.id = msg.sender_id
    where msg.conversation_id = p_conversation_id
    order by msg.created_at asc;
end;
$$;

create or replace function public.ga_messaging_mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  update public.ga_conversation_members
  set last_read_at = now()
  where conversation_id = p_conversation_id
    and user_id = auth.uid();
end;
$$;

create or replace function public.ga_messaging_send_message(
  p_conversation_id uuid,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_message_id uuid;
  v_body text := trim(coalesce(p_body, ''));
begin
  if auth.uid() is null or char_length(v_body) < 1 or char_length(v_body) > 5000 then
    raise exception 'Enter a message between 1 and 5,000 characters.';
  end if;

  if not exists (
    select 1 from public.ga_conversation_members m
    where m.conversation_id = p_conversation_id and m.user_id = auth.uid()
  ) then
    raise exception 'Only conversation participants can send messages.';
  end if;

  insert into public.ga_messages(conversation_id, sender_id, body)
  values (p_conversation_id, auth.uid(), v_body)
  returning id into v_message_id;

  update public.ga_conversations
  set last_message_at = now(), updated_at = now()
  where id = p_conversation_id;

  return v_message_id;
end;
$$;

revoke all on function public.ga_messaging_directory() from public;
revoke all on function public.ga_messaging_start_conversation(uuid, uuid) from public;
revoke all on function public.ga_messaging_inbox() from public;
revoke all on function public.ga_messaging_messages(uuid) from public;
revoke all on function public.ga_messaging_mark_read(uuid) from public;
revoke all on function public.ga_messaging_send_message(uuid, text) from public;

grant execute on function public.ga_messaging_directory() to authenticated;
grant execute on function public.ga_messaging_start_conversation(uuid, uuid) to authenticated;
grant execute on function public.ga_messaging_inbox() to authenticated;
grant execute on function public.ga_messaging_messages(uuid) to authenticated;
grant execute on function public.ga_messaging_mark_read(uuid) to authenticated;
grant execute on function public.ga_messaging_send_message(uuid, text) to authenticated;

-- Supabase Realtime delivers new messages only to users allowed by message SELECT RLS.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ga_messages'
  ) then
    alter publication supabase_realtime add table public.ga_messages;
  end if;
end $$;

comment on table public.ga_conversations is
  'Private one-to-one Gaulois parent/staff conversations. Admins have read-only academy-wide history access.';
comment on table public.ga_messages is
  'Private direct messages. Only the two participants can send; admins can audit history.';
