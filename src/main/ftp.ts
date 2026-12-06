/**
 * PS5 FTP integration. The PS5 runs a small FTP server (port 2121) that accepts
 * anonymous logins by default. Transfers are sequential for reliability, write
 * to temporary names, and upload `info.json` last so a half-finished song is
 * never picked up by Leonida Player.
 */

import { EventEmitter } from 'node:events'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { app } from 'electron'
import { Client } from 'basic-ftp'
import type {
  FtpCredentials,
  FtpSettings,
  FtpTestResult,
  RemoteSong,
  RemoteSnapshot,
  TransferState,
  TransferSummary
} from '../shared/types'
import {
  DEFAULT_FTP_PORT,
  MAX_MP3_BYTES,
  MAX_SONGS,
  describeFtpError,
  getRemoteFolderName,
  isSafeName,
  joinRemote,
  parseArtistTitle,
  parseInfoJson,
  uploadSizeError
} from '../shared/limits'
import type { LibraryService } from './library'
import { listAtPath } from './ftp-path'
import { titleArtistKey } from '../shared/compare'
import { log } from './logger'
import type { SettingsService } from './settings'

function normaliseRoot(root: string): string {
  return `/${root.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}`
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function bufferWriter(chunks: Buffer[]): Writable {
  return new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk))
      callback()
    }
  })
}

async function ensureRemoteRoot(client: Client, root: string): Promise<void> {
  const clean = normaliseRoot(root)
  const segments = clean.split('/').filter(Boolean)
  let current = ''
  for (const segment of segments) {
    if (!isSafeName(segment)) throw new Error('Invalid remote root folder')
    current += `/${segment}`
    try {
      await client.send(`MKD ${current}`)
    } catch {
      // The folder may already exist (550); that is fine.
    }
  }
  await client.cd(clean)
}

async function readRemoteText(
  client: Client,
  remotePath: string,
  limitBytes = 256 * 1024
): Promise<string | null> {
  try {
    const chunks: Buffer[] = []
    let total = 0
    const writer = new Writable({
      write(chunk, _encoding, callback) {
        const buffer = Buffer.from(chunk)
        total += buffer.byteLength
        if (total > limitBytes) {
          callback(new Error('Remote file is too large'))
          return
        }
        chunks.push(buffer)
        callback()
      }
    })
    await client.downloadTo(writer, remotePath)
    return Buffer.concat(chunks).toString('utf8')
  } catch {
    return null
  }
}

async function replaceRemote(client: Client, tmp: string, final: string): Promise<void> {
  try {
    await client.remove(final)
  } catch {
    // The target may not exist yet.
  }
  await client.rename(tmp, final)
}

async function readRemoteBuffer(client: Client, remotePath: string): Promise<Buffer | null> {
  try {
    const chunks: Buffer[] = []
    await client.downloadTo(bufferWriter(chunks), remotePath)
    const buffer = Buffer.concat(chunks)
    return buffer.byteLength ? buffer : null
  } catch {
    return null
  }
}

function emptyTransfer(): TransferState {
  return {
    active: false,
    kind: null,
    current: 0,
    total: 0,
    percent: 0,
    item: null,
    bytesDone: 0,
    bytesTotal: 0,
    speed: 0,
    message: null,
    error: null,
    finishedAt: null
  }
}

export class FtpService extends EventEmitter {
  private canceled = false
  private client: Client | null = null
  private transfer: TransferState = emptyTransfer()
  private cached: RemoteSnapshot | null | undefined = undefined
  private lastEmit = 0

  constructor(
    private readonly settings: SettingsService,
    private readonly library: LibraryService
  ) {
    super()
  }

  getTransfer(): TransferState {
    return structuredClone(this.transfer)
  }

