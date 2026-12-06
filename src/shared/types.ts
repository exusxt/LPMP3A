/**
 * Shared types used across the Electron main process, the preload bridge and
 * the React renderer. Keep this module free of Node or DOM imports so every
 * process can use it.
 */

export type Mp3Bitrate = 128 | 192 | 256 | 320

export const MP3_BITRATES: Mp3Bitrate[] = [128, 192, 256, 320]

export type ThemeId =
  | 'gallery'
  | 'galleryblack'
  | 'gallerygreen'
  | 'galleryblue'
  | 'galleryred'
  | 'galleryorange'
  | 'gallerypurple'
  | 'midnight'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'royal'
  | 'candy'
  | 'paper'

export interface FtpSettings {
  host: string
  port: number
  user: string
  password: string
  secure: boolean
  safeFileNames: boolean
  remoteRoot: string
  timeoutMs: number
  retries: number
}

export interface AppSettings {
  libraryDir: string
  mp3Bitrate: Mp3Bitrate
  autoCoverLookup: boolean
  theme: ThemeId
  language: string
  onboarded: boolean
  ftp: FtpSettings
}

export type IssueLevel = 'warning' | 'error'

export interface SongIssue {
  code: string
  message: string
  level: IssueLevel
}

export type SongStatus = 'ready' | 'warning' | 'invalid'

export type CoverSource = 'manual' | 'embedded' | 'fetched' | 'generated'

export interface LibrarySong {
  /** Stable id: the song folder name inside the library root. */
  id: string
  folderName: string
  title: string
  artist: string
  durationSec: number
  sizeBytes: number
  bitrateKbps: number
  coverSource: CoverSource | null
  hasCover: boolean
  hasInfoJson: boolean
  issues: SongIssue[]
  status: SongStatus
  modifiedAt: number
  createdAt: number
  sourceUrl?: string
}

export interface LibrarySnapshot {
  root: string
  songs: LibrarySong[]
  scanning: boolean
  lastScanAt: number | null
  error: string | null
}

export interface ImportResult {
  file: string
  ok: boolean
  skipped: boolean
  songId?: string
  title?: string
  artist?: string
  error?: string
}

export interface SongUpdate {
  title?: string
  artist?: string
  renameFolder?: boolean
  sourceUrl?: string
}

export interface BinaryStatus {
  installed: boolean
  version: string | null
  path: string | null
  busy: boolean
  error: string | null
}

export interface EngineStatus {
  ytdlp: BinaryStatus
  ffmpeg: BinaryStatus
}

export interface BinaryProgress {
  kind: 'ytdlp' | 'ffmpeg'
  phase: 'download' | 'extract' | 'verify'
  percent: number
  message: string
}

export type DownloadStatus =
  | 'queued'
  | 'probing'
  | 'downloading'
  | 'processing'
  | 'paused'
  | 'done'
  | 'error'
  | 'canceled'

export interface DownloadJob {
  id: string
  url: string
  title: string
  artist: string
  durationSec: number | null
  thumbnail: string | null
  status: DownloadStatus
  progress: number
  speed: string | null
  eta: string | null
  error: string | null
  songId: string | null
  createdAt: number
  finishedAt: number | null
}

export interface PlaylistEntry {
  url: string
  title: string
  uploader: string
  durationSec: number | null
  thumbnail: string | null
  index: number
}

export interface ProbeResult {
  url: string
  title: string
  artist: string
  durationSec: number | null
  thumbnail: string | null
  playlistTitle?: string
  entries: PlaylistEntry[]
}

export interface RemoteSong {
  /** Folder name for prepared songs, file name for loose MP3s. */
  id: string
  name: string
  title: string
  artist: string
  kind: 'folder' | 'loose'
  hasAudio: boolean
  hasCover: boolean
  coverUrl?: string
  hasInfoJson: boolean
  sizeBytes: number
  issues: string[]
}

export interface RemoteSnapshot {
  root: string
  songs: RemoteSong[]
  error: string | null
  lastScanAt: number | null
  /** Set only by a live scan in this session; restored caches keep it false. */
  live: boolean
}

export type CompareStatus = 'local-only' | 'remote-only' | 'different' | 'synced'

export interface CompareEntry {
  songId: string
  folderName: string
  title: string
  artist: string
  status: CompareStatus
}

export interface TransferState {
  active: boolean
  kind: 'upload' | 'download' | 'delete' | 'test' | null
  current: number
  total: number
  percent: number
  item: string | null
  bytesDone: number
  bytesTotal: number
  speed: number
  message: string | null
  error: string | null
  finishedAt: number | null
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error'

export interface UpdateState {
  status: UpdateStatus
  version?: string
  percent?: number
  error?: string
  releaseUrl?: string
  portable?: boolean
}

export interface AppInfo {
  version: string
  platform: string
  libraryDir: string
  logsDir: string
  engineDir: string
  userDataDir: string
  isPackaged: boolean
  portable: boolean
}

export interface FtpTestResult {
  ok: boolean
  message: string
}

export interface TransferSummary {
  ok: boolean
  completed: number
  failed: number
  message: string
}

export interface UsbExportState {
  active: boolean
  current: number
  total: number
  percent: number
  item: string | null
  message: string | null
  error: string | null
  copied: number
  skipped: number
  failed: number
}

export interface UsbExportResult {
  ok: boolean
  copied: number
  skipped: number
  failed: number
  message: string
}

export interface FtpCredentials {
  host?: string
  port?: number
  user?: string
  password?: string
  secure?: boolean
  safeFileNames?: boolean
  remoteRoot?: string
  timeoutMs?: number
  retries?: number
}

export interface UploadOptions {
  /** Local song folder names. Empty means every ready song. */
  songIds?: string[]
  /** Overwrite songs already present on the PS5. */
  overwrite?: boolean
}

export interface DownloadOptions {
  /** Remote ids (folder/file names). Empty means every remote song. */
  remoteIds?: string[]
}

export interface DeleteRemoteOptions {
  remoteIds: string[]
}

export type EventChannel =
  | 'library:changed'
  | 'library:scan'
  | 'downloads:changed'
  | 'engine:changed'
  | 'engine:progress'
  | 'transfer:changed'
  | 'usb:progress'
  | 'update:changed'
  | 'ftp:changed'
