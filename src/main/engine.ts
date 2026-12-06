/**
 * Managed audio engine. yt-dlp and ffmpeg/ffprobe are downloaded into
 * `%APPDATA%/LPMP3A/engine` so the user never has to install Python or edit a
 * PATH variable. Downloads are streamed with progress and installations are
 * only swapped into place after a successful download.
 */

import { EventEmitter, once } from 'node:events'
import { spawn } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync
} from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { BinaryProgress, EngineStatus } from '../shared/types'
import { log } from './logger'

const IS_WINDOWS = process.platform === 'win32'
const IS_MAC = process.platform === 'darwin'
const MAC_ARCH = process.arch === 'arm64' ? 'arm64' : 'x64'
const EXE = IS_WINDOWS ? '.exe' : ''

const YTDLP_URL = IS_WINDOWS
  ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
  : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos'

// macOS static builds: one binary per tool, published per architecture.
const FFMPEG_URL = IS_WINDOWS
  ? 'https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip'
  : `https://github.com/descriptinc/ffmpeg-ffprobe-static/releases/latest/download/ffmpeg-darwin-${MAC_ARCH}`
const FFPROBE_URL = `https://github.com/descriptinc/ffmpeg-ffprobe-static/releases/latest/download/ffprobe-darwin-${MAC_ARCH}`

/** Reads the latest yt-dlp tag from the GitHub release redirect. */
async function latestYtdlpVersion(): Promise<string | null> {
  try {
    const response = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest', {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000)
    })
    const location = response.headers.get('location') ?? ''
    return /\/tag\/([^/?#]+)/.exec(location)?.[1] ?? null
  } catch {
    return null
  }
}

export interface RunResult {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
}

function engineRoot(): string {
  return join(app.getPath('userData'), 'engine')
}

export function ytdlpPath(): string {
  return join(engineRoot(), `yt-dlp${EXE}`)
}

export function ffmpegDir(): string {
  return join(engineRoot(), 'ffmpeg')
}

/** The directory that actually contains the ffmpeg and ffprobe binaries. */
export function ffmpegBinDir(): string {
  return join(ffmpegDir(), 'bin')
}

export function ffmpegPath(): string {
  return join(ffmpegDir(), 'bin', `ffmpeg${EXE}`)
}

export function ffprobePath(): string {
  return join(ffmpegDir(), 'bin', `ffprobe${EXE}`)
}

/** Runs a process and collects its output. Never throws for a non-zero exit. */
export function runCapture(
  file: string,
  args: string[],
  timeoutMs = 120_000,
  onLine?: (line: string) => void
): Promise<RunResult> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    let timer: NodeJS.Timeout | null = null
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(file, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      resolve({ code: null, stdout, stderr: String(error), timedOut: false })
      return
    }
    const finish = (code: number | null, timedOut: boolean): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ code, stdout, stderr, timedOut })
    }
    timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // ignore
      }
      finish(null, true)
    }, timeoutMs)
    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      stdout += text
      onLine?.(text)
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      stderr += text
      onLine?.(text)
    })
    child.on('error', (error) => {
      stderr += String(error)
      finish(null, false)
    })
    child.on('close', (code) => finish(code, false))
  })
}

/** Abort a download if no bytes arrive for this long. */
const DOWNLOAD_STALL_MS = 60_000

async function downloadFile(
  url: string,
  dest: string,
  onProgress: (done: number, total: number) => void
): Promise<void> {
  const controller = new AbortController()
  let stalled = false
  let timer: NodeJS.Timeout | null = null
  const armStallTimer = (): void => {
    if (timer) clearTimeout(timer)
    stalled = false
    timer = setTimeout(() => {
      stalled = true
      controller.abort()
    }, DOWNLOAD_STALL_MS)
  }
  armStallTimer()
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'LPMP3A' },
      signal: controller.signal
    })
    if (!response.ok || !response.body) {
      throw new Error(`Download failed (HTTP ${response.status})`)
    }
    const total = Number(response.headers.get('content-length') ?? 0)
    mkdirSync(join(dest, '..'), { recursive: true })
    const out = createWriteStream(dest)
    let done = 0
    let lastReport = 0
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        armStallTimer()
        const buffer = Buffer.from(chunk)
        done += buffer.byteLength
        if (!out.write(buffer)) {
          await new Promise<void>((resolve) => out.once('drain', () => resolve()))
        }
        const now = Date.now()
        if (now - lastReport > 250) {
          lastReport = now
          onProgress(done, total)
        }
      }
      const finished = once(out, 'finish')
      out.end()
      await finished
      onProgress(done, total)
    } catch (error) {
      out.destroy()
      throw error
    }
  } catch (error) {
    if (stalled) throw new Error('Download stalled: no data received for 60 seconds')
    throw error
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function findFile(root: string, fileName: string): string | null {
  if (!existsSync(root)) return null
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name)
    if (entry.isDirectory()) {
      const found = findFile(full, fileName)
      if (found) return found
    } else if (entry.isFile() && entry.name.toLowerCase() === fileName.toLowerCase()) {
      return full
    }
  }
  return null
}

