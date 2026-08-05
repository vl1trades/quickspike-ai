# QuickSpike

AI-powered volleyball speed-tracking PWA: React + Vite + TypeScript, Supabase
backend, in-browser YOLOv8n (LiteRT.js) ball detection, single-camera
depth-from-ball-size speed math.

## Read this first, every session

- **`docs/HANDOFF.md`** — current status and the one open question actively
  being worked. Updated at the end of every session; more current than
  anything below. Always check it before starting work.
- **`docs/plan.md`** — architecture, tech stack rationale, security model.
- **`docs/m0-test-protocol.md`** / **`docs/accuracy-validation-protocol.md`**
  — accuracy-testing methodology (no radar gun available; see the latter for
  free/cheap ground-truth alternatives).

## Setup

```bash
npm install
cp .env.example .env.local   # fill in Supabase project URL + anon key — ask Vince, not in git
npm run dev
```

Before treating any change as done: `npm run build && npm run lint && npm run test`
must all pass (96 tests as of the last session). Lint prints 7 pre-existing
`only-export-components` fast-refresh warnings — those are expected; errors are not.
CI does not run on push (its trigger is `main`, the branch is `master`), so these
local checks are the only gate.

## Hard rules

- **Never commit secrets.** Only the Supabase anon/publishable key belongs in
  the client. The `service_role` key lives only in Edge Function secrets —
  never in `.env.local`, never in the client bundle.
- **Custom Supabase Edge Functions need explicit CORS** (OPTIONS handling +
  `corsHeaders`) — they don't get it for free the way managed endpoints do.
- **Speed is stored and computed in mph**; km/h is display-only conversion
  (see `src/lib/units.ts`). Don't introduce a second unit of truth.
- **Pure helper modules** (`speedCalc.ts`, `timeScale.ts`, `progressStats.ts`,
  `badges.ts`, `streaks.ts`, `confidence.ts`, `benchmarks.ts`, `challenge.ts`)
  must stay free of Supabase imports so they're unit-testable without env vars.
  Shared type unions therefore live in `lib/attemptTypes.ts` and
  `lib/profileTypes.ts` and are re-exported by `api/*` — importing a type from
  `api/attempts` into a pure module pulls the client and its env vars in too.
- **Server-computed values stay server-computed.** PR flags, ranks, badges and
  streaks are written by Edge Functions using the service role. A client that
  could award its own badge could award itself anything. `src/lib/badges.ts`
  mirrors the thresholds in `submit-attempt` so the UI can show "next badge"
  progress without a round trip — the server copy is authoritative; change one,
  change both.
- **Never present a speed as a certified measurement** (PRD §7.1). A
  low-confidence reading renders as a *range* (`lib/confidence.ts`), not a point
  value with a warning label, and the share card obeys the same rule.
- **Styling is CSS Modules**, against the tokens in `src/index.css`. Animate only
  `transform`/`opacity`, and use the `--dur*`/`--ease*` motion tokens rather than
  hardcoded durations so the whole app moves consistently. There is one committed
  dark theme — don't add a light-mode branch without a real reason.
- **`MediaTrackSettings.frameRate` can't be trusted alone** — several mobile
  browsers omit it. Measure real frame rate from presented frames
  (`requestVideoFrameCallback`) when it matters — see
  `capture/frameExtractor.ts`'s `measureTimelineFrameRate`.
- Commit messages end with `Co-Authored-By: Claude <model> <noreply@anthropic.com>`.

## Where things stand

Every PRD V1 requirement (§7) is built: recording with confidence ranges, PRs and
progress, all five leaderboard scopes, badges/streaks/trophy case, and the
share/challenge growth loop. PRD §8 (V2 pose coaching) and §9 (V3) are
deliberately not started — they need a pose model and their own capture flow.

The pipeline runs end-to-end on real phones. The open question is unchanged and
is **not** a UI question: whether the speeds it reports are *accurate*, not just
internally consistent — see `docs/HANDOFF.md` for the full picture and the next
concrete step. Nothing in the last two sessions touched `speedCalc.ts`,
`timeScale.ts`, or the detection pipeline, on purpose.
