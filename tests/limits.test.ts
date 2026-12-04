import { describe, expect, it } from 'vitest'
import {
  MAX_MP3_BYTES,
  chooseBitrateForDuration,
  describeFtpError,
  formatBytes,
  formatDuration,
  getRemoteFolderName,
  isSafeName,
  joinRemote,
  parseArtistTitle,
  parseInfoJson,
  sanitizeName,
  sanitizeRemoteName,
  uniqueName,
  uploadSizeError
} from '../src/shared/limits'

describe('describeFtpError', () => {
  it('explains a refused or unreachable PS5', () => {
    expect(describeFtpError(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })))
      .toContain('FTP server')
    expect(describeFtpError(Object.assign(new Error('connect ENETUNREACH'), { code: 'ENETUNREACH' })))
      .toContain('offline')
  })

  it('explains an FTP login rejection', () => {
    expect(describeFtpError(new Error('530 Login incorrect')))
      .toContain('login')
  })
})

describe('uploadSizeError', () => {
  it('accepts an exact non-empty transfer and rejects empty or mismatched files', () => {
    expect(uploadSizeError(128, 128)).toBeNull()
    expect(uploadSizeError(128, 0)).toContain('Expected 128 bytes')
    expect(uploadSizeError(0, 0)).toContain('empty')
  })

  it('rejects a transfer when the PS5 does not report its size', () => {
    expect(uploadSizeError(128, null)).toContain('cannot be verified')
  })
})

describe('sanitizeName', () => {
  it('replaces characters and punctuation with PS5-safe underscores', () => {
    expect(sanitizeName('AC/DC: Back <Live>?')).toBe('AC_DC_Back_Live')
    expect(isSafeName(sanitizeName('AC/DC: Back <Live>?'))).toBe(true)
  })

  it('collapses whitespace and trims trailing dots', () => {
    expect(sanitizeName('  Vice   Nights...  ')).toBe('Vice_Nights')
  })

  it('transliterates German and accented titles to English ASCII', () => {
    expect(sanitizeName('Über den Wolken')).toBe('Uber_den_Wolken')
    expect(sanitizeName('Straße, Straße')).toBe('Strasse_Strasse')
    expect(sanitizeName('Déjà Vu')).toBe('Deja_Vu')
  })

  it('uses a fallback for empty names and escapes reserved Windows names', () => {
    expect(sanitizeName('   ', 'Untitled')).toBe('Untitled')
    expect(sanitizeName('CON')).toBe('_CON')
  })
})

describe('sanitizeRemoteName', () => {
  it('uses the same strict filename rules', () => {
    expect(sanitizeRemoteName('Vice   Nights')).toBe('Vice_Nights')
    expect(sanitizeRemoteName('  Summer  Hits  ')).toBe('Summer_Hits')
  })
})

describe('getRemoteFolderName', () => {
  it('preserves the local name unless PS5-safe names are enabled', () => {
    expect(getRemoteFolderName('Björk - Jóga', false)).toBe('Björk - Jóga')
    expect(getRemoteFolderName('Björk - Jóga', true)).toBe('Bjork_Joga')
  })
})

describe('uniqueName', () => {
  it('adds a numeric suffix starting at 2, case-insensitively', () => {
    const used = new Set(['Vice_Nights', 'vice_nights_2'])
    expect(uniqueName('Vice_Nights', used)).toBe('Vice_Nights_3')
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
