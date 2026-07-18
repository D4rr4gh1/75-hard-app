-- 75HardChallenge initial schema
-- Implements the data model in docs/DESIGN_SPEC.md §13, plus the RLS/functions
-- needed to enforce the access rules described in §3-9.

create extension if not exists pgcrypto with schema extensions;

-- =========================================================================
-- profiles
-- =========================================================================
-- No email column here on purpose: profiles are broadly readable (username
-- search for friend requests), auth.users (with email) is not.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are readable by any authenticated user"
  on public.profiles for select
  to authenticated
  using (true);

create policy "users can update their own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- =========================================================================
-- invite_codes (app-gated signup, §3)
-- =========================================================================
-- Locked down entirely: no select/insert/update policies for anon/authenticated.
-- All access goes through the SECURITY DEFINER functions below.
create table public.invite_codes (
  code text primary key,
  created_by uuid references public.profiles (id) on delete set null,
  used_by uuid references public.profiles (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.invite_codes enable row level security;

-- Lets an existing user mint a code to share with a friend out-of-band.
create or replace function public.create_invite_code()
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_code text;
begin
  v_code := encode(extensions.gen_random_bytes(6), 'hex');
  insert into public.invite_codes (code, created_by) values (v_code, auth.uid());
  return v_code;
end;
$$;

grant execute on function public.create_invite_code() to authenticated;

-- Lets the (not-yet-authenticated) signup screen validate a code before
-- calling supabase.auth.signUp, for UX purposes only. Actual enforcement of
-- the invite gate happens atomically in handle_new_user() below.
create or replace function public.check_invite_code(p_code text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.invite_codes where code = p_code and used_by is null
  );
$$;

grant execute on function public.check_invite_code(text) to anon, authenticated;

-- Redeems the invite code and creates the profile row as part of signup.
-- Client calls supabase.auth.signUp with options.data = { invite_code, username }.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_code text := new.raw_user_meta_data ->> 'invite_code';
  v_username text := new.raw_user_meta_data ->> 'username';
begin
  if v_code is null or v_username is null then
    raise exception 'Signup requires an invite_code and username';
  end if;

  -- profiles insert must happen before the invite_codes update below: that
  -- update sets used_by = new.id, and used_by has a FK into profiles.
  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, v_username);

  update public.invite_codes
    set used_by = new.id, used_at = now()
    where code = v_code and used_by is null;

  if not found then
    raise exception 'Invalid or already-used invite code';
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================================================================
-- friend_requests / friendships (§4)
-- =========================================================================
create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique (requester_id, addressee_id)
);

create index friend_requests_addressee_idx on public.friend_requests (addressee_id);

alter table public.friend_requests enable row level security;

create policy "participants can view their friend requests"
  on public.friend_requests for select
  to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

create policy "users can send friend requests"
  on public.friend_requests for insert
  to authenticated
  with check (requester_id = auth.uid());

create policy "addressee can accept or decline"
  on public.friend_requests for update
  to authenticated
  using (addressee_id = auth.uid())
  with check (addressee_id = auth.uid());

create policy "requester can cancel a pending request"
  on public.friend_requests for delete
  to authenticated
  using (requester_id = auth.uid() and status = 'pending');

create table public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

alter table public.friendships enable row level security;

create policy "users can view their own friendships"
  on public.friendships for select
  to authenticated
  using (user_id = auth.uid() or friend_id = auth.uid());

-- Materializes an accepted request into both directions of friendships.
create or replace function public.handle_friend_request_accepted()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    insert into public.friendships (user_id, friend_id)
    values (new.requester_id, new.addressee_id), (new.addressee_id, new.requester_id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger on_friend_request_accepted
  after update on public.friend_requests
  for each row execute function public.handle_friend_request_accepted();

-- Used by progress_photos policy (§8: photos visible to all friends).
create or replace function public.is_friend(p_user_id uuid, p_viewer_id uuid default auth.uid())
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships
    where user_id = p_viewer_id and friend_id = p_user_id
  );
$$;

-- =========================================================================
-- challenge_groups / group_members (§4)
-- =========================================================================
create table public.challenge_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.challenge_groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

-- SECURITY DEFINER helpers so group_members' own RLS policies don't need to
-- (recursively) query group_members directly.
create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;

create or replace function public.is_group_admin(p_group_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and role = 'admin'
  );
