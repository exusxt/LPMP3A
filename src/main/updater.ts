/**
 * App updates through electron-updater. Installed (NSIS) builds self-update;
 * portable builds cannot be replaced while running, so they are pointed at the
 * release page instead. Development builds report that updates are unavailable.
 */

import { EventEmitter } from 'node:events'
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../shared/types'
import { log } from './logger'

const RELEASES_URL = 'https://github.com/exusxt/LPMP3A/releases/latest'

function isPortable(): boolean {
  // electron-updater can only replace an AppImage on Linux; a .deb is updated
  // through the package manager, so it is treated like a portable build.
  if (process.platform === 'linux' && !process.env.APPIMAGE) return true
  return Boolean(
    process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR
  )
}

export class UpdateService extends EventEmitter {
  private state: UpdateState = { status: 'idle' }

  constructor() {
    super()
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking' }))
    autoUpdater.on('update-available', (info) =>
      this.set({ status: 'available', version: info.version, releaseUrl: RELEASES_URL })
    )
    autoUpdater.on('update-not-available', () => this.set({ status: 'up-to-date' }))
    autoUpdater.on('download-progress', (progress) =>
      this.set({ status: 'downloading', percent: Math.round(progress.percent) })
    )
    autoUpdater.on('update-downloaded', (info) =>
      this.set({ status: 'downloaded', version: info.version })
    )
    autoUpdater.on('error', (error) =>
      this.set({ status: 'error', error: error?.message ?? 'Update check failed' })
    )
  }

  getState(): UpdateState {
    return { ...this.state, releaseUrl: RELEASES_URL, portable: isPortable() }
  }

  private set(state: UpdateState): void {
    this.state = { ...this.state, ...state }
    this.emit('changed', this.getState())
  }

  async check(): Promise<UpdateState> {
    if (!app.isPackaged) {
      this.set({
        status: 'error',
        error: 'Updates are only available in packaged builds'
      })
      return this.getState()
    }
    if (isPortable()) {
      this.set({ status: 'available', releaseUrl: RELEASES_URL })
      return this.getState()
    }
    try {
      this.set({ status: 'checking' })
      await autoUpdater.checkForUpdates()
    } catch (error) {
      log.error('Update check failed', error)
      this.set({
        status: 'error',
        error: error instanceof Error ? error.message : String(error)
      })
    }
    return this.getState()
  }

  async download(): Promise<UpdateState> {
    if (isPortable() || !app.isPackaged) {
      this.set({ status: 'available' })
      return this.getState()
    }
    try {
      this.set({ status: 'downloading', percent: 0 })
      await autoUpdater.downloadUpdate()
    } catch (error) {
      this.set({
        status: 'error',
        error: error instanceof Error ? error.message : String(error)
      })
    }
    return this.getState()
  }

  install(): void {
    if (!app.isPackaged || isPortable()) return
    autoUpdater.quitAndInstall()
  }
}

export { RELEASES_URL }
