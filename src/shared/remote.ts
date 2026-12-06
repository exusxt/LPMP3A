import type { RemoteSnapshot } from './types'

/**
 * True only when the snapshot came from a live connection in this session.
 * Restored snapshots keep showing the last known library but must never make
 * the app claim the PS5 is connected while it is switched off.
 */
export function isRemoteConnected(snapshot: RemoteSnapshot | null | undefined): boolean {
  return Boolean(snapshot && snapshot.live && !snapshot.error)
}