  /** Last successful remote scan, available before (or without) connecting. */
  getCached(): RemoteSnapshot | null {
    if (this.cached === undefined) {
      this.cached = null
      try {
        const file = join(app.getPath('userData'), 'remote-cache.json')
        if (existsSync(file)) {
          const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<RemoteSnapshot>
          if (
            typeof parsed.root === 'string' &&
            Array.isArray(parsed.songs) &&
            (parsed.lastScanAt === null || typeof parsed.lastScanAt === 'number')
          ) {
            this.cached = {
              root: parsed.root,
              songs: parsed.songs,
              error: null,
              lastScanAt: parsed.lastScanAt ?? null,
              // A snapshot read from disk is not a live connection.
              live: false
            }
          }
        }
      } catch (error) {
        log.warn(`Could not read the remote library cache: ${String(error)}`)
      }
    }
    return this.cached ? structuredClone(this.cached) : null
  }

  private saveCached(snapshot: RemoteSnapshot): void {
    this.cached = snapshot
    try {
      writeFileSync(
        join(app.getPath('userData'), 'remote-cache.json'),
        `${JSON.stringify(snapshot)}\n`,
        'utf8'
      )
    } catch (error) {
      log.warn(`Could not save the remote library cache: ${String(error)}`)
    }
  }

  private config(overrides?: FtpCredentials): FtpSettings {
    const current = this.settings.get().ftp
    return {
      host: (overrides?.host ?? current.host).trim(),
      port: Number(overrides?.port ?? current.port) || DEFAULT_FTP_PORT,
      user: overrides?.user ?? current.user,
      password: overrides?.password ?? current.password,
      secure: overrides?.secure ?? current.secure,
      safeFileNames: overrides?.safeFileNames ?? current.safeFileNames,
      remoteRoot: normaliseRoot(overrides?.remoteRoot ?? current.remoteRoot),
      timeoutMs: Number(overrides?.timeoutMs ?? current.timeoutMs) || current.timeoutMs,
      retries: Math.min(
        5,
        Math.max(0, Math.round(Number(overrides?.retries ?? current.retries) || 0))
      )
    }
  }

  private async connect(config: FtpSettings): Promise<Client> {
    if (!config.host) throw new Error('Enter your PS5 IP address first')
    const client = new Client(Math.max(5000, config.timeoutMs))
    client.ftp.verbose = false
    try {
      await client.access({
        host: config.host,
        port: config.port,
        user: config.user || 'anonymous',
        password: config.password || 'anonymous@',
        secure: config.secure
      })
      await ensureRemoteRoot(client, config.remoteRoot)
    } catch (error) {
      try {
        client.close()
      } catch {
        // ignore
      }
      if (this.client === client) this.client = null
      throw error
    }
    this.client = client
    return client
  }

