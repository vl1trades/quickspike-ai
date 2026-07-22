-- Private bucket for attempt clips. Public=false means no path is readable
-- via a bare URL; all reads go through short-lived signed URLs (see the
-- generate-share-card and submit-attempt Edge Functions).
insert into storage.buckets (id, name, public)
values ('attempt-clips', 'attempt-clips', false)
on conflict (id) do nothing;

-- Clips are stored under `${user_id}/${attempt_id}.webm` so ownership is
-- derivable from the path itself for these policies.
create policy "users upload clips into their own folder"
  on storage.objects for insert
  with check (
    bucket_id = 'attempt-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users read their own clips"
  on storage.objects for select
  using (
    bucket_id = 'attempt-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- No update/delete policy for regular users. Deletion (e.g. account/data
-- deletion requests) is handled by the service role so it can also clean up
-- the corresponding attempts/leaderboard_entries rows atomically.
