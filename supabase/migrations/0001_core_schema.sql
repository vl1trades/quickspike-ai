-- Core V1 schema: profiles, attempts, leaderboard entries, social graph,
-- badges/streaks, and moderation flags. RLS is default-deny on every table;
-- policies below are the only grants.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  gender text check (gender in ('male', 'female', 'unspecified')) default 'unspecified',
  age_bracket text check (age_bracket in ('youth', 'high_school', 'adult')) not null,
  school text,
  club text,
  city text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;

create policy "profiles are publicly readable"
  on profiles for select
  using (true);

create policy "users manage their own profile"
  on profiles for insert
  with check (auth.uid() = id);

create policy "users update their own profile"
  on profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- attempts (source of truth; leaderboard_entries is derived from this)
-- ---------------------------------------------------------------------------
create table attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  attempt_type text not null check (attempt_type in ('serve', 'spike', 'hit')),
  estimated_speed_mph numeric not null check (estimated_speed_mph > 0),
  confidence_level text not null check (confidence_level in ('high', 'low')),
  video_path text not null, -- path within the private "attempt-clips" storage bucket
  device_frame_rate integer,
  is_pr boolean not null default false, -- server-computed, see compute-leaderboard function
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'verified', 'flagged')),
  created_at timestamptz not null default now()
);

alter table attempts enable row level security;

create index attempts_user_id_idx on attempts (user_id);
create index attempts_leaderboard_lookup_idx on attempts (attempt_type, estimated_speed_mph desc);

create policy "users read their own attempts"
  on attempts for select
  using (auth.uid() = user_id);

create policy "users insert their own attempts"
  on attempts for insert
  with check (auth.uid() = user_id);

-- No update/delete policy for regular users: attempts are append-only from the
-- client. Corrections (e.g. re-flagging on server-side re-inference) happen
-- via the service role inside Edge Functions, which bypasses RLS by design.

-- ---------------------------------------------------------------------------
-- leaderboard_entries (derived; never written directly by clients)
-- ---------------------------------------------------------------------------
create table leaderboard_entries (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references attempts (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  attempt_type text not null,
  gender text not null,
  age_bracket text not null,
  scope text not null check (scope in ('global', 'friends', 'school', 'club', 'city')),
  scope_key text, -- e.g. school name / city name; null for global
  rank integer,
  computed_at timestamptz not null default now()
);

alter table leaderboard_entries enable row level security;

create index leaderboard_entries_lookup_idx
  on leaderboard_entries (scope, scope_key, attempt_type, gender, age_bracket, rank);

create policy "leaderboard entries are publicly readable"
  on leaderboard_entries for select
  using (true);

-- Deliberately no insert/update/delete policy for authenticated/anon roles.
-- Only the service role (Edge Functions) writes this table, which bypasses
-- RLS entirely — this is what stops users from writing their own rank.

-- ---------------------------------------------------------------------------
-- social graph & rosters
-- ---------------------------------------------------------------------------
create table friendships (
  user_id uuid not null references profiles (id) on delete cascade,
  friend_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);

alter table friendships enable row level security;

create policy "users read their own friendships"
  on friendships for select
  using (auth.uid() = user_id or auth.uid() = friend_id);

create policy "users manage their own friendship rows"
  on friendships for insert
  with check (auth.uid() = user_id);

create policy "users remove their own friendship rows"
  on friendships for delete
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- badges & streaks (server-computed on attempt insert)
-- ---------------------------------------------------------------------------
create table badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  badge_key text not null,
  unlocked_at timestamptz not null default now(),
  unique (user_id, badge_key)
);

alter table badges enable row level security;

create policy "badges are publicly readable"
  on badges for select
  using (true);

-- No client insert policy: badges are only unlocked by the service role
-- (submit-attempt Edge Function) evaluating milestone rules server-side.

create table streaks (
  user_id uuid primary key references profiles (id) on delete cascade,
  current_streak_days integer not null default 0,
  longest_streak_days integer not null default 0,
  last_attempt_date date
);

alter table streaks enable row level security;

create policy "users read their own streak"
  on streaks for select
  using (auth.uid() = user_id);

-- No client write policy: streaks are recalculated by the service role
-- alongside attempt insertion.

-- ---------------------------------------------------------------------------
-- moderation flags
-- ---------------------------------------------------------------------------
create table flags (
  id uuid primary key default gen_random_uuid(),
  leaderboard_entry_id uuid not null references leaderboard_entries (id) on delete cascade,
  reported_by uuid not null references profiles (id) on delete cascade,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

alter table flags enable row level security;

create policy "users read their own submitted flags"
  on flags for select
  using (auth.uid() = reported_by);

create policy "admins read all flags"
  on flags for select
  using (exists (
    select 1 from profiles where profiles.id = auth.uid() and profiles.is_admin
  ));

create policy "users submit flags"
  on flags for insert
  with check (auth.uid() = reported_by);

create policy "admins update flag status"
  on flags for update
  using (exists (
    select 1 from profiles where profiles.id = auth.uid() and profiles.is_admin
  ));
