# Norman's Onboarding Checklist

Four independent tracks — 1-3 need no dev environment at all and can start
immediately; 4 can happen in parallel whenever there's time for it.

---

## 1. Run the accuracy validation tests

Full detail/formulas in `docs/accuracy-validation-protocol.md` — this is the
condensed action list.

**Gather first:** a volleyball, a tape measure, ~1.2-1.5m of string or rope, a
sturdy anchor point (door frame, tree branch, hook), a phone with a decent
camera and a Slo-Mo mode, and the live QuickSpike app URL (ask Vince for it).

### 1a. Drop test (solo, ~10 min)
1. Open the live QuickSpike app, go to Record, run the calibration step.
2. Stand the phone so it can see the ball fall **from the side** (not looking
   straight down) — like filming someone from across the room.
3. Measure a drop height with the tape measure (ball's center at release to
   ball's center at the ground). Write the number down in meters.
4. Hold the ball at that height and **let go** — no throwing, pure drop.
5. Record the fall in QuickSpike. Note the speed it reports, the confidence
   label, and the debug diagnostics box on the Result screen.
6. Compute the true speed: `v = √(2 × 9.8 × height)` in m/s, then `× 3.6` for
   km/h. Compare to what the app said.
7. Repeat 3-5 times at the same height, then try 1-2 other heights.

### 1b. Pendulum test (solo, ~15 min)
1. Tie the ball to the string at your anchor point.
2. Let it hang still — that's the bottom of the swing, where it moves
   fastest.
3. Pull the ball back and up. Measure the **vertical** height difference
   between the pulled-back position and the resting position (tape measure
   straight down from the ball to the resting height) — that's `h`.
4. Position the phone **side-on** to the swing so the ball crosses the frame
   at the bottom of the arc.
5. Run calibration, then **let go** (don't push) and record with QuickSpike.
6. True speed: same formula, `v = √(2 × 9.8 × h)`.
7. Try a few different pull-back heights (roughly 0.3m, 0.6m, 1.0m) and
   repeat each 2-3 times.

### 1c. Two-phone cross-check (needs both of you, ~20 min)
This is the one for validating an actual full-power spike — do it together
with Vince.
1. Tape a known-length object (a yardstick, or a 1-meter strip of tape) on a
   wall/floor in the spike's flight path, visible to both phones.
2. Both phones filming side-on: Vince's phone runs QuickSpike as normal;
   Norman's phone runs its native Camera app in **Slo-Mo** mode.
3. Do a visible clap before the swing so both videos can be synced up
   afterward.
4. Vince spikes full power, both phones recording at the same time.
5. Check QuickSpike's reported number on Vince's phone.
6. On Norman's Slo-Mo footage: step frame-by-frame (Photos app supports this)
   to two frames near the fastest point, measure how far the ball moved using
   the known-length reference, divide by elapsed time (frames apart ÷ the
   phone's real Slo-Mo fps, e.g. 240).
7. Compare the two numbers.

**Log every test** (method, measured height/setup, true speed, QuickSpike's
reading, confidence, % difference) — that table is what actually answers the
open accuracy question, not a gut feeling.

---

## 2. Get up to speed on the project

Read in this order:
1. `README.md` — quick orientation, how to run it.
2. `docs/plan.md` — architecture, tech stack rationale, security model.
3. `docs/HANDOFF.md` — **most important** — current status and the exact open
   question being worked right now.
4. `docs/accuracy-validation-protocol.md` — the tests above, in full detail.
5. `CLAUDE.md` — the hard rules any code change needs to follow.

---

## 3. Non-technical legwork

- Ask around — friends, gym, volleyball club/coaches, or check local
  marketplace listings — for a radar gun to borrow. A basic baseball-speed
  radar works fine, it's the same measurement.
- Start a shortlist of 2-3 other players at different skill levels
  (recreational + more experienced) willing to test-spike into the app later.
  Not urgent — the readings aren't trusted yet — but worth lining up now so
  it's ready to go once accuracy is confirmed.

---

## 4. Fix the local dev environment

1. Fully restart VS Code (or the whole computer, if unsure) — the most common
   reason `npm` isn't found is the terminal still has an old PATH from before
   Node.js was installed.
2. Open a fresh terminal: `node -v` and `npm -v`. Both should print version
   numbers.
3. If not, install Node.js **LTS** from nodejs.org, confirming "Add to PATH"
   is checked, then restart the computer.
4. `cd` into the cloned `quickspike-ai` folder.
5. `npm install`
6. `cp .env.example .env.local` (copy manually in File Explorer if `cp` isn't
   recognized in that shell).
7. Message Vince for the Supabase project URL + anon key — paste into
   `.env.local`. Never share the `service_role` key this way; it doesn't
   belong in this file at all.
8. `npm run dev` — confirm it starts without errors, open the printed URL.
9. Once Node/npm work: `npm install -g @anthropic-ai/claude-code` to get
   Claude Code itself.
10. `git pull` before starting any Claude Code session, so `CLAUDE.md` and
    the docs are current.

---

## Glossary — tools you'll actually touch

**Node.js / npm** — Node.js runs JavaScript outside a browser (which is what
lets a dev server exist at all); npm is the package manager that comes with
it and installs the project's dependencies (`npm install`) and runs its
scripts (`npm run dev`, `npm test`). "npm not recognized" means Node.js isn't
properly installed/on the PATH — nothing to do with the project itself.

**Git** — version control. Tracks every change to the code as a history of
snapshots ("commits") so nothing is ever truly lost and changes can be
reviewed, undone, or merged. Runs entirely on your own computer.

**GitHub** — the *online* home for this project's Git history
(github.com/v7nce1/quickspike-ai). `git clone` downloaded a copy from there;
`git pull` fetches anything new; `git push` sends your commits up to it. Git
is the tool, GitHub is where this particular project's copy lives.

**VS Code** — the code editor. Where you actually read/write files, run the
terminal, and where Claude Code runs alongside you.

**Claude Code** — an AI assistant that runs inside a terminal (including
VS Code's) with access to the actual project files — it can read code, edit
it, run commands, and see the results, rather than just chatting about code
in the abstract. `CLAUDE.md` is a file it automatically reads at the start of
every session in this repo, so it already knows the project's rules without
being re-told.

**Supabase** — the backend: a hosted Postgres database, user login/auth, file
storage (for uploaded clips), and small server-side functions ("Edge
Functions") — the parts of the app that can't safely run in the browser
(anything touching the database directly, or secrets).

**Vercel** — where the live web app is actually hosted
(the URL you open on a phone to use QuickSpike). Auto-deploys a new version
every time someone pushes to `master` on GitHub.

## Glossary — what the app is built out of

Less urgent to know cold, but useful for reading the code:

- **React** — the framework the app's screens (Record, Result, Progress, …)
  are built with.
- **TypeScript** — JavaScript with type-checking added, so many mistakes get
  caught before the code even runs.
- **Vite** — the tool that runs the local dev server and builds the
  production version.
- **PWA (Progressive Web App)** — a website that behaves like an installable
  app (works offline-ish, can be added to a phone's home screen) — what
  QuickSpike is, instead of a native iOS/Android app.
- **YOLOv8n** — the AI model that finds the volleyball in each video frame
  (trained specifically for this project — see `training/`).
- **LiteRT** — the runtime that actually executes that AI model inside the
  browser (formerly called TensorFlow Lite).
