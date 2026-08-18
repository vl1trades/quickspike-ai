# QuickSpike — Session Handoff

_Last updated: 2026-08-04 (Day 5 — PRD V1 feature completion + dark-blue redesign)_

**This doc is the shared source of truth for both contributors (Vince + Norman).**
Whoever works last updates it. Read it before starting anything; it's more current
than `docs/plan.md` or `CLAUDE.md`.

QuickSpike is an AI-powered volleyball **speed-tracking web app** (PWA). Record or
upload a clip of a serve/spike → a YOLOv8n model tracks the ball → single-camera
depth-from-size math estimates the speed → result is saved, shareable, and charted
over time.

---

## 1. What changed since this doc last said something different

Ordered oldest → newest. If you read the previous version of this handoff, these
are the only things that have actually moved.

**Jul 26 — accuracy testing got a real protocol, and a second contributor joined.**
- `docs/accuracy-validation-protocol.md` (new) — three free ground-truth methods to
  replace the radar gun we don't have: free-fall drop test, pendulum test, two-phone
  Slo-Mo cross-check. This is the concrete answer to "how do we know if the speeds
  are right," which until now was just an open question with no method attached.
- `CLAUDE.md` (new, repo root) — the hard rules any code change must follow, read
  automatically by Claude Code at session start.
- `docs/cofounder-onboarding-checklist.md` (new) — Norman's four onboarding tracks
  (run the accuracy tests / read up / non-technical legwork / fix local dev env),
  plus a plain-English glossary of the tools and the stack.

**Jul 30 — Day 4 shipped for real.**
- The dark redesign + Beta leaderboard is **committed and pushed** (`9e9424a`), not
  just staged as the previous handoff said. `master` == `origin/master`, working
  tree clean. Vercel has auto-deployed the frontend.

**Aug 4 — Day 5: the rest of PRD V1, plus a second redesign.** Uncommitted as of
this handoff. Every V1 requirement in PRD §7 is now built; §8 (V2 pose coaching)
and §9 (V3) are deliberately untouched — they need a pose model and their own
capture flow, which is a separate project, not a gap in this pass.

- **Theme changed again**, at Vince's direction: from Day 4's warm/orange dark
  theme to **near-black with a blue cast** (`--page: #04060f`), electric blue as
  the primary accent, and warm orange/gold reserved exclusively for records and
  badges. Built against a reference screenshot of a sports app (Scorify), whose
  *structure* was adopted — sticky top bar, horizontally scrolling filter chips,
  section headers with "See all", rich stat cards, floating bottom nav.
- **`src/index.css` is now a real token layer**: surfaces, ink, accents, radii,
  shadows/glows, and four motion tokens (`--dur*`, `--ease*`) that every
  transition in the app derives from, plus shared `@keyframes` and a global
  `prefers-reduced-motion` cutout.
- **Two new screens**: `/home` (the hub — best, streak, next badge, recent feed,
  trophy preview, rank CTA) and `/profile` (trophy case, friends, stats,
  editable profile, sign out). `/record` is now the centre FAB of a 5-slot nav.
- **New public route `/challenge/:attemptId`** — the invite half of the growth
  loop, readable without an account via a new `get-challenge` Edge Function.
- **Backend**: `submit-attempt` now computes streaks and awards badges
  server-side; `compute-leaderboard` now writes the school/club/city scopes.
- 96 tests (was 42), all green. Six new pure modules under `src/lib/`.

**Still true, unchanged:** the speed-accuracy question in §3. Nothing in Day 4 or
Day 5 touched `speedCalc.ts`, `timeScale.ts`, or the detection pipeline — that was
deliberate, since it's the code under active investigation.

---

## 2. Current status

- **Branch:** `master`. Day 5's work is **uncommitted** in the working tree;
  everything through Day 4 (`9e9424a`) is pushed.
- **Frontend deploy:** Vercel auto-deploys on push to `master` (SPA rewrite via
  `vercel.json`). Day 4's UI is live; Day 5's is not, pending a commit.
- **Checks:** `npm run build`, `npm run lint`, `npm run test` all green —
  **96 tests, 9 files** (verified 2026-08-04). Lint emits 7 warnings, all the
  pre-existing `only-export-components` fast-refresh kind, zero errors.
