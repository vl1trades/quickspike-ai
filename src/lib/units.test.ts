import { describe, expect, it } from 'vitest'
import { formatSpeed, toDisplaySpeed, unitLabel } from './units'

describe('toDisplaySpeed', () => {
  it('leaves mph unchanged', () => {
    expect(toDisplaySpeed(58, 'mph')).toBe(58)
  })

  it('converts mph to km/h', () => {
    expect(toDisplaySpeed(58, 'kmh')).toBeCloseTo(93.34, 2)
  })
})

describe('unitLabel', () => {
  it('labels each unit', () => {
    expect(unitLabel('mph')).toBe('mph')
    expect(unitLabel('kmh')).toBe('km/h')
  })
})

describe('formatSpeed', () => {
  it('rounds and labels', () => {
    expect(formatSpeed(58, 'mph')).toBe('58 mph')
    expect(formatSpeed(58, 'kmh')).toBe('93 km/h')
  })
})
