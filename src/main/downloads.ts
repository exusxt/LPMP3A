/**
 * yt-dlp download queue. Links are probed first (so playlists can be shown and
 * selected), then downloaded sequentially into a staging folder and passed to
 * the library importer, which converts to MP3, finds a cover and writes the
 * Leonida folder structure.
 */

import { EventEmitter } from 'node:events'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { isAudioFile } from '../shared/limits'
import type { DownloadJob, ProbeResult, PlaylistEntry } from '../shared/types'
import { ffmpegBinDir, runCapture, ytdlpPath } from './engine'
import type { EngineService } from './engine'
import type { LibraryService } from './library'
import { log } from './logger'

interface ProbeJson {
  id?: string
  title?: string
  fulltitle?: string
  artist?: string
  creator?: string
  uploader?: string
  channel?: string
  album?: string
  duration?: number
  thumbnail?: string
  webpage_url?: string
  url?: string
  _type?: string
  entries?: ProbeJson[]
  thumbnails?: Array<{ url?: string }>
}

interface EnqueueItem {
  url: string
  title?: string
  artist?: string
  thumbnail?: string | null
  durationSec?: number | null
}

function historyFile(): string {
  return join(app.getPath('userData'), 'download-history.json')
}

function stagingRoot(): string {
  return join(app.getPath('userData'), 'downloads')
}

function newId(): string {
  return randomBytes(6).toString('hex')
}

function shortError(stderr: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('[download]'))
  return lines.slice(-4).join(' ') || 'yt-dlp failed'
}

function entryUrl(entry: ProbeJson): string | null {
  const raw = entry.webpage_url || entry.url
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) return raw
  if (/^[\w-]{11}$/.test(raw)) return `https://www.youtube.com/watch?v=${raw}`
  return null
}

function pickThumbnail(entry: ProbeJson): string | null {
  if (entry.thumbnail) return entry.thumbnail
  const last = entry.thumbnails?.[entry.thumbnails.length - 1]
  return last?.url ?? null
}

export class DownloadService extends EventEmitter {
  private jobs: DownloadJob[] = []
  private child: ChildProcessWithoutNullStreams | null = null
  private activeId: string | null = null
  private running = false
  private lastEmit = 0

  constructor(
    private readonly engine: EngineService,
    private readonly library: LibraryService
  ) {
    super()
    this.loadHistory()
  }

  private loadHistory(): void {
    try {
      const raw = JSON.parse(readFileSync(historyFile(), 'utf8')) as DownloadJob[]
      if (Array.isArray(raw)) {
        this.jobs = raw
          .filter((job) => job && typeof job.id === 'string')
          .map((job) => ({
            ...job,
            status:
              job.status === 'downloading' || job.status === 'probing' || job.status === 'processing'
                ? 'error'
                : job.status,
            error:
              job.status === 'downloading' || job.status === 'probing' || job.status === 'processing'
                ? 'The app closed before this download finished'
                : job.error
          }))
      }
    } catch {
      this.jobs = []
    }
  }

