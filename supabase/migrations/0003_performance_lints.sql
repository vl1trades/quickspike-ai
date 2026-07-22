-- Addresses Supabase advisor performance lints from the initial schema:
-- (1) auth.<function>() re-evaluated per-row in RLS policies — wrap in
--     `(select ...)` so Postgres evaluates it once per statement instead;
-- (2) missing indexes on foreign key columns;
-- (3) two permissive SELECT policies on `flags` — merged into one so
--     Postgres doesn't run both per query.
-- No behavior change: same access rules, cheaper to evaluate at scale.

-- profiles
drop policy "users manage their own profile" on profiles;
create policy "users manage their own profile"
  on profiles for insert
  with check ((select auth.uid()) = id);

drop policy "users update their own profile" on profiles;
create policy "users update their own profile"
  on profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- attempts
drop policy "users read their own attempts" on attempts;
create policy "users read their own attempts"
  on attempts for select
  using ((select auth.uid()) = user_id);

drop policy "users insert their own attempts" on attempts;
create policy "users insert their own attempts"
  on attempts for insert
  with check ((select auth.uid()) = user_id);

-- friendships
drop policy "users read their own friendships" on friendships;
create policy "users read their own friendships"
  on friendships for select
  using ((select auth.uid()) = user_id or (select auth.uid()) = friend_id);

drop policy "users manage their own friendship rows" on friendships;
create policy "users manage their own friendship rows"
  on friendships for insert
  with check ((select auth.uid()) = user_id);

drop policy "users remove their own friendship rows" on friendships;
create policy "users remove their own friendship rows"
  on friendships for delete
  using ((select auth.uid()) = user_id);

create index friendships_friend_id_idx on friendships (friend_id);

-- streaks
drop policy "users read their own streak" on streaks;
create policy "users read their own streak"
  on streaks for select
  using ((select auth.uid()) = user_id);

-- flags: merge the two permissive SELECT policies (own submissions OR admin)
-- into one, and rewrite insert/update to use the cached auth.uid() form.
drop policy "users read their own submitted flags" on flags;
drop policy "admins read all flags" on flags;
create policy "read own flags or all flags as admin"
  on flags for select
  using (
    (select auth.uid()) = reported_by
    or exists (
      select 1 from profiles where profiles.id = (select auth.uid()) and profiles.is_admin
    )
  );

drop policy "users submit flags" on flags;
create policy "users submit flags"
  on flags for insert
  with check ((select auth.uid()) = reported_by);

drop policy "admins update flag status" on flags;
create policy "admins update flag status"
  on flags for update
  using (exists (
    select 1 from profiles where profiles.id = (select auth.uid()) and profiles.is_admin
  ));

create index flags_leaderboard_entry_id_idx on flags (leaderboard_entry_id);
create index flags_reported_by_idx on flags (reported_by);

-- leaderboard_entries: no policy rewrite needed (public read, `using (true)`
-- has no auth.<function>() call to optimize) — just the missing FK indexes.
create index leaderboard_entries_attempt_id_idx on leaderboard_entries (attempt_id);
create index leaderboard_entries_user_id_idx on leaderboard_entries (user_id);
