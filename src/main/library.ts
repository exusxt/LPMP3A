/**
 * Local song library. The folder on disk is the source of truth: every song is
 * one folder containing `song.mp3`, `cover.jpg` and `info.json`. A small cache
 * in userData remembers expensive ffprobe/cover results between launches, but
 * deleting it never loses data.
 */

import { EventEmitter } from 'node:events'
import { randomBytes } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync
} from 'node:fs'
import { open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { app } from 'electron'
import {
  MAX_COVER_DIMENSION,
  MAX_MP3_BYTES,
  chooseBitrateForDuration,
  isAudioFile,
  isSafeName,
  parseArtistTitle,
  parseInfoJson,
  sanitizeName,
  uniqueName
} from '../shared/limits'
import type {
  CoverSource,
  ImportResult,
  LibrarySnapshot,
  LibrarySong,
  SongIssue,
  SongUpdate
} from '../shared/types'
import { probeAudio, isMp3Probe, convertToMp3, extractEmbeddedCover } from './audio'
import { coverDimensions, coverFromUrl, generateCover, lookupCover, normalizeCover } from './covers'
import { log } from './logger'
import type { SettingsService } from './settings'

interface CacheEntry {
  audioMtimeMs: number
  audioSize: number
  durationSec: number
  bitrateKbps: number
  probeTitle: string
  probeArtist: string
  coverMtimeMs?: number
  coverWidth?: number
  coverHeight?: number
  coverFormat?: string
  coverProgressive?: boolean
  coverSource?: CoverSource
  sourceUrl?: string
}

interface CacheFile {
  version: 1
  root: string
  entries: Record<string, CacheEntry>
}

export interface ImportOverrides {
  title?: string
  artist?: string
  sourceUrl?: string
  thumbnailUrl?: string
  coverBuffer?: Buffer
}

function cacheFile(): string {
  return join(app.getPath('userData'), 'library-cache.json')
}

function isInside(parent: string, child: string): boolean {
  const base = resolve(parent)
  const full = resolve(child)
  return full === base || full.startsWith(`${base}${sep}`)
}

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Reads the start of a JPEG looking for the progressive SOF2 marker. */
async function isProgressiveJpeg(file: string): Promise<boolean> {
  try {
    const handle = await open(file, 'r')
    try {
      const buffer = Buffer.alloc(128 * 1024)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
      for (let i = 0; i < bytesRead - 1; i++) {
        if (buffer[i] === 0xff && buffer[i + 1] === 0xc2) return true
      }
      return false
    } finally {
      await handle.close()
    }
  } catch {
    return false
  }
}

function issue(code: string, message: string, level: 'warning' | 'error'): SongIssue {
  return { code, message, level }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** True for backups left behind by an interrupted atomic replace. */
const REPLACE_BACKUP = '.lpmp3a-old-'

/**
 * Swaps a finished temp file into place without ever leaving the song folder
 * without its file: the old file is parked, the new one renamed in, and only
 * then is the parked copy removed. A crash or a locked target can therefore
 * never delete the current audio or cover.
 */
async function replaceFileAtomically(tmp: string, target: string): Promise<void> {
  const backup = `${target}${REPLACE_BACKUP}${randomBytes(4).toString('hex')}`
  const hadTarget = existsSync(target)
  if (hadTarget) await rename(target, backup)
  try {
    await rename(tmp, target)
  } catch (error) {
    if (hadTarget) {
      try {
        await rename(backup, target)
      } catch {
        // The backup stays on disk and is cleaned up by the next scan.
      }
    }
    throw error
  }
  if (hadTarget) await removeWithRetry(backup)
}

/** Best-effort removal for temp paths that antivirus or indexing may still hold. */
async function removeWithRetry(path: string, recursive = false, attempts = 10): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      await rm(path, { recursive, force: true })
      return
    } catch (error) {
      if (attempt === attempts - 1) {
        log.warn(`Could not remove temporary path ${path}: ${String(error)}`)
        return
      }
      await delay(150 * (attempt + 1))
    }
  }
}

