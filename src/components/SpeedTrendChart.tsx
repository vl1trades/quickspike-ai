import type { SpeedPoint } from '../lib/progressStats'

// Single-series line chart of speed across attempts (chronological). No
// charting dependency — a hand-built SVG kept deliberately simple for the
// phone-first context: rather than a desktop hover-crosshair (there's no
// hover on touch), it directly labels the two points that matter — the
// latest reading and the personal best.
const COLORS = {
  line: '#3987e5',
  area: 'rgba(57, 135, 229, 0.14)',
  pr: '#d95926',
  grid: '#2c2c2a',
  ink: '#ffffff',
  muted: '#898781',
  surface: '#1a1a19',
}

const WIDTH = 640
const HEIGHT = 240
const PAD = { top: 24, right: 16, bottom: 28, left: 40 }

interface Props {
  points: SpeedPoint[]
  /** Unit label for the emphasized latest reading, e.g. "mph" or "km/h". */
  unitLabel?: string
  formatDate?: (ms: number) => string
}

export function SpeedTrendChart({ points, unitLabel = 'mph', formatDate }: Props) {
  if (points.length === 0) {
    return <p style={{ color: COLORS.muted }}>No attempts yet — record one to start your trend.</p>
  }

  const speeds = points.map((p) => p.speedMph)
  const maxSpeed = Math.max(...speeds)
  const minSpeed = Math.min(...speeds)
  // Pad the y-range a little so the line isn't glued to the frame; never let
  // the band collapse when every reading is identical.
  const yHi = maxSpeed + Math.max(2, (maxSpeed - minSpeed) * 0.15)
  const yLo = Math.max(0, minSpeed - Math.max(2, (maxSpeed - minSpeed) * 0.15))

  const plotW = WIDTH - PAD.left - PAD.right
  const plotH = HEIGHT - PAD.top - PAD.bottom

  // Even horizontal spacing by attempt order (reads cleaner than time-scaled
  // spacing when attempts are bunched); the x-axis ends are date-labelled so
  // the "over time" meaning is kept.
  const x = (i: number) => PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW)
  const y = (speed: number) => PAD.top + (1 - (speed - yLo) / (yHi - yLo || 1)) * plotH

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.speedMph).toFixed(1)}`).join(' ')
  const areaPath =
    points.length > 1
      ? `${linePath} L ${x(points.length - 1).toFixed(1)} ${(HEIGHT - PAD.bottom).toFixed(1)} L ${x(0).toFixed(1)} ${(HEIGHT - PAD.bottom).toFixed(1)} Z`
      : ''

  const prIndex = speeds.indexOf(maxSpeed)
  const lastIndex = points.length - 1

  // A few recessive gridlines with y-axis speed labels.
  const gridValues = [yLo, (yLo + yHi) / 2, yHi].map((v) => Math.round(v))

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      role="img"
      aria-label={`Speed trend across ${points.length} attempts, best ${Math.round(maxSpeed)} mph`}
    >
      {gridValues.map((v) => {
        const gy = y(v)
        return (
          <g key={v}>
            <line x1={PAD.left} y1={gy} x2={WIDTH - PAD.right} y2={gy} stroke={COLORS.grid} strokeWidth={1} />
            <text x={PAD.left - 8} y={gy + 4} textAnchor="end" fontSize={12} fill={COLORS.muted}>
              {v}
            </text>
          </g>
        )
      })}

      {areaPath && <path d={areaPath} fill={COLORS.area} stroke="none" />}
      <path d={linePath} fill="none" stroke={COLORS.line} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />

      {/* Personal best marker (amber, matches the PR colour used elsewhere). */}
      <circle cx={x(prIndex)} cy={y(maxSpeed)} r={5} fill={COLORS.pr} stroke={COLORS.surface} strokeWidth={2} />
      {prIndex !== lastIndex && (
        <text x={x(prIndex)} y={y(maxSpeed) - 10} textAnchor="middle" fontSize={12} fontWeight={700} fill={COLORS.ink}>
          {Math.round(maxSpeed)}
        </text>
      )}

      {/* Latest reading, emphasised. */}
      <circle cx={x(lastIndex)} cy={y(points[lastIndex].speedMph)} r={5} fill={COLORS.line} stroke={COLORS.surface} strokeWidth={2} />
      <text
        x={Math.min(x(lastIndex), WIDTH - PAD.right - 4)}
        y={y(points[lastIndex].speedMph) - 10}
        textAnchor="end"
        fontSize={12}
        fontWeight={700}
        fill={COLORS.ink}
      >
        {Math.round(points[lastIndex].speedMph)} {unitLabel}
      </text>

      {/* Date range on the x-axis ends. */}
      {formatDate && (
        <>
          <text x={PAD.left} y={HEIGHT - 8} textAnchor="start" fontSize={12} fill={COLORS.muted}>
            {formatDate(points[0].timestampMs)}
          </text>
          {points.length > 1 && (
            <text x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end" fontSize={12} fill={COLORS.muted}>
              {formatDate(points[lastIndex].timestampMs)}
            </text>
          )}
        </>
      )}
    </svg>
  )
}
