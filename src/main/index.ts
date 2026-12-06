/**
 * Electron main entry: app lifecycle, window creation, IPC surface and the
 * wiring that turns service events into renderer notifications.
 */

import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } from 'electron'
import { join } from 'node:path'
import { AUDIO_EXTENSIONS } from '../shared/limits'
import type {
  AppSettings,
  CoverSource,
  FtpCredentials,
  SongUpdate,
  TransferState
} from '../shared/types'
import type { CoverRequest, EnqueueItem } from '../shared/api'
import { SettingsService } from './settings'
import { EngineService, ensureEngineDirs } from './engine'
import { LibraryService } from './library'
import { DownloadService, cleanStaging } from './downloads'
import { FtpService } from './ftp'
import { UsbService } from './usb'
import { UpdateService } from './updater'
import { registerMediaProtocol, registerMediaScheme } from './media'
import { log } from './logger'

registerMediaScheme()

let mainWindow: BrowserWindow | null = null
let settings: SettingsService
let engine: EngineService
let library: LibraryService
let downloads: DownloadService
let ftp: FtpService
let usb: UsbService
let updater: UpdateService

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

function installMenu(): void {
  // macOS needs an application menu for Cmd+Q, copy/paste and window shortcuts.
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'windowMenu' }
    ])
  )
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    frame: false,
    backgroundColor: '#0b1020',
    title: 'LPMP3A',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false))

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) event.preventDefault()
  })
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return
      log.error(`Renderer failed to load ${validatedURL} (${errorCode}): ${errorDescription}`)
    }
  )
  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    log.error(`Preload script failed: ${preloadPath}`, error)
  })
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log.error(`Renderer process gone: ${details.reason} (exit code ${details.exitCode})`)
  })
  mainWindow.webContents.on('console-message', (details) => {
    const location = `${details.sourceId}:${details.lineNumber}`
    if (details.level === 'error') log.error(`[renderer] ${details.message} (${location})`)
    else if (details.level === 'warning') log.warn(`[renderer] ${details.message} (${location})`)
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function registerWindowIpc(): void {
  ipcMain.on('window:minimize', () => mainWindow?.minimize())
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  })
  ipcMain.on('window:close', () => mainWindow?.close())

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    libraryDir: settings.get().libraryDir,
    logsDir: log.dir(),
    engineDir: join(app.getPath('userData'), 'engine'),
    userDataDir: app.getPath('userData'),
    isPackaged: app.isPackaged,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR)
  }))
  ipcMain.handle('app:open-path', async (_event, path: string) => {
    if (typeof path === 'string' && path) await shell.openPath(path)
  })
  ipcMain.handle('app:open-external', async (_event, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) await shell.openExternal(url)
  })
  ipcMain.handle('app:clipboard-read', () => clipboard.readText())
  ipcMain.handle('app:clipboard-write', (_event, text: string) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })
  ipcMain.handle('app:pick-folder', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a folder',
      defaultPath: settings.get().libraryDir,
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
  ipcMain.handle('app:pick-usb-root', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select the USB drive root',
      properties: ['openDirectory']
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
  ipcMain.handle('app:pick-audio', async () => {
    if (!mainWindow) return []
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Add music',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Audio files', extensions: AUDIO_EXTENSIONS.map((ext) => ext.slice(1)) },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    return result.canceled ? [] : result.filePaths
  })
  ipcMain.handle('app:pick-image', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose cover art',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }]
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
}

function registerServiceIpc(): void {
  ipcMain.handle('settings:get', () => settings.get())
  ipcMain.handle('settings:update', async (_event, patch: Partial<AppSettings>) => {
    const before = settings.get().libraryDir
    const next = settings.update(patch ?? {})
    if (next.libraryDir !== before) void library.scan()
    return next
  })

  ipcMain.handle('library:snapshot', () => library.snapshot())
  ipcMain.handle('library:scan', () => library.scan())
  ipcMain.handle('library:import', (_event, paths: string[]) =>
    library.importPaths(Array.isArray(paths) ? paths : [])
  )
  ipcMain.handle('library:get', (_event, id: string) => library.getSong(id))
  ipcMain.handle('library:update', (_event, id: string, update: SongUpdate) =>
    library.updateSong(id, update ?? {})
  )
  ipcMain.handle('library:remove', async (_event, id: string) => {
    await library.deleteSong(id)
  })
  ipcMain.handle('library:set-cover', (_event, id: string, source: CoverRequest) =>
    library.setCover(id, source)
  )
  ipcMain.handle('library:replace-audio', (_event, id: string, file: string) =>
    library.replaceAudio(id, file)
  )
  ipcMain.handle('library:open-folder', async (_event, id: string) => {
    const dir = library.songDir(id)
    if (dir) await shell.openPath(dir)
  })

  ipcMain.handle('downloads:list', () => downloads.list())
  ipcMain.handle('downloads:probe', (_event, url: string) => downloads.probe(url))
  ipcMain.handle('downloads:enqueue', (_event, items: EnqueueItem[]) =>
    downloads.enqueue(Array.isArray(items) ? items : [])
  )
  ipcMain.handle('downloads:pause', (_event, id: string) => downloads.pause(id))
  ipcMain.handle('downloads:resume', (_event, id: string) => downloads.resume(id))
  ipcMain.handle('downloads:cancel', (_event, id: string) => downloads.cancel(id))
  ipcMain.handle('downloads:retry', (_event, id: string) => downloads.retry(id))
  ipcMain.handle('downloads:remove', (_event, id: string) => downloads.remove(id))
  ipcMain.handle('downloads:clear', () => downloads.clearFinished())

  ipcMain.handle('engine:status', () => engine.getStatus())
  ipcMain.handle('engine:refresh', () => engine.refresh(true))
  ipcMain.handle('engine:install-ytdlp', () => engine.installYtdlp())
  ipcMain.handle('engine:install-ffmpeg', () => engine.installFfmpeg())

  ipcMain.handle('ftp:test', (_event, credentials?: FtpCredentials) => ftp.test(credentials))
  ipcMain.handle('ftp:list', (_event, credentials?: FtpCredentials) => ftp.list(credentials))
  ipcMain.handle('ftp:cached', () => ftp.getCached())
  ipcMain.handle('ftp:upload', (_event, songIds: string[], overwrite?: boolean) =>
    ftp.upload(Array.isArray(songIds) ? songIds : [], overwrite !== false)
  )
  ipcMain.handle('ftp:download', (_event, remoteIds: string[]) =>
    ftp.download(Array.isArray(remoteIds) ? remoteIds : [])
  )
  ipcMain.handle('ftp:remove', (_event, remoteIds: string[]) =>
    ftp.remove(Array.isArray(remoteIds) ? remoteIds : [])
  )
  ipcMain.handle('ftp:cancel', () => ftp.cancel())
  ipcMain.handle('ftp:transfer', () => ftp.getTransfer())

  ipcMain.handle('usb:prepare', (_event, songIds: string[], driveRoot: string) =>
    usb.prepare(Array.isArray(songIds) ? songIds.filter((id) => typeof id === 'string') : [], driveRoot)
  )
  ipcMain.handle('usb:cancel', () => usb.cancel())
  ipcMain.handle('usb:transfer', () => usb.getTransfer())

  ipcMain.handle('updater:state', () => updater.getState())
  ipcMain.handle('updater:check', () => updater.check())
  ipcMain.handle('updater:download', () => updater.download())
  ipcMain.on('updater:install', () => updater.install())
}

function wireEvents(): void {
  library.on('changed', (snapshot) => {
    broadcast('library:changed', snapshot)
    broadcast('ftp:changed', { reason: 'library' })
  })
  library.on('import-progress', (progress) => broadcast('library:scan', progress))
  downloads.on('changed', (jobs) => broadcast('downloads:changed', jobs))
  engine.on('changed', (status) => broadcast('engine:changed', status))
  engine.on('progress', (progress) => broadcast('engine:progress', progress))
  ftp.on('transfer', (state: TransferState) => broadcast('transfer:changed', state))
  usb.on('progress', (state) => broadcast('usb:progress', state))
  ftp.on('changed', () => broadcast('ftp:changed', { reason: 'remote' }))
  updater.on('changed', (state) => broadcast('update:changed', state))
}

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  void app.whenReady().then(async () => {
    app.setAppUserModelId('com.exusxt.lpmp3a')
    installMenu()
    ensureEngineDirs()
    settings = new SettingsService()
    engine = new EngineService()
    library = new LibraryService(settings)
    downloads = new DownloadService(engine, library)
    ftp = new FtpService(settings, library)
    usb = new UsbService(library, settings)
    updater = new UpdateService()
    registerWindowIpc()
    registerServiceIpc()
    wireEvents()
    registerMediaProtocol(library)
    createWindow()
    log.info(`LPMP3A ${app.getVersion()} started; library at ${settings.get().libraryDir}`)
    void updater.check().catch((error) => log.warn(`Startup update check failed: ${String(error)}`))

    void engine
      .refresh(true)
      .then(() => engine.autoUpdateYtdlp())
      .catch((error) => log.warn(`Engine startup check failed: ${String(error)}`))
    void cleanStaging()
    void library.scan()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  log.info('App quitting')
})

process.on('uncaughtException', (error) => {
  log.error('Uncaught exception', error)
})
process.on('unhandledRejection', (error) => {
  log.error('Unhandled rejection', error)
})

// Silence unused-import warnings for types re-exported only in declarations.
export type { CoverSource }
