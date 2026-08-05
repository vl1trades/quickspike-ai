import { useEffect, useRef } from 'react'
import type { AttemptType } from '../lib/attemptTypes'
import { ATTEMPT_TYPE_LABEL } from '../lib/attemptTypes'
import { toDisplaySpeed, unitLabel, type SpeedUnit } from '../lib/units'
import { speedRangeMph } from '../lib/confidence'
import type { ConfidenceLevel } from '../lib/attemptTypes'

// The auto-generated share asset (PRD §7.5 / §10 mechanic #1). It carries the
// speed, PR status and percentile, plus the branded watermark that mechanic #4
// asks for on every shared asset.
//
// Drawn on a canvas rather than rendered as DOM and screenshotted: this has to
// produce a real PNG File for navigator.share, at a fixed size that looks
// right in a Story regardless of the device that generated it.

export interface SpeedCardData {
  speedMph: number
  attemptType: AttemptType
  isPr: boolean
  unit: SpeedUnit
  percentile?: number | null
  displayName?: string
  confidenceLevel?: ConfidenceLevel
}

// 4:5 — the tallest aspect ratio that isn't cropped by Instagram/TikTok feeds.
const CARD_WIDTH = 1080
const CARD_HEIGHT = 1350

const INK = '#eef3ff'
const INK_MUTED = '#7f8fb4'
const ACCENT = '#5aa0ff'
const HOT = '#ff5a36'

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
}

export function drawSpeedCard(canvas: HTMLCanvasElement, data: SpeedCardData) {
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const accent = data.isPr ? HOT : ACCENT
  const centerX = CARD_WIDTH / 2

  // Background: near-black with a blue cast, matching the app shell.
  const background = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT)
  background.addColorStop(0, '#0b1120')
  background.addColorStop(1, '#04060f')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  // Light source behind the number, tinted by whether this is a record.
  const glow = ctx.createRadialGradient(centerX, 560, 0, centerX, 560, 620)
  glow.addColorStop(0, data.isPr ? 'rgba(255, 90, 54, 0.30)' : 'rgba(46, 123, 255, 0.30)')
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  ctx.textAlign = 'center'

  // --- branded watermark (PRD §10 #4) ---
  ctx.font = '700 40px system-ui, sans-serif'
  ctx.fillStyle = INK
  ctx.fillText('Quick', centerX - 44, 130)
  ctx.fillStyle = ACCENT
  ctx.fillText('Spike', centerX + 66, 130)

  // --- attempt type ---
  ctx.fillStyle = INK_MUTED
  ctx.font = '600 34px system-ui, sans-serif'
  ctx.letterSpacing = '6px'
  ctx.fillText(ATTEMPT_TYPE_LABEL[data.attemptType].toUpperCase(), centerX, 300)
  ctx.letterSpacing = '0px'

  // --- the number ---
  // A low-confidence attempt shares as a range, exactly as the app shows it —
  // the share asset must not be more confident than the screen it came from
  // (PRD §7.1).
  const range =
    data.confidenceLevel === undefined
      ? null
      : speedRangeMph(data.speedMph, data.confidenceLevel)

  ctx.fillStyle = INK
  if (range) {
    const text = `${Math.round(toDisplaySpeed(range.lowMph, data.unit))}–${Math.round(
      toDisplaySpeed(range.highMph, data.unit),
    )}`
    ctx.font = '800 190px system-ui, sans-serif'
    ctx.fillText(text, centerX, 620)
  } else {
    ctx.font = '800 300px system-ui, sans-serif'
    ctx.fillText(Math.round(toDisplaySpeed(data.speedMph, data.unit)).toString(), centerX, 660)
  }

  ctx.fillStyle = INK_MUTED
  ctx.font = '600 52px system-ui, sans-serif'
  ctx.fillText(unitLabel(data.unit), centerX, 740)

  // --- PR badge ---
  let cursorY = 860
  if (data.isPr) {
    const label = 'NEW PERSONAL RECORD'
    ctx.font = '800 38px system-ui, sans-serif'
    const width = ctx.measureText(label).width + 80
    ctx.fillStyle = 'rgba(255, 90, 54, 0.16)'
    roundedRect(ctx, centerX - width / 2, cursorY - 52, width, 76, 38)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 90, 54, 0.55)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = HOT
    ctx.fillText(label, centerX, cursorY)
    cursorY += 110
  }

  // --- percentile ---
  if (data.percentile !== null && data.percentile !== undefined) {
    ctx.fillStyle = accent
    ctx.font = '650 40px system-ui, sans-serif'
    ctx.fillText(`Faster than ${data.percentile}% in my bracket`, centerX, cursorY)
    cursorY += 84
  }

  // --- who ---
  if (data.displayName) {
    ctx.fillStyle = INK
    ctx.font = '650 44px system-ui, sans-serif'
    ctx.fillText(data.displayName, centerX, cursorY)
  }

  // --- footer: the honesty line travels with the image ---
  ctx.fillStyle = INK_MUTED
  ctx.font = '500 30px system-ui, sans-serif'
  ctx.fillText('Training-grade estimate from video · not a radar measurement', centerX, CARD_HEIGHT - 70)
}

export function SpeedCard({ data }: { data: SpeedCardData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (canvasRef.current) drawSpeedCard(canvasRef.current, data)
  }, [data])

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        maxWidth: 300,
        display: 'block',
        margin: '0 auto',
        borderRadius: 16,
        border: '1px solid var(--border)',
      }}
    />
  )
}

export function exportSpeedCardBlob(data: SpeedCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  drawSpeedCard(canvas, data)
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'))
}