$$;

alter table public.challenge_groups enable row level security;

create policy "members can view their groups"
  on public.challenge_groups for select
  to authenticated
  using (public.is_group_member(id));

create policy "group admin can update group"
  on public.challenge_groups for update
  to authenticated
  using (public.is_group_admin(id))
  with check (public.is_group_admin(id));

create policy "group admin can delete group"
  on public.challenge_groups for delete
  to authenticated
  using (public.is_group_admin(id));

alter table public.group_members enable row level security;

create policy "members can view co-members"
  on public.group_members for select
  to authenticated
  using (public.is_group_member(group_id));

create policy "members can leave, admins can remove members"
  on public.group_members for delete
  to authenticated
  using (user_id = auth.uid() or public.is_group_admin(group_id));

-- Creates a group and makes the caller its admin, atomically.
create or replace function public.create_challenge_group(p_name text)
returns public.challenge_groups
language plpgsql
security definer set search_path = public
as $$
declare
  v_group public.challenge_groups;
  v_code text;
begin
  v_code := encode(extensions.gen_random_bytes(4), 'hex');

  insert into public.challenge_groups (name, invite_code, created_by)
  values (p_name, v_code, auth.uid())
  returning * into v_group;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, auth.uid(), 'admin');

  return v_group;
end;
$$;

grant execute on function public.create_challenge_group(text) to authenticated;

-- Joins an existing group by its invite code.
create or replace function public.join_challenge_group(p_invite_code text)
returns public.challenge_groups
language plpgsql
security definer set search_path = public
as $$
declare
  v_group public.challenge_groups;
begin
  select * into v_group from public.challenge_groups where invite_code = p_invite_code;

  if not found then
    raise exception 'Invalid group invite code';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, auth.uid(), 'member')
  on conflict do nothing;

  return v_group;
end;
$$;

grant execute on function public.join_challenge_group(text) to authenticated;

-- =========================================================================
-- challenge_definitions (§5) — presets + custom
-- =========================================================================
create table public.challenge_definitions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references public.profiles (id) on delete cascade,
  type text not null check (type in ('75_hard', '75_soft', 'custom')),
  name text not null,
  duration_days int not null check (duration_days > 0),
  -- array of { task_id, label, kind: checkbox|counter|duration, target_value,
  -- unit, frequency: daily|weekly, allow_notes }
  task_schema jsonb not null,
  created_at timestamptz not null default now()
);

create index challenge_definitions_owner_idx on public.challenge_definitions (owner_user_id);

alter table public.challenge_definitions enable row level security;

-- Note: the select policy referencing challenge_attempts is created further
-- down, after that table exists (see "presets, own, and shared-group
-- definitions are readable" near challenge_attempts).

create policy "users can create their own custom definitions"
  on public.challenge_definitions for insert
  to authenticated
  with check (owner_user_id = auth.uid());

create policy "users can edit their own custom definitions"
  on public.challenge_definitions for update
  to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

create policy "users can delete their own custom definitions"
  on public.challenge_definitions for delete
  to authenticated
  using (owner_user_id = auth.uid());

insert into public.challenge_definitions (owner_user_id, type, name, duration_days, task_schema)
values
  (
    null, '75_hard', '75 Hard', 75,
    '[
      {"task_id": "workout_1", "label": "45-minute workout", "kind": "duration", "target_value": 45, "unit": "minutes", "frequency": "daily", "allow_notes": true},
      {"task_id": "workout_2", "label": "45-minute workout (outdoors)", "kind": "duration", "target_value": 45, "unit": "minutes", "frequency": "daily", "allow_notes": true},
      {"task_id": "diet", "label": "Follow your diet — no cheat meals, no alcohol", "kind": "checkbox", "frequency": "daily", "allow_notes": true},
      {"task_id": "water", "label": "Drink 1 gallon of water", "kind": "counter", "target_value": 1, "unit": "gallons", "frequency": "daily", "allow_notes": false},
      {"task_id": "reading", "label": "Read 10 pages of a nonfiction book", "kind": "counter", "target_value": 10, "unit": "pages", "frequency": "daily", "allow_notes": true},
      {"task_id": "photo", "label": "Take a progress photo", "kind": "checkbox", "frequency": "daily", "allow_notes": false}
    ]'::jsonb
  ),
  (
    null, '75_soft', '75 Soft', 75,
    '[
      {"task_id": "workout", "label": "45-minute workout", "kind": "duration", "target_value": 45, "unit": "minutes", "frequency": "daily", "allow_notes": true},
      {"task_id": "diet", "label": "Follow your diet (one modified/free meal allowed per week)", "kind": "checkbox", "frequency": "daily", "allow_notes": true},
      {"task_id": "water", "label": "Drink 3 litres of water", "kind": "counter", "target_value": 3, "unit": "litres", "frequency": "daily", "allow_notes": false},
      {"task_id": "reading", "label": "Read 10 pages", "kind": "counter", "target_value": 10, "unit": "pages", "frequency": "daily", "allow_notes": true},
      {"task_id": "recovery", "label": "Active recovery day allowed (max 1/week)", "kind": "checkbox", "frequency": "weekly", "allow_notes": false},
      {"task_id": "photo", "label": "Take a progress photo", "kind": "checkbox", "frequency": "daily", "allow_notes": false}
    ]'::jsonb
  );

