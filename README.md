# QuickSpike AI

QuickSpike estimates how fast you hit a volleyball, using just your phone camera. Record or upload a clip of a serve or spike, and an AI model tracks the ball and works out its speed. It's a web app, so there's nothing to download from an app store.

## What it does

- **Estimates speed from one camera**, using how large the ball appears in each frame to judge its distance
- **Runs the ball detection in your browser**, using a YOLOv8n model
- **Shows a range instead of a single number** when it isn't confident in a reading
- **Tracks your progress** with personal records, charts, streaks and badges
- **Adds competition** through leaderboards, friends, and challenge links you can share

## What I worked on

- The training notebook and in-browser pipeline for the ball detector
- The speed calculation, including handling for slow-motion video
- The app itself: recording, results, progress, leaderboards and profiles
- The Supabase backend: accounts, storage, database rules, and server-side records and badges
- 104 automated tests

I built this with help from Claude, Anthropic's AI assistant.

## Status

The app works from recording to result. **The speeds haven't been confirmed against a trusted measurement yet**, so treat them as estimates. The plan for checking them is in [`docs/accuracy-validation-protocol.md`](docs/accuracy-validation-protocol.md).

## Tech

React, TypeScript, Vite, Supabase and LiteRT.js.

Architecture, tech stack rationale, security model, and the ball-tracking AI approach are documented in [`docs/plan.md`](docs/plan.md).

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project URL + anon key
npm run dev
```

## Project layout

```
/src
  /app          # routes/screens: Record, Result, Progress, Leaderboards, Profile
  /capture      # getUserMedia/MediaRecorder wrappers, framing-guide overlay
  /inference    # YOLOv8n (LiteRT.js) ball detection, frame extraction, speed calc
  /api          # typed Supabase client calls
  /components   # shared UI (SpeedCard, PR celebration, leaderboard row, ...)
  /lib          # Supabase client, auth context, share-card generation
/supabase
  /migrations   # schema + RLS policies (reviewed like application code)
  /functions    # Edge Functions: submit-attempt, compute-leaderboard, flag-entry, generate-share-card
```

## Local Supabase development

Requires the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
supabase start              # local Postgres + Auth + Storage + Edge Functions
supabase db reset           # applies everything in supabase/migrations
supabase functions serve    # run Edge Functions locally
```

## Security notes

- Every table has RLS enabled with default-deny; see the policy comments in `supabase/migrations/0001_core_schema.sql`.
- `leaderboard_entries` and `badges`/`streaks` are written only by the service role inside Edge Functions — clients cannot self-report a rank.
- Attempt clips live in a private Storage bucket (`attempt-clips`); access is always via short-lived signed URLs, never a public path.
- The Supabase `service_role` key must only ever live in Edge Function secrets — never in `.env.local`, never in the client bundle.