  /** Reconnects up to the configured number of times before giving up. */
  private async connectWithRetry(config: FtpSettings): Promise<Client> {
    let lastError: unknown
    for (let attempt = 0; attempt <= config.retries; attempt++) {
      try {
        return await this.connect(config)
      } catch (error) {
        lastError = error
        if (attempt < config.retries) await delay(500 * (attempt + 1))
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Could not connect to the PS5')
  }

  private async reconnectAfterFailure(
    client: Client,
    config: FtpSettings
  ): Promise<Client | null> {
    try {
      if (!client.closed) client.close()
    } catch {
      // The old connection may already be unusable.
    }
    try {
      return await this.connectWithRetry(config)
    } catch {
      return null
    }
  }

  async test(overrides?: FtpCredentials): Promise<FtpTestResult> {
    const config = this.config(overrides)
    let client: Client | null = null
    this.setTransfer({ active: true, kind: 'test', message: 'Connecting...', error: null })
    try {
      client = await this.connectWithRetry(config)
      const list = await listAtPath(client, config.remoteRoot)
      const folders = list.filter((entry) => entry.isDirectory).length
      const files = list.filter((entry) => entry.isFile).length
      this.setTransfer({
        active: false,
        kind: 'test',
        message: `Connected to ${config.host}:${config.port}`,
        percent: 100,
        finishedAt: Date.now()
      })
      return {
        ok: true,
        message: `Connected. Found ${folders} folder(s) and ${files} file(s) in ${config.remoteRoot}.`
      }
    } catch (error) {
      const message = describeFtpError(error)
      this.setTransfer({
        active: false,
        kind: 'test',
        error: message,
        message: 'Connection failed',
        finishedAt: Date.now()
      })
      log.warn(`FTP test failed: ${message}`)
      return { ok: false, message }
    } finally {
      client?.close()
    }
  }

  async list(overrides?: FtpCredentials): Promise<RemoteSnapshot> {
    const config = this.config(overrides)
    let client: Client | null = null
    try {
      client = await this.connectWithRetry(config)
      const songs: RemoteSong[] = []
      const rootEntries = await listAtPath(client, config.remoteRoot)
      for (const entry of rootEntries) {
        if (entry.name === '.' || entry.name === '..') continue
        const full = joinRemote(config.remoteRoot, entry.name)
        if (!full) continue
        if (entry.isDirectory) {
          let children: Awaited<ReturnType<Client['list']>> = []
          try {
            children = await listAtPath(client, full)
          } catch {
            continue
          }
          const byLower = new Map(children.map((child) => [child.name.toLowerCase(), child]))
          const audio = byLower.get('song.mp3') ?? null
          const cover = byLower.get('cover.jpg') ?? byLower.get('cover.jpeg') ?? byLower.get('cover.png') ?? null
          const info = byLower.get('info.json') ?? null
          let coverUrl: string | undefined
          if (cover) {
            const coverBuffer = await readRemoteBuffer(client, `${full}/${cover.name}`)
            if (coverBuffer) {
              const hash = createHash('sha256').update(coverBuffer).digest('hex')
              const extension = cover.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg'
              const coverDir = join(app.getPath('userData'), 'remote-covers')
              mkdirSync(coverDir, { recursive: true })
              writeFileSync(join(coverDir, `${hash}.${extension}`), coverBuffer)
              coverUrl = `lp-media://remote-cover/${hash}.${extension}`
            }
          }
          let meta: { title: string; artist: string } | null = null
          if (info) {
            const raw = await readRemoteText(client, `${full}/${info.name}`)
            if (raw) meta = parseInfoJson(raw)
          }
          const parsed = parseArtistTitle(entry.name)
          const issues: string[] = []
          if (!audio) issues.push('No song.mp3')
          if (audio && audio.size > MAX_MP3_BYTES) issues.push('Larger than 64 MB')
          if (!isSafeName(entry.name)) issues.push('Invalid folder name')
          songs.push({
            id: entry.name,
            name: entry.name,
            title: meta?.title || parsed.title,
            artist: meta?.artist || parsed.artist,
            kind: 'folder',
            hasAudio: Boolean(audio),
            hasCover: Boolean(cover),
            coverUrl,
            hasInfoJson: Boolean(info),
            sizeBytes: audio?.size ?? 0,
            issues
          })
        } else if (entry.isFile && entry.name.toLowerCase().endsWith('.mp3')) {
          const parsed = parseArtistTitle(entry.name)
          const issues: string[] = []
          if (entry.size > MAX_MP3_BYTES) issues.push('Larger than 64 MB')
          if (!isSafeName(entry.name)) issues.push('Invalid file name')
          songs.push({
            id: entry.name,
            name: entry.name,
            title: parsed.title,
            artist: parsed.artist,
            kind: 'loose',
            hasAudio: true,
            hasCover: false,
            hasInfoJson: false,
            sizeBytes: entry.size,
            issues
          })
        }
      }
      songs.sort((a, b) => a.title.localeCompare(b.title))
      const snapshot: RemoteSnapshot = {
        root: config.remoteRoot,
        songs,
        error: null,
        lastScanAt: Date.now(),
        live: true
      }
      this.saveCached(snapshot)
      return snapshot
    } catch (error) {
      const message = describeFtpError(error)
      log.warn(`FTP list failed: ${message}`)
      const cached = this.getCached()
      return {
        root: config.remoteRoot,
        songs: cached && cached.root === config.remoteRoot ? cached.songs : [],
        error: message,
        lastScanAt: cached?.lastScanAt ?? null,
        live: false
      }
    } finally {
      client?.close()
    }
  }

  cancel(): void {
    this.canceled = true
    try {
      this.client?.close()
    } catch {
      // ignore
    }
    // Mark the transfer finished right away so the UI never appears stuck
    // waiting for an in-flight FTP command to time out. The running operation
    // still stops at its next cancellation check.
    this.setTransfer({
      active: false,
      percent: this.transfer.percent,
      error: 'Transfer cancelled',
      message: 'Cancelled',
      speed: 0,
      finishedAt: Date.now()
    })
  }

  async upload(songIds: string[], overwrite = true): Promise<TransferSummary> {
    const config = this.config()
    const snapshot = this.library.snapshot()
    // An explicit selection means "upload these, even if the PS5 already has a
    // song with the same title": the user may have renamed the local folder and
    // still needs the new folder (and its new audio) on the PS5.
    const explicit = songIds.length > 0
    const selected = snapshot.songs.filter((song) =>
      explicit ? songIds.includes(song.id) : song.status !== 'invalid'
    )
    if (!selected.length) {
      return { ok: false, completed: 0, failed: 0, message: 'No uploadable songs selected' }
    }
    this.canceled = false
    this.begin('upload', selected.length)
    let client: Client | null = null
    let completed = 0
    let failed = 0
    let skipped = 0
    let blocked = 0
    let lastError = ''
    try {
      client = await this.connectWithRetry(config)
      const remote = await this.remoteSummary(client, config.remoteRoot)
      let remoteCount = remote.count
      const existing = remote.ids
      const remoteKeys = remote.keys
      for (const song of selected) {
        if (this.canceled) throw new Error('Transfer cancelled')
        const dir = this.library.songDir(song.id)
        if (!dir) {
          failed += 1
          continue
        }
        const remoteFolderName = getRemoteFolderName(song.folderName, config.safeFileNames)
        const localKey = titleArtistKey(song.title, song.artist)
        if (!explicit && !existing.has(remoteFolderName) && remoteKeys.has(localKey)) {
          skipped += 1
          this.updateTransfer({ item: song.title, message: 'Already on PS5' })
          this.updateTransfer({ current: completed + skipped + failed })
          continue
        }
        if (!existing.has(remoteFolderName) && remoteCount >= MAX_SONGS) {
          // Everything still queued after this song cannot be sent.
          blocked = selected.length - completed - skipped - failed
          break
        }
        const remoteFolder = joinRemote(config.remoteRoot, remoteFolderName)
        if (!remoteFolder) {
          failed += 1
          continue
        }
        this.updateTransfer({ item: song.title, message: 'Uploading' })
        try {
          const wasPresent = existing.has(remoteFolderName)
          await this.uploadSong(client, dir, remoteFolder, song.title, song.artist, overwrite)
          completed += 1
          existing.add(remoteFolderName)
          if (!wasPresent && remoteCount < MAX_SONGS) remoteCount += 1
        } catch (error) {
          failed += 1
          lastError = describeFtpError(error)
          log.error(`Upload failed for ${song.id}`, error)
          if (this.canceled) throw error
          // A single bad song should not stop the rest, but reconnect if needed.
          const replacement = await this.reconnectAfterFailure(client, config)
          if (!replacement) break
          client = replacement
        }
        this.updateTransfer({ current: completed + skipped + failed })
      }
      const parts: string[] = []
      if (completed) parts.push(`Uploaded ${completed} song(s)`)
      if (skipped) parts.push(`Skipped ${skipped} song(s) already on the PS5`)
      if (blocked) parts.push(`${blocked} not sent: the PS5 is full (${MAX_SONGS} songs)`)
      if (failed) parts.push(`${failed} failed`)
      const message = `${parts.join('; ')}${failed > 0 && lastError ? `: ${lastError}` : ''}`
      this.finish('upload', message, failed > 0 || blocked > 0)
      this.emit('changed')
      return { ok: failed === 0 && blocked === 0, completed, failed, message }
    } catch (error) {
      const message = this.canceled
        ? 'Transfer cancelled'
        : describeFtpError(error)
      this.finish('upload', message, true)
      log.error('FTP upload failed', error)
      const abandoned = Math.max(0, selected.length - completed - skipped - failed)
      return { ok: false, completed, failed: failed + abandoned, message }
    } finally {
      client?.close()
    }
  }

  private async uploadSong(
    client: Client,
    localDir: string,
    remoteFolder: string,
    title: string,
    artist: string,
    overwrite: boolean
  ): Promise<void> {
    try {
      await client.send(`MKD ${remoteFolder}`)
    } catch {
      // exists
    }
    const audioSource = join(localDir, 'song.mp3')
    if (!existsSync(audioSource)) throw new Error('Local song.mp3 is missing')
    const audioRemote = `${remoteFolder}/song.mp3`
    if (!overwrite) {
      const present = await client.size(audioRemote).catch(() => null)
      if (present !== null) return
    }
    await this.uploadFile(client, audioSource, `${audioRemote}.part`, audioRemote)

    const cover = ['cover.jpg', 'cover.jpeg', 'cover.png']
      .map((name) => join(localDir, name))
      .find((path) => existsSync(path))
    if (cover) {
      await this.uploadFile(client, cover, `${remoteFolder}/cover.jpg.part`, `${remoteFolder}/cover.jpg`)
    }

    const info = `${JSON.stringify({ title, artist }, null, 2)}\n`
    const infoBuffer = Buffer.from(info, 'utf8')
    await this.uploadVerified(
      client,
      Readable.from([infoBuffer]),
      infoBuffer.byteLength,
      `${remoteFolder}/info.json.part`,
      `${remoteFolder}/info.json`,
      'info.json'
    )
  }

  private async uploadFile(
    client: Client,
    local: string,
    remoteTmp: string,
    remoteFinal: string
  ): Promise<void> {
    await this.uploadVerified(
      client,
      local,
      statSync(local).size,
      remoteTmp,
      remoteFinal,
      basename(local)
    )
  }

  private async uploadVerified(
    client: Client,
    source: string | Readable,
    expectedSize: number,
    remoteTmp: string,
    remoteFinal: string,
    fileName: string
  ): Promise<void> {
    const localSizeError = uploadSizeError(expectedSize, expectedSize)
    if (localSizeError) throw new Error(`Refusing to upload ${fileName}: ${localSizeError}`)

    await client.uploadFrom(source, remoteTmp)

    let remoteSize: number
    try {
      remoteSize = await client.size(remoteTmp)
    } catch (error) {
      throw new Error(
        `Could not verify ${fileName} on the PS5: ${describeFtpError(error)}. ` +
          'The final PS5 file was left unchanged.'
      )
    }

    const remoteSizeError = uploadSizeError(expectedSize, remoteSize)
    if (remoteSizeError) {
      throw new Error(
        `Upload verification failed for ${fileName}: ${remoteSizeError} ` +
          'The final PS5 file was left unchanged.'
      )
    }

    await replaceRemote(client, remoteTmp, remoteFinal)
  }

  async download(remoteIds: string[]): Promise<TransferSummary> {
    const config = this.config()
    this.canceled = false
    this.begin('download', Math.max(1, remoteIds.length))
    let client: Client | null = null
    let completed = 0
    let failed = 0
    let skipped = 0
    let lastError = ''
    const staging = join(app.getPath('userData'), 'ftp-staging', randomBytes(4).toString('hex'))
    try {
      client = await this.connectWithRetry(config)
      const list = await listAtPath(client, config.remoteRoot)
      const ids = remoteIds.length
        ? remoteIds
        : list
            .filter((entry) => entry.isDirectory || (entry.isFile && entry.name.toLowerCase().endsWith('.mp3')))
            .map((entry) => entry.name)
      this.updateTransfer({ total: ids.length })
      mkdirSync(staging, { recursive: true })
      for (const id of ids) {
        if (this.canceled) throw new Error('Transfer cancelled')
        if (!isSafeName(id)) {
          failed += 1
          continue
        }
        const remotePath = joinRemote(config.remoteRoot, id)
        if (!remotePath) {
          failed += 1
          continue
        }
        this.updateTransfer({ item: id, message: 'Downloading' })
        const itemDir = join(staging, randomBytes(4).toString('hex'))
        mkdirSync(itemDir, { recursive: true })
        try {
          let alreadyExists = false
          const info = await client.list(remotePath).catch(() => null)
          if (info) {
            const byLower = new Map(info.map((entry) => [entry.name.toLowerCase(), entry]))
            const audio = byLower.get('song.mp3')
            if (!audio) throw new Error('No song.mp3 in this folder')
            const localAudio = join(itemDir, 'song.mp3')
            await this.downloadTo(client, `${remotePath}/song.mp3`, localAudio)
            const coverName = ['cover.jpg', 'cover.jpeg', 'cover.png'].find((name) => byLower.has(name))
            let coverBuffer: Buffer | undefined
            if (coverName) {
              coverBuffer =
                (await readRemoteBuffer(client, `${remotePath}/${coverName}`)) ?? undefined
            }
            const infoName = byLower.get('info.json')
            let meta: { title: string; artist: string } | null = null
            if (infoName) {
              const raw = await readRemoteText(client, `${remotePath}/${infoName.name}`)
              if (raw) meta = parseInfoJson(raw)
            }
            const parsed = parseArtistTitle(id)
            const imported = await this.library.importPaths([localAudio], {
              title: meta?.title ?? parsed.title,
              artist: meta?.artist ?? parsed.artist,
              coverBuffer
            })
            alreadyExists = imported.some((result) => result.skipped)
          } else {
            const localAudio = join(itemDir, `${id.replace(/[^\w.-]+/g, '_') || 'song'}.mp3`)
            await this.downloadTo(client, remotePath, localAudio)
            const parsed = parseArtistTitle(id)
            const imported = await this.library.importPaths([localAudio], {
              title: parsed.title,
              artist: parsed.artist
            })
            alreadyExists = imported.some((result) => result.skipped)
          }
          if (alreadyExists) {
            skipped += 1
          } else {
            completed += 1
          }
        } catch (error) {
          failed += 1
          lastError = describeFtpError(error)
          log.error(`FTP download failed for ${id}`, error)
          const replacement = await this.reconnectAfterFailure(client, config)
          if (!replacement) break
          client = replacement
        } finally {
          try {
            rmSync(itemDir, { recursive: true, force: true })
          } catch {
            // ignore
          }
        }
        this.updateTransfer({ current: completed + skipped + failed })
      }
      const parts: string[] = []
      if (completed) parts.push(`Imported ${completed} song(s)`)
      if (skipped) parts.push(`Skipped ${skipped} song(s) already in the local library`)
      if (failed) parts.push(`${failed} failed`)
      const message = `${parts.join('; ')}${lastError ? `: ${lastError}` : ''}`
      this.finish('download', message, failed > 0)
      return { ok: failed === 0, completed, failed, message }
    } catch (error) {
      const message = this.canceled
        ? 'Transfer cancelled'
        : describeFtpError(error)
      this.finish('download', message, true)
      log.error('FTP download failed', error)
      return { ok: false, completed, failed: Math.max(failed, 1), message }
    } finally {
      client?.close()
      try {
        await rm(staging, { recursive: true, force: true })
      } catch {
        // ignore
      }
    }
  }

  private async downloadTo(client: Client, remotePath: string, localPath: string): Promise<void> {
    await client.downloadTo(localPath, remotePath)
  }

  async remove(remoteIds: string[]): Promise<TransferSummary> {
    const config = this.config()
    if (!remoteIds.length) {
      return { ok: false, completed: 0, failed: 0, message: 'No remote songs selected' }
    }
    this.canceled = false
    this.begin('delete', remoteIds.length)
    let client: Client | null = null
    let completed = 0
    let failed = 0
    let lastError = ''
    try {
      client = await this.connectWithRetry(config)
      for (const id of remoteIds) {
        if (this.canceled) throw new Error('Transfer cancelled')
        const target = joinRemote(config.remoteRoot, id)
        if (!target) {
          failed += 1
          continue
        }
        this.updateTransfer({ item: id, message: 'Deleting' })
        try {
          const info = await client.list(target).catch(() => null)
          if (info) {
            await client.removeDir(target)
          } else {
            await client.remove(target)
          }
          completed += 1
        } catch (error) {
          failed += 1
          lastError = describeFtpError(error)
          if (this.canceled) throw error
          const replacement = await this.reconnectAfterFailure(client, config)
          if (!replacement) break
          client = replacement
        }
        this.updateTransfer({ current: completed + failed })
      }
      const message = failed
        ? `Removed ${completed} song(s); ${failed} failed${lastError ? `: ${lastError}` : ''}`
        : `Removed ${completed} song(s) from the PS5`
      this.finish('delete', message, failed > 0)
      return { ok: failed === 0, completed, failed, message }
    } catch (error) {
      const message = this.canceled
        ? 'Transfer cancelled'
        : describeFtpError(error)
      this.finish('delete', message, true)
      return { ok: false, completed, failed: Math.max(failed, 1), message }
    } finally {
      client?.close()
    }
  }

  private async remoteSummary(
    client: Client,
    root: string
  ): Promise<{ count: number; ids: Set<string>; keys: Set<string> }> {
    const list = await listAtPath(client, root)
    const ids = new Set<string>()
    const keys = new Set<string>()
    let count = 0
    for (const entry of list) {
      if (entry.name === '.' || entry.name === '..') continue
      if (entry.isDirectory || (entry.isFile && entry.name.toLowerCase().endsWith('.mp3'))) {
        count += 1
        ids.add(entry.name)
        if (entry.isDirectory) {
          const folderPath = joinRemote(root, entry.name)
          if (!folderPath) continue
          const children = await client.list(folderPath).catch(() => [])
          const byLower = new Map(children.map((child) => [child.name.toLowerCase(), child]))
          const info = byLower.get('info.json')
          if (info) {
            const raw = await readRemoteText(client, `${folderPath}/${info.name}`)
            const meta = raw ? parseInfoJson(raw) : null
            if (meta) keys.add(titleArtistKey(meta.title, meta.artist))
          }
        } else {
          const parsed = parseArtistTitle(entry.name)
          keys.add(titleArtistKey(parsed.title, parsed.artist))
        }
      }
    }
    return { count, ids, keys }
  }

  private begin(kind: TransferState['kind'], total: number): void {
    this.transfer = {
      ...emptyTransfer(),
      active: true,
      kind,
      total,
      message: kind === 'upload' ? 'Preparing upload...' : kind === 'download' ? 'Preparing download...' : 'Deleting...'
    }
    this.emitTransfer(true)
  }

  private updateTransfer(patch: Partial<TransferState>): void {
    this.transfer = { ...this.transfer, ...patch }
    if (patch.bytesDone !== undefined || patch.bytesTotal !== undefined) {
      const total = this.transfer.bytesTotal
      if (total > 0) this.transfer.percent = Math.min(99, Math.round((this.transfer.bytesDone / total) * 100))
    } else if (this.transfer.total > 0) {
      this.transfer.percent = Math.min(
        99,
        Math.round((this.transfer.current / this.transfer.total) * 100)
      )
    }
    this.emitTransfer(false)
  }

  private finish(kind: TransferState['kind'], message: string, error: boolean): void {
    this.transfer = {
      ...this.transfer,
      active: false,
      kind,
      percent: error ? this.transfer.percent : 100,
      message,
      error: error ? message : null,
      speed: 0,
      finishedAt: Date.now()
    }
    this.client = null
    this.emitTransfer(true)
  }

  private setTransfer(patch: Partial<TransferState>): void {
    this.transfer = { ...this.transfer, ...patch }
    this.emitTransfer(true)
  }

  private emitTransfer(force: boolean): void {
    const now = Date.now()
    if (!force && now - this.lastEmit < 250) return
    this.lastEmit = now
    this.emit('transfer', this.getTransfer())
  }

}
