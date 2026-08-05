import { describe, expect, it } from 'vitest'
import { compareToPro, proBenchmark } from './benchmarks'

describe('proBenchmark', () => {
  it('uses a different reference per gender', () => {
    expect(proBenchmark('spike', 'male').speedMph).not.toBe(proBenchmark('spike', 'female').speedMph)
  })

  // Defaulting an unspecified-gender user to the men's numbers would quietly
  // make every one of them look worse than they are.
  it('places the unspecified reference between the two', () => {
    const male = proBenchmark('spike', 'male').speedMph
    const female = proBenchmark('spike', 'female').speedMph
    const unspecified = proBenchmark('spike', 'unspecified').speedMph
    expect(unspecified).toBeGreaterThan(female)
    expect(unspecified).toBeLessThan(male)
  })

  it('rates a spike reference above a serve reference', () => {
    expect(proBenchmark('spike', 'male').speedMph).toBeGreaterThan(
      proBenchmark('serve', 'male').speedMph,
    )
  })
})

describe('compareToPro', () => {
  it('expresses a sub-elite speed as a percentage', () => {
    const comparison = compareToPro(34, 'spike', 'male') // 34 of 68 mph
    expect(comparison.percent).toBe(50)
    expect(comparison.beatsPro).toBe(false)
    expect(comparison.label).toBe("50% of an elite men's outside hitter")
  })

  // Beating the reference is the payoff the mechanic exists for, so the
  // percentage is deliberately uncapped and the copy switches.
  it('celebrates beating the reference instead of capping at 100%', () => {
    const comparison = compareToPro(80, 'spike', 'female')
    expect(comparison.percent).toBeGreaterThan(100)
    expect(comparison.beatsPro).toBe(true)
    expect(comparison.label).toContain('Faster than')
  })

  it('counts an exact match as beating it', () => {
    expect(compareToPro(proBenchmark('serve', 'male').speedMph, 'serve', 'male').beatsPro).toBe(true)
  })
})