-- =========================================================================
-- challenge_attempts / daily_logs / task_completions / task_streaks (§5-6)
-- =========================================================================
create table public.challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_definition_id uuid not null references public.challenge_definitions (id),
  group_id uuid references public.challenge_groups (id) on delete set null,
  start_date date not null,
  status text not null default 'active' check (status in ('active', 'broken', 'completed')),
  current_day_streak int not null default 0,
  longest_day_streak int not null default 0,
  created_at timestamptz not null default now()
);

create index challenge_attempts_user_idx on public.challenge_attempts (user_id);
create index challenge_attempts_group_idx on public.challenge_attempts (group_id);

alter table public.challenge_attempts enable row level security;

create policy "owner and group co-members can view an attempt"
  on public.challenge_attempts for select
  to authenticated
  using (
    user_id = auth.uid()
    or (group_id is not null and public.is_group_member(group_id))
  );

create policy "users manage their own attempts"
  on public.challenge_attempts for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Deferred from the challenge_definitions section above: needs this table.
create policy "presets, own, and shared-group definitions are readable"
  on public.challenge_definitions for select
  to authenticated
  using (
    owner_user_id is null
    or owner_user_id = auth.uid()
    or exists (
      select 1 from public.challenge_attempts ca
      where ca.challenge_definition_id = challenge_definitions.id
        and ca.group_id is not null
        and public.is_group_member(ca.group_id)
    )
  );

create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.challenge_attempts (id) on delete cascade,
  log_date date not null,
  all_tasks_complete boolean not null default false,
  created_at timestamptz not null default now(),
  unique (attempt_id, log_date)
);

create index daily_logs_attempt_idx on public.daily_logs (attempt_id);

alter table public.daily_logs enable row level security;

create policy "owner and group co-members can view daily logs"
  on public.daily_logs for select
  to authenticated
  using (
    exists (
      select 1 from public.challenge_attempts ca
      where ca.id = daily_logs.attempt_id
        and (ca.user_id = auth.uid() or (ca.group_id is not null and public.is_group_member(ca.group_id)))
    )
  );

create policy "owner manages their own daily logs"
  on public.daily_logs for all
  to authenticated
  using (exists (select 1 from public.challenge_attempts ca where ca.id = daily_logs.attempt_id and ca.user_id = auth.uid()))
  with check (exists (select 1 from public.challenge_attempts ca where ca.id = daily_logs.attempt_id and ca.user_id = auth.uid()));

create table public.task_completions (
  id uuid primary key default gen_random_uuid(),
  daily_log_id uuid not null references public.daily_logs (id) on delete cascade,
  task_id text not null,
  value jsonb,
  notes text,
  completed_at timestamptz not null default now(),
  unique (daily_log_id, task_id)
);

create index task_completions_log_idx on public.task_completions (daily_log_id);

alter table public.task_completions enable row level security;

create policy "owner and group co-members can view task completions"
  on public.task_completions for select
  to authenticated
  using (
    exists (
      select 1 from public.daily_logs dl
      join public.challenge_attempts ca on ca.id = dl.attempt_id
      where dl.id = task_completions.daily_log_id
        and (ca.user_id = auth.uid() or (ca.group_id is not null and public.is_group_member(ca.group_id)))
    )
  );

