/**
 * Leonida Player limits, name rules and small formatting helpers shared by the
 * main process and the renderer. These values match the constraints documented
 * by the Leonida Player homebrew for PS5.
 */

export const MAX_SONGS = 256
export const MAX_MP3_BYTES = 64 * 1024 * 1024
export const MAX_COVER_DIMENSION = 2048
export const FORBIDDEN_NAME_CHARS = /[/\\:*?"<>|]/
export const DEFAULT_REMOTE_ROOT = '/data/leonida/player'
export const DEFAULT_FTP_PORT = 2121

export const AUDIO_EXTENSIONS = [
  '.mp3',
  '.flac',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.oga',
  '.opus',
  '.wma',
  '.aiff',
  '.aif',
  '.alac',
  '.ape',
  '.wv',
  '.mp4',
  '.webm',
  '.mkv'
]

export function isAudioFile(fileName: string): boolean {
  const lower = fileName.toLowerCase()
  return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/** Formats a byte count into a human-readable unit string (B..TB). */
export function formatBytes(bytes: number | null | undefined, decimals = 1): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toFixed(i === 0 ? 0 : decimals)} ${units[i]}`
}

/** Formats a duration (seconds) as h:mm:ss / mm:ss. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return '—'
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  return `${m}:${String(sec).padStart(2, '0')}`
}

/**
 * Makes a title safe for use as a folder or file name on Windows and on the
 * PS5. Forbidden characters are replaced, whitespace collapsed, trailing dots
 * and spaces removed and the result limited to 80 characters.
 */
export function sanitizeName(raw: string, fallback = 'Untitled'): string {
  let name = (raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ẞ/g, 'SS')
    .replace(/æ/g, 'ae')
    .replace(/Æ/g, 'AE')
    .replace(/ø/g, 'o')
    .replace(/Ø/g, 'O')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (name.length > 80) name = name.slice(0, 80).trim().replace(/[. ]+$/g, '')
  if (!name) name = fallback
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = `_${name}`
  return name
}

/** Makes an already-sanitized name suitable for paths on the PS5. */
export function sanitizeRemoteName(raw: string, fallback = 'Untitled'): string {
  return sanitizeName(raw, fallback)
}

export function getRemoteFolderName(localFolderName: string, safeFileNames: boolean): string {
  return safeFileNames ? sanitizeRemoteName(localFolderName) : localFolderName
}

/** Adds a numeric suffix until the name is not in `used`. */
export function uniqueName(base: string, used: Set<string>): string {
  const lowerUsed = new Set(Array.from(used, (v) => v.toLowerCase()))
  let candidate = base
  let n = 2
  while (lowerUsed.has(candidate.toLowerCase())) {
    candidate = `${base}_${n}`
    n += 1
  }
  return candidate
}

/** Splits "Artist - Title" style names; falls back to a title-only result. */
export function parseArtistTitle(rawName: string): { artist: string; title: string } {
  const withoutExt = rawName.replace(/\.[a-z0-9]{2,5}$/i, '').trim()
  const separator = withoutExt.indexOf(' - ')
  if (separator > 0) {
    const artist = withoutExt.slice(0, separator).trim()
    const title = withoutExt.slice(separator + 3).trim()
    if (artist && title) return { artist, title }
  }
  return { artist: 'Unknown Artist', title: withoutExt || 'Untitled' }
}

/** True when a name is safe to use inside the library / remote root. */
export function isSafeName(name: string): boolean {
  return Boolean(
    name &&
      name !== '.' &&
      name !== '..' &&
      !FORBIDDEN_NAME_CHARS.test(name) &&
      !/[\u0000-\u001f]/.test(name)
  )
}

/** Parses the JSON stored in a Leonida `info.json` file. */
export function parseInfoJson(raw: string): { title: string; artist: string } | null {
  try {
    const data = JSON.parse(raw) as unknown
    if (!data || typeof data !== 'object') return null
    const rec = data as Record<string, unknown>
    const title = typeof rec.title === 'string' ? rec.title.trim() : ''
    const artist = typeof rec.artist === 'string' ? rec.artist.trim() : ''
    if (!title && !artist) return null
    return { title: title || 'Untitled', artist: artist || 'Unknown Artist' }
  } catch {
    return null
  }
}

/** Chooses the highest requested bitrate whose estimated size fits the limit. */
export function chooseBitrateForDuration(
  durationSec: number,
  desired: number,
  maxBytes = MAX_MP3_BYTES
): number | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return desired
  const candidates = [desired, 320, 256, 192, 128, 96, 64].filter(
    (v, i, arr) => arr.indexOf(v) === i && v <= desired
  )
  for (const bitrate of candidates) {
    const estimated = (bitrate * 1000 * durationSec) / 8
    if (estimated <= maxBytes * 0.97) return bitrate
  }
  return null
}

/** Estimated MP3 size in bytes for a duration and bitrate. */
export function estimateMp3Bytes(durationSec: number, bitrateKbps: number): number {
  return (bitrateKbps * 1000 * Math.max(0, durationSec)) / 8
}

/** Joins a remote FTP root with a child name, rejecting traversal. */
export function joinRemote(root: string, ...parts: string[]): string | null {
  const cleanRoot = `/${root.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}`
  const segments: string[] = []
  for (const part of parts) {
    if (!part) continue
    // Each part is a single folder or file name; slashes would allow escaping
    // the configured root, so they are rejected instead of being split.
    if (part === '.' || part === '..') return null
    if (part.includes('/') || part.includes('\\')) return null
    if (!isSafeName(part)) return null
    segments.push(part)
  }
  if (!segments.length) return cleanRoot
  const prefix = cleanRoot === '/' ? '' : cleanRoot
  return `${prefix}/${segments.join('/')}`
}

/** Converts low-level Node/FTP errors into a plain PS5 connection message. */
export function describeFtpError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : ''
  const text = `${code} ${raw}`.toLowerCase()
  if (text.includes('econnrefused') || text.includes('connection refused')) {
    return 'The PS5 refused the connection. Make sure the PS5 is on and its FTP server is running.'
  }
  if (text.includes('etimedout') || text.includes('timeout') || text.includes('timed out')) {
    return 'The PS5 did not respond. Check that it is on and that the IP address and port are correct.'
  }
  if (text.includes('enetunreach') || text.includes('ehostunreach')) {
    return 'The PS5 is offline or not reachable from this network.'
  }
  if (text.includes('enotfound') || text.includes('getaddrinfo')) {
    return 'The PS5 IP address could not be resolved. Check the address and try again.'
  }
  if (text.includes('530') || text.includes('login') || text.includes('authentication')) {
    return 'The PS5 FTP login was rejected. Check the username and password.'
  }
  if (text.includes('550') || text.includes('permission denied')) {
    return 'The PS5 FTP server denied access. Check folder permissions on the PS5.'
  }
  return raw || 'The PS5 connection failed.'
}

export function uploadSizeError(expectedBytes: number, remoteBytes: number | null): string | null {
  if (!Number.isSafeInteger(expectedBytes) || expectedBytes <= 0) {
    return 'The local file is empty or has an invalid size.'
  }
  if (remoteBytes === null) {
    return 'The PS5 did not return a file size, so the upload cannot be verified.'
  }
  if (remoteBytes !== expectedBytes) {
    return `Expected ${expectedBytes} bytes, but the PS5 reports ${remoteBytes} bytes.`
  }
  return null
}

/** Byte comparison used when checking remote and local versions. */
export function sizesDiffer(a: number, b: number): boolean {
  return Math.abs(a - b) > 1024
}
