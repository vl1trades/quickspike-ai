// Attempt-type vocabulary, kept in a pure module so the badge/benchmark
// helpers can use it without dragging in the Supabase client (and therefore
// env vars) via api/attempts. api/attempts re-exports these so existing
// imports keep working.

export type AttemptType = 'serve' | 'spike' | 'hit'
export type ConfidenceLevel = 'high' | 'low'

// 'hit' is a generic practice swing (PRD §7.1). It was dropped from the UI
// early on as being indistinguishable from a spike, then restored because the
// PRD calls for all three and a rep that isn't a full attack is a real thing
// players want logged separately from their spike PR.
export const ATTEMPT_TYPES: AttemptType[] = ['serve', 'spike', 'hit']

export const ATTEMPT_TYPE_LABEL: Record<AttemptType, string> = {
  serve: 'Serve',
  spike: 'Spike',
  hit: 'Hit',
}

// Longer form for headings and single-item contexts where the short label is
// ambiguous on its own.
export const ATTEMPT_TYPE_LONG_LABEL: Record<AttemptType, string> = {
  serve: 'Serve',
  spike: 'Spike / Attack',
  hit: 'Hit (practice swing)',
}

export function attemptTypeLabel(type: string): string {
  return ATTEMPT_TYPE_LABEL[type as AttemptType] ?? type
}
