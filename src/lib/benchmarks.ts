// "Beat the Pro" comparison (PRD §10, growth mechanic #8): turn a raw speed
// into an ego-relevant, shareable stat — "you hit 71% of an elite outside
// hitter's average spike".
//
// HONESTY NOTE: these are approximate reference points drawn from commonly
// cited elite-play figures, not a measured dataset and not something this app
// has verified. They exist to give a number context, so the UI always frames
// them as "roughly" and never as a certified benchmark. Revising this table is
// the single place to fix that if better sourced numbers turn up.

import type { AttemptType } from './attemptTypes'
import type { Gender } from './profileTypes'

export interface ProBenchmark {
  /** mph — an elite player's typical (not record) speed for this shot. */
  speedMph: number
  /** How the UI names the comparison target. */
  label: string
}

// The fastest spike ever recorded is commonly reported at ~132 km/h (~82 mph);
// the numbers below are typical elite play, deliberately below that record so
// the comparison stays motivating rather than absurd.
const BENCHMARKS: Record<Gender, Record<AttemptType, ProBenchmark>> = {
  male: {
    spike: { speedMph: 68, label: "an elite men's outside hitter" },
    serve: { speedMph: 62, label: "an elite men's jump serve" },
    hit: { speedMph: 58, label: "an elite men's practice swing" },
  },
  female: {
    spike: { speedMph: 56, label: "an elite women's outside hitter" },
    serve: { speedMph: 50, label: "an elite women's jump serve" },
    hit: { speedMph: 47, label: "an elite women's practice swing" },
  },
  // Midpoint of the two rather than defaulting to the men's numbers, which
  // would quietly make every unspecified-gender user look worse than they are.
  unspecified: {
    spike: { speedMph: 62, label: 'an elite outside hitter' },
    serve: { speedMph: 56, label: 'an elite jump serve' },
    hit: { speedMph: 52, label: 'an elite practice swing' },
  },
}

export function proBenchmark(type: AttemptType, gender: Gender): ProBenchmark {
  return BENCHMARKS[gender][type]
}

export interface ProComparison {
  benchmark: ProBenchmark
  /** Whole-number percentage of the benchmark speed. Uncapped — beating a
   *  benchmark is the whole point, so >100 is a valid and celebrated result. */
  percent: number
  beatsPro: boolean
  /** Ready-to-render sentence, e.g. "71% of an elite outside hitter". */
  label: string
}

export function compareToPro(
  speedMph: number,
  type: AttemptType,
  gender: Gender,
): ProComparison {
  const benchmark = proBenchmark(type, gender)
  const percent = Math.round((speedMph / benchmark.speedMph) * 100)
  const beatsPro = speedMph >= benchmark.speedMph
  return {
    benchmark,
    percent,
    beatsPro,
    label: beatsPro
      ? `Faster than ${benchmark.label}`
      : `${percent}% of ${benchmark.label}`,
  }
}
