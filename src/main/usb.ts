import { EventEmitter } from 'node:events'
import { randomBytes } from 'node:crypto'
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { MAX_MP3_BYTES, getRemoteFolderName, isSafeName } from '../shared/limits'
import type {
  LibrarySnapshot,
  LibrarySong,
  UsbExportResult,
  UsbExportState
} from '../shared/types'
import { log } from './logger'

interface UsbLibrary {
  root(): string
  snapshot(): LibrarySnapshot
  songDir(id: string): string | null
}

interface UsbSettings {
  get(): { ftp: { safeFileNames: boolean } }
}

function emptyTransfer(): UsbExportState {
  return {
    active: false,
    current: 0,
    total: 0,
    percent: 0,
    item: null,
    message: null,
    error: null,
    copied: 0,
    skipped: 0,
    failed: 0
  }
}

function isWithin(parent: string, child: string): boolean {
  const path = relative(parent, child)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? String((error as NodeJS.ErrnoException).code)
    : undefined
}

export class UsbService extends EventEmitter {
  private canceled = false
  private transfer = emptyTransfer()

  constructor(
    private readonly library: UsbLibrary,
    private readonly settings: UsbSettings
  ) {
    super()
  }

  getTransfer(): UsbExportState {
    return structuredClone(this.transfer)
  }

  cancel(): void {
    if (!this.transfer.active) return
    this.canceled = true
    this.update({ message: 'Stopping after the current song…' })
  }

  async prepare(songIds: string[], selectedDriveRoot: string): Promise<UsbExportResult> {
    if (this.transfer.active) throw new Error('A USB preparation is already running')
    if (!Array.isArray(songIds) || !songIds.length) throw new Error('Select at least one ready song')
    if (typeof selectedDriveRoot !== 'string' || !isAbsolute(selectedDriveRoot)) {
      throw new Error('Select the root folder of a USB drive')
    }

    const driveRoot = resolve(selectedDriveRoot)
    const driveStat = await stat(driveRoot)
    if (!driveStat.isDirectory()) throw new Error('The selected USB location is not a folder')

    const targetRoot = resolve(driveRoot, 'data', 'leonida', 'player')
    if (isWithin(resolve(this.library.root()), targetRoot)) {
      throw new Error('Choose a USB drive outside the local library folder')
    }

    const songsById = new Map(this.library.snapshot().songs.map((song) => [song.id, song]))
    const uniqueIds = [...new Set(songIds)]
    const songs: LibrarySong[] = uniqueIds.map((id) => {
      const song = songsById.get(id)
      if (!song || song.status === 'invalid') {
        throw new Error('One or more selected songs are no longer ready')
      }
      return song
    })
    if (songs.length > 256) throw new Error('Prepare at most 256 songs at a time')

    const safeNames = this.settings.get().ftp.safeFileNames
    const targetNames = songs.map((song) => getRemoteFolderName(song.folderName, safeNames))
    const nameCounts = new Map<string, number>()
    for (const name of targetNames) {
      const key = name.toLowerCase()
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1)
    }

    this.canceled = false
    this.transfer = {
      ...emptyTransfer(),
      active: true,
      total: songs.length,
      message: 'Preparing songs for USB'
    }
    this.emitProgress()