- **Verified in a real browser**, not just compiled: all nine routes were
  rendered in headless Chromium against stubbed Supabase responses and visually
  checked. The detector also loads in that harness (LiteRT registers its WebGPU
  and XNNPACK backends), so the import-map fix is still intact.

### Two deploy gotchas to verify before trusting the live leaderboard

1. **Edge Functions do not deploy on `git push`.** Vercel only ships the frontend;
   `supabase/functions/*` needs an explicit `supabase functions deploy`. Days 4
   and 5 changed `submit-attempt` and `compute-leaderboard`, and Day 5 **added
   `get-challenge`** — **their deployed state is unverified.** Until they're
   deployed: the leaderboard reads against old backend behaviour, no badges or
   streaks are ever written, and every `/challenge/:id` link shows "Link expired".
2. **`LEADERBOARD_RECOMPUTE_SECRET` must be set on both functions**, to the same
   value (`supabase secrets set LEADERBOARD_RECOMPUTE_SECRET=...`). Without it,
   `submit-attempt` silently skips triggering a recompute (it only fires when the
   secret is present in its own env), and `compute-leaderboard` 401s anything that
   doesn't carry it — so the leaderboard stays empty/stale **with no visible error**.

Also worth knowing: **CI has never run.** `.github/workflows/ci.yml` triggers on
push to `main`, but this repo's branch is `master`. Lint/build/secret-scan are
therefore local-only right now (see Backlog).

### What works end-to-end

- Auth (Supabase email/password, email confirmation ON).
- Record **or** upload a clip → in-browser YOLOv8n (LiteRT.js) ball detection.
- Single-camera **3D** speed estimate (depth-from-known-ball-size, pinhole model).
- Focal-length calibration step (localStorage `quickspike.focalLengthPx`).
- Uploaded clips: capture-fps picker (30/60/120/240) + **measured** (not assumed)
  timeline frame rate, correcting baked-in slow motion (`inference/timeScale.ts`).
- Result screen: Speed Card (shareable PNG + share text), confidence label, and —
  only right after a fresh submit — a **debug diagnostics panel** (frames scanned,
  detections found, max confidence, clip timing, peak-window spread). No devtools
  cable needed; it's gone on any other route to the screen.
- **Progress & History** screen: per-type bests, "vs. last session" delta,
  filterable trend chart (dependency-free SVG), history list.
- **mph ↔ km/h toggle** — display-only conversion, remembered in localStorage
  (`quickspike.speedUnit`), applied everywhere speed shows.
- **Single committed-dark theme** via CSS Modules against the token layer in
  `src/index.css` — no OS light/dark toggle. `AppShell` gives persistent chrome:
  sticky top bar (wordmark, streak, unit toggle) and a floating 5-slot bottom nav
  with Record as the centre FAB. The nav hides on `/record` so it can't sit over
  the shutter.
- **Leaderboard, marked Beta.** All five PRD §7.3 scopes: Global, Friends,
  School, Club, City. Segmented by attempt type × gender × age bracket. Own row
  highlighted; every row links to its clip and (except your own) carries a report
  button. **Shipped deliberately unverified/Beta**, not blocked on the accuracy
  question: `submit-attempt` never sets `verification_status = 'verified'`, so
  entries read honestly as "Unverified".

### Day 5 additions (PRD V1 completion)

- **All three attempt types** (§7.1) — `hit` is back alongside serve and spike.
- **Low-confidence readings show a range**, not a point estimate wearing a
  warning label ("35–47 mph"), per §7.1. The share card does the same, so the
  image can't claim more precision than the screen it came from.
- **Clip review everywhere** (§7.1/§7.2/§7.3): Result, history cards and
  leaderboard rows all reach the source clip. Own clips go through a short-lived
  signed URL; another user's goes through `generate-share-card`.
- **PR celebration** (§7.2) — a particle burst on the Result reveal, fired only
  on a fresh submit, never when re-opening an old PR from history.
- **Date-range filter and any-session comparison** (§7.2): "vs. last session" is
  now "vs. *any* previous session" via a picker, which is what actually answers
  "am I better than I was a month ago?".
