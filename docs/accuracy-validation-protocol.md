# QuickSpike — No-Radar-Gun Accuracy Validation Protocol

Three free/cheap ways to get real ground truth for QuickSpike's speed readings
without a $300 radar gun, in increasing order of realism (and effort). Do them in
order — each one isolates a different part of the pipeline, so an early failure
tells you where to look before you invest in the harder tests.

Context: docs/HANDOFF.md's open question — 5 real swings on iPhone 17 came back
6/25/22/204/21 km/h. The 204 outlier should now be structurally ruled out (see
`speedCalc.ts`'s plausibility ceiling, commit `8b76ede`), but whether the
21-25 km/h band is *real* or a sampling gap is still unverified.

---

## Method 1: Free-fall drop test

**Isolates:** the pixel-to-meters calibration and frame-timing math, independent
of a real swing's chaos (arm motion, motion blur, unpredictable path).

**Materials:** volleyball, tape measure, somewhere to drop from a measured height
(stairwell, balcony, ladder, or just stand on a chair).

**Steps:**
1. Set up QuickSpike's Record screen as normal and run the arm's-length
   calibration step.
2. Position the phone **side-on** to the drop path (like filming someone from
   across the room, not looking straight down) — this keeps the ball at roughly
   constant distance from the camera during the fall, which isolates the 2D
   pixel/timing math from the depth-from-box-width math (that's Method 1b below).
3. Measure the exact drop height with a tape measure: from the ball's center at
   release to the ball's center at impact. Call this `h` (meters).
4. Hold the ball at that height, **let go** (don't throw it down — pure
   free-fall only), and record the fall with QuickSpike.
5. Note the app's reported speed, confidence, and the debug diagnostics panel
   (frames scanned, detections found, peak window spread).
6. Compute ground truth: `v = √(2 × 9.8 × h)` in m/s. Convert to your display
   unit: `× 3.6` for km/h, `× 2.237` for mph.
7. Compare: `% difference = |app_reading − ground_truth| / ground_truth × 100`.
8. Repeat 3-5 times at the same height to check *consistency*, then try 2-3
   different heights (e.g. 1m, 2m, 3m) to see if error stays proportional or
   grows with speed.

**Method 1b (optional, tests depth specifically):** repeat the same drop but
with the camera positioned so the ball falls *toward* the lens (e.g. filming
from below looking up, or from the ground while dropping from a balcony above
the camera). This specifically stress-tests the box-width-based depth math
(`z ∝ 1/boxWidth` in `speedCalc.ts`) that's the suspected source of the noise
from last session.

---

## Method 2: Pendulum test

**Isolates:** lateral (spike-like) motion tracking at a controlled, repeatable,
moderate speed — directly targets the 21-25 km/h band in question.

**Materials:** volleyball, ~1-1.5m of string/rope, a sturdy anchor point (door
frame, tree branch, hook), tape measure.

**The physics (no protractor needed):** a pendulum is just constrained
free-fall — energy conservation means the speed at the bottom of the swing
depends only on how much *height* the ball drops during the swing, not the
angle or string length directly:

```
v = √(2 × 9.8 × h)
```

where `h` is the vertical height difference between the release point and the
lowest point of the arc — the same formula as the drop test, just measured
along a swing instead of a straight fall. (If you'd rather work from a release
angle `θ` and string length `L` instead of measuring height directly:
`h = L × (1 − cos θ)`, giving the equivalent `v = √(2 × 9.8 × L × (1 − cos θ))`.)

References on the method: [IOPSpark — Investigating energy transfers in a pendulum](https://spark.iop.org/investigating-energy-transfers-pendulum) (the exact
release-and-measure-height procedure this test is based on), [PhET Pendulum Lab](https://phet.colorado.edu/en/simulations/pendulum-lab) (interactive simulator if
you want to sanity-check the formula before doing it physically).

**Steps:**
1. Tie the ball securely to the string at your anchor point, length `L`.
2. Let it hang at rest — this is the lowest point of the swing, where max
   speed occurs. Note its height off the ground.
3. Pull the ball back and up to a release point. Measure the **vertical**
   height difference between the release point and the resting point with a
   tape measure — this is `h`. (Easier than measuring an angle.)
4. Position QuickSpike's camera **side-on** to the swing plane, so the ball
   crosses the frame laterally at the bottom of the arc — similar geometry to
   a spike crossing the frame.
5. Run calibration as normal.
6. **Let go** (don't push) and record the swing with QuickSpike.
7. Compute ground truth: `v = √(2 × 9.8 × h)`, convert to km/h or mph.
8. Compare against the app's reading, confidence, and peak-window spread.
9. Repeat at a few different pull-back heights (e.g. `h` = 0.3m, 0.6m, 1.0m —
   these give roughly 7.7, 10.9, and 14.0 km/h respectively) to cover a range,
   and repeat each 2-3 times for consistency.

Note the achievable speed range: with a ~1.2m string you can safely reach
roughly 10-16 km/h this way — perfect for checking the suspiciously-low band,
not for validating a full spike (see Method 3 for that).

---

## Method 3: Two-phone cross-check (for a real full-power spike, side-by-side)

**Isolates:** nothing — this validates the whole pipeline against a real swing,
using a second phone's hardware-trusted native camera as ground truth instead
of controlled physics. This is what answers "test a full spike against
something accurate and compare side by side."

**Materials:** the QuickSpike phone (device under test), a second phone with a
working Slo-Mo camera mode (even borrowed for 10 minutes works), a tape
measure or something of known length to place in frame as a distance
reference (e.g. a yardstick, or a 1-meter strip of tape on a wall/floor in the
swing's path), volleyball, something to keep the second phone steady (tripod,
propped against something, or a helper holding it still).

**Steps:**
1. Set up both phones **side-on** to the swing, similar framing, both able to
   see the full flight path **and** your known-length reference object in the
   same plane as the ball's motion.
2. Set the second phone to its native Camera app, **Slo-Mo** mode (240fps if
   available — check what it actually says in Settings, don't assume).
3. Do a synchronized start cue — a visible clap works well — so both
   recordings have a matching frame to sync from later.
4. Do the full-power spike, **both phones recording at the same time**.
5. On QuickSpike: let it process as normal, record the reported speed,
   confidence, and debug diagnostics.
6. On the second phone's Slo-Mo footage: step through frame-by-frame around
   the moment of contact / fastest flight. (iPhone Photos app supports
   frame-by-frame scrubbing on Slo-Mo clips; QuickTime Player on a Mac has
   arrow-key frame stepping.)
7. Pick two frames, close together in time, where the ball is clearly visible
   near its fastest point.
8. Measure the real-world distance the ball moved between those two frames,
   using your known-length reference object as the scale.
9. Compute elapsed time: count how many frames apart the two are, divide by
   the phone's actual Slo-Mo frame rate (its hardware-verified rate — no
   ambiguity like the browser has). E.g. 6 frames apart at 240fps = 0.025s.
10. `speed = distance / time`, convert to your comparison unit.
11. Compare against QuickSpike's reading for that same swing.
12. Repeat for a few swings to see whether the app is consistently high, low,
    or just scattered relative to this reference.

This is essentially the same manual-marking technique the app's own
`/m0-spike` test harness uses (`src/app/M0Spike.tsx`), just applied to the
second phone's trustworthy native footage instead of QuickSpike's own
(browser-limited) camera — as direct and honest a comparison as you can get
without a radar gun.

---

## Recording results

Same spirit as `docs/m0-test-protocol.md`: keep a simple table per test —
method, target/measured height or setup, ground-truth speed, QuickSpike's
reported speed, confidence, % difference. That table (not just a gut feeling)
is what decides whether the plausibility-cap fix from Day 3 actually solved
the accuracy problem, or just hid the worst symptom of it.
