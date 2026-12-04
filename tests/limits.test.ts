import { describe, expect, it } from 'vitest'
import {
  MAX_MP3_BYTES,
  chooseBitrateForDuration,
  formatBytes,
  formatDuration,
  isSafeName,
  joinRemote,
  parseArtistTitle,
  parseInfoJson,
  sanitizeName,
  sanitizeRemoteName,
  uniqueName
} from '../src/shared/limits'

describe('sanitizeName', () => {
  it('replaces characters the PS5 cannot use', () => {
    expect(sanitizeName('AC/DC: Back <Live>?')).toBe('AC DC Back Live')
    expect(isSafeName(sanitizeName('AC/DC: Back <Live>?'))).toBe(true)
  })

  describe('sanitizeRemoteName', () => {
    it('replaces every whitespace run with underscores', () => {
      expect(sanitizeRemoteName('Vice   Nights')).toBe('Vice_Nights')
      expect(sanitizeRemoteName('  Summer  Hits  ')).toBe('Summer_Hits')
    })
  })

  it('collapses whitespace and trims trailing dots', () => {
    expect(sanitizeName('  Vice   Nights...  ')).toBe('Vice Nights')
  })

  it('uses a fallback for empty names and escapes reserved Windows names', () => {
    expect(sanitizeName('   ', 'Untitled')).toBe('Untitled')
    expect(sanitizeName('CON')).toBe('_CON')
  })
})

describe('uniqueName', () => {
  it('adds a numeric suffix starting at 2, case-insensitively', () => {
    const used = new Set(['Vice Nights', 'vice nights (2)'])
    expect(uniqueName('Vice Nights', used)).toBe('Vice Nights (3)')
  })
})

describe('parseArtistTitle', () => {
  it('splits Artist - Title and strips the extension', () => {
    expect(parseArtistTitle('Lucia - Vice Nights.mp3')).toEqual({
      artist: 'Lucia',
      title: 'Vice Nights'
    })
  })

  it('falls back to a title-only result', () => {
    expect(parseArtistTitle('Vice Nights.flac')).toEqual({
      artist: 'Unknown Artist',
      title: 'Vice Nights'
    })
  })
})

describe('parseInfoJson', () => {
  it('reads title and artist', () => {
    expect(parseInfoJson('{"title":"Vice Nights","artist":"Lucia"}')).toEqual({
      title: 'Vice Nights',
      artist: 'Lucia'
    })
  })

  it('rejects empty or invalid documents', () => {
    expect(parseInfoJson('{}')).toBeNull()
    expect(parseInfoJson('not json')).toBeNull()
  })
})

describe('chooseBitrateForDuration', () => {
  it('keeps 320 kbps for a normal-length song', () => {
    expect(chooseBitrateForDuration(240, 320)).toBe(320)
  })

  it('steps down so a long song stays under 64 MB', () => {
    const bitrate = chooseBitrateForDuration(3600, 320)
    expect(bitrate).toBe(128)
    expect((bitrate as number) * 1000 * 3600 / 8).toBeLessThan(MAX_MP3_BYTES)
  })

  it('returns null when even 64 kbps is too large', () => {
    expect(chooseBitrateForDuration(10 * 3600, 320)).toBeNull()
  })
})

describe('joinRemote', () => {
  it('joins safe names under the configured root', () => {
    expect(joinRemote('/data/leonida/player', 'Vice Nights')).toBe(
      '/data/leonida/player/Vice Nights'
    )
  })

  it('normalises slashes and the root', () => {
    expect(joinRemote('data\\leonida\\player/', 'song.mp3')).toBe(
      '/data/leonida/player/song.mp3'
    )
  })

  it('rejects traversal and separators inside names', () => {
    expect(joinRemote('/data/leonida/player', '..')).toBeNull()
    expect(joinRemote('/data/leonida/player', '../saves')).toBeNull()
    expect(joinRemote('/data/leonida/player', 'a/b')).toBeNull()
  })

  it('keeps a single slash when the root is the FTP root', () => {
    expect(joinRemote('/', 'Vice Nights')).toBe('/Vice Nights')
    expect(joinRemote('', 'song.mp3')).toBe('/song.mp3')
    expect(joinRemote('/')).toBe('/')
  })
})

describe('formatting helpers', () => {
  it('formats bytes and durations', () => {
    expect(formatBytes(0)).toBe('—')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(3725)).toBe('1:02:05')
  })
})
