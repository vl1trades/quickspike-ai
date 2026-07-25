import { useEffect, useRef } from 'react'
import type { AttemptType } from '../api/attempts'
import { toDisplaySpeed, unitLabel, type SpeedUnit } from '../lib/units'

export interface SpeedCardData {
  speedMph: number
  attemptType: AttemptType
  isPr: boolean
  unit: SpeedUnit
}

const CARD_WIDTH = 600
const CARD_HEIGHT = 800

export function drawSpeedCard(canvas: HTMLCanvasElement, data: SpeedCardData) {
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const gradient = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT)
  gradient.addColorStop(0, '#0f172a')
  gradient.addColorStop(1, '#1e293b')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#94a3b8'
  ctx.font = '28px system-ui, sans-serif'
  ctx.fillText(data.attemptType.toUpperCase(), CARD_WIDTH / 2, 160)

  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 120px system-ui, sans-serif'
  ctx.fillText(Math.round(toDisplaySpeed(data.speedMph, data.unit)).toString(), CARD_WIDTH / 2, 320)

  ctx.fillStyle = '#94a3b8'
  ctx.font = '32px system-ui, sans-serif'
  ctx.fillText(unitLabel(data.unit), CARD_WIDTH / 2, 380)

  if (data.isPr) {
    ctx.fillStyle = '#facc15'
    ctx.font = 'bold 36px system-ui, sans-serif'
    ctx.fillText('★ NEW PERSONAL RECORD ★', CARD_WIDTH / 2, 460)
  }

  ctx.fillStyle = '#64748b'
  ctx.font = '20px system-ui, sans-serif'
  ctx.fillText('QuickSpike — training-grade estimate', CARD_WIDTH / 2, CARD_HEIGHT - 40)
}

export function SpeedCard({ data }: { data: SpeedCardData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (canvasRef.current) drawSpeedCard(canvasRef.current, data)
  }, [data])

  return <canvas ref={canvasRef} style={{ width: '100%', maxWidth: 300, borderRadius: 12 }} />
}

export function exportSpeedCardBlob(data: SpeedCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  drawSpeedCard(canvas, data)
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'))
}
