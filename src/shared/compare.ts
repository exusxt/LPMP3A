/**
 * Local vs remote comparison. Pure functions so the PS5 screen and the unit
 * tests agree on what "in sync" means.
 */

import { sizesDiffer } from './limits'
import type { CompareEntry, CompareStatus, LibrarySong, RemoteSong } from './types'

const ORDER: CompareStatus[] = ['different', 'local-only', 'remote-only', 'synced']

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function key(title: string, artist: string): string {
  return `${normalise(title)}|${normalise(artist)}`
}

export function titleArtistKey(title: string, artist: string): string {
  return key(title, artist)
}

/**
 * Matches local songs to remote songs by folder name first and title+artist
 * second. Songs that match but differ in metadata or file size are marked
 * "different" so the user can re-upload.
 */
export function compareLibraries(
  localSongs: LibrarySong[],
  remoteSongs: RemoteSong[]
): CompareEntry[] {
  const byFolder = new Map(remoteSongs.map((song) => [song.id.toLowerCase(), song]))
  const byTitle = new Map(remoteSongs.map((song) => [key(song.title, song.artist), song]))
  const used = new Set<string>()
  const entries: CompareEntry[] = []

  for (const song of localSongs) {
    const match =
      byFolder.get(song.folderName.toLowerCase()) ?? byTitle.get(key(song.title, song.artist))
    if (!match) {
      entries.push({
        songId: song.id,
        folderName: song.folderName,
        title: song.title,
        artist: song.artist,
        status: 'local-only'
      })
      continue
    }
    used.add(match.id)
    const same =
      normalise(match.title) === normalise(song.title) &&
      normalise(match.artist) === normalise(song.artist) &&
      !sizesDiffer(match.sizeBytes, song.sizeBytes)
    entries.push({
      songId: song.id,
      folderName: song.folderName,
      title: song.title,
      artist: song.artist,
      status: same ? 'synced' : 'different'
    })
  }

  for (const song of remoteSongs) {
    if (used.has(song.id)) continue
    entries.push({
      songId: song.id,
      folderName: song.name,
      title: song.title,
      artist: song.artist,
      status: 'remote-only'
    })
  }

  return entries.sort((a, b) => {
    const diff = ORDER.indexOf(a.status) - ORDER.indexOf(b.status)
    return diff !== 0 ? diff : a.title.localeCompare(b.title)
  })
}

export function getSyncUploadIds(entries: CompareEntry[], uploadableLocalIds: ReadonlySet<string>): string[] {
  return entries
    .filter(
      (entry) =>
        (entry.status === 'local-only' || entry.status === 'different') &&
        uploadableLocalIds.has(entry.songId)
    )
    .map((entry) => entry.songId)
}

/** Counts entries per comparison status; handy for badges and summaries. */
export function compareCounts(entries: CompareEntry[]): Record<CompareStatus, number> {
  const counts: Record<CompareStatus, number> = {
    synced: 0,
    'local-only': 0,
    'remote-only': 0,
    different: 0
  }
  for (const entry of entries) counts[entry.status] += 1
  return counts
}
