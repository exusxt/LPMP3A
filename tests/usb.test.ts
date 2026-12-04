import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { LibrarySnapshot, LibrarySong } from '../src/shared/types'
import { UsbService } from '../src/main/usb'

function song(folderName: string): LibrarySong {
  return {
    id: folderName,
    folderName,
    title: 'Jóga',
    artist: 'Björk',
    durationSec: 180,
    sizeBytes: 11,
    bitrateKbps: 320,
    coverSource: null,
    hasCover: true,
    hasInfoJson: true,
    issues: [],
    status: 'ready',
    modifiedAt: 1,
    createdAt: 1
  }
}

async function createFixture(safeFileNames = false): Promise<{
  root: string
  driveRoot: string
  sourceDir: string
  service: UsbService
}> {
  const root = await mkdtemp(join(tmpdir(), 'lpmp3a-usb-'))
  const libraryRoot = join(root, 'library')
  const driveRoot = join(root, 'usb')
  const item = song('Björk - Jóga')
  const sourceDir = join(libraryRoot, item.id)
  await mkdir(sourceDir, { recursive: true })
  await mkdir(driveRoot)
  await writeFile(join(sourceDir, 'song.mp3'), 'audio data')
  await writeFile(join(sourceDir, 'cover.png'), 'cover data')
  const snapshot: LibrarySnapshot = {
    root: libraryRoot,
    songs: [item],
    scanning: false,
    lastScanAt: Date.now(),
    error: null
  }
  const service = new UsbService(
    {
      root: () => libraryRoot,
      snapshot: () => snapshot,
      songDir: (id) => (id === item.id ? sourceDir : null)
    },
    { get: () => ({ ftp: { safeFileNames } }) }
  )
  return { root, driveRoot, sourceDir, service }
}

describe('UsbService', () => {
  it('copies the Leonida song structure and preserves the local folder name', async () => {
    const fixture = await createFixture()
    try {
      const result = await fixture.service.prepare(['Björk - Jóga'], fixture.driveRoot)
      const target = join(fixture.driveRoot, 'data', 'leonida', 'player', 'Björk - Jóga')

      expect(result).toMatchObject({ ok: true, copied: 1, skipped: 0, failed: 0 })
      expect(await readFile(join(target, 'song.mp3'), 'utf8')).toBe('audio data')
      expect(await readFile(join(target, 'cover.jpg'), 'utf8')).toBe('cover data')
      expect(JSON.parse(await readFile(join(target, 'info.json'), 'utf8'))).toEqual({
        title: 'Jóga',
        artist: 'Björk'
      })
      expect(await readFile(join(fixture.sourceDir, 'cover.png'), 'utf8')).toBe('cover data')
    } finally {
      await rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('uses the configured safe names when enabled', async () => {
    const fixture = await createFixture(true)
    try {
      const result = await fixture.service.prepare(['Björk - Jóga'], fixture.driveRoot)
      const target = join(fixture.driveRoot, 'data', 'leonida', 'player', 'Bjork_Joga')

      expect(result.copied).toBe(1)
      expect(await readFile(join(target, 'song.mp3'), 'utf8')).toBe('audio data')
    } finally {
      await rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('skips an existing song folder without replacing its files', async () => {
    const fixture = await createFixture()
    try {
      const target = join(fixture.driveRoot, 'data', 'leonida', 'player', 'Björk - Jóga')
      await mkdir(target, { recursive: true })
      await writeFile(join(target, 'song.mp3'), 'keep existing')

      const result = await fixture.service.prepare(['Björk - Jóga'], fixture.driveRoot)

      expect(result).toMatchObject({ ok: true, copied: 0, skipped: 1, failed: 0 })
      expect(await readFile(join(target, 'song.mp3'), 'utf8')).toBe('keep existing')
    } finally {
      await rm(fixture.root, { recursive: true, force: true })
    }
  })
})
