import { describe, expect, it } from 'vitest'
import { compareCounts, compareLibraries, titleArtistKey } from '../src/shared/compare'
import type { LibrarySong, RemoteSong } from '../src/shared/types'

function local(id: string, title: string, artist: string, sizeBytes = 4_000_000): LibrarySong {
  return { id, folderName: id, title, artist, sizeBytes } as LibrarySong
}

function remote(
  id: string,
  title: string,
  artist: string,
  sizeBytes = 4_000_000,
  kind: 'folder' | 'loose' = 'folder'
): RemoteSong {
  return { id, name: id, title, artist, sizeBytes, kind, hasAudio: true, hasCover: true, hasInfoJson: true, issues: [] }
}

describe('titleArtistKey', () => {
  it('normalizes whitespace and case for remote duplicate matching', () => {
    expect(titleArtistKey('  Vice   Nights ', ' Lucia ')).toBe(
      titleArtistKey('vice nights', 'lucia')
    )
  })
})

describe('compareLibraries', () => {
  it('matches by folder name and reports identical songs as synced', () => {
    const entries = compareLibraries([local('Vice Nights', 'Vice Nights', 'Lucia')], [remote('Vice Nights', 'Vice Nights', 'Lucia')])
    expect(entries).toHaveLength(1)
    expect(entries[0]?.status).toBe('synced')
  })

  it('matches by title and artist when the folder name differs', () => {
    const entries = compareLibraries(
      [local('vice-nights', 'Vice Nights', 'Lucia')],
      [remote('Vice Nights', 'Vice Nights', 'Lucia')]
    )
    expect(entries[0]?.status).toBe('synced')
  })

  it('marks metadata or size changes as different', () => {
    const entries = compareLibraries(
      [local('Vice Nights', 'Vice Nights', 'Lucia', 5_000_000)],
      [remote('Vice Nights', 'Vice Nights', 'Lucia', 4_000_000)]
    )
    expect(entries[0]?.status).toBe('different')
  })

  it('reports local-only and remote-only songs', () => {
    const entries = compareLibraries(
      [local('Local Song', 'Local Song', 'Me')],
      [remote('Remote Song', 'Remote Song', 'Them')]
    )
    expect(entries.map((entry) => entry.status)).toEqual(['local-only', 'remote-only'])
    expect(compareCounts(entries)).toEqual({
      synced: 0,
      different: 0,
      'local-only': 1,
      'remote-only': 1
    })
  })

  it('sorts differences before synced songs', () => {
    const entries = compareLibraries(
      [local('A', 'A', 'X'), local('B', 'B', 'X')],
      [remote('A', 'A', 'X')]
    )
    expect(entries.map((entry) => entry.status)).toEqual(['local-only', 'synced'])
  })
})
