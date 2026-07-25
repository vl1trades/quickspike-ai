// Speed unit handling. All speeds are stored and computed in mph (the DB
// column, the model math, the PRD's examples), so this only affects display.

export type SpeedUnit = 'mph' | 'kmh'

const MPH_TO_KMH = 1.609344

export function toDisplaySpeed(mph: number, unit: SpeedUnit): number {
  return unit === 'kmh' ? mph * MPH_TO_KMH : mph
}

export function unitLabel(unit: SpeedUnit): string {
  return unit === 'kmh' ? 'km/h' : 'mph'
}

// Whole-number speed with its unit, e.g. "58 mph" or "93 km/h".
export function formatSpeed(mph: number, unit: SpeedUnit): string {
  return `${Math.round(toDisplaySpeed(mph, unit))} ${unitLabel(unit)}`
}