create policy "owner manages their own task completions"
  on public.task_completions for all
  to authenticated
  using (
    exists (
      select 1 from public.daily_logs dl
      join public.challenge_attempts ca on ca.id = dl.attempt_id
      where dl.id = task_completions.daily_log_id and ca.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.daily_logs dl
      join public.challenge_attempts ca on ca.id = dl.attempt_id
      where dl.id = task_completions.daily_log_id and ca.user_id = auth.uid()
    )
  );

create table public.task_streaks (
  attempt_id uuid not null references public.challenge_attempts (id) on delete cascade,
  task_id text not null,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  primary key (attempt_id, task_id)
);

alter table public.task_streaks enable row level security;

create policy "owner and group co-members can view task streaks"
  on public.task_streaks for select
  to authenticated
  using (
    exists (
      select 1 from public.challenge_attempts ca
      where ca.id = task_streaks.attempt_id
        and (ca.user_id = auth.uid() or (ca.group_id is not null and public.is_group_member(ca.group_id)))
    )
  );

create policy "owner manages their own task streaks"
  on public.task_streaks for all
  to authenticated
  using (exists (select 1 from public.challenge_attempts ca where ca.id = task_streaks.attempt_id and ca.user_id = auth.uid()))
  with check (exists (select 1 from public.challenge_attempts ca where ca.id = task_streaks.attempt_id and ca.user_id = auth.uid()));

-- =========================================================================
-- progress_photos (§8) — visible to all friends, not group-scoped
-- =========================================================================
create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempt_id uuid references public.challenge_attempts (id) on delete cascade,
  daily_log_id uuid references public.daily_logs (id) on delete cascade,
  photo_path text not null,
  taken_at timestamptz not null default now()
);

create index progress_photos_user_idx on public.progress_photos (user_id);

alter table public.progress_photos enable row level security;

create policy "owner and friends can view progress photos"
  on public.progress_photos for select
  to authenticated
  using (user_id = auth.uid() or public.is_friend(user_id));

create policy "owner manages their own progress photos"
  on public.progress_photos for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- =========================================================================
-- feed_events (§9) — group-scoped feed
-- =========================================================================
create table public.feed_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.challenge_groups (id) on delete cascade,
  type text not null check (type in ('checkin', 'photo', 'milestone', 'streak_broken')),
  ref_id uuid,
  payload jsonb,
  created_at timestamptz not null default now()
);

create index feed_events_group_idx on public.feed_events (group_id, created_at desc);

alter table public.feed_events enable row level security;

create policy "group members can view feed events"
  on public.feed_events for select
  to authenticated
  using (actor_user_id = auth.uid() or (group_id is not null and public.is_group_member(group_id)));

create policy "users post their own feed events"
  on public.feed_events for insert
  to authenticated
  with check (actor_user_id = auth.uid() and (group_id is null or public.is_group_member(group_id)));

-- =========================================================================
-- storage buckets (§8, §10 — avatars public, progress photos friend-gated)
-- =========================================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true),
       ('progress-photos', 'progress-photos', false);

-- Objects are stored as `${user_id}/...` so ownership/visibility can be
-- derived from the path's first folder segment.
create policy "avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "users manage their own avatar"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "owner and friends can view progress photos in storage"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'progress-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_friend((storage.foldername(name))[1]::uuid)
    )
  );

create policy "users manage their own progress photo files"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- =========================================================================
-- table grants
-- =========================================================================
-- RLS policies only filter rows; the underlying table-level privilege has to
-- be granted separately (Supabase no longer auto-exposes new public-schema
-- tables to anon/authenticated). invite_codes intentionally gets none of
-- this — it's only ever touched through the SECURITY DEFINER functions
-- above, which run as the table owner and bypass both grants and RLS.
grant usage on schema public to authenticated, anon;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.friend_requests to authenticated;
grant select on public.friendships to authenticated;
grant select, update, delete on public.challenge_groups to authenticated;
grant select, delete on public.group_members to authenticated;
grant select, insert, update, delete on public.challenge_definitions to authenticated;
grant select, insert, update, delete on public.challenge_attempts to authenticated;
grant select, insert, update, delete on public.daily_logs to authenticated;
grant select, insert, update, delete on public.task_completions to authenticated;
grant select, insert, update, delete on public.task_streaks to authenticated;
grant select, insert, update, delete on public.progress_photos to authenticated;
grant select, insert on public.feed_events to authenticated;
