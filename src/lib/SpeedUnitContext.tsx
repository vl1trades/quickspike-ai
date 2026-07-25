import { createContext, useContext, useState, type ReactNode } from 'react'
import type { SpeedUnit } from './units'

const STORAGE_KEY = 'quickspike.speedUnit'

interface SpeedUnitContextValue {
  unit: SpeedUnit
  setUnit: (unit: SpeedUnit) => void
}

const SpeedUnitContext = createContext<SpeedUnitContextValue | null>(null)

// App-wide speed-unit preference (mph default), remembered in localStorage so
// the choice sticks across sessions. Speeds are always stored in mph; this
// only changes how they're shown.
export function SpeedUnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnitState] = useState<SpeedUnit>(() =>
    localStorage.getItem(STORAGE_KEY) === 'kmh' ? 'kmh' : 'mph',
  )

  const setUnit = (next: SpeedUnit) => {
    setUnitState(next)
    localStorage.setItem(STORAGE_KEY, next)
  }

  return <SpeedUnitContext.Provider value={{ unit, setUnit }}>{children}</SpeedUnitContext.Provider>
}

export function useSpeedUnit(): SpeedUnitContextValue {
  const ctx = useContext(SpeedUnitContext)
  if (!ctx) throw new Error('useSpeedUnit must be used within a SpeedUnitProvider')
  return ctx
}