/**
 * Moves a finished temp folder to its final song name. Windows can briefly
 * lock freshly written files (Defender, the search indexer), so retry
 * EPERM/EACCES/EBUSY, and recompute the name when another import wins the race.
 */
async function renameIntoSongFolder(tmpDir: string, root: string, title: string): Promise<string> {
  let lastError: unknown
  for (let attempt = 0; attempt < 20; attempt++) {
    const finalName = uniqueName(
      sanitizeName(title),
      new Set((await readdir(root)).filter((name) => !name.startsWith('.lpmp3a-tmp-')))
    )
    try {
      await rename(tmpDir, join(root, finalName))
      return finalName
    } catch (error) {
      lastError = error
      const code = (error as NodeJS.ErrnoException).code
      if (!['EPERM', 'EACCES', 'EBUSY', 'EEXIST', 'ENOTEMPTY'].includes(code ?? '')) throw error
      await delay(Math.min(500, 100 * (attempt + 1)))
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Could not move the imported song into the library')
}

export class LibraryService extends EventEmitter {
  private songs = new Map<string, LibrarySong>()
  private activeTmp = new Set<string>()
  private cache: CacheFile
  private scanning = false
  private lastScanAt: number | null = null
  private error: string | null = null
  private cacheTimer: NodeJS.Timeout | null = null
  private scanPromise: Promise<LibrarySnapshot> | null = null
  private scanRoot: string | null = null

  constructor(private readonly settings: SettingsService) {
    super()
    this.cache = { version: 1, root: '', entries: {} }
  }

  root(): string {
    return this.settings.get().libraryDir
  }

  snapshot(): LibrarySnapshot {
    return {
      root: this.root(),
      songs: Array.from(this.songs.values()).sort((a, b) => b.modifiedAt - a.modifiedAt),
      scanning: this.scanning,
      lastScanAt: this.lastScanAt,
      error: this.error
    }
  }

  getSong(id: string): LibrarySong | null {
    return this.songs.get(id) ?? null
  }

  /** Absolute path of a song folder, guarded against traversal. */
  songDir(id: string): string | null {
    if (!isSafeName(id)) return null
    const full = join(this.root(), id)
    return isInside(this.root(), full) ? full : null
  }

  private emitChanged(): void {
    this.emit('changed', this.snapshot())
  }

  private async loadCache(): Promise<void> {
    const root = this.root()
    try {
      const parsed = JSON.parse(await readFile(cacheFile(), 'utf8')) as CacheFile
      if (parsed && parsed.version === 1 && parsed.root === root && parsed.entries) {
        this.cache = parsed
        return
      }
    } catch {
      // Missing or unreadable cache is fine.
    }
    this.cache = { version: 1, root, entries: {} }
  }

  private scheduleCacheSave(): void {
    if (this.cacheTimer) clearTimeout(this.cacheTimer)
    this.cacheTimer = setTimeout(() => {
      this.cacheTimer = null
      void this.saveCache()
    }, 400)
  }

  private async saveCache(): Promise<void> {
    try {
      this.cache.root = this.root()
      mkdirSync(dirname(cacheFile()), { recursive: true })
      const tmp = `${cacheFile()}.tmp`
      await writeFile(tmp, JSON.stringify(this.cache), 'utf8')
      await rename(tmp, cacheFile())
    } catch (error) {
      log.warn(`Could not save library cache: ${String(error)}`)
    }
  }

  async scan(): Promise<LibrarySnapshot> {
    const root = this.root()
    if (this.scanPromise && this.scanRoot === root) return this.scanPromise
    if (this.scanPromise) {
      // A scan of the previous folder is still running; wait for it so only
      // one scan writes the song map at a time.
      try {
        await this.scanPromise
      } catch {
        // The previous scan has already reported its own error.
      }
    }
    this.scanRoot = root
    this.scanPromise = this.performScan().finally(() => {
      this.scanPromise = null
      this.scanRoot = null
    })
    return this.scanPromise
  }

  private async performScan(): Promise<LibrarySnapshot> {
    const root = this.root()
    this.scanning = true
    this.error = null
    this.emit('changed', this.snapshot())
    try {
      mkdirSync(root, { recursive: true })
      await this.loadCache()
      if (this.cache.root !== root) this.cache = { version: 1, root, entries: {} }
      const entries = await readdir(root, { withFileTypes: true })

      // Clean up folders left behind when an import was interrupted.
      for (const entry of entries) {
        if (!entry.isDirectory() || !entry.name.startsWith('.lpmp3a-tmp-')) continue
        const full = join(root, entry.name)
        if (this.activeTmp.has(full)) continue
        await removeWithRetry(full, true)
      }

      const folders = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)

      const next = new Map<string, LibrarySong>()
      const used = new Set<string>()
      for (const folderName of folders) {
        if (used.has(folderName.toLowerCase())) continue
        used.add(folderName.toLowerCase())
        const song = await this.buildSong(folderName)
        if (song) next.set(folderName, song)
      }
      // Drop cache entries for folders that no longer exist.
      for (const key of Object.keys(this.cache.entries)) {
        if (!used.has(key.toLowerCase())) delete this.cache.entries[key]
      }
      this.songs = next
      this.lastScanAt = Date.now()
      this.scheduleCacheSave()
      log.info(`Library scan finished: ${next.size} song(s) in ${root}`)
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error)
      log.error('Library scan failed', error)
    } finally {
      this.scanning = false
      this.emit('changed', this.snapshot())
    }
    // Resolve with a snapshot that already reflects the finished scan, so
    // callers never receive `scanning: true` for a completed operation.
    return this.snapshot()
  }

  private async buildSong(folderName: string): Promise<LibrarySong | null> {
    const dir = join(this.root(), folderName)
    let dirStat
    let files: string[]
    try {
      dirStat = await stat(dir)
      files = await readdir(dir)
    } catch {
      return null
    }
    for (const name of files) {
      if (name.includes(REPLACE_BACKUP)) await removeWithRetry(join(dir, name))
    }
    const byLower = new Map(files.map((name) => [name.toLowerCase(), name]))
    const audioName = byLower.get('song.mp3') ?? null
    const fallbackAudio = audioName
      ? null
      : (files.find((name) => isAudioFile(name)) ?? null)
    const audioPath = join(dir, audioName ?? fallbackAudio ?? 'song.mp3')
    const coverName = byLower.get('cover.jpg') ?? byLower.get('cover.jpeg') ?? byLower.get('cover.png') ?? null
    const coverPath = coverName ? join(dir, coverName) : null
    const infoName = byLower.get('info.json') ?? null
    const issues: SongIssue[] = []

    let info: { title: string; artist: string } | null = null
    let hasInfoJson = false
    if (infoName) {
      hasInfoJson = true
      try {
        info = parseInfoJson(await readFile(join(dir, infoName), 'utf8'))
        if (!info) issues.push(issue('invalid-info', 'info.json is empty or not valid JSON', 'warning'))
      } catch {
        issues.push(issue('invalid-info', 'info.json could not be read', 'warning'))
      }
    } else {
      issues.push(issue('missing-info', 'info.json is missing; the MP3 tags will be used', 'warning'))
    }

    let audioStat: Awaited<ReturnType<typeof stat>> | null = null
    if (audioName) {
      try {
        audioStat = await stat(audioPath)
      } catch {
        audioStat = null
      }
    } else if (fallbackAudio) {
      issues.push(
        issue('wrong-audio-name', `Rename "${fallbackAudio}" to "song.mp3" for Leonida Player`, 'error')
      )
      try {
        audioStat = await stat(audioPath)
      } catch {
        audioStat = null
      }
    } else {
      issues.push(issue('missing-audio', 'No song.mp3 found in this folder', 'error'))
    }

    const key = folderName
    const cached = this.cache.entries[key]
    let durationSec = 0
    let bitrateKbps = 0
    let probeTitle = ''
    let probeArtist = ''
    let sourceUrl = cached?.sourceUrl

    if (audioStat) {
      const cacheValid =
        cached && cached.audioMtimeMs === audioStat.mtimeMs && cached.audioSize === audioStat.size
      if (cacheValid) {
        durationSec = cached.durationSec
        bitrateKbps = cached.bitrateKbps
        probeTitle = cached.probeTitle
        probeArtist = cached.probeArtist
      } else {
        const probe = await probeAudio(audioPath)
        if (probe.ok) {
          durationSec = probe.durationSec
          bitrateKbps = probe.bitrateKbps
          probeTitle = probe.title
          probeArtist = probe.artist
          this.cache.entries[key] = {
            audioMtimeMs: audioStat.mtimeMs,
            audioSize: audioStat.size,
            durationSec,
            bitrateKbps,
            probeTitle,
            probeArtist,
            coverMtimeMs: cached?.coverMtimeMs,
            coverWidth: cached?.coverWidth,
            coverHeight: cached?.coverHeight,
            coverFormat: cached?.coverFormat,
            coverProgressive: cached?.coverProgressive,
            coverSource: cached?.coverSource,
            sourceUrl: cached?.sourceUrl
          }
        } else {
          issues.push(
            issue(
              'probe-failed',
              probe.error ?? 'Could not read audio details',
              'warning'
            )
          )
          if (cached) {
            durationSec = cached.durationSec
            bitrateKbps = cached.bitrateKbps
            probeTitle = cached.probeTitle
            probeArtist = cached.probeArtist
          }
        }
      }
      if (audioStat.size > MAX_MP3_BYTES) {
        issues.push(
          issue(
            'too-large',
            `MP3 is ${(audioStat.size / 1024 / 1024).toFixed(1)} MB; the PS5 limit is 64 MB`,
            'error'
          )
        )
      }
    }

    if (!isSafeName(folderName)) {
      issues.push(issue('bad-folder-name', 'Folder name contains characters the PS5 cannot use', 'error'))
    }

    let coverSource: CoverSource | null = null
    let hasCover = false
    if (coverPath) {
      hasCover = true
      const coverStat = await stat(coverPath).catch(() => null)
      let dims: { width: number; height: number } | null = null
      let format = ''
      let progressive = false
      if (
        coverStat &&
        cached &&
        cached.coverMtimeMs === coverStat.mtimeMs &&
        cached.coverFormat &&
        cached.coverWidth &&
        cached.coverHeight
      ) {
        dims = { width: cached.coverWidth, height: cached.coverHeight }
        format = cached.coverFormat
        progressive = cached.coverProgressive ?? false
      } else {
        dims = await coverDimensions(coverPath)
        try {
          const handle = await open(coverPath, 'r')
          const head = Buffer.alloc(16)
          const { bytesRead } = await handle.read(head, 0, 16, 0)
          await handle.close()
          if (bytesRead > 3 && head[0] === 0xff && head[1] === 0xd8) format = 'jpeg'
          else if (bytesRead > 8 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) format = 'png'
        } catch {
          format = ''
        }
        if (format === 'jpeg') progressive = await isProgressiveJpeg(coverPath)
        if (coverStat) {
          this.cache.entries[key] = {
            ...(this.cache.entries[key] ?? {
              audioMtimeMs: 0,
              audioSize: 0,
              durationSec: 0,
              bitrateKbps: 0,
              probeTitle: '',
              probeArtist: ''
            }),
            coverMtimeMs: coverStat.mtimeMs,
            coverWidth: dims?.width,
            coverHeight: dims?.height,
            coverFormat: format,
            coverProgressive: progressive
          }
        }
      }
      coverSource = cached?.coverSource ?? 'fetched'
      if (!format) {
        issues.push(issue('cover-format', 'Cover is not a valid JPEG or PNG image', 'error'))
      } else if (format === 'jpeg' && progressive) {
        issues.push(issue('cover-progressive', 'Cover is progressive JPEG; re-save it as baseline', 'error'))
      }
      if (!dims) {
        issues.push(issue('cover-unreadable', 'Cover image could not be read', 'error'))
      } else if (dims.width > MAX_COVER_DIMENSION || dims.height > MAX_COVER_DIMENSION) {
        issues.push(
          issue(
            'cover-too-large',
            `Cover is ${dims.width}×${dims.height}; the maximum is 2048×2048`,
            'error'
          )
        )
      }
    } else {
      issues.push(issue('missing-cover', 'No cover.jpg; a placeholder will be generated', 'warning'))
    }

    const parsedName = parseArtistTitle(folderName)
    const title = (info?.title || probeTitle || parsedName.title).trim() || 'Untitled'
    const artist = (info?.artist || probeArtist || parsedName.artist).trim() || 'Unknown Artist'
    if (!title || title === 'Untitled') {
      issues.push(issue('missing-title', 'Song title is missing', 'error'))
    }
    if (!artist || artist === 'Unknown Artist') {
      issues.push(issue('missing-artist', 'Artist name is missing', 'error'))
    }

    if (audioStat) {
      this.cache.entries[key] = {
        ...(this.cache.entries[key] ?? {
          audioMtimeMs: audioStat.mtimeMs,
          audioSize: audioStat.size,
          durationSec,
          bitrateKbps,
          probeTitle,
          probeArtist
        }),
        audioMtimeMs: audioStat.mtimeMs,
        audioSize: audioStat.size,
        durationSec,
        bitrateKbps,
        probeTitle,
        probeArtist,
        coverSource: coverSource ?? this.cache.entries[key]?.coverSource,
        sourceUrl
      }
      sourceUrl = this.cache.entries[key]?.sourceUrl
    }

    const status = issues.some((i) => i.level === 'error')
      ? 'invalid'
      : issues.length
        ? 'warning'
        : 'ready'

    return {
      id: folderName,
      folderName,
      title,
      artist,
      durationSec,
      sizeBytes: audioStat?.size ?? 0,
      bitrateKbps,
      coverSource,
      hasCover,
      hasInfoJson,
      issues,
      status,
      modifiedAt: dirStat.mtimeMs,
      createdAt: dirStat.birthtimeMs || dirStat.ctimeMs,
      sourceUrl
    } as LibrarySong
  }

  /** Expands files and folders into a flat list of supported audio files. */
  async expandPaths(paths: string[], depth = 0): Promise<string[]> {
    const out: string[] = []
    for (const input of paths) {
      const path = resolve(input)
      let info
      try {
        info = await stat(path)
      } catch {
        continue
      }
      if (info.isDirectory()) {
        if (depth > 12) continue
        let children: string[] = []
        try {
          children = await readdir(path)
        } catch {
          continue
        }
        const nested = await this.expandPaths(
          children.map((child) => join(path, child)),
          depth + 1
        )
        out.push(...nested)
      } else if (info.isFile() && isAudioFile(path)) {
        out.push(path)
      }
    }
    return out
  }

  /** Imports audio files, returning one result per source file. */
  async importPaths(paths: string[], overrides?: ImportOverrides): Promise<ImportResult[]> {
    // Make sure the first scan has finished so duplicates are not missed.
    if (this.lastScanAt === null) {
      try {
        await this.scan()
      } catch {
        // Continue; the import still works if the scan failed.
      }
    }
    const files = await this.expandPaths(paths)
    const results: ImportResult[] = []
    let index = 0
    for (const file of files) {
      index += 1
      this.emit('import-progress', { current: index, total: files.length, item: basename(file) })
      try {
        results.push(await this.importOne(file, overrides))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log.error(`Import failed for ${file}`, error)
        results.push({ file, ok: false, skipped: false, error: message })
      }
    }
    if (files.length) this.emitChanged()
    return results
  }

  private findDuplicate(title: string, artist: string): LibrarySong | null {
    const t = normalise(title)
    const a = normalise(artist)
    // Compare the sanitized names as well: libraries written by older versions
    // stored folder-style titles ("Vice_Nights") and must still match.
    const safeKey = (value: string): string => sanitizeName(value).toLowerCase()
    for (const song of this.songs.values()) {
      if (normalise(song.title) === t && normalise(song.artist) === a) return song
      if (safeKey(song.title) === safeKey(title) && safeKey(song.artist) === safeKey(artist)) return song
    }
    return null
  }

  async importOne(file: string, overrides?: ImportOverrides): Promise<ImportResult> {
    const root = this.root()
    mkdirSync(root, { recursive: true })
    const probe = await probeAudio(file)
    if (!probe.ok) {
      return { file, ok: false, skipped: false, error: probe.error ?? 'Unsupported audio file' }
    }
    const parsed = parseArtistTitle(basename(file))
    // Titles keep their spaces, punctuation and accents: only folder names are
    // sanitized for the filesystem. info.json is what Leonida Player displays.
    const title = (overrides?.title || probe.title || parsed.title || 'Untitled').trim() || 'Untitled'
    const artist = (overrides?.artist || probe.artist || parsed.artist || 'Unknown Artist').trim()
    const duplicate = this.findDuplicate(title, artist)
    if (duplicate) {
      return {
        file,
        ok: true,
        skipped: true,
        songId: duplicate.id,
        title: duplicate.title,
        artist: duplicate.artist
      }
    }

    const tmpName = `.lpmp3a-tmp-${randomBytes(5).toString('hex')}`
    const tmpDir = join(root, tmpName)
    this.activeTmp.add(tmpDir)
    mkdirSync(tmpDir, { recursive: true })
    try {
      const sourceSize = statSync(file).size
      const isMp3 = isMp3Probe(probe)
      const targetAudio = join(tmpDir, 'song.mp3')
      let outputBitrate = probe.bitrateKbps
      if (isMp3 && sourceSize <= MAX_MP3_BYTES) {
        copyFileSync(file, targetAudio)
      } else {
        const desired = this.settings.get().mp3Bitrate
        const candidates = [desired, 320, 256, 192, 128, 96, 64]
          .filter((value, i, arr) => arr.indexOf(value) === i && value <= desired)
          .filter((value) => {
            if (!probe.durationSec) return true
            return (value * 1000 * probe.durationSec) / 8 <= MAX_MP3_BYTES * 0.97
          })
        let converted = false
        for (const bitrate of candidates) {
          await convertToMp3(file, targetAudio, bitrate)
          if (statSync(targetAudio).size <= MAX_MP3_BYTES) {
            converted = true
            outputBitrate = bitrate
            break
          }
          rmSync(targetAudio, { force: true, maxRetries: 10, retryDelay: 150 })
        }
        if (!converted) {
          throw new Error(
            'Even at 64 kbps this track is larger than the 64 MB Leonida Player limit'
          )
        }
      }
      if (!existsSync(targetAudio) || statSync(targetAudio).size > MAX_MP3_BYTES) {
        throw new Error('The converted MP3 is larger than the 64 MB limit')
      }

      const coverTarget = join(tmpDir, 'cover.jpg')
      let coverDone = false
      let coverSource: CoverSource = 'generated'
      if (overrides?.coverBuffer) {
        coverDone = Boolean(await normalizeCover(overrides.coverBuffer, coverTarget))
        coverSource = 'manual'
      }
      if (!coverDone) {
        // Outside the song folder: ffmpeg/sharp can briefly lock this file on
        // Windows, and a leftover must never end up in the finished song.
        const embedded = join(tmpdir(), `lpmp3a-cover-${randomBytes(5).toString('hex')}.jpg`)
        try {
          if (await extractEmbeddedCover(file, embedded)) {
            coverDone = Boolean(await normalizeCover(embedded, coverTarget))
            if (coverDone) coverSource = 'embedded'
          }
        } finally {
          await removeWithRetry(embedded)
        }
      }
      if (!coverDone && overrides?.thumbnailUrl) {
        coverDone = await coverFromUrl(overrides.thumbnailUrl, coverTarget)
        if (coverDone) coverSource = 'fetched'
      }
      if (!coverDone && this.settings.get().autoCoverLookup) {
        const found = await lookupCover(title, artist)
        if (found) {
          coverDone = Boolean(await normalizeCover(found.buffer, coverTarget))
          if (coverDone) coverSource = 'fetched'
        }
      }
      if (!coverDone) {
        coverDone = await generateCover(title, artist, coverTarget)
        coverSource = 'generated'
      }
      if (!coverDone) throw new Error('Could not create a cover image')

      await writeFile(
        join(tmpDir, 'info.json'),
        `${JSON.stringify({ title, artist }, null, 2)}\n`,
        'utf8'
      )

      const finalName = await renameIntoSongFolder(tmpDir, root, title)
      const finalDir = join(root, finalName)

      const audioStat = statSync(join(finalDir, 'song.mp3'))
      this.cache.entries[finalName] = {
        audioMtimeMs: audioStat.mtimeMs,
        audioSize: audioStat.size,
        durationSec: probe.durationSec,
        bitrateKbps: outputBitrate,
        probeTitle: probe.title,
        probeArtist: probe.artist,
        coverMtimeMs: statSync(join(finalDir, 'cover.jpg')).mtimeMs,
        coverSource,
        sourceUrl: overrides?.sourceUrl
      }
      const built = await this.buildSong(finalName)
      if (built) this.songs.set(finalName, built)
      this.scheduleCacheSave()
      log.info(`Imported "${title}" by ${artist} into ${finalName}`)
      return { file, ok: true, skipped: false, songId: finalName, title, artist }
    } catch (error) {
      await removeWithRetry(tmpDir, true)
      throw error
    } finally {
      this.activeTmp.delete(tmpDir)
    }
  }

  async updateSong(id: string, update: SongUpdate): Promise<LibrarySong> {
    const dir = this.songDir(id)
    if (!dir || !existsSync(dir)) throw new Error('Song folder not found')
    const current = this.getSong(id)
    const title = (update.title ?? current?.title ?? 'Untitled').trim() || 'Untitled'
    const artist = (update.artist ?? current?.artist ?? 'Unknown Artist').trim() || 'Unknown Artist'
    const infoTmp = join(dir, 'info.json.tmp')
    await writeFile(infoTmp, `${JSON.stringify({ title, artist }, null, 2)}\n`, 'utf8')
    await rename(infoTmp, join(dir, 'info.json'))

    if (update.sourceUrl !== undefined) {
      if (this.cache.entries[id]) this.cache.entries[id].sourceUrl = update.sourceUrl
    }

    let finalId = id
    if (update.renameFolder) {
      const used = new Set(
        (await readdir(this.root())).filter(
          (name) => name !== id && !name.startsWith('.lpmp3a-tmp-')
        )
      )
      const wanted = uniqueName(sanitizeName(title), used)
      if (wanted !== id) {
        const destination = join(this.root(), wanted)
        await rename(dir, destination)
        const cacheEntry = this.cache.entries[id]
        delete this.cache.entries[id]
        if (cacheEntry) this.cache.entries[wanted] = cacheEntry
        this.songs.delete(id)
        finalId = wanted
      }
    }
    const built = await this.buildSong(finalId)
    if (built) this.songs.set(finalId, built)
    this.scheduleCacheSave()
    this.emitChanged()
    return built ?? (this.getSong(finalId) as LibrarySong)
  }

  async deleteSong(id: string): Promise<void> {
    const dir = this.songDir(id)
    if (!dir || !isInside(this.root(), dir)) throw new Error('Invalid song folder')
    await rm(dir, { recursive: true, force: true })
    this.songs.delete(id)
    delete this.cache.entries[id]
    this.scheduleCacheSave()
    this.emitChanged()
    log.info(`Deleted song folder ${id}`)
  }

  async setCover(
    id: string,
    source:
      | { type: 'file'; path: string }
      | { type: 'generated' }
      | { type: 'lookup' }
      | { type: 'url'; url: string }
  ): Promise<LibrarySong> {
    const dir = this.songDir(id)
    const song = this.getSong(id)
    if (!dir || !song) throw new Error('Song not found')
    const target = join(dir, 'cover.jpg')
    const tmp = join(dir, '.cover.tmp.jpg')
    let done = false
    let coverSource: CoverSource = 'manual'
    if (source.type === 'file') {
      done = Boolean(await normalizeCover(source.path, tmp))
      coverSource = 'manual'
    } else if (source.type === 'url') {
      done = await coverFromUrl(source.url, tmp)
      coverSource = 'fetched'
    } else if (source.type === 'lookup') {
      const found = await lookupCover(song.title, song.artist)
      if (found) {
        done = Boolean(await normalizeCover(found.buffer, tmp))
        coverSource = 'fetched'
      }
    } else {
      done = await generateCover(song.title, song.artist, tmp)
      coverSource = 'generated'
    }
    if (!done) throw new Error('Could not create a cover from that source')
    const oldCover = join(dir, 'cover.png')
    await replaceFileAtomically(tmp, target)
    if (existsSync(oldCover)) rmSync(oldCover, { force: true })
    this.cache.entries[id] = {
      ...(this.cache.entries[id] ?? {
        audioMtimeMs: 0,
        audioSize: 0,
        durationSec: song.durationSec,
        bitrateKbps: song.bitrateKbps,
        probeTitle: song.title,
        probeArtist: song.artist
      }),
      coverSource
    }
    const built = await this.buildSong(id)
    if (built) this.songs.set(id, built)
    this.scheduleCacheSave()
    this.emitChanged()
    return built ?? song
  }

  async replaceAudio(id: string, file: string): Promise<LibrarySong> {
    const dir = this.songDir(id)
    if (!dir) throw new Error('Song not found')
    const song = this.getSong(id)
    const probe = await probeAudio(file)
    if (!probe.ok) throw new Error(probe.error ?? 'Unsupported audio file')
    const target = join(dir, 'song.mp3')
    const tmp = join(dir, '.song.tmp.mp3')
    const sourceSize = statSync(file).size
    let outputBitrate = probe.bitrateKbps
    if (isMp3Probe(probe) && sourceSize <= MAX_MP3_BYTES) {
      copyFileSync(file, tmp)
    } else {
      const desired = this.settings.get().mp3Bitrate
      const bitrate = chooseBitrateForDuration(probe.durationSec, desired)
      if (!bitrate) throw new Error('This track is too long for the 64 MB limit')
      await convertToMp3(file, tmp, bitrate)
      outputBitrate = bitrate
    }
    if (statSync(tmp).size > MAX_MP3_BYTES) {
      rmSync(tmp, { force: true })
      throw new Error('The replacement MP3 is larger than the 64 MB limit')
    }
    await replaceFileAtomically(tmp, target)
    const audioStat = statSync(target)
    this.cache.entries[id] = {
      audioMtimeMs: audioStat.mtimeMs,
      audioSize: audioStat.size,
      durationSec: probe.durationSec,
      bitrateKbps: outputBitrate,
      probeTitle: probe.title || (song?.title ?? ''),
      probeArtist: probe.artist || (song?.artist ?? ''),
      coverSource: this.cache.entries[id]?.coverSource
    }
    const built = await this.buildSong(id)
    if (built) this.songs.set(id, built)
    this.scheduleCacheSave()
    this.emitChanged()
    return built ?? (this.getSong(id) as LibrarySong)
  }

  /** Writes a minimal, valid song folder. Used by FTP downloads. */
  async adoptLooseFile(file: string, overrides?: ImportOverrides): Promise<ImportResult> {
    const result = await this.importOne(file, overrides)
    this.emitChanged()
    return result
  }
}

/** Reads a song's info.json without needing the library service (FTP helper). */
export function readSongInfo(dir: string): { title: string; artist: string } | null {
  try {
    return parseInfoJson(readFileSync(join(dir, 'info.json'), 'utf8'))
  } catch {
    return null
  }
}

/** Small helper used by the FTP downloader to read an info.json from disk. */
export function songFolderName(title: string): string {
  return sanitizeName(title)
}

/** MIME-ish extension helper for loose remote MP3 names. */
export function isMp3Name(name: string): boolean {
  return extname(name).toLowerCase() === '.mp3'
}

/** Ensures the library folder exists before a transfer starts. */
export function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true })
}
