# QuickSpike: AI Volleyball speed tracker

AI-powered volleyball speed tracking, PRs, and leaderboards — a web-first PWA (React + Vite + TypeScript) backed by Supabase.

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
