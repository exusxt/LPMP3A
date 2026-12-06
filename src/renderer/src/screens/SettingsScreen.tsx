/**
 * Settings: appearance, library behaviour, the managed audio engine, updates
 * and diagnostics. Changes save immediately so there is never an unsaved state.
 */

import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDriveDownload,
  Info,
  MonitorCog,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wrench
} from 'lucide-react'
import { formatBytes } from '../../../shared/limits'
import {
  MP3_BITRATES,
  type AppInfo,
  type AppSettings,
  type BinaryProgress,
  type EngineStatus,
  type Mp3Bitrate,
  type UpdateState
} from '../../../shared/types'
import { Badge, Button, Checkbox, Field, Input, Panel, ProgressBar, Select } from '../components/ui'
import { useToast } from '../components/toast'
import { THEMES, THEME_IDS, applyTheme, cn } from '../theme'
import { useI18n } from '../i18n'

export function SettingsScreen({
  settings,
  engine,
  engineProgress,
  info,
  update,
  libraryBytes,
  libraryCount,
  onSettingsChanged,
  onRestartOnboarding
}: {
  settings: AppSettings | null
  engine: EngineStatus | null
  engineProgress: BinaryProgress | null
  info: AppInfo | null
  update: UpdateState | null
  libraryBytes: number
  libraryCount: number
  onSettingsChanged: () => void
  onRestartOnboarding: () => void
}): React.JSX.Element {
  const toast = useToast()
  const { t, language, languages } = useI18n()
  const [busy, setBusy] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (settings) applyTheme(settings.theme)
  }, [settings])

  const patch = async (updatePatch: Partial<AppSettings>): Promise<void> => {
    try {
      await window.api.settings.update(updatePatch)
      onSettingsChanged()
    } catch (error) {
      toast.push('error', t('Could not save settings'), error instanceof Error ? error.message : String(error))
    }
  }

  const changeLibrary = async (): Promise<void> => {
    const folder = await window.api.app.pickFolder()
    if (!folder) return
    await patch({ libraryDir: folder })
    toast.push('success', t('Library folder changed'), t('Your existing files stay where they are.'))
  }

  const install = async (kind: 'ffmpeg' | 'ytdlp'): Promise<void> => {
    setBusy(kind)
    try {
      if (kind === 'ffmpeg') await window.api.engine.installFfmpeg()
      else await window.api.engine.installYtdlp()
      toast.push('success', t(kind === 'ffmpeg' ? 'ffmpeg installed' : 'yt-dlp installed'))
    } catch (error) {
      toast.push('error', t('Install failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const checkForUpdates = async (): Promise<void> => {
    setChecking(true)
    try {
      const next = await window.api.updater.check()
      if (next.status === 'available')
        toast.push('success', t('Version {version} is available', { version: next.version ?? '' }))
      else if (next.status === 'up-to-date') toast.push('info', t('You are on the latest version'))
      else if (next.status === 'error') toast.push('warn', t('Could not check for updates'), next.error)
    } finally {
      setChecking(false)
    }
  }

  const downloadUpdate = async (): Promise<void> => {
    try {
      await window.api.updater.download()
    } catch (error) {
      toast.push('error', t('Update download failed'), error instanceof Error ? error.message : String(error))
    }
  }

  const theme = settings?.theme ?? 'gallery'

  return (
    <div className="animate-fade-in space-y-4 pb-6">
      <Panel className="p-4">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-lp-accent" />
          <div>
            <h2 className="text-sm font-semibold">{t('Appearance')}</h2>
            <p className="text-xs text-lp-muted">{t('Pick the look that suits your living room setup.')}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
          {THEME_IDS.map((id) => {
            const item = THEMES[id]
            const active = theme === id
            return (
              <button
                key={id}
                onClick={() => void patch({ theme: id })}
                className={cn(
                  'group overflow-hidden rounded-xl border text-left transition-all hover:-translate-y-0.5',
                  active ? 'border-lp-accent shadow-glow' : 'border-lp-border hover:border-lp-borderlight'
                )}
              >
                <div
                  className="h-14 w-full"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${item.vars['--lp-accent']}, ${item.vars['--lp-accent2']})`
                  }}
                >
                  <div
                    className="h-full w-full opacity-80"
                    style={{
                      backgroundImage: `radial-gradient(circle at 74% 26%, rgba(255,255,255,0.35), transparent 45%), linear-gradient(160deg, transparent 30%, ${item.vars['--lp-panel']})`
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-1 bg-lp-panel2/70 px-2 py-1.5">
                  <span className="truncate text-[11px] font-medium">{item.name}</span>
                  {active ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-lp-accent" /> : null}
                </div>
              </button>
            )
          })}
        </div>
        <Field label={t('Language')} hint={t('Choose the language used throughout LPMP3A.')}>
          <Select
            value={language}
            onChange={(event) => void patch({ language: event.target.value })}
          >
            {languages.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="p-4">
          <div className="flex items-center gap-2">
            <HardDriveDownload className="h-4 w-4 text-lp-accent" />
            <div>
              <h2 className="text-sm font-semibold">{t('Library')}</h2>
              <p className="text-xs text-lp-muted">
                {t('{count} song(s) · {size} prepared', { count: libraryCount, size: formatBytes(libraryBytes) })}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <Field label={t('Library folder')}>
              <div className="flex items-center gap-2">
                <Input value={settings?.libraryDir ?? ''} readOnly className="flex-1" />
                <Button variant="subtle" onClick={() => void changeLibrary()}>
                  <FolderOpen className="h-4 w-4" /> {t('Change')}
                </Button>
              </div>
            </Field>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const dir = settings?.libraryDir
                if (dir) void window.api.app.openPath(dir)
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" /> {t('Open library folder')}
            </Button>
            <Field
              label={t('MP3 quality')}
              hint={t('Higher is better. LPMP3A automatically lowers the bitrate for very long tracks so the file stays under 64 MB.')}
            >
              <Select
                value={String(settings?.mp3Bitrate ?? 320)}
                onChange={(event) => void patch({ mp3Bitrate: Number(event.target.value) as Mp3Bitrate })}
              >
                {MP3_BITRATES.map((bitrate) => (
                  <option key={bitrate} value={bitrate}>
                    {bitrate} kbps{bitrate === 320 ? ` (${t('recommended')})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Checkbox
              label={t('Look up missing cover art online (iTunes / Deezer)')}
              checked={settings?.autoCoverLookup ?? true}
              onChange={(checked) => void patch({ autoCoverLookup: checked })}
            />
            <p className="text-[11px] text-lp-muted">
              {t('Album art is embedded first, then the source thumbnail, then an online match. A themed cover is generated when nothing is found.')}
            </p>
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-lp-accent" />
              <div>
                <h2 className="text-sm font-semibold">{t('Audio engine')}</h2>
                <p className="text-xs text-lp-muted">{t('Managed tools — no Python or PATH setup required.')}</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void window.api.engine.refresh().then(() => toast.push('info', t('Engine status refreshed')))}
            >
              <RefreshCw className="h-3.5 w-3.5" /> {t('Refresh')}
            </Button>
          </div>

          <div className="mt-4 space-y-3">
            <EngineRow
              name="ffmpeg + ffprobe"
              description="Required. Converts audio to MP3, reads tags and builds covers."
              version={engine?.ffmpeg.version}
              installed={Boolean(engine?.ffmpeg.installed)}
              busy={busy === 'ffmpeg' || Boolean(engine?.ffmpeg.busy)}
              error={engine?.ffmpeg.error}
              onInstall={() => void install('ffmpeg')}
            />
            <EngineRow
              name="yt-dlp"
              description="Optional. Downloads audio from links supported by yt-dlp."
              version={engine?.ytdlp.version}
              installed={Boolean(engine?.ytdlp.installed)}
              busy={busy === 'ytdlp' || Boolean(engine?.ytdlp.busy)}
              error={engine?.ytdlp.error}
              onInstall={() => void install('ytdlp')}
            />
          </div>

          {engineProgress ? (
            <div className="mt-3 rounded-xl border border-lp-border bg-lp-panel2/60 p-3">
              <div className="mb-1 flex items-center justify-between text-[11px] text-lp-muted">
                <span>{t(engineProgress.message)}</span>
                <span>{engineProgress.percent}%</span>
              </div>
              <ProgressBar value={engineProgress.percent} />
            </div>
          ) : null}

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-lp-border bg-lp-panel2/40 p-3 text-[11px] text-lp-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {t('Binaries are stored in')} <code>{info?.engineDir ?? '%APPDATA%\\LPMP3A\\engine'}</code>
              {t('. Nothing is installed system wide, and uninstalling LPMP3A removes them with the app data.')}
            </span>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-lp-accent" />
            <div>
              <h2 className="text-sm font-semibold">{t('Updates')}</h2>
              <p className="text-xs text-lp-muted">{t('Current version {version}', { version: info?.version ?? '0.1.0' })}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" loading={checking} onClick={() => void checkForUpdates()}>
            <RefreshCw className="h-3.5 w-3.5" /> {t('Check for updates')}
            </Button>
            {update?.status === 'available' ? (
              update.portable ? (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const url = update.releaseUrl ?? 'https://github.com/exusxt/LPMP3A/releases/latest'
                    void window.api.app.openExternal(url)
                  }}
                >
                  <ExternalLink className="h-3.5 w-3.5" /> {t('Open releases')}
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => void downloadUpdate()}>
                  <DownloadCloud className="h-3.5 w-3.5" /> {t('Download {version}', { version: update.version ?? '' })}
                </Button>
              )
            ) : null}
            {update?.status === 'downloaded' ? (
              <Button size="sm" variant="good" onClick={() => window.api.updater.install()}>
              <RotateCcw className="h-3.5 w-3.5" /> {t('Restart & install')}
              </Button>
            ) : null}
            <Badge
              tone={
                update?.status === 'error'
                  ? 'bad'
                  : update?.status === 'available' || update?.status === 'downloaded'
                    ? 'good'
                    : 'neutral'
              }
            >
              {updateLabel(update, t)}
            </Badge>
          </div>

          {update?.status === 'downloading' ? (
            <div className="mt-3">
              <ProgressBar value={update.percent ?? 0} />
              <p className="mt-1 text-[11px] text-lp-muted">{t('Downloading update… {percent}%', { percent: update.percent ?? 0 })}</p>
            </div>
          ) : null}
          {update?.error ? <p className="mt-2 text-xs text-lp-bad">{update.error}</p> : null}
          <p className="mt-3 text-[11px] text-lp-muted">
            {update?.portable
              ? t('This is the portable build, so updates are downloaded manually from GitHub. Your library is never touched.')
              : t('Installed builds update silently. Your music folder and settings are kept.')}
          </p>
        </Panel>

        <Panel className="p-4">
          <div className="flex items-center gap-2">
            <MonitorCog className="h-4 w-4 text-lp-accent" />
            <div>
              <h2 className="text-sm font-semibold">{t('Diagnostics & setup')}</h2>
              <p className="text-xs text-lp-muted">{t('Helpful when something does not behave as expected.')}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (info?.logsDir) void window.api.app.openPath(info.logsDir)
              }}
            >
              <FileText className="h-3.5 w-3.5" /> {t('Open log folder')}
            </Button>
            <Button size="sm" variant="outline" onClick={onRestartOnboarding}>
              <RotateCcw className="h-3.5 w-3.5" /> {t('Run setup wizard')}
            </Button>
          </div>

          <dl className="mt-4 space-y-2 text-xs">
            <Row label={t('Version')} value={info?.version ?? '0.1.0'} />
            <Row label={t('Platform')} value={info ? `${info.platform}${info.portable ? ` · ${t('portable')}` : ''}` : 'win32'} />
            <Row label={t('Installed build')} value={info ? (info.isPackaged ? t('Yes') : t('Development')) : t('Development')} />
            <Row
              label={t('Settings file')}
              value={info ? `${info.userDataDir}${info.platform === 'win32' ? '\\' : '/'}settings.json` : '%APPDATA%\\LPMP3A\\settings.json'}
            />
            <Row
              label={t('Log file')}
              value={info?.logsDir ?? '%APPDATA%\\LPMP3A\\logs\\lpmp3a.log'}
            />
          </dl>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-lp-border bg-lp-panel2/40 p-3 text-[11px] text-lp-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {t('LPMP3A is an unofficial companion for Leonida Player. Download only music you own or have the right to use. Your PS5 password never leaves this PC.')}
            </span>
          </div>
        </Panel>
      </div>
    </div>
  )
}

