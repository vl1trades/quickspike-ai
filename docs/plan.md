# QuickSpike V1 (MVP) — Architecture & Build Plan

*(Named "SpikeIQ" during initial planning; renamed to QuickSpike — content below otherwise unchanged.)*

## Context

QuickSpike is a greenfield project (the working directory is empty — no code exists yet). The PRD calls for a "record → get a speed → beat your best → compare against others → share it" loop, built around AI-estimated hit/serve speed, PRs, leaderboards, and a share-first growth loop.

Three foundational decisions were made with the user before this plan:
- **Platform: Web-first PWA.** Single web codebase, camera access via browser APIs (`getUserMedia`/`MediaRecorder`), installable as a PWA. This trades away native 240fps capture (the PRD's own stated ideal, §11.1) for one codebase and the fastest path to shipping. The plan below treats this honestly: web capture is **permanently** in the PRD's "lower-confidence" band (§7.1 already requires this UI state to exist — we're just always showing it), not an edge case. If real-world accuracy testing (PRD M0 milestone) shows this is unacceptable, a native shell (Capacitor) is the documented escape hatch, not a rebuild.
- **Backend: Supabase.** Postgres + Auth + Storage + Edge Functions + Realtime, already connected via MCP in this environment.
- **Scope: V1 MVP only.** Recording, speed estimation, PRs, leaderboards, achievements, and the share loop (PRD §7). V2 (pose coaching) and V3+ get one short forward-compatibility note each, not designed now.

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend framework | React + Vite + TypeScript | Fast dev loop, no SSR needed for the core app; public profile pages (V2) can move to a thin Next.js/Astro layer later without touching the app shell |
| PWA / installability | `vite-plugin-pwa` (Workbox under the hood) | Manifest + service worker + offline shell generation, minimal config |
| Camera capture | `getUserMedia` with explicit `frameRate`/`facingMode` constraints, `MediaRecorder` for clip capture | Standard browser capture path; frame rate is best-effort and device-dependent — this drives the confidence-label logic |
| On-device speed inference | Custom-trained **YOLOv8n** ball detector (see dedicated section below), run in-browser via LiteRT.js (`@ultralytics/yolo` + `@litertjs/core`) | Keeps inference on-device per PRD §11.3/§11.4 (no biometric video leaves the phone for this step); this is the browser-runnable equivalent of the PRD's own YOLO-family recommendation (§11.1) |
| Frame extraction | `OffscreenCanvas` + `requestVideoFrameCallback` on the recorded `<video>` element | Needed because MediaRecorder gives you a blob, not a frame stream — must decode frame-by-frame for the known-diameter/pixel-displacement math in §11.1 |
| Backend / DB | Supabase (Postgres) | Already connected via MCP; RLS gives per-row auth for free, which this data model needs heavily (see Security) |
| Auth | Supabase Auth (email + Google + Apple OAuth) | Apple Sign-In matters even on web-only iOS PWAs for credibility with the youth-club persona |
| Video storage | Supabase Storage, private bucket, signed URLs | Clips back every leaderboard entry (§7.3 acceptance criteria) but must not be publicly world-readable by default |
| Server logic | Supabase Edge Functions (Deno) | PR-detection, leaderboard writes, outlier/integrity checks, share-card image generation — anything that must not trust the client |
| Push/re-engagement | Web Push (service worker) | Streak-at-risk and PR nudges (§7.4); note iOS Safari only supports this for PWAs added to homescreen, on iOS 16.4+ — document this limitation, don't silently degrade |
| Hosting | Vercel or Cloudflare Pages (frontend) + Supabase (backend) | Zero-ops for V1 scale |
| CI | GitHub Actions: typecheck, lint, unit tests, `gitleaks` secret scan, `npm audit`/Dependabot | Catches the cheap stuff before it reaches main |

## Ball-Tracking AI — Model Choice

The PRD (§11.1) specifies the approach — "lightweight real-time object detector (YOLO-family or similar) for per-frame ball localization" plus "optical-flow/Kalman-style smoothing" — this section picks the concrete model and runtime for that.

- **Detector: YOLOv8n (Ultralytics "nano"), fine-tuned to a single "ball" class.** Rejected alternatives:
  - *COCO-pretrained YOLO out of the box* — COCO's "sports ball" class is trained mostly on round balls in outdoor/field contexts (soccer, tennis); volleyball's texture, motion blur at speed, and indoor-gym lighting need fine-tuning data specific to volleyball, or detection quality (and therefore speed accuracy) will be unreliable. Plan: start from COCO-pretrained YOLOv8n weights, fine-tune on a volleyball-specific dataset (Roboflow Universe has existing open volleyball-detection datasets to bootstrap from; supplement with clips captured during the app's own beta if needed).
  - *MediaPipe Object Detector* (same family as the Pose Landmarker the PRD already picks for V2) — considered for consistency with §11.2, but its stock models don't include a volleyball class either, and Ultralytics' training/export tooling is the more mature path for a custom single-class detector. Not worth introducing two different model ecosystems for one custom class.
  - *Server-side detection* — rejected per the PRD's own on-device preference (§11.3/§11.4): faster feedback, works offline, avoids sending video off-device.
- **Why "nano" specifically:** it's the smallest YOLOv8 variant — the one realistically capable of running frame-by-frame in a browser tab on a mid-range phone without a native runtime. Larger variants (s/m/l) trade accuracy for speed we can't afford client-side; ball diameter (~21cm) and short recording distances (PRD §11.1 notes this is easier than baseball-scale tracking) mean nano-scale accuracy should be sufficient.
- **Export/runtime path (updated 2026-07-22 — see below):** train in PyTorch via Ultralytics → export to **LiteRT** (`.tflite`) → run in-browser via `@ultralytics/yolo` (auto-selects the LiteRT.js backend for `.tflite` files, WebGPU with CPU/wasm fallback) against canvas frames extracted the same way. Originally planned as a direct TensorFlow.js Graph Model export (`format=tfjs`) with plain `@tensorflow/tfjs`; Ultralytics deprecated that export path (as of v8.4.83) in favor of LiteRT mid-project, so the runtime library changed but the on-device, browser-only architecture didn't.
- **Cross-frame tracking (v1, simplified from the original plan):** rather than a Kalman filter, each analyzed frame's most-confident detection becomes a `BallSighting` directly, and `estimateSpeedFromTrack` (`src/inference/speedCalc.ts`) averages consecutive-pair speeds across the whole track — smoothing a single noisy detection without the added complexity of a constant-velocity filter. Calibration (converting pixel distance to real-world distance) comes from the detected bounding box's width against the known regulation ball diameter, rather than a separate manual calibration step. A true Kalman filter (to better bridge occlusion/motion-blur gaps) remains a reasonable future refinement, not required for v1.
- **Trained result:** mAP50 0.993, mAP50-95 0.889 on held-out validation (Roboflow "Volleyball Tracker" dataset, single "ball" class) — see `training/train_ball_detector.ipynb`.
- **Confidence labeling ties directly to detection quality:** frames where the detector's own confidence score is low, or where the Kalman filter has to bridge more than 1-2 missing frames, push the attempt into the PRD's "low confidence" UI state (§7.1) rather than silently returning a shaky number.
- **v2 training data broadened (2026-07-23):** v1 (mAP50 0.993 on its own validation split) failed to detect the ball on real off-angle test footage — one dataset, mostly one camera style, didn't generalize. v2 merges three public Roboflow ball-detection datasets (normalized to a single "ball" class) plus rotation/flip augmentation. Result: mAP50 0.962, mAP50-95 0.741 — a lower but more meaningful number, since the validation set is now intentionally harder (more angles/styles), not a worse model. See `training/train_ball_detector.ipynb`. **Caveat discovered later (see LiteRT loading fix below): detection had never actually run in the browser at this point, so v1's real-world "failure" was really a module-load error, not a detection-quality problem — the model was never the bottleneck we thought it was.**
- **LiteRT loading fix — detection actually ran in the browser for the first time (2026-07-23):** `@ultralytics/yolo` loads the `.tflite` backend via a deliberately bundler-hidden `import(/* @vite-ignore */ "@litertjs/core")`, so the bare specifier reached the browser unresolved and `YOLO.load()` threw before any inference could happen. This had silently blocked **all** in-browser detection from the moment automated detection was introduced — every "the AI can't find the ball" was this, not the model. Fix: pre-bundle `@litertjs/core` (with `@litertjs/wasm-utils` inlined) via esbuild into `public/vendor/litert-core.js`, and add an import map in `index.html` mapping the bare specifier to it — works identically in dev and prod, no bundler cooperation needed. The LiteRT **wasm** still loads from the library's default jsDelivr CDN; self-hosting it (for offline/CSP — the PWA principle in §11.3/§11.4) is a deliberate follow-up, deferred because it means committing ~38MB of wasm variants and picking the right one per browser. Regenerate the vendored bundle after any `@litertjs/core` upgrade — command is in the `index.html` comment.
- **Manual fallback removed (2026-07-23):** `Record.tsx` no longer falls back to tap-to-mark (`BallMarker.tsx`) when automated detection fails — a failed clip is a dead end with a "try another clip" reset, by deliberate choice, so the automated pipeline has to actually be reliable rather than being propped up by a manual crutch. `detectBallTrack` now returns diagnostics (frames scanned, sightings found, max confidence seen even below threshold) specifically so a failure is debuggable instead of a mystery. `BallMarker.tsx` still exists and is used by the M0 spike harness (`src/app/M0Spike.tsx`) for manual testing — only the real Record flow lost the fallback.

### 2D → 3D speed math (2026-07-23)

The 2D math above (`estimateSpeed`/`estimateSpeedFromTrack`) assumes the ball's distance from the camera stays constant, so it only measures motion across the frame. That's wrong for a volleyball spike specifically: unlike a badminton smash on a small court, a spike can travel largely toward or away from the camera, and the 2D math under-reports speed in that case regardless of detection quality. Two documented options existed to fix this (Day 1 discussion): court/net-line detection for a more stable *calibration reference* (still angle-limited), or two-camera stereo triangulation (accurate, but needs a second device). The user explicitly ruled out a second device — one phone, one app — so neither was the answer.

**What got built instead: depth-from-known-object-size, single camera.** The detector already gives a bounding box every frame; box width tells you how far away the ball is (bigger box = closer) *if* you know the camera's focal length in pixels. Browsers don't expose that, so it comes from a one-time calibration step: hold the ball at a known distance (arm's length, 0.6m) and tap once — `calibrateFocalLength` in `ballDetector.ts` backs out the focal length from the detected box width at that known distance. From there, every detected frame projects to a full 3D position (`projectTo3D` in `speedCalc.ts`, pinhole-camera model), and `estimateSpeedFromTrack3D` fits a joint least-squares linear trajectory across all sightings (not pairwise deltas — depth-from-size noise is amplified by the inverse size↔distance relationship, so a joint fit matters more here than in the 2D case) and reports the fitted velocity vector's magnitude as the speed. This is correct regardless of travel direction, including straight at the camera — the exact case the 2D math got wrong, and the case with an explicit regression test in `speedCalc.test.ts`.

Calibration is cached in `localStorage` (`quickspike.focalLengthPx`) so it's a one-time-per-setup tap, not a per-attempt one — a "Recalibrate" option is available if the phone or zoom level changes. **Uploaded files keep the original 2D approximation** — there's no live camera to calibrate against for an arbitrary uploaded clip, so `estimateSpeedFromClip` only uses 3D math when a `CameraCalibration` is passed in (live recording), falling back to the existing 2D reference-from-box-width behavior otherwise.

Known limitation carried forward honestly: depth-from-apparent-size is inherently noisier than direct 2D pixel tracking. The least-squares fit mitigates this but doesn't eliminate it — if real-world testing shows it's not accurate enough, the two escape hatches from Day 1 (court-line calibration reference, or reconsidering two-camera stereo) are still there, just not built.

### Accuracy tightening (2026-07-23)

First real in-browser readings (after the LiteRT loading fix let detection actually run) were plausibly-ordered but implausibly low — a soft test spike read 6 mph, a harder one 13 mph, both low-confidence on a 30fps webcam. Three error sources; two addressed in code:

- **Peak speed, not whole-track average (headline fix).** Both `estimateSpeedFromTrack` (2D) and `estimateSpeedFromTrack3D` now report the *peak* speed via a shared `peakSpeedMetersPerSecond` helper (slide a 3-point window across the metric trajectory, small least-squares fit per window, take the max) rather than one fit across the whole clip. A clip contains slow windup + fast flight + the ball dropping; averaging all of it under-reports the number users actually mean ("how hard I hit" = the ball's fastest moment, what a radar gun reports). Constant-velocity behaviour is unchanged (peak == average there, so all prior tests pass); an added accelerating-track test asserts peak surfaces the fast segment, not the diluted average.
- **Multi-frame median calibration.** `calibrateFocalLength` now samples ~8 frames over ~1s from the live preview and returns the median focal length plus a `framesDetected` count, instead of trusting one snapshot (a single noisy detection would miscalibrate the whole depth scale, and thus every speed, proportionally). The Record screen surfaces "ball detected in N of M frames" and nudges a recalibrate on a weak read.
- **Frame rate is the dominant factor and is NOT a code problem.** At 30fps a fast ball travels >1m between frames, so a webcam misses the fast flight entirely — no math recovers frames that weren't captured. The app now says this plainly (record on a phone at 120–240fps). Peak-speed + high-fps together are what produce a believable number; neither alone suffices. This is the PRD's M0 accuracy-validation milestone, still pending real phone/radar testing.

### Consistency pass (2026-07-23, after first real iPhone testing)

11 iPhone spikes read 10–99 mph — pipeline proven, but too inconsistent to trust, plus two "non-2xx" submit errors. Fixes:
- **iOS frame extraction rewritten to play-and-capture (`requestVideoFrameCallback`).** iOS "Chrome" is WebKit; its MediaRecorder-blob duration reporting and seeking are unreliable, which had made an iPhone recording scan only 1 frame. rVFC plays the clip and grabs each presented frame with an accurate `mediaTime`, no seeking/duration needed. Seek-based stepping kept as a desktop fallback.
- **Denser sampling via `video.playbackRate = 0.25`.** Real-time playback dropped most frames (inference can't keep up), so the ~0.1–0.2s fast flight was caught in 1–2 frames → missed peaks (the 10 mph reads). Slowed playback lets inference run on ~every frame; only wall-clock analysis time grows (~4×).
- **Robust peak (90th percentile of window speeds), not max.** Single-camera depth is jittery; the max window was often a lone noise spike (the 86/99 reads, and >150 server rejections). Percentile keeps the genuine fast phase, discards outliers; falls back to max for <5 windows.
- **Median-smooth box width before depth projection.** z ∝ 1/boxWidth, so width jitter is the biggest depth-noise source; a 3-point median filter drops lone spikes.
- **Real submit errors surfaced.** `submitAttempt` now reads the `FunctionsHttpError` status/body → clear messages ("implausibly high, record again" for the 150 mph cap; "wait a few seconds" for rate limit) instead of "non-2xx". Rate limit lowered 5s→3s.
- Removed the "Hit" attempt type (same action as spike).
- Still single-camera by design; if variance remains too high after this, the Day-1 escape hatches (court-line calibration / two-camera stereo) remain the honest next options.

## Project Structure

Kept intentionally flat — no monorepo tooling (Turborepo/pnpm workspaces) until there's a second app that actually needs to share code with the web app.

```
/quickspike
  /src
    /app                 # routes/screens: Record, Result, Progress, Leaderboards, Profile
    /capture             # getUserMedia/MediaRecorder wrappers, framing-guide overlay
    /inference           # LiteRT.js model loading, frame extraction, speed calc, confidence scoring
    /api                 # typed Supabase client calls (one module per table/domain)
    /components          # shared UI (SpeedCard, PR celebration, leaderboard row, etc.)
    /lib                 # auth context, share-card/challenge-link generation
  /supabase
    /migrations          # SQL migrations (schema + RLS policies live here, reviewed like code)
    /functions           # Edge Functions: submit-attempt, compute-leaderboard, flag-entry, generate-share-card
  /public                # manifest.json, icons, service worker entry
  vite.config.ts
```

## Data Model (Supabase/Postgres) — core tables

- `profiles` (1:1 with `auth.users`) — display name, school/club, city, age bracket, gender (for fairness-segmented leaderboards, §7.3), avatar.
- `attempts` — user_id, attempt_type (serve/spike/hit), estimated_speed, confidence_level, video_path (Storage ref), device/frame-rate metadata, created_at, is_pr (bool, server-computed).
- `leaderboard_entries` (materialized/derived, not user-writable) — scoped by attempt_type × gender × age_bracket × region — populated by an Edge Function from `attempts`, never written directly by clients.
- `friendships`, `clubs`/`schools` (roster grouping for club/school leaderboards and coach-seeding).
- `badges`, `streaks` — server-computed on attempt insert.
- `flags` — user-submitted reports against a leaderboard entry, reviewed by an admin role.

## Security Implementation

This is where a social, leaderboard-driven, video-capturing app has real teeth — designed in from the start, not bolted on:

1. **Row Level Security everywhere.** Every table gets explicit RLS policies (default deny). Users can `INSERT`/`SELECT` their own `attempts`; they can never write another user's row or write directly into `leaderboard_entries` (that table is Edge-Function/service-role-only). This is the primary defense against leaderboard spoofing.
2. **Never trust a client-submitted speed as ground truth for rank.** Inference runs on-device (privacy + speed), but the *value* a client sends is inherently spoofable (intercepted API call, modified frontend). Mitigation: every attempt must carry its source clip (already a PRD requirement, §7.1/§7.3); top-N/"Verified" entries trigger a server-side re-check — either an Edge Function re-running inference server-side on the uploaded clip, or at minimum an outlier-detection pass (z-score vs. the user's own history and the bracket's distribution) before an entry is promoted to a public leaderboard rank. Flag, don't silently reject, borderline cases for human review.
3. **Storage access control.** Clips live in a **private** Storage bucket. Access is via short-lived signed URLs generated per-request (through an Edge Function or Supabase's built-in signed URL API), never public bucket URLs. A user's own clips are always accessible to them; clips backing a *public* leaderboard entry get a scoped signed URL generated on-demand for viewers, not a permanently public path.
4. **Secrets boundary.** Only the Supabase anon key ships to the browser. The service_role key lives exclusively in Edge Function environment variables, never in client bundle or repo. CI includes `gitleaks` to catch accidental commits.
5. **Abuse/rate limiting.** Rate-limit attempt submission per user (Edge Function check against recent insert timestamps, or Supabase's built-in rate limiting on the function) to blunt leaderboard-spam and inference-cost abuse.
6. **Minors and video data.** The primary persona ("Maya," 16) means COPPA/age considerations apply even without pose/biometric data in V1. Age field at signup with under-13 handling (block or require verified parental consent per COPPA — don't silently collect), and a clear, working "delete my clips/account" path from day one, not deferred to V2's biometric-data review (PRD §11.4 flags this for V2, but plain video of minors already warrants it now).
7. **Transport/browser security.** HTTPS-only (required anyway for `getUserMedia`), strict `Content-Security-Policy`, `Permissions-Policy: camera=(self)`, no third-party script origins that don't need camera/storage access.
8. **Moderation pipeline.** The `flags` table + a minimal admin review view (even a hand-rolled internal page is fine for V1 scale) closes the loop the PRD requires in §7.3/§11.5 — a report button with no review process isn't real integrity tooling.

## Forward-compatibility notes (not designed now)

- **V2 pose coaching** will want its own guided-capture flow (PRD explicitly calls this out, §8.1) and MediaPipe Pose Landmarker running in-browser (`@mediapipe/tasks-vision` has a web build) — same on-device-first posture as the speed pipeline, so the Edge Function/RLS pattern above extends rather than changes.
- If web capture's real-world accuracy (validated per M0) proves insufficient, wrapping the same React codebase in **Capacitor** gives native camera API access (closer to the PRD's 240fps target) without a rewrite — this is the documented escape hatch, not a contingency to build now.

## Verification

- **M0 (per PRD §15):** before writing production code, spike the capture→frame-extraction→speed-calc pipeline against a small set of phones and a real radar gun/known-speed reference, to confirm web `getUserMedia` frame rates are usable at all. This gates whether Web-first PWA is viable for the accuracy bar the PRD sets in §11.1.
- Unit tests around the speed-calculation math (pixel displacement × known ball diameter ÷ frame timing) with fixture frame sequences of known ground-truth speed.
- RLS policies verified with Supabase's policy testing (attempt cross-user reads/writes in a test suite, confirm they're denied).
- Manual end-to-end pass in a real browser (not just localhost) on at least one iOS Safari and one Android Chrome device before calling V1 capture "done" — camera permission flows and frame rate behavior differ meaningfully between them.
