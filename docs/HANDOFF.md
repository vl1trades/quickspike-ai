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
- **Latest commit:** `8b76ede Reject physically implausible peak-speed windows; surface the window spread`
- **Checks:** `npm run build`, `npm run lint`, `npm run test` all green (42 tests).

### What works end-to-end
- Auth (Supabase email/password, email confirmation ON).
- Record **or** upload a clip → in-browser YOLOv8n (LiteRT.js) ball detection.
- Single-camera **3D** speed estimate (depth-from-known-ball-size, pinhole model).
- Focal-length calibration step (localStorage `quickspike.focalLengthPx`).
- Uploaded clips: capture-fps picker (30/60/120/240) + **measured** (not assumed)
  timeline frame rate, correcting baked-in slow motion (see `inference/timeScale.ts`).
- Result screen: Speed Card (shareable PNG + share text), confidence label, and —
  only right after a fresh submit — a **debug diagnostics panel** (frames scanned,
  detections found, max confidence, clip timing, peak-window spread). No devtools
  cable needed; it's gone on any other way of reaching the screen.
- **Progress & History** screen: per-type bests, "vs. last session" delta,
  filterable trend chart (dependency-free SVG), history list.
- **mph ↔ km/h toggle** — display-only conversion, remembered in localStorage
  (`quickspike.speedUnit`), applied everywhere speed shows (cards, share image,
  bests, deltas, history, chart axis).

---

## The one real open question (start here next session)

**Are the speeds it reports actually accurate — not just internally consistent?**

Day 3 answered the fps half of this and opened a bigger accuracy question in its
place.

**FPS is resolved (for this device, at least):** the Day-2 assumption that iOS
Safari's live camera caps at ~30fps didn't hold up on a real iPhone 17 — measuring
actual presented frames (not trusting `getUserMedia`'s self-reported
`MediaTrackSettings.frameRate`, which was sometimes just missing) showed 60–100fps
live, comfortably clearing the 120fps high-confidence floor's neighborhood. Whether
older iPhones or budget Android devices do as well is still untested.

**Accuracy is not resolved.** Five full-strength swings on that same iPhone 17, live
in-app, came back **6, 25, 22, 204, and 21 km/h** — real-world benchmarks put a full
swing (even recreational) at 64km/h+, and the fastest spike ever recorded is 132km/h.
Frame counts (157–240), detection counts (92–196), and max model confidence
(0.86–0.92) were all solid on every attempt, ruling out "can't find the ball." The
cause is depth-math noise: single-camera depth comes from the ball's box width
(`z ∝ 1/boxWidth` in `speedCalc.ts`), which is most unreliable exactly when the ball
is fastest and blurriest. The existing 90th-percentile "robust peak" wasn't built to
survive a *cluster* of bad readings surviving together, only a lone one — that's how
a 204km/h (56.9 m/s) reading got through.

**Fixed this session:** a hard plausibility ceiling (`MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND
= 50` in `speedCalc.ts`) that drops any single window above it before the percentile
is even computed, plus a `peakWindowStats` field (total/rejected/min/median/max
window speed) surfaced on the Result screen's debug panel.

**Not yet known:** whether that fix is *sufficient*. It should structurally rule out
another 204km/h-style outlier. It does **not** explain the too-*low* readings
(6–25km/h) — that could be genuine sampling/timing (the true fast instant isn't being
captured at all) or the percentile pick discarding real peak windows along with noisy
ones. The debug panel's window-spread line (`min–max km/h, median`) is what
distinguishes these: a **tight low spread** means the true peak isn't being sampled; a
**wide spread with a low median** means good peaks exist but aren't being chosen.

**Next step:** re-run the same 5-swing batch (same device, same effort) and read the
new "Peak windows" line on each Result screen.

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
  `playbackRate = 0.25` for dense sampling. The same rVFC-based measurement
  (`measureTimelineFrameRate` in `capture/frameExtractor.ts`) is now also used to get
  a *real* frame rate reading — `MediaTrackSettings.frameRate` can't be trusted alone.
- **Slow-motion correction:** `inference/timeScale.ts` — a clip's *timeline* rate
  (how fast `mediaTime` advances) isn't necessarily its *capture* rate (240fps
  Slo-Mo often lands on a 30fps timeline). The timeline rate is measured; the capture
  rate is asked (upload picker) or assumed equal (live recording, which is never
  slow motion).

### Key files
| File | Purpose |
|---|---|
| `src/inference/speedCalc.ts` | Speed math: 2D/3D estimators, `peakSpeedMetersPerSecond` (90th pct + plausibility ceiling, returns `PeakWindowStats`), median depth smoothing, focal-length helpers. |
| `src/inference/timeScale.ts` | Slow-motion correction: measures a clip's timeline fps, computes the capture/timeline scale factor. |
| `src/inference/ballDetector.ts` | Model load, `calibrateFocalLength`, `detectBallTrack` (rVFC), `estimateSpeedFromClip`. `MAX_FRAMES_TO_SCAN=240`, `MIN_DETECTION_CONFIDENCE=0.4`. |
| `src/capture/frameExtractor.ts` | Clip loading, frame drawing/seeking, `measureTimelineFrameRate` (real fps via rVFC probing). |
| `src/app/Record.tsx` | Calibration + record/upload UI. Upload capture-fps picker (`UPLOAD_CAPTURE_FRAME_RATES`), `CALIBRATION_DISTANCE_METERS=0.6`. Types: serve, spike. Logs `[QuickSpike] detection diagnostics` to console on every attempt. |
| `src/app/Result.tsx` | Result + Speed Card + share + unit toggle + debug diagnostics panel (router-state only, fresh submits). |
| `src/app/M0Spike.tsx` | Manual-marking test harness (`/m0-spike`), now shows measured (not just self-reported) live fps. |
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
- Commit style: end messages with `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.
- **`MediaTrackSettings.frameRate` can't be trusted alone** — several mobile browsers
  omit it. Measure real frame rate from presented frames (rVFC) when it matters.

---

## Backlog (deferred, documented — not urgent)

- **Re-test the 5-swing batch against the plausibility-cap fix** (see open question —
  first task next session).
- **Decide the iOS live-vs-upload question for good** now that fps is no longer the
  known blocker on recent hardware — is the Slo-Mo upload fallback still worth
  keeping, and for which devices?
- Self-host LiteRT wasm (currently jsDelivr CDN).
- Enable Supabase **leaked-password protection** (advisor WARN).
- Durable share links (current clip URL is a 10-min signed URL).
- Leaderboards (PRD) — waiting on a trusted speed number.
- Validate against a **radar gun** (M0 milestone acceptance) — still pending.

---

## Fast resume checklist
1. `git pull`, `npm install`, `npm run dev`.
2. `npm run build && npm run lint && npm run test` — expect all green (42 tests).
3. Re-run the 5-swing test batch on the same device; read the Result screen's
   "Peak windows" debug line on each. That's the open question above.