function updateLabel(update: UpdateState | null, t: (key: string) => string): string {
  if (!update) return t('Not checked')
  switch (update.status) {
    case 'checking':
      return t('Checking…')
    case 'available':
      return t('Update {version} available').replace('{version}', update.version ?? '')
    case 'downloading':
      return t('Downloading')
    case 'downloaded':
      return t('Ready to install')
    case 'up-to-date':
      return t('Up to date')
    case 'error':
      return t('Update check failed')
    default:
      return t('Not checked')
  }
}

function EngineRow({
  name,
  description,
  version,
  installed,
  busy,
  error,
  onInstall
}: {
  name: string
  description: string
  version: string | null | undefined
  installed: boolean
  busy: boolean
  error: string | null | undefined
  onInstall: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  return (
    <div className="rounded-xl border border-lp-border bg-lp-panel2/50 p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{name}</p>
          <p className="text-[11px] text-lp-muted">{t(description)}</p>
        </div>
        {installed ? (
          <Badge tone="good">
            <CheckCircle2 className="h-3 w-3" /> {version ? `v${version}`.slice(0, 24) : t('Installed')}
          </Badge>
        ) : (
          <Button size="sm" variant="primary" loading={busy} onClick={onInstall}>
            {t(busy ? 'Installing…' : 'Install')}
          </Button>
        )}
      </div>
      {error ? <p className="mt-1 text-[11px] text-lp-bad">{error}</p> : null}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-lp-muted">{label}</dt>
      <dd className="min-w-0 truncate font-mono text-[11px] text-lp-text">{value}</dd>
    </div>
  )
}
