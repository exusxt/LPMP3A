/** Typed contract for the contextBridge API exposed as `window.api`. */

import type {
  AppInfo,
  AppSettings,
  DownloadJob,
  EngineStatus,
  EventChannel,
  FtpCredentials,
  FtpTestResult,
  ImportResult,
  LibrarySnapshot,
  LibrarySong,
  ProbeResult,
  RemoteSnapshot,
  SongUpdate,
  TransferState,
  TransferSummary,
  UsbExportResult,
  UsbExportState,
  UpdateState
} from './types'

export type CoverRequest =
  | { type: 'file'; path: string }
  | { type: 'generated' }
  | { type: 'lookup' }
  | { type: 'url'; url: string }

export interface EnqueueItem {
  url: string
  title?: string
  artist?: string
  thumbnail?: string | null
  durationSec?: number | null
}

export interface LpApi {
  app: {
    info(): Promise<AppInfo>
    minimize(): void
    toggleMaximize(): void
    close(): void
    openPath(path: string): Promise<void>
    openExternal(url: string): Promise<void>
    readClipboardText(): Promise<string>
    writeClipboardText(text: string): Promise<void>
    pickFolder(): Promise<string | null>
    pickUsbRoot(): Promise<string | null>
    pickAudioFiles(): Promise<string[]>
    pickImage(): Promise<string | null>
    pathForFile(file: File): string
  }
  settings: {
    get(): Promise<AppSettings>
    update(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  library: {
    snapshot(): Promise<LibrarySnapshot>
    scan(): Promise<LibrarySnapshot>
    importPaths(paths: string[]): Promise<ImportResult[]>
    get(id: string): Promise<LibrarySong | null>
    update(id: string, update: SongUpdate): Promise<LibrarySong>
    remove(id: string): Promise<void>
    setCover(id: string, source: CoverRequest): Promise<LibrarySong>
    replaceAudio(id: string, file: string): Promise<LibrarySong>
    openFolder(id: string): Promise<void>
    previewUrl(id: string): string
    coverUrl(id: string): string
  }
  downloads: {
    list(): Promise<DownloadJob[]>
    probe(url: string): Promise<ProbeResult>
    enqueue(items: EnqueueItem[]): Promise<DownloadJob[]>
    pause(id: string): Promise<void>
    resume(id: string): Promise<void>
    cancel(id: string): Promise<void>
    retry(id: string): Promise<void>
    remove(id: string): Promise<void>
    clearFinished(): Promise<void>
  }
  engine: {
    status(): Promise<EngineStatus>
    refresh(): Promise<EngineStatus>
    installYtdlp(): Promise<EngineStatus>
    installFfmpeg(): Promise<EngineStatus>
  }
  ftp: {
    test(credentials?: FtpCredentials): Promise<FtpTestResult>
    list(credentials?: FtpCredentials): Promise<RemoteSnapshot>
    cached(): Promise<RemoteSnapshot | null>
    upload(songIds: string[], overwrite?: boolean): Promise<TransferSummary>
    download(remoteIds: string[]): Promise<TransferSummary>
    remove(remoteIds: string[]): Promise<TransferSummary>
    cancel(): Promise<void>
    transfer(): Promise<TransferState>
  }
  usb: {
    prepare(songIds: string[], driveRoot: string): Promise<UsbExportResult>
    cancel(): Promise<void>
    transfer(): Promise<UsbExportState>
  }
  updater: {
    state(): Promise<UpdateState>
    check(): Promise<UpdateState>
    download(): Promise<UpdateState>
    install(): void
  }
  on(channel: EventChannel, listener: (payload: unknown) => void): () => void
}

declare global {
  interface Window {
    api: LpApi
  }
}
