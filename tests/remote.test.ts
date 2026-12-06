import { describe, expect, it } from 'vitest'
import { isRemoteConnected } from '../src/shared/remote'
import type { RemoteSnapshot } from '../src/shared/types'

const snapshot = (overrides: Partial<RemoteSnapshot>): RemoteSnapshot => ({
  root: '/data/leonida/player',
  songs: [],
  error: null,
  lastScanAt: Date.now(),
  live: true,
  ...overrides
})

describe('isRemoteConnected', () => {
  it('is offline without a snapshot', () => {
    expect(isRemoteConnected(null)).toBe(false)
    expect(isRemoteConnected(undefined)).toBe(false)
  })

  it('requires a live scan, so a restored cache is not connected', () => {
    expect(isRemoteConnected(snapshot({ live: false }))).toBe(false)
  })

  it('is offline after a failed refresh', () => {
    expect(isRemoteConnected(snapshot({ live: false, error: 'Timed out' }))).toBe(false)
    expect(isRemoteConnected(snapshot({ live: true, error: 'Timed out' }))).toBe(false)
  })

  it('is connected only after a live scan', () => {
    expect(isRemoteConnected(snapshot({}))).toBe(true)
  })
})
