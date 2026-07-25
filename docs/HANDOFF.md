# QuickSpike — Session Handoff

_Last updated: 2026-07-24 (end of Day 3)_

QuickSpike is an AI-powered volleyball **speed-tracking web app** (PWA). Record or
upload a clip of a serve/spike → a YOLOv8n model tracks the ball → single-camera
depth-from-size math estimates the speed → result is saved, shareable, and charted
over time.

---

## Current status: everything builds, everything's shipped

- **Branch:** `master`, clean working tree, pushed to GitHub.
- **Deploy:** Vercel auto-deploys on push to `master` (SPA rewrite via `vercel.json`).
- **Latest commit:** `3d89be0 Add mph / km/h speed unit toggle`
- **Checks:** `npm run build`, `npm run lint`, `npm run test` all green (29 tests).

### What works end-to-end
- Auth (Supabase email/password, email confirmation ON).
- Record **or** upload a clip → in-browser YOLOv8n (LiteRT.js) ball detection.
- Single-camera **3D** speed estimate (depth-from-known-ball-size, pinhole model).
- Focal-length calibration step (localStorage `quickspike.focalLengthPx`).
- Result screen: Speed Card (shareable PNG + share text), confidence label.
- **Progress & History** screen: per-type bests, "vs. last session" delta,
  filterable trend chart (dependency-free SVG), history list.
- **mph ↔ km/h toggle** — display-only conversion, remembered in localStorage
  (`quickspike.speedUnit`), applied everywhere speed shows (cards, share image,
  bests, deltas, history, chart axis).

---

## The one real open question (start here next session)

**Does high-fps input produce believable speeds?**

The blocker we diagnosed: **iOS Safari's in-app camera (`getUserMedia`) is capped
at ~30fps** and cannot reach native 240fps. A spike's fast flight (~0.1–0.2s) is
caught in only 1–2 web-camera frames, so live in-app readings under-sample the peak.
This is a browser limitation, not a bug in our pipeline — the pipeline itself is now
**self-consistent** (dense playback sampling + robust 90th-percentile peak + median
depth smoothing; see commit `6bdfb27`).

**The make-or-break experiment (not yet run):**
1. Record a **full-power side-on spike** using the **native iPhone Camera app** in
   **Slo-Mo (240fps)**.
2. **Upload** that clip in QuickSpike (upload path assumes 30fps —
   `ASSUMED_UPLOAD_FRAME_RATE` in `Record.tsx`; **this likely needs to become
   selectable / detected** for a 240fps clip to read correctly).
3. Confirm whether the number is believable for a hard spike.

⚠️ **Known gap to fix for that test:** the upload path hardcodes 30fps. A 240fps
Slo-Mo clip analyzed as 30fps will report ~8× too slow. Before/while running the
test, add a way to tell the app the clip's real frame rate (a picker on upload, or
detect it from the file). This is probably the first concrete coding task.

Prior real-world data (why this matters): across 11 live in-app spikes the user got
41/10/10/86/29/18/20/err/61/99/err mph — the consistency pass (`6bdfb27`) tightened
the math, but the fps ceiling still caps live accuracy. A 240fps upload is the way
around it.

---

## Architecture cheat-sheet

- **Frontend:** React + Vite + TypeScript PWA (`vite-plugin-pwa`).
- **Backend:** Supabase — Postgres, Auth, Storage (private `attempt-clips` bucket,
  signed URLs), Edge Functions (Deno), Row Level Security (default-deny, verified).
- **Model:** YOLOv8n ball detector (Ultralytics), trained on Roboflow datasets,
  exported to **LiteRT `.tflite`** (NOT TF.js — Ultralytics dropped tfjs export in
  v8.4.83). Served at `/models/ball-detector.tflite`.
- **Browser inference:** `@ultralytics/yolo` + `@litertjs/core`. LiteRT.js is
  esbuild-pre-bundled to `public/vendor/litert-core.js` and wired via an **import
  map** in `index.html` (the `@ultralytics/yolo` dynamic `import()` can't be resolved
  by Vite otherwise — this was a hard-won fix, don't remove it).
- **iOS frame extraction:** `requestVideoFrameCallback` (rVFC) — play the clip and
  capture per presented frame using `metadata.mediaTime` as the true timestamp
  (WebKit's MediaRecorder duration/seeking is unreliable). Analysis plays at
  `playbackRate = 0.25` for dense sampling.

### Key files
| File | Purpose |
|---|---|
| `src/inference/speedCalc.ts` | Speed math: 2D/3D estimators, `peakSpeedMetersPerSecond` (90th pct), median depth smoothing, focal-length helpers. |
| `src/inference/ballDetector.ts` | Model load, `calibrateFocalLength`, `detectBallTrack` (rVFC), `estimateSpeedFromClip`. `MAX_FRAMES_TO_SCAN=240`, `MIN_DETECTION_CONFIDENCE=0.4`. |
| `src/app/Record.tsx` | Calibration + record/upload UI. `ASSUMED_UPLOAD_FRAME_RATE=30` (**see open question**), `CALIBRATION_DISTANCE_METERS=0.6`. Types: serve, spike. |
| `src/app/Result.tsx` | Result + Speed Card + share + unit toggle. |
| `src/app/Progress.tsx` | Progress & History screen. |
| `src/lib/progressStats.ts` | Pure stats helpers (no Supabase import → unit-testable). |
| `src/components/SpeedTrendChart.tsx` | Dependency-free SVG line chart. |
| `src/lib/units.ts` / `SpeedUnitContext.tsx` / `components/UnitToggle.tsx` | mph↔km/h. |
| `supabase/functions/submit-attempt/index.ts` | PR detection, outlier flag, 150mph cap, 3s anti-spam, CORS. Deployed. |

---

## Conventions & guardrails

- **Secrets:** never paste API keys (Roboflow, Supabase) into chat or commit them.
  Only the Supabase **anon/publishable** key ships to the browser; the
  **service_role** key lives only in Edge Function env vars.
- **Custom Edge Functions need explicit CORS** (OPTIONS handling + `corsHeaders`) —
  they don't get it for free.
- **Pure helpers stay free of Supabase imports** so they test without env vars.
- Speed is **stored and computed in mph**; km/h is display-only.
- Commit style: end messages with `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.

---

## Backlog (deferred, documented — not urgent)

- **Fix upload frame-rate assumption** (see open question — likely first task).
- Add a **Day 3 section** to the build-log artifact (`scratchpad/quickspike-day1.html`
  already has Day 1 + Day 2). Consider waiting for the hard-spike verdict.
- Self-host LiteRT wasm (currently jsDelivr CDN).
- Enable Supabase **leaked-password protection** (advisor WARN).
- Durable share links (current clip URL is a 10-min signed URL).
- Leaderboards (PRD).
- Validate against a **radar gun** (M0 milestone acceptance).

---

## Fast resume checklist
1. `git pull`, `npm install`, `npm run dev`.
2. `npm run build && npm run lint && npm run test` — expect all green.
3. Pick up the **240fps upload test** + upload frame-rate fix above.