export class EngineService extends EventEmitter {
  private status: EngineStatus = {
    ytdlp: { installed: false, version: null, path: null, busy: false, error: null },
    ffmpeg: { installed: false, version: null, path: null, busy: false, error: null }
  }

  private verified = false

  async refresh(force = false): Promise<EngineStatus> {
    if (this.verified && !force) return this.getStatus()
    const ytdlpFile = ytdlpPath()
    const ffmpegFile = ffmpegPath()
    const ffprobeFile = ffprobePath()
    this.status.ytdlp = {
      ...this.status.ytdlp,
      installed: existsSync(ytdlpFile),
      path: existsSync(ytdlpFile) ? ytdlpFile : null
    }
    this.status.ffmpeg = {
      ...this.status.ffmpeg,
      installed: existsSync(ffmpegFile) && existsSync(ffprobeFile),
      path: existsSync(ffmpegFile) ? ffmpegFile : null
    }
    if (this.status.ytdlp.installed) {
      const result = await runCapture(ytdlpFile, ['--version'], 20_000)
      if (result.code === 0) this.status.ytdlp.version = result.stdout.trim().split(/\r?\n/)[0] || null
      else {
        this.status.ytdlp.installed = false
        this.status.ytdlp.error = 'yt-dlp could not be started'
      }
    }
    if (this.status.ffmpeg.installed) {
      const result = await runCapture(ffmpegFile, ['-version'], 20_000)
      const match = /ffmpeg version ([^\s]+)/i.exec(result.stdout)
      if (result.code === 0) this.status.ffmpeg.version = match?.[1] ?? 'installed'
      else {
        this.status.ffmpeg.installed = false
        this.status.ffmpeg.error = 'ffmpeg could not be started'
      }
    }
    this.verified = true
    this.emit('changed', this.getStatus())
    return this.getStatus()
  }

  getStatus(): EngineStatus {
    return structuredClone(this.status)
  }

  isReady(): boolean {
    return this.status.ffmpeg.installed
  }

  /**
   * Refreshes yt-dlp on launch when a newer release exists. Sites change often,
   * and a stale yt-dlp is the most common cause of download failures.
   */
  async autoUpdateYtdlp(): Promise<void> {
    if (!this.status.ytdlp.installed || this.status.ytdlp.busy) return
    const latest = await latestYtdlpVersion()
    if (!latest || !this.status.ytdlp.version) return
    if (latest === this.status.ytdlp.version) return
    log.info(`Updating yt-dlp ${this.status.ytdlp.version} -> ${latest}`)
    try {
      await this.installYtdlp()
    } catch (error) {
      log.warn(`Automatic yt-dlp update failed: ${String(error)}`)
    }
  }

  async installYtdlp(): Promise<EngineStatus> {
    if (this.status.ytdlp.busy) throw new Error('yt-dlp is already being installed')
    this.status.ytdlp = { ...this.status.ytdlp, busy: true, error: null }
    this.emit('changed', this.getStatus())
    const target = ytdlpPath()
    const tmp = `${target}.download`
    const root = engineRoot()
    try {
      mkdirSync(root, { recursive: true })
      if (existsSync(tmp)) rmSync(tmp, { force: true })
      await downloadFile(YTDLP_URL, tmp, (done, total) => {
        this.progress({
          kind: 'ytdlp',
          phase: 'download',
          percent: total ? Math.min(99, Math.round((done / total) * 100)) : 0,
          message: `Downloading yt-dlp (${(done / 1024 / 1024).toFixed(1)} MB)`
        })
      })
      const size = statSync(tmp).size
      if (size < 1_000_000) throw new Error('The yt-dlp download looks incomplete')
      if (existsSync(target)) rmSync(target, { force: true })
      copyFileSync(tmp, target)
      if (!IS_WINDOWS) chmodSync(target, 0o755)
      rmSync(tmp, { force: true })
      this.progress({ kind: 'ytdlp', phase: 'verify', percent: 100, message: 'yt-dlp installed' })
      this.verified = false
      await this.refresh(true)
      log.info(`yt-dlp installed (${this.status.ytdlp.version ?? 'unknown version'})`)
      return this.getStatus()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.status.ytdlp = { ...this.status.ytdlp, error: message }
      log.error('yt-dlp install failed', error)
      throw error
    } finally {
      this.status.ytdlp = { ...this.status.ytdlp, busy: false }
      this.emit('changed', this.getStatus())
    }
  }

