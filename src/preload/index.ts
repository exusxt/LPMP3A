/** Secure contextBridge surface. The renderer never receives Node access. */

import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { LpApi } from '../shared/api'
import type { EventChannel } from '../shared/types'

const EVENT_CHANNELS: EventChannel[] = [
  'library:changed',
  'library:scan',
  'downloads:changed',
  'engine:changed',
  'engine:progress',
  'transfer:changed',
  'usb:progress',
  'update:changed',
  'ftp:changed'
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const invoke = (channel: string, ...args: unknown[]): Promise<any> =>
  ipcRenderer.invoke(channel, ...args)

const api: LpApi = {
  app: {
    info: () => invoke('app:info'),
    readClipboardText: () => invoke('app:clipboard-read'),
    writeClipboardText: (text) => invoke('app:clipboard-write', text),
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    openPath: (path) => invoke('app:open-path', path),
    openExternal: (url) => invoke('app:open-external', url),
    pickFolder: () => invoke('app:pick-folder'),
    pickUsbRoot: () => invoke('app:pick-usb-root'),
    pickAudioFiles: () => invoke('app:pick-audio'),
    pickImage: () => invoke('app:pick-image'),
    pathForFile: (file) => {
      try {
        return webUtils.getPathForFile(file)
      } catch {
        return ''
      }
    }
  },
  settings: {
    get: () => invoke('settings:get'),
    update: (patch) => invoke('settings:update', patch)
  },
  library: {
    snapshot: () => invoke('library:snapshot'),
    scan: () => invoke('library:scan'),
    importPaths: (paths) => invoke('library:import', paths),
    get: (id) => invoke('library:get', id),
    update: (id, update) => invoke('library:update', id, update),
    remove: (id) => invoke('library:remove', id),
    setCover: (id, source) => invoke('library:set-cover', id, source),
    replaceAudio: (id, file) => invoke('library:replace-audio', id, file),
    openFolder: (id) => invoke('library:open-folder', id),
    previewUrl: (id) => `lp-media://song/${encodeURIComponent(id)}`,
    coverUrl: (id) => `lp-media://cover/${encodeURIComponent(id)}`
  },
  downloads: {
    list: () => invoke('downloads:list'),
    probe: (url) => invoke('downloads:probe', url),
    enqueue: (items) => invoke('downloads:enqueue', items),
    pause: (id) => invoke('downloads:pause', id),
    resume: (id) => invoke('downloads:resume', id),
    cancel: (id) => invoke('downloads:cancel', id),
    retry: (id) => invoke('downloads:retry', id),
    remove: (id) => invoke('downloads:remove', id),
    clearFinished: () => invoke('downloads:clear')
  },
  engine: {
    status: () => invoke('engine:status'),
    refresh: () => invoke('engine:refresh'),
    installYtdlp: () => invoke('engine:install-ytdlp'),
    installFfmpeg: () => invoke('engine:install-ffmpeg')
  },
  ftp: {
    test: (credentials) => invoke('ftp:test', credentials),
    list: (credentials) => invoke('ftp:list', credentials),
    cached: () => invoke('ftp:cached'),
    upload: (songIds, overwrite) => invoke('ftp:upload', songIds, overwrite),
    download: (remoteIds) => invoke('ftp:download', remoteIds),
    remove: (remoteIds) => invoke('ftp:remove', remoteIds),
    cancel: () => invoke('ftp:cancel'),
    transfer: () => invoke('ftp:transfer')
  },
  usb: {
    prepare: (songIds, driveRoot) => invoke('usb:prepare', songIds, driveRoot),
    cancel: () => invoke('usb:cancel'),
    transfer: () => invoke('usb:transfer')
  },
  updater: {
    state: () => invoke('updater:state'),
    check: () => invoke('updater:check'),
    download: () => invoke('updater:download'),
    install: () => ipcRenderer.send('updater:install')
  },
  on: (channel, listener) => {
    if (!EVENT_CHANNELS.includes(channel)) return () => undefined
    const wrapped = (_event: unknown, payload: unknown): void => listener(payload)
    ipcRenderer.on(channel, wrapped)
    return () => ipcRenderer.removeListener(channel, wrapped)
  }
}

contextBridge.exposeInMainWorld('api', api)