    let copied = 0
    let skipped = 0
    let failed = 0
    let lastError = ''
    try {
      await mkdir(targetRoot, { recursive: true })
      for (let index = 0; index < songs.length; index += 1) {
        const song = songs[index]
        const targetName = targetNames[index]
        if (!song || !targetName) throw new Error('Could not resolve a selected song folder')
        if (this.canceled) break

        this.update({ item: song.title, message: 'Copying to USB' })
        if (!isSafeName(targetName)) {
          failed += 1
          lastError = `${song.folderName} is not a valid folder name`
        } else if ((nameCounts.get(targetName.toLowerCase()) ?? 0) > 1) {
          failed += 1
          lastError = `Safe naming creates a duplicate folder name: ${targetName}`
        } else {
          const targetDir = join(targetRoot, targetName)
          let tempDir: string | null = null
          try {
            try {
              const existing = await stat(targetDir)
              if (!existing.isDirectory()) throw new Error(`${targetName} already exists and is not a folder`)
              skipped += 1
              lastError = `${targetName} already exists on the USB drive`
            } catch (error) {
              if (errorCode(error) !== 'ENOENT') throw error
              const sourceDir = this.library.songDir(song.id)
              if (!sourceDir) throw new Error('Local song folder could not be found')
              tempDir = join(targetRoot, `.lpmp3a-usb-${randomBytes(6).toString('hex')}`)
              await mkdir(tempDir)
              await this.copySongFiles(sourceDir, tempDir, song)
              if (this.canceled) break
              try {
                await rename(tempDir, targetDir)
                tempDir = null
                copied += 1
              } catch (renameError) {
                if (['EEXIST', 'ENOTEMPTY'].includes(errorCode(renameError) ?? '')) {
                  skipped += 1
                  lastError = `${targetName} already exists on the USB drive`
                } else {
                  throw renameError
                }
              }
            }
          } catch (error) {
            if (this.canceled) break
            failed += 1
            lastError = `${song.title}: ${errorMessage(error)}`
            log.warn(`Could not prepare ${song.folderName} for USB: ${errorMessage(error)}`)
          } finally {
            if (tempDir) {
              try {
                await rm(tempDir, { recursive: true, force: true })
              } catch (error) {
                log.warn(`Could not remove USB staging folder ${tempDir}: ${errorMessage(error)}`)
              }
            }
          }
        }

        this.update({
          current: index + 1,
          percent: Math.round(((index + 1) / songs.length) * 100),
          copied,
          skipped,
          failed
        })
      }
    } catch (error) {
      failed += Math.max(0, songs.length - copied - skipped - failed)
      lastError = errorMessage(error)
      log.error(`USB preparation failed: ${lastError}`)
    }

    const canceled = this.canceled
    const parts: string[] = []
    if (copied) parts.push(`Prepared ${copied} song(s)`)
    if (skipped) parts.push(`Skipped ${skipped} existing song folder(s)`)
    if (failed) parts.push(`${failed} failed`)
    const message = canceled
      ? `${parts.join('; ') || 'No songs copied'}; cancelled`
      : parts.join('; ') || 'No songs copied'
    this.update({
      active: false,
      current: Math.min(this.transfer.total, copied + skipped + failed),
      percent: canceled ? this.transfer.percent : 100,
      item: null,
      message,
      error: failed ? lastError : null,
      copied,
      skipped,
      failed
    })

    return { ok: failed === 0 && !canceled, copied, skipped, failed, message }
  }

  private async copySongFiles(sourceDir: string, targetDir: string, song: LibrarySong): Promise<void> {
    const files = await readdir(sourceDir)
    const byLower = new Map(files.map((file) => [file.toLowerCase(), file]))
    const audioName = byLower.get('song.mp3')
    if (!audioName) throw new Error('Local song.mp3 is missing')
    await this.copyVerified(join(sourceDir, audioName), join(targetDir, 'song.mp3'), true)

    const coverName = ['cover.jpg', 'cover.jpeg', 'cover.png'].find((name) => byLower.has(name))
    if (coverName) {
      const sourceCover = byLower.get(coverName)
      if (sourceCover) await this.copyVerified(join(sourceDir, sourceCover), join(targetDir, 'cover.jpg'), false)
    }

    await writeFile(
      join(targetDir, 'info.json'),
      `${JSON.stringify({ title: song.title, artist: song.artist }, null, 2)}\n`,
      'utf8'
    )
  }

  private async copyVerified(source: string, destination: string, isAudio: boolean): Promise<void> {
    const sourceStat = await stat(source)
    if (!sourceStat.isFile() || sourceStat.size <= 0) {
      if (isAudio) throw new Error('Local song.mp3 is empty or invalid')
      return
    }
    if (isAudio && sourceStat.size > MAX_MP3_BYTES) {
      throw new Error('Local song.mp3 is larger than 64 MB')
    }
    await copyFile(source, destination)
    const destinationStat = await stat(destination)
    if (destinationStat.size !== sourceStat.size) {
      throw new Error(`USB copy size mismatch for ${source.split(/[\\/]/).pop()}`)
    }
  }

  private update(patch: Partial<UsbExportState>): void {
    this.transfer = { ...this.transfer, ...patch }
    this.emitProgress()
  }

  private emitProgress(): void {
    this.emit('progress', this.getTransfer())
  }
}
