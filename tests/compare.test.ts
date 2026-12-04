import { describe, expect, it } from 'vitest'
import { compareCounts, compareLibraries, getSyncUploadIds, titleArtistKey } from '../src/shared/compare'
import type { CompareEntry, LibrarySong, RemoteSong } from '../src/shared/types'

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

  describe('getSyncUploadIds', () => {
    it('selects only uploadable local-only and changed songs', () => {
      const entries: CompareEntry[] = [
        { songId: 'local', folderName: 'Local', title: 'Local', artist: 'A', status: 'local-only' },
        { songId: 'changed', folderName: 'Changed', title: 'Changed', artist: 'A', status: 'different' },
        { songId: 'remote', folderName: 'Remote', title: 'Remote', artist: 'B', status: 'remote-only' },
        { songId: 'synced', folderName: 'Synced', title: 'Synced', artist: 'C', status: 'synced' },
        { songId: 'invalid', folderName: 'Invalid', title: 'Invalid', artist: 'D', status: 'local-only' }
      ]

      expect(getSyncUploadIds(entries, new Set(['local', 'changed', 'synced']))).toEqual([
        'local',
        'changed'
      ])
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