- **Badges, streaks, trophy case** (§7.4) — 26 badges across speed/streak/volume/
  record groups, computed server-side in `submit-attempt`. Locked badges are
  shown greyed rather than hidden, so the grid reads as goals.
- **Challenge links** (§7.5/§10 #3) — `/challenge/:attemptId`, public, backed by
  `get-challenge`, which returns a hand-picked allow-list of public-safe fields
  and never the clip path or user id.
- **Beat-the-Pro** (§10 #8) and **percentile** (§10 #1) on Result and the card.
- **Friends** — search, add, remove, feeding the Friends leaderboard scope.
- **Editable profile** — school/club/city are editable post-onboarding, since
  each one unlocks its leaderboard scope.

---

## 3. The one real open question

**Are the speeds it reports actually accurate — not just internally consistent?**

### First ground-truth data (Aug 7) — drop test, 5 runs

Vince ran Method 1 from `accuracy-validation-protocol.md`: side-on, curtain-rod
height to floor, so h ≈ 2.0–2.4m → ground truth **√(2gh) ≈ 23–25 km/h**.
Height was eyeballed, not taped — worth redoing properly, but the spread
conclusion below holds regardless of what the true value was.

| Run | Reported (range) | Midpoint | vs. ~23.6 km/h |
|---|---|---|---|
| 1 | 11–15 | 13.0 | −45% |
| 2 | 14–19 | 16.5 | −30% |
| 3 | 31–42 | **36.5** | **+55%** |
| 4 | 20–27 | 23.5 | ~0% |
| 5 | 13–17 | 15.0 | −36% |

All five came back as **ranges**, i.e. low confidence — the implied frame rate
was under `HIGH_CONFIDENCE_MIN_FRAME_RATE` (120) on every run. The ranges are
the ±15% band from `lib/confidence.ts`, which is how the midpoints above were
recovered.

**Three conclusions:**

1. **Calibration is not broken by a constant factor.** Mean of the five is
   20.9 km/h against ~23.6 truth (−11%), and run 4 landed dead on. A
   miscalibrated focal length would move every reading the same way. This kills
   the hypothesis that `calibrateFocalLength` is the bug.
2. **The defect is precision, not bias** — a 2.8× spread (13 → 36.5) on
   near-identical drops, CV ≈ 41%. *This conclusion is independent of the
   height estimate.*
3. **Run 3 is physically impossible.** 36.5 km/h off a free fall needs
   h = v²/2g = **5.2m**. `MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND = 50` (180 km/h)
   cannot see an error like this — it was sized for the 204 km/h absurdity.

**Why this points at the depth channel:** a 2.2m fall takes 0.67s ≈ 20 frames at
30fps, 40 at 60fps, of an unobstructed high-contrast ball. Sampling was *not*
the constraint, and it still scattered 2.8×. And filmed side-on, the ball's true
depth velocity is ≈ 0 — so every bit of depth motion the estimator computed was
noise, folded into ‖(vx, vy, vz)‖ where it can only inflate.

### Second drop test (Aug 7) — taped height, iPhone 17 Safari

Height measured properly: **76 in = 1.9304 m**, so ground truth is
**√(2gh) = 6.15 m/s = 22.2 km/h**, fall time 0.63s.

| Run | Shown | Midpoint | vs. truth | Implied fall height | % of drop |
|---|---|---|---|---|---|
| 1 | 7–10 | 8.5 | −62% | 0.28 m | 15% |
| 2 | 4–6 | 5.0 | −78% | 0.10 m | 5% |
| 3 | 23–32 | 27.4 | +24% | 2.96 m | 153% |
| 4 | 13–17 | 15.0 | −32% | 0.89 m | 46% |
| 5 | 19–25 | 22.0 | −0% | 1.91 m | 99% |

Mean 15.6 km/h (−30%), CV 53%, **spread 5.5×** — worse than the first run's
2.8×, and now biased low rather than roughly unbiased.

**The pattern worth chasing:** back-solving h = v²/2g on each reading gives a
plausible *partial* fall height every time — 0.10m, 0.28m, 0.89m, 1.91m. Each
under-read looks like the correct speed for a fall that stopped early, as
though tracking ended before the fast phase near the floor.

Stated carefully: this is **suggestive, not proof**. Any under-read trivially
maps to some fraction of the drop, so the pattern could equally be noise. That
is precisely why `trackExtent` was added rather than acting on the hypothesis.

**60fps is NOT the bottleneck here, despite the low-confidence labels.** At the
22.2 km/h peak the ball travels 10.3 cm between frames at 60fps — about half
its own diameter — across ~38 frames of fall. That is abundant sampling. The
`HIGH_CONFIDENCE_MIN_FRAME_RATE = 120` threshold is a fixed frame-rate test,
but what actually governs trackability is *displacement per frame relative to
ball size*: 60fps is plenty for a 22 km/h drop and genuinely insufficient for a
100 km/h spike. The threshold should probably become displacement-based.
**Consequence: do not go build a native/Capacitor app to chase frame rate yet
— the pipeline cannot yet measure a slow, well-sampled fall consistently, and
240fps will not fix that.**

**Instrumented for the next run (Aug 7):** `estimateSpeedFromClip` now computes
*both* estimators on the identical track and returns an `EstimatorComparison`;
`depthDiagnostics` reports depth spread and `depthVelocityShare` (|vz|/‖v‖).
`trackExtent` reports how much of the flight was actually seen. The submitted
value is unchanged. All of it renders in the Result debug panel.

Two numbers decide the next move:
- **`verticalMeters`** vs the tape measure. On a 1.93m drop a healthy track
  reports ~1.9m. If it reports 0.1m, the detector lost the ball after 10cm and
  no peak-picker change can recover the fast phase.
- **`depthVelocityShare`** on a side-on clip should be near 0. If it isn't, the
  depth channel is injecting the noise.

**FPS is resolved (on recent hardware).** The Day-2 assumption that iOS Safari's
live camera caps at ~30fps didn't hold on a real iPhone 17 — measuring actual
presented frames (rather than trusting `MediaTrackSettings.frameRate`, which was
sometimes just missing) showed 60–100fps live. Older iPhones and budget Android
are still untested.

**Accuracy is not resolved.** Five full-strength swings on that iPhone 17, live
in-app, returned **6, 25, 22, 204, and 21 km/h**. Real-world benchmarks put even a
recreational full swing at 64km/h+; the fastest spike ever recorded is 132km/h.
Frame counts (157–240), detection counts (92–196), and max confidence (0.86–0.92)
were all solid on every attempt, ruling out "can't find the ball." The cause is
depth-math noise: single-camera depth comes from the ball's box width
(`z ∝ 1/boxWidth` in `speedCalc.ts`), which is least reliable exactly when the ball
is fastest and blurriest. The 90th-percentile "robust peak" was built to survive a
*lone* bad reading, not a *cluster* of them — that's how 204km/h (56.9 m/s) got through.

**Already fixed (Day 3, commit `8b76ede`):** a hard plausibility ceiling
(`MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND = 50`) that drops any window above it
before the percentile is computed, plus a `peakWindowStats` field
(total/rejected/min/median/max window speed) surfaced in the Result debug panel.

**Not yet known:** whether that fix is *sufficient*. It should structurally rule
out another 204km/h outlier. It does **not** explain the too-*low* readings
(6–25km/h) — either the true fast instant isn't being sampled at all, or the
percentile pick is discarding real peak windows along with noisy ones. The debug
panel's window-spread line (`min–max km/h, median`) distinguishes them: a **tight
low spread** means the true peak isn't being sampled; a **wide spread with a low
median** means good peaks exist but aren't being chosen.

---

## 4. Next steps (who can do what)

**Vince — device work, in order:**
1. Re-run the same 5-swing batch (same device, same effort) and read the new
   "Peak windows" debug line on each Result screen. This is the cheapest signal on
   whether the plausibility cap was enough — do it before any new code.
2. Deploy the backend: `supabase functions deploy submit-attempt
   compute-leaderboard get-challenge`, and set `LEADERBOARD_RECOMPUTE_SECRET` on
   the first two (see §2). Then submit one attempt and confirm (a) a row appears
   on `/leaderboard`, (b) a badge appears on `/profile`, (c) the challenge link
   from the Result share sheet opens in a private window.
3. Review Day 5's diff and commit it — it's a large uncommitted change.

**Norman — can start now, no dev environment needed** (full detail in
`docs/cofounder-onboarding-checklist.md`):
4. Drop test (§Method 1) and pendulum test (§Method 2) from
   `docs/accuracy-validation-protocol.md`. These isolate calibration/frame-timing
   and the 21–25 km/h band respectively, using `v = √(2 × 9.8 × h)` as ground truth.
5. Radar-gun legwork (borrow one from a gym/club/coach) + shortlist of test players.

**Both together:**
6. Two-phone Slo-Mo cross-check (§Method 3) on a real full-power spike — the only
   test that validates the whole pipeline against a real swing.

**Log every run in a table** (method, setup/height, ground truth, QuickSpike's
reading, confidence, % difference). That table, not a gut feeling, is what decides
whether the plausibility cap solved the accuracy problem or just hid its worst symptom.

---

## 5. Architecture cheat-sheet

- **Frontend:** React + Vite + TypeScript PWA (`vite-plugin-pwa`).
- **Backend:** Supabase — Postgres, Auth, Storage (private `attempt-clips` bucket,
  signed URLs), Edge Functions (Deno), Row Level Security (default-deny, verified).
- **Model:** YOLOv8n ball detector (Ultralytics), trained on Roboflow datasets,
  exported to **LiteRT `.tflite`** (NOT TF.js — Ultralytics dropped tfjs export in
  v8.4.83). Served at `/models/ball-detector.tflite`.
- **Browser inference:** `@ultralytics/yolo` + `@litertjs/core`. LiteRT.js is
  esbuild-pre-bundled to `public/vendor/litert-core.js` and wired via an **import
  map** in `index.html` (the `@ultralytics/yolo` dynamic `import()` can't be resolved
  by Vite otherwise — hard-won fix, don't remove it).
- **iOS frame extraction:** `requestVideoFrameCallback` (rVFC) — play the clip and
  capture per presented frame using `metadata.mediaTime` as the true timestamp
  (WebKit's MediaRecorder duration/seeking is unreliable). Analysis plays at
  `playbackRate = 0.25` for dense sampling. The same rVFC measurement
  (`measureTimelineFrameRate`) also gives the *real* frame rate.
- **Slow-motion correction:** `inference/timeScale.ts` — a clip's *timeline* rate
  (how fast `mediaTime` advances) isn't necessarily its *capture* rate (240fps
  Slo-Mo often lands on a 30fps timeline). Timeline rate is measured; capture rate
  is asked (upload picker) or assumed equal (live recording, never slow motion).

### Key files

| File | Purpose |
|---|---|
| `src/inference/speedCalc.ts` | Speed math: 2D/3D estimators, `peakSpeedMetersPerSecond` (90th pct + plausibility ceiling, returns `PeakWindowStats`), median depth smoothing, focal-length helpers. |
| `src/inference/timeScale.ts` | Slow-motion correction: measures a clip's timeline fps, computes the capture/timeline scale factor. |
| `src/inference/ballDetector.ts` | Model load, `calibrateFocalLength`, `detectBallTrack` (rVFC), `estimateSpeedFromClip`. `MAX_FRAMES_TO_SCAN=240`, `MIN_DETECTION_CONFIDENCE=0.4`. |
| `src/capture/frameExtractor.ts` | Clip loading, frame drawing/seeking, `measureTimelineFrameRate` (real fps via rVFC probing). |
| `src/app/Record.tsx` | Calibration + record/upload UI. `UPLOAD_CAPTURE_FRAME_RATES`, `CALIBRATION_DISTANCE_METERS=0.6`. All three types. Logs `[QuickSpike] detection diagnostics`. |
| `src/app/Result.tsx` | The reveal: count-up, PR celebration, confidence range, Beat-the-Pro, percentile, share sheet, clip playback, debug panel (router-state only, fresh submits). |
| `src/app/Home.tsx` | Hub: best-by-type, streak, next badge, recent feed, trophy preview, rank CTA. |
| `src/app/Profile.tsx` | Trophy case, friends management, stats, editable profile, sign out. |
| `src/app/Challenge.tsx` | **Public** challenge landing page — no auth, reads via `get-challenge`. |
| `src/app/Progress.tsx` | Trend + date range + any-session comparison + per-session history. |
| `src/app/Leaderboard.tsx` / `src/api/leaderboard.ts` | All 5 scopes, report sheet, clip sheet. **Friends is derived at read time, not materialized** — see the comment in `listLeaderboard`. |
| `src/app/M0Spike.tsx` | Manual-marking test harness (`/m0-spike`), shows measured (not self-reported) live fps. |
| `src/components/AppShell.tsx` | Sticky top bar + floating 5-slot nav with Record FAB; hides the nav on `/record`. |
| `src/components/Primitives.tsx` | Shared atoms: Button, Card, ChipRow, Pill, Skeleton, SectionHeader, EmptyState, ProgressBar. |
| `src/lib/badges.ts` | Badge catalog + unlock rules. **Mirrors `submit-attempt`; that copy is authoritative.** |
| `src/lib/streaks.ts` | Streak math on local date keys, UTC-based so DST can't break a streak. |
| `src/lib/confidence.ts` | Low-confidence → range, per PRD §7.1. |
| `src/lib/benchmarks.ts` | Beat-the-Pro reference points. **Approximate, not measured** — see the header. |
| `src/lib/challenge.ts` | Challenge URL + share copy (pure; origin passed in). |
| `src/lib/progressStats.ts` | Pure stats: sessions, date ranges, percentile, series (no Supabase import → unit-testable). |
| `src/lib/attemptTypes.ts` / `profileTypes.ts` | Shared unions, pure, so the above can avoid the Supabase client. `api/*` re-exports them. |
| `src/lib/StatsContext.tsx` / `ProfileContext.tsx` | Load-once caches for the attempt history and the profile row. |
| `src/components/SpeedTrendChart.tsx` | Dependency-free SVG line chart with a draw-on animation and PR markers. |
| `src/index.css` | Design tokens: surfaces, ink, accents, radii, shadows, **motion** (`--dur*`, `--ease*`), shared keyframes, reduced-motion cutout. |
| `supabase/functions/submit-attempt/index.ts` | PR detection, outlier flag, 150mph cap, 3s anti-spam, CORS, `compute-leaderboard` trigger, **streak + badge computation**. |
| `supabase/functions/compute-leaderboard/index.ts` | Only writer of `leaderboard_entries`. Global + school/club/city. Requires `LEADERBOARD_RECOMPUTE_SECRET`. |
| `supabase/functions/get-challenge/index.ts` | Public read for a challenge link. **The response field allow-list is the security boundary** — never returns `video_path` or `user_id`. |

### Doc map

| Doc | What it's for |
|---|---|
| `docs/HANDOFF.md` | This file — current status + the open question. Read first, every session. |
| `docs/plan.md` | Architecture, tech stack rationale, security model. |
| `docs/accuracy-validation-protocol.md` | The three no-radar-gun ground-truth methods, with formulas. |
| `docs/cofounder-onboarding-checklist.md` | Norman's onboarding tracks + tool/stack glossary. |
| `docs/m0-test-protocol.md` | Original M0 accuracy-testing methodology. |
| `CLAUDE.md` | Hard rules for code changes; auto-read by Claude Code each session. |

---

## 6. Conventions & guardrails

- **Secrets:** never paste API keys (Roboflow, Supabase) into chat or commit them.
  Only the Supabase **anon/publishable** key ships to the browser; **service_role**
  and `LEADERBOARD_RECOMPUTE_SECRET` live only in Edge Function env vars — never in
  `.env.local`, never `VITE_`-prefixed.
- **Custom Edge Functions need explicit CORS** (OPTIONS handling + `corsHeaders`) —
  they don't get it for free. Exception: `compute-leaderboard` deliberately has
  none — server-to-server only, never called from a browser.
- **Pure helpers stay free of Supabase imports** so they test without env vars.
  That's why the shared unions live in `lib/attemptTypes.ts` and
  `lib/profileTypes.ts` and are re-exported by `api/*` — importing a type from
  `api/attempts` into a pure module drags the client (and env vars) in with it.
- Speed is **stored and computed in mph**; km/h is display-only (`src/lib/units.ts`).
  Don't introduce a second unit of truth.
- **Styling is CSS Modules (`Screen.module.css`), not inline `style={{}}` objects** —
  a deliberate Day-4 switch so hover/active/transition states are expressible.
  Commit to the single dark theme in `index.css`'s tokens; don't reintroduce a
  light-mode branch without a real reason.
- **Animate only `transform` and `opacity`**, and use the `--dur*`/`--ease*`
  tokens rather than hardcoded durations, so the whole app accelerates and
  settles identically. Anything animating width/height/top belongs on the layout
  path and will stutter on a mid-range phone.
- **Anything server-computed stays server-computed.** Badges, streaks, PR flags
  and ranks are all written by Edge Functions with the service role. A client
  that could award its own badge could award itself anything.
- **`src/lib/badges.ts` mirrors the thresholds in `submit-attempt`.** The server
  copy is authoritative; the client copy exists so the UI can show progress
  toward the next badge without a round trip. Change one, change both.
- **Never present an estimate as certified** (PRD §7.1 acceptance criterion).
  Low-confidence readings render as a *range*, not a point value with a warning
  label, and the share card follows the same rule.
- **`MediaTrackSettings.frameRate` can't be trusted alone** — several mobile browsers
  omit it. Measure real frame rate from presented frames (rVFC) when it matters.
- Before treating any change as done: `npm run build && npm run lint && npm run test`
  must all pass. CI won't catch it for you (see §2).
- Commit style: end messages with
  `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

---

## 7. Backlog (deferred, documented — not urgent)

**Correctness / infra**
- **Fix CI's branch trigger** — `.github/workflows/ci.yml` runs on `main`, the repo
  uses `master`, so lint/build/gitleaks have never actually run on a push.
- **Decide the iOS live-vs-upload question** now that fps isn't the known blocker on
  recent hardware — is the Slo-Mo upload fallback still worth keeping, and for which
  devices?
- Self-host LiteRT wasm (currently jsDelivr CDN).
- Enable Supabase **leaked-password protection** (advisor WARN).
- Durable share links (current clip URL is a 10-min signed URL).
- Validate against a **radar gun** (M0 milestone acceptance) — still pending; the
  three methods in `accuracy-validation-protocol.md` are the interim substitute.

**Still open after Day 5**
- **Real trust-gating** — bracket-distribution (peer) z-score check, server-side
  re-inference, and an actual `verification_status = 'verified'` promotion path
  are all undesigned. The UI renders a Verified badge when the column says so;
  nothing ever sets it, so everything reads "Unverified" today. This is the last
  substantive gap in PRD §7.3.
- **Admin moderation view** — `flags` is written by the report button and the
  flagged attempt drops out of ranking, but there's no screen for an admin to
  review and resolve a flag (`profiles.is_admin` exists, unused).
- **Streak-at-risk push notifications** (§7.4) — the at-risk *state* is computed
  and shown in the top bar, but Web Push was never wired up. Note iOS only
  supports it for home-screen PWAs on 16.4+.
- **Friends board scale** — derived client-side from the global board, which
  means fetching the whole bracket to show five friends. Fine at beta size;
  revisit if a bracket gets large.

**Not built, by design (out of V1 scope)**
- PRD §8 (V2 pose coaching) and §9 (V3 jump height, approach speed, coach
  dashboards). Both need a pose model and their own guided-capture flow — a
  separate project, not an oversight. `docs/plan.md` has the forward-compat note.
- Monetization (§13) — no paywall, no tiers, nothing gated.

---

## 8. Fast resume checklist

1. `git pull`, `npm install`, `npm run dev`.
2. `npm run build && npm run lint && npm run test` — expect all green (96 tests;
   lint prints 7 pre-existing fast-refresh warnings, 0 errors).
3. Re-run the 5-swing batch on the same device; read each Result screen's
   "Peak windows" debug line. That's §3, still the real next task.
4. If the backend hasn't been deployed yet: `supabase functions deploy
   submit-attempt compute-leaderboard get-challenge`, and `supabase secrets set
   LEADERBOARD_RECOMPUTE_SECRET=<value>` on the first two. Without this there
   are no badges, no streaks, and every challenge link is dead.
5. Update this doc before you stop — Norman reads it too.
