# M0 Accuracy Spike — Test Protocol

Goal (per PRD §15 and `docs/plan.md`): decide whether the web-first PWA capture pipeline can produce speed estimates close enough to a real radar gun to be worth building the full automated pipeline on. This gates the platform choice — if it fails badly here, the documented escape hatch is wrapping the same React app in Capacitor for native camera access, not a rewrite.

The harness (`src/app/M0Spike.tsx`, currently the app's default screen) intentionally skips the trained YOLOv8n ball detector — that requires a labeled dataset and training run that hasn't happened yet. Instead you mark the ball by hand on a few frames. This isolates exactly the question M0 needs answered: **is the frame-rate/pixel-displacement math accurate on real phone hardware**, independent of whether the automated detector is built yet.

## What you need

- A real radar gun (or another independently-trusted speed reference) and someone to swing/serve.
- A phone or laptop with a camera, on the same network as the dev server (or just localhost on the recording device itself).
- A few minutes of quiet space to swing safely near the camera.

## Running the harness

```bash
npm run dev
```

Open the printed URL. Camera access requires either `localhost` or HTTPS — if testing on a phone over LAN, use `vite --host` and accept that some mobile browsers may still block camera access over plain HTTP; Vite's dev server is fine on localhost without extra config.

## Protocol

1. **Position the camera** side-on to the swing path, close enough that the ball fills a reasonable portion of the frame (the PRD's own framing-guide requirement, §7.1, doesn't exist yet in this harness — eyeball it for now).
2. **Record a serve/hit** while someone reads the radar gun's number for that same swing. Write the radar number down immediately — don't rely on memory.
3. **Check the negotiated frame rate** the harness reports after recording (`Negotiated: Xfps`). This is the real number the browser granted the page, not a target — record it. If it's under 120fps, expect (and note) a "low confidence" result; that's the tradeoff being measured, not a bug.
4. **Calibrate**: switch to "Calibrate" mode, find a frame where the ball is clearly visible, and click both edges of the ball across its diameter. Leave the reference distance at 0.21m (regulation volleyball) unless you're using a different ball.
5. **Mark the ball**: switch to "Mark ball center" mode, step forward frame-by-frame (`next frame` button) through the swing, and click the ball's center on at least 3-4 consecutive frames while it's traveling in a straight line (post-contact, pre-any-bounce).
6. **Compute** and record: the resulting mph, confidence label, and implied sampling rate.
7. **Compare** against the radar gun reading from step 2. Compute `% difference = |estimate - radar| / radar`.

Repeat for at least 8-10 swings across a couple of different devices (at minimum one iOS Safari, one Android Chrome — frame rate negotiation differs meaningfully between them per `docs/plan.md`).

## Reading the results

The PRD (§11.1) cites published pitch-speed-tracking work landing "the majority of readings within roughly 10% of a radar-gun reading" as the honest bar to clear — not exact agreement. Use that as the pass/fail line:

| Outcome | Interpretation |
|---|---|
| Most readings within ~10% of radar, negotiated frame rate mostly ≥120fps | Web-first is viable. Proceed to building the trained YOLOv8n detector and the real Record screen. |
| Readings are close but negotiated frame rate is consistently low (<60fps) on common devices | The math works; the bottleneck is what browsers grant. Worth testing `vite --host` on a few more real devices before concluding — this is the single biggest swing factor for the whole platform decision. |
| Consistently >20-30% off even at high negotiated frame rates | The manual-marking imprecision or seek-accuracy limits may be the cause, not the underlying math — re-test with slower, more deliberate frame marking before concluding the approach itself is flawed. If it's still off, that's the signal to revisit the Capacitor escape hatch. |

## Recording results

There's no data persistence in this harness on purpose — it's a spike, not a feature. Keep a simple spreadsheet: device, browser, negotiated fps, radar mph, estimated mph, confidence, % difference. That table is the actual M0 deliverable — bring it back before any decision to proceed past M0.
