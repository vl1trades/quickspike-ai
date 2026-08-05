import { describe, expect, it } from 'vitest'
import { challengeMessage, challengePath, challengeUrl, resultShareMessage } from './challenge'

describe('challengeUrl', () => {
  it('builds an absolute link from an origin', () => {
    expect(challengeUrl('https://quickspike.app', 'abc-123')).toBe(
      'https://quickspike.app/challenge/abc-123',
    )
  })

  it('tolerates a trailing slash on the origin', () => {
    expect(challengeUrl('https://quickspike.app/', 'abc-123')).toBe(
      'https://quickspike.app/challenge/abc-123',
    )
  })

  it('matches challengePath', () => {
    expect(challengeUrl('https://x.dev', 'id')).toBe(`https://x.dev${challengePath('id')}`)
  })
})

describe('challengeMessage', () => {
  it('phrases the challenge in the first person by default', () => {
    expect(challengeMessage(58, 'serve', 'mph')).toBe('Beat my 58 mph serve on QuickSpike')
  })

  it('names the owner when the viewer is not the owner', () => {
    expect(challengeMessage(58, 'spike', 'mph', { displayName: 'Maya' })).toBe(
      "Beat Maya's 58 mph spike on QuickSpike",
    )
  })

  it('appends the link when given one', () => {
    expect(challengeMessage(58, 'serve', 'mph', { url: 'https://x.dev/challenge/1' })).toContain(
      '— https://x.dev/challenge/1',
    )
  })

  it('respects the display unit', () => {
    expect(challengeMessage(58, 'serve', 'kmh')).toContain('93 km/h')
  })
})

describe('resultShareMessage', () => {
  it('leads with the PR when the attempt is one', () => {
    expect(resultShareMessage(58, 'spike', 'mph', { isPr: true })).toBe(
      'New PR — 58 mph spike on QuickSpike',
    )
  })

  it('is a plain statement otherwise', () => {
    expect(resultShareMessage(58, 'spike', 'mph')).toBe('58 mph spike on QuickSpike')
  })
})