  async installFfmpeg(): Promise<EngineStatus> {
    if (this.status.ffmpeg.busy) throw new Error('ffmpeg is already being installed')
    this.status.ffmpeg = { ...this.status.ffmpeg, busy: true, error: null }
    this.emit('changed', this.getStatus())
    const root = engineRoot()
    const binDir = join(ffmpegDir(), 'bin')
    try {
      mkdirSync(root, { recursive: true })
      mkdirSync(binDir, { recursive: true })
      if (IS_MAC) {
        // macOS builds ship as two standalone binaries instead of an archive.
        const ffmpegTmp = join(binDir, 'ffmpeg.download')
        const ffprobeTmp = join(binDir, 'ffprobe.download')
        const report =
          (name: string) =>
          (done: number, total: number): void => {
            this.progress({
              kind: 'ffmpeg',
              phase: 'download',
              percent: total ? Math.min(99, Math.round((done / total) * 100)) : 0,
              message: `Downloading ${name} (${(done / 1024 / 1024).toFixed(0)} MB)`
            })
          }
        await downloadFile(FFMPEG_URL, ffmpegTmp, report('ffmpeg'))
        await downloadFile(FFPROBE_URL, ffprobeTmp, report('ffprobe'))
        if (statSync(ffmpegTmp).size < 10_000_000 || statSync(ffprobeTmp).size < 10_000_000) {
          throw new Error('The ffmpeg download looks incomplete')
        }
        copyFileSync(ffmpegTmp, ffmpegPath())
        copyFileSync(ffprobeTmp, ffprobePath())
        chmodSync(ffmpegPath(), 0o755)
        chmodSync(ffprobePath(), 0o755)
        rmSync(ffmpegTmp, { force: true })
        rmSync(ffprobeTmp, { force: true })
      } else {
        const zip = join(root, 'ffmpeg-download.zip')
        const extractDir = join(root, 'ffmpeg-extract')
        if (existsSync(zip)) rmSync(zip, { force: true })
        if (existsSync(extractDir)) rmSync(extractDir, { recursive: true, force: true })
        await downloadFile(FFMPEG_URL, zip, (done, total) => {
          this.progress({
            kind: 'ffmpeg',
            phase: 'download',
            percent: total ? Math.min(99, Math.round((done / total) * 100)) : 0,
            message: `Downloading ffmpeg (${(done / 1024 / 1024).toFixed(0)} MB)`
          })
        })
        this.progress({
          kind: 'ffmpeg',
          phase: 'extract',
          percent: 0,
          message: 'Extracting ffmpeg…'
        })
        mkdirSync(extractDir, { recursive: true })
        const script = `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`
        const result = await runCapture(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', script],
          600_000
        )
        if (result.code !== 0) {
          throw new Error(result.stderr.trim() || 'Could not extract the ffmpeg archive')
        }
        this.progress({
          kind: 'ffmpeg',
          phase: 'extract',
          percent: 70,
          message: 'Installing ffmpeg binaries…'
        })
        const foundFfmpeg = findFile(extractDir, 'ffmpeg.exe')
        const foundFfprobe = findFile(extractDir, 'ffprobe.exe')
        if (!foundFfmpeg || !foundFfprobe) {
          throw new Error('The downloaded archive did not contain ffmpeg/ffprobe')
        }
        copyFileSync(foundFfmpeg, ffmpegPath())
        copyFileSync(foundFfprobe, ffprobePath())
        rmSync(zip, { force: true })
        rmSync(extractDir, { recursive: true, force: true })
      }
      this.progress({ kind: 'ffmpeg', phase: 'verify', percent: 100, message: 'ffmpeg installed' })
      this.verified = false
      await this.refresh(true)
      log.info(`ffmpeg installed (${this.status.ffmpeg.version ?? 'unknown version'})`)
      return this.getStatus()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.status.ffmpeg = { ...this.status.ffmpeg, error: message }
      log.error('ffmpeg install failed', error)
      throw error
    } finally {
      this.status.ffmpeg = { ...this.status.ffmpeg, busy: false }
      this.emit('changed', this.getStatus())
    }
  }

  private progress(progress: BinaryProgress): void {
    this.emit('progress', progress)
  }
}

/** Makes sure the managed engine folders exist. */
export function ensureEngineDirs(): void {
  mkdirSync(engineRoot(), { recursive: true })
  mkdirSync(join(ffmpegDir(), 'bin'), { recursive: true })
}
