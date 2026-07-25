import { describe, expect, it } from 'vitest'
import { estimateTimelineFrameRate, slowMotionTimeScale, snapToStandardFrameRate } from './timeScale'

describe('snapToStandardFrameRate', () => {
  it('snaps NTSC rates to their nominal neighbours', () => {
    expect(snapToStandardFrameRate(29.97)).toBe(30)
    expect(snapToStandardFrameRate(59.94)).toBe(60)
    expect(snapToStandardFrameRate(239.76)).toBe(240)
  })

  it('leaves a rate that matches nothing standard alone', () => {
    expect(snapToStandardFrameRate(180)).toBe(180)
  })
})

describe('estimateTimelineFrameRate', () => {
  it('reads the timeline rate off evenly spaced frames', () => {
    const timestamps = Array.from({ length: 10 }, (_, i) => i / 30)
    expect(estimateTimelineFrameRate(timestamps)).toBe(30)
  })

  it('recovers the true rate despite dropped frames', () => {
    // Frames the browser skipped under load leave double/triple gaps. Only
    // the minimum gap reflects the real interval — a mean or median here
    // would report ~1/3 of the true rate and quietly undo the correction
    // this whole module exists to make.
    const timestamps = [0, 1 / 240, 4 / 240, 9 / 240, 10 / 240, 16 / 240]
    expect(estimateTimelineFrameRate(timestamps)).toBe(240)
  })

  it('ignores duplicate callbacks for the same presented frame', () => {
    const timestamps = [0, 0, 1 / 60, 1 / 60, 2 / 60]
    expect(estimateTimelineFrameRate(timestamps)).toBe(60)
  })

  it('returns null without enough usable gaps', () => {
    expect(estimateTimelineFrameRate([])).toBeNull()
    expect(estimateTimelineFrameRate([0.5])).toBeNull()
    expect(estimateTimelineFrameRate([0.5, 0.5])).toBeNull()
  })
})

describe('slowMotionTimeScale', () => {
  it('is 8x for 240fps footage baked onto a 30fps timeline', () => {
    expect(slowMotionTimeScale(30, 240)).toBeCloseTo(1 / 8, 10)
  })

  it('is a no-op when the clip was exported at its true capture rate', () => {
    // The other way iOS can hand over a Slo-Mo clip: a genuine 240fps file,
    // where mediaTime is already real time and correcting would be wrong.
    expect(slowMotionTimeScale(240, 240)).toBe(1)
  })

  it('is a no-op for ordinary real-time footage', () => {
    expect(slowMotionTimeScale(30, 30)).toBe(1)
  })

  it('refuses to correct when inputs are missing or backwards', () => {
    expect(slowMotionTimeScale(null, 240)).toBe(1)
    expect(slowMotionTimeScale(30, null)).toBe(1)
    expect(slowMotionTimeScale(240, 30)).toBe(1) // capture slower than timeline
    expect(slowMotionTimeScale(0, 240)).toBe(1)
    expect(slowMotionTimeScale(NaN, 240)).toBe(1)
  })

  it('scales a track that read 8x low back to the true speed', () => {
    // End-to-end sanity on the thing that matters: a ball crossing 2m of
    // timeline-seconds at an apparent 5 m/s is really moving at 40 m/s
    // (~89mph) once the 240fps capture is accounted for.
    const timelineElapsed = 0.4
    const distanceMeters = 2
    const scale = slowMotionTimeScale(30, 240)
    expect(distanceMeters / (timelineElapsed * scale)).toBeCloseTo(40, 10)
  })
})
