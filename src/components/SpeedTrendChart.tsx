import { useId } from 'react'
import type { SpeedPoint } from '../lib/progressStats'
import styles from './SpeedTrendChart.module.css'

// Single-series line chart of speed across attempts (chronological). No
// charting dependency — a hand-built SVG kept deliberately simple for the
// phone-first context: rather than a desktop hover-crosshair (there's no
// hover on touch), it directly labels the two points that matter — the
// latest reading and the personal best — and marks every PR along the way.

const COLORS = {
  line: '#5aa0ff',
  areaTop: 'rgba(46, 123, 255, 0.28)',
  areaBottom: 'rgba(46, 123, 255, 0)',
  pr: '#ff5a36',
  grid: 'rgba(122, 162, 255, 0.12)',
  ink: '#eef3ff',
  muted: '#64749a',
  surface: '#0b1120',
}

const WIDTH = 640
const HEIGHT = 240
const PAD = { top: 26, right: 18, bottom: 30, left: 42 }

interface Props {
  points: SpeedPoint[]
  /** Unit label for the emphasized latest reading, e.g. "mph" or "km/h". */
  unitLabel?: string
  formatDate?: (ms: number) => string
}

export function SpeedTrendChart({ points, unitLabel = 'mph', formatDate }: Props) {
  // Gradient ids must be unique per instance or a second chart on the same
  // page inherits the first one's fill.
  const gradientId = useId()

  if (points.length === 0) {
    return <p className={styles.empty}>No attempts in this range — record one to start your trend.</p>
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
  const x = (i: number) =>
    PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW)
  const y = (speed: number) => PAD.top + (1 - (speed - yLo) / (yHi - yLo || 1)) * plotH

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.speedMph).toFixed(1)}`)
    .join(' ')
  const areaPath =
    points.length > 1
      ? `${linePath} L ${x(points.length - 1).toFixed(1)} ${(HEIGHT - PAD.bottom).toFixed(1)} L ${x(0).toFixed(1)} ${(HEIGHT - PAD.bottom).toFixed(1)} Z`
      : ''

  const prIndex = speeds.indexOf(maxSpeed)
  const lastIndex = points.length - 1
  const gridValues = [yLo, (yLo + yHi) / 2, yHi].map((v) => Math.round(v))

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={styles.chart}
      role="img"
      aria-label={`Speed trend across ${points.length} attempts, best ${Math.round(maxSpeed)} ${unitLabel}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={COLORS.areaTop} />
          <stop offset="100%" stopColor={COLORS.areaBottom} />
        </linearGradient>
      </defs>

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

      {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} stroke="none" className={styles.area} />}

      {/* The line draws itself left to right via a dash-offset animation —
          the chart assembling is what signals "this is your history building
          up" rather than a static graphic appearing. */}
      <path
        d={linePath}
        fill="none"
        stroke={COLORS.line}
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        className={styles.line}
      />

      {/* Every personal record along the way, not only the overall best —
          PRD §7.2 wants PRs visually distinct in the history view. */}
      {points.map((point, index) =>
        point.isPr && index !== prIndex ? (
          <circle
            key={`pr-${index}`}
            cx={x(index)}
            cy={y(point.speedMph)}
            r={3.5}
            fill={COLORS.pr}
            opacity={0.65}
            className={styles.dot}
          />
        ) : null,
      )}

      {/* Overall best. */}
      <circle
        cx={x(prIndex)}
        cy={y(maxSpeed)}
        r={5}
        fill={COLORS.pr}
        stroke={COLORS.surface}
        strokeWidth={2}
        className={styles.dot}
      />
      {prIndex !== lastIndex && (
        <text
          x={x(prIndex)}
          y={y(maxSpeed) - 11}
          textAnchor="middle"
          fontSize={12}
          fontWeight={700}
          fill={COLORS.ink}
          className={styles.label}
        >
          {Math.round(maxSpeed)}
        </text>
      )}

      {/* Latest reading, emphasised. */}
      <circle
        cx={x(lastIndex)}
        cy={y(points[lastIndex].speedMph)}
        r={5}
        fill={COLORS.line}
        stroke={COLORS.surface}
        strokeWidth={2}
        className={styles.dot}
      />
      <text
        x={Math.min(x(lastIndex), WIDTH - PAD.right - 4)}
        y={y(points[lastIndex].speedMph) - 11}
        textAnchor="end"
        fontSize={12}
        fontWeight={700}
        fill={COLORS.ink}
        className={styles.label}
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