  private saveHistory(): void {
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      const trimmed = this.jobs.slice(-80)
      void writeFile(historyFile(), JSON.stringify(trimmed, null, 2), 'utf8')
    } catch (error) {
      log.warn(`Could not save download history: ${String(error)}`)
    }
  }

  list(): DownloadJob[] {
    return structuredClone(this.jobs)
  }

  private emitChanged(force = true): void {
    const now = Date.now()
    if (!force && now - this.lastEmit < 300) return
    this.lastEmit = now
    this.emit('changed', this.list())
  }

  private requireEngine(): void {
    if (!this.engine.getStatus().ytdlp.installed) {
      throw new Error('yt-dlp is not installed. Open Settings → Audio engine to install it.')
    }
    if (!this.engine.getStatus().ffmpeg.installed) {
      throw new Error('ffmpeg is not installed. Open Settings → Audio engine to install it.')
    }
  }

  async probe(url: string): Promise<ProbeResult> {
    this.requireEngine()
    const trimmed = url.trim()
    if (!/^https?:\/\//i.test(trimmed)) throw new Error('Paste a full http(s) link')
    const result = await runCapture(
      ytdlpPath(),
      [
        '--dump-single-json',
        '--no-warnings',
        '--flat-playlist',
        '--playlist-end',
        '50',
        '--socket-timeout',
        '15',
        trimmed
      ],
      120_000
    )
    if (result.code !== 0) throw new Error(shortError(result.stderr))
    let json: ProbeJson
    try {
      json = JSON.parse(result.stdout) as ProbeJson
    } catch {
      throw new Error('yt-dlp returned unreadable metadata')
    }
    const isPlaylist = Array.isArray(json.entries) && json.entries.length > 0
    if (isPlaylist) {
      const entries: PlaylistEntry[] = []
      json.entries?.forEach((entry, index) => {
        const resolved = entryUrl(entry)
        if (!resolved) return
        entries.push({
          url: resolved,
          title: entry.title || entry.fulltitle || `Track ${index + 1}`,
          uploader: entry.artist || entry.creator || entry.uploader || entry.channel || '',
          durationSec: entry.duration ?? null,
          thumbnail: pickThumbnail(entry),
          index: index + 1
        })
      })
      return {
        url: trimmed,
        title: json.title || 'Playlist',
        artist: json.uploader || json.channel || '',
        durationSec: null,
        thumbnail: pickThumbnail(json),
        playlistTitle: json.title || 'Playlist',
        entries
      }
    }
    return {
      url: json.webpage_url || trimmed,
      title: json.title || json.fulltitle || 'Untitled',
      artist: json.artist || json.creator || json.uploader || json.channel || 'Unknown Artist',
      durationSec: json.duration ?? null,
      thumbnail: pickThumbnail(json),
      entries: []
    }
  }

  enqueue(items: EnqueueItem[]): DownloadJob[] {
    this.requireEngine()
    const created: DownloadJob[] = []
    for (const item of items) {
      const url = item.url.trim()
      if (!url) continue
      const duplicate = this.jobs.find(
        (job) => job.url === url && job.status !== 'error' && job.status !== 'canceled' && job.status !== 'done'
      )
      if (duplicate) continue
      const job: DownloadJob = {
        id: newId(),
        url,
        title: item.title || 'Preparing…',
        artist: item.artist || 'Unknown Artist',
        durationSec: item.durationSec ?? null,
        thumbnail: item.thumbnail ?? null,
        status: 'queued',
        progress: 0,
        speed: null,
        eta: null,
        error: null,
        songId: null,
        createdAt: Date.now(),
        finishedAt: null
      }
      this.jobs.push(job)
      created.push(job)
    }
    if (created.length) {
      this.emitChanged()
      this.saveHistory()
      void this.pump()
    }
    return structuredClone(created)
  }

  pause(id: string): void {
    const job = this.jobs.find((entry) => entry.id === id)
    if (!job) return
    if (job.id === this.activeId && this.child) {
      job.status = 'paused'
      job.speed = null
      job.eta = null
      try {
        this.child.kill()
      } catch {
        // ignore
      }
      this.emitChanged()
      return
    }
    if (job.status === 'queued') {
      job.status = 'paused'
      this.emitChanged()
    }
  }

  resume(id: string): void {
    const job = this.jobs.find((entry) => entry.id === id)
    if (!job || job.status !== 'paused') return
    job.status = 'queued'
    job.error = null
    this.emitChanged()
    void this.pump()
  }

  cancel(id: string): void {
    const job = this.jobs.find((entry) => entry.id === id)
    if (!job) return
    if (job.id === this.activeId && this.child) {
      job.status = 'canceled'
      try {
        this.child.kill()
      } catch {
        // ignore
      }
    } else if (job.status !== 'done') {
      job.status = 'canceled'
      try {
        rmSync(join(stagingRoot(), job.id), { recursive: true, force: true })
      } catch {
        // The staging folder may not exist yet.
      }
    }
    job.speed = null
    job.eta = null
    job.finishedAt = Date.now()
    this.emitChanged()
    this.saveHistory()
  }

  retry(id: string): void {
    const job = this.jobs.find((entry) => entry.id === id)
    if (!job || job.id === this.activeId) return
    job.status = 'queued'
    job.progress = 0
    job.error = null
    job.songId = null
    job.speed = null
    job.eta = null
    job.finishedAt = null
    this.emitChanged()
    void this.pump()
  }

  remove(id: string): void {
    if (id === this.activeId) return
    const job = this.jobs.find((entry) => entry.id === id)
    if (job?.status === 'paused') {
      try {
        rmSync(join(stagingRoot(), job.id), { recursive: true, force: true })
      } catch {
        // ignore
      }
    }
    this.jobs = this.jobs.filter((job) => job.id !== id)
    this.emitChanged()
    this.saveHistory()
  }

  clearFinished(): void {
    this.jobs = this.jobs.filter(
      (job) => job.status !== 'done' && job.status !== 'error' && job.status !== 'canceled'
    )
    this.emitChanged()
    this.saveHistory()
  }

  private async pump(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      for (;;) {
        const job = this.jobs.find((entry) => entry.status === 'queued')
        if (!job) break
        await this.process(job)
      }
    } finally {
      this.running = false
      this.activeId = null
    }
  }

  private async process(job: DownloadJob): Promise<void> {
    this.activeId = job.id
    const dir = join(stagingRoot(), job.id)
    try {
      this.requireEngine()
      mkdirSync(dir, { recursive: true })
      job.status = 'downloading'
      job.progress = 0
      job.error = null
      this.emitChanged()
      const outputTemplate = join(dir, '%(title).120B.%(ext)s')
      const args = [
        '--no-playlist',
        '--newline',
        '--no-warnings',
        '--continue',
        '--socket-timeout',
        '20',
        '--retries',
        '3',
        '--ffmpeg-location',
        ffmpegBinDir(),
        '-f',
        'bestaudio/best',
        '--extract-audio',
        '--audio-format',
        'mp3',
        '--audio-quality',
        '2',
        '--print',
        'after_move:filepath',
        '--progress',
        '-o',
        outputTemplate,
        job.url
      ]
      const result = await this.runYtDlp(args, job, dir)
      const afterDownload: string = job.status
      if (afterDownload === 'canceled' || afterDownload === 'paused') {
        this.emitChanged()
        return
      }
      if (result.code !== 0) {
        throw new Error(result.stderr ? shortError(result.stderr) : `yt-dlp exited with code ${result.code}`)
      }
      job.status = 'processing'
      job.progress = 99
      this.emitChanged()
      const produced = findAudio(dir)
      if (!produced) throw new Error('yt-dlp finished but no audio file was found')
      const results = await this.library.importPaths([produced], {
        title: job.title !== 'Preparing…' ? job.title : undefined,
        artist: job.artist !== 'Unknown Artist' ? job.artist : undefined,
        sourceUrl: job.url,
        thumbnailUrl: job.thumbnail ?? undefined
      })
      const imported = results[0]
      if (!imported || (!imported.ok && !imported.skipped)) {
        throw new Error(imported?.error ?? 'The downloaded file could not be imported')
      }
      job.songId = imported.songId ?? null
      job.title = imported.title ?? job.title
      job.artist = imported.artist ?? job.artist
      job.progress = 100
      job.status = 'done'
      job.finishedAt = Date.now()
      job.speed = null
      job.eta = null
      log.info(`Download finished: ${job.title} (${job.url})`)
    } catch (error) {
      if (job.status !== 'canceled' && job.status !== 'paused') {
        job.status = 'error'
        job.error = error instanceof Error ? error.message : String(error)
        job.finishedAt = Date.now()
        log.error(`Download failed: ${job.url}`, error)
      }
    } finally {
      this.child = null
      // Keep the staging folder for paused jobs: yt-dlp resumes the partial
      // file with --continue instead of starting the download over.
      if (job.status !== 'paused') {
        try {
          rmSync(dir, { recursive: true, force: true })
        } catch {
          // ignore
        }
      }
      this.emitChanged()
      this.saveHistory()
    }
  }

  private runYtDlp(
    args: string[],
    job: DownloadJob,
    stagingDir: string
  ): Promise<{ code: number | null; stderr: string }> {
    return new Promise((resolve) => {
      let stderr = ''
      let stdoutBuffer = ''
      let stderrBuffer = ''
      let filePath: string | null = null
      let settled = false
      const child = spawn(ytdlpPath(), args, { windowsHide: true })
      this.child = child
      const finish = (code: number | null): void => {
        if (settled) return
        settled = true
        // If --print did not fire, keep the last plausible path.
        if (filePath) log.info(`yt-dlp output: ${filePath}`)
        resolve({ code, stderr })
      }
      const handleLine = (line: string): void => {
        const trimmed = line.trim()
        if (!trimmed) return
        if (/^[A-Za-z]:[\\/].+\.mp3$/i.test(trimmed) && trimmed.toLowerCase().startsWith(stagingDir.toLowerCase())) {
          filePath = trimmed
          return
        }
        const progress = /\[download\]\s+([\d.]+)%(?:\s+of\s+~?\s*([^\s]+))?(?:\s+at\s+([^\s]+))?(?:\s+ETA\s+([\d:]+))?/.exec(
          trimmed
        )
        if (progress) {
          job.progress = Math.min(99, Number(progress[1]) || 0)
          job.speed = progress[3] ?? null
          job.eta = progress[4] ?? null
          this.emitChanged(false)
        }
      }
      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString()
        const lines = stdoutBuffer.split(/\r?\n/)
        stdoutBuffer = lines.pop() ?? ''
        lines.forEach(handleLine)
      })
      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString()
        stderr += text
        if (stderr.length > 40_000) stderr = stderr.slice(-30_000)
        // yt-dlp versions differ on which stream carries progress.
        stderrBuffer += text
        const lines = stderrBuffer.split(/\r?\n/)
        stderrBuffer = lines.pop() ?? ''
        lines.forEach(handleLine)
      })
      child.on('error', (error) => {
        stderr += String(error)
        finish(null)
      })
      child.on('close', (code) => finish(code))
    })
  }
}

function findAudio(dir: string): string | null {
  if (!existsSync(dir)) return null
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      const nested = findAudio(full)
      if (nested) return nested
    } else if (entry.isFile() && isAudioFile(entry.name)) {
      return full
    }
  }
  return null
}

/** Clears stale staging folders left behind by a crash. */
export async function cleanStaging(): Promise<void> {
  const root = stagingRoot()
  if (!existsSync(root)) return
  for (const name of readdirSync(root)) {
    try {
      const info = statSync(join(root, name))
      if (Date.now() - info.mtimeMs > 6 * 60 * 60 * 1000) {
        await rm(join(root, name), { recursive: true, force: true })
      }
    } catch {
      // ignore
    }
  }
}
