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
must all pass (42 tests as of the last session).

## Hard rules

- **Never commit secrets.** Only the Supabase anon/publishable key belongs in
  the client. The `service_role` key lives only in Edge Function secrets —
  never in `.env.local`, never in the client bundle.
- **Custom Supabase Edge Functions need explicit CORS** (OPTIONS handling +
  `corsHeaders`) — they don't get it for free the way managed endpoints do.
- **Speed is stored and computed in mph**; km/h is display-only conversion
  (see `src/lib/units.ts`). Don't introduce a second unit of truth.
- **Pure helper modules** (`speedCalc.ts`, `timeScale.ts`, `progressStats.ts`,
  etc.) must stay free of Supabase imports so they're unit-testable without
  env vars.
- **`MediaTrackSettings.frameRate` can't be trusted alone** — several mobile
  browsers omit it. Measure real frame rate from presented frames
  (`requestVideoFrameCallback`) when it matters — see
  `capture/frameExtractor.ts`'s `measureTimelineFrameRate`.
- Commit messages end with `Co-Authored-By: Claude <model> <noreply@anthropic.com>`.

## Where things stand

The pipeline runs end-to-end on real phones. The open question is whether the
speeds it reports are *accurate*, not just internally consistent — see
`docs/HANDOFF.md` for the full picture and the next concrete step.
