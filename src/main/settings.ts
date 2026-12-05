/**
 * Typed settings persistence. Settings live in
 * `%APPDATA%/LPMP3A/settings.json` and are written atomically. The FTP
 * password is encrypted with Electron safeStorage when the OS supports it; the
 * plain fallback is clearly marked so it can be migrated later.
 */

import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_FTP_PORT, DEFAULT_REMOTE_ROOT } from '../shared/limits'
import type { AppSettings, FtpSettings, Mp3Bitrate, ThemeId } from '../shared/types'
import { MP3_BITRATES } from '../shared/types'

interface StoredFtp extends Omit<FtpSettings, 'password'> {
  passwordEnc?: string
  passwordPlain?: string
}

interface StoredSettings extends Omit<AppSettings, 'ftp'> {
  ftp: StoredFtp
}

const THEME_IDS: ThemeId[] = [
  'gallery',
  'galleryblack',
  'gallerygreen',
  'galleryblue',
  'galleryred',
  'galleryorange',
  'gallerypurple',
  'midnight',
  'ocean',
  'forest',
  'sunset',
  'royal',
  'candy',
  'paper'
]

function defaultSettings(): AppSettings {
  return {
    libraryDir: join(app.getPath('music'), 'Leonida Player'),
    mp3Bitrate: 320,
    autoCoverLookup: true,
    theme: 'gallerypurple',
    language: 'en',
    onboarded: false,
    ftp: {
      host: '',
      port: DEFAULT_FTP_PORT,
      user: '',
      password: '',
      secure: false,
      safeFileNames: false,
      remoteRoot: DEFAULT_REMOTE_ROOT,
      timeoutMs: 15000,
      retries: 1
    }
  }
}

function decodePassword(stored: StoredFtp): string {
  if (stored.passwordEnc) {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(stored.passwordEnc, 'base64'))
      }
    } catch {
      // Fall through to an empty password; the user can re-enter it.
    }
  }
  if (stored.passwordPlain) return stored.passwordPlain
  return ''
}

function encodePassword(password: string): Pick<StoredFtp, 'passwordEnc' | 'passwordPlain'> {
  if (!password) return {}
  if (safeStorage.isEncryptionAvailable()) {
    try {
      return { passwordEnc: safeStorage.encryptString(password).toString('base64') }
    } catch {
      // Use the plain fallback below.
    }
  }
  return { passwordPlain: password }
}

function asBitrate(value: unknown, fallback: Mp3Bitrate): Mp3Bitrate {
  const n = Number(value)
  return MP3_BITRATES.includes(n as Mp3Bitrate) ? (n as Mp3Bitrate) : fallback
}

function asLanguage(value: unknown): string {
  return typeof value === 'string' && /^[a-z]{2}(?:-[A-Za-z0-9]{2,8})*$/.test(value)
    ? value
    : 'en'
}

export class SettingsService {
  private readonly file: string
  private data: AppSettings

  constructor() {
    this.file = join(app.getPath('userData'), 'settings.json')
    this.data = this.load()
  }

  private load(): AppSettings {
    const defaults = defaultSettings()
    if (!existsSync(this.file)) return defaults
    try {
      const stored = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<StoredSettings>
      const ftp: Partial<StoredFtp> = stored.ftp ?? {}
      const settings: AppSettings = {
        ...defaults,
        ...stored,
        libraryDir:
          typeof stored.libraryDir === 'string' && stored.libraryDir.trim()
            ? stored.libraryDir
            : defaults.libraryDir,
        mp3Bitrate: asBitrate(stored.mp3Bitrate, defaults.mp3Bitrate),
        theme: THEME_IDS.includes(stored.theme as ThemeId)
          ? (stored.theme as ThemeId)
          : defaults.theme,
        onboarded: Boolean(stored.onboarded),
        language: asLanguage(stored.language),
        ftp: {
          host: typeof ftp.host === 'string' ? ftp.host : '',
          port:
            Number.isInteger(ftp.port) && Number(ftp.port) > 0 && Number(ftp.port) < 65536
              ? Number(ftp.port)
              : DEFAULT_FTP_PORT,
          user: typeof ftp.user === 'string' ? ftp.user : '',
          password: decodePassword(ftp as StoredFtp),
          secure: Boolean(ftp.secure),
          safeFileNames: ftp.safeFileNames === true,
          remoteRoot:
            typeof ftp.remoteRoot === 'string' && ftp.remoteRoot.trim()
              ? ftp.remoteRoot
              : DEFAULT_REMOTE_ROOT,
          timeoutMs:
            Number.isInteger(ftp.timeoutMs) && Number(ftp.timeoutMs) >= 1000
              ? Number(ftp.timeoutMs)
              : 15000,
          retries:
            Number.isInteger(ftp.retries) && Number(ftp.retries) >= 0 && Number(ftp.retries) <= 5
              ? Number(ftp.retries)
              : 1
        }
      }
      this.data = settings
      return settings
    } catch {
      return defaults
    }
  }

  get(): AppSettings {
    return structuredClone(this.data)
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const next: AppSettings = {
      ...this.data,
      ...patch,
      language: asLanguage(patch.language ?? this.data.language),
      mp3Bitrate: asBitrate(patch.mp3Bitrate ?? this.data.mp3Bitrate, this.data.mp3Bitrate),
      ftp: patch.ftp ? { ...this.data.ftp, ...patch.ftp } : this.data.ftp
    }
    if (next.ftp.port < 1 || next.ftp.port > 65535) next.ftp.port = DEFAULT_FTP_PORT
    if (!next.ftp.remoteRoot.trim()) next.ftp.remoteRoot = DEFAULT_REMOTE_ROOT
    next.ftp.timeoutMs = Math.min(60000, Math.max(5000, Number(next.ftp.timeoutMs) || 15000))
    next.ftp.retries = Math.min(5, Math.max(0, Math.round(Number(next.ftp.retries) || 0)))
    if (!THEME_IDS.includes(next.theme)) next.theme = 'gallery'
    this.data = next
    this.save()
    return this.get()
  }

  private save(): void {
    const ftp: StoredFtp = {
      host: this.data.ftp.host,
      port: this.data.ftp.port,
      user: this.data.ftp.user,
      secure: this.data.ftp.secure,
      safeFileNames: this.data.ftp.safeFileNames,
      remoteRoot: this.data.ftp.remoteRoot,
      timeoutMs: this.data.ftp.timeoutMs,
      retries: this.data.ftp.retries,
      ...encodePassword(this.data.ftp.password)
    }
    const stored: StoredSettings = {
      libraryDir: this.data.libraryDir,
      mp3Bitrate: this.data.mp3Bitrate,
      autoCoverLookup: this.data.autoCoverLookup,
      theme: this.data.theme,
      language: this.data.language,
      onboarded: this.data.onboarded,
      ftp
    }
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(stored, null, 2), 'utf8')
    renameSync(tmp, this.file)
  }
}
