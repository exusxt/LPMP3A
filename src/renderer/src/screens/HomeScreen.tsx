/** Landing screen: big actions, library health and PS5 capacity at a glance. */

import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  DownloadCloud,
  FolderPlus,
  Gamepad2,
  HardDrive,
  LibraryBig,
  Music4,
  RefreshCw,
  Send,
  Sparkles,
  Wifi,
  WifiOff
} from 'lucide-react'
import { MAX_SONGS, formatBytes } from '../../../shared/limits'
import { isRemoteConnected } from '../../../shared/remote'
import type { AppSettings, EngineStatus, LibrarySnapshot, RemoteSnapshot } from '../../../shared/types'
import type { Screen } from '../components/Sidebar'
import { Badge, Button, Panel } from '../components/ui'
import { Cover, StatusBadge } from '../components/Cover'
import { useToast } from '../components/toast'
import { cn } from '../theme'
import { useI18n } from '../i18n'

export function HomeScreen({
  library,
  engine,
  remote,
  settings,
  onNavigate,
  onRefreshRemote
}: {
  library: LibrarySnapshot | null
  engine: EngineStatus | null
  remote: RemoteSnapshot | null
  settings: AppSettings | null
  onNavigate: (screen: Screen) => void
  onRefreshRemote: () => void
}): React.JSX.Element {
  const toast = useToast()
  const { t } = useI18n()
  const [importing, setImporting] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)

  const songs = library?.songs ?? []
  const ready = songs.filter((song) => song.status === 'ready').length
  const attention = songs.filter((song) => song.status !== 'ready').length
  const remoteSongs = remote?.songs.length ?? 0
  const connected = isRemoteConnected(remote)
  const recent = songs.slice(0, 5)
  const engineReady = Boolean(engine?.ffmpeg.installed)

  const addMusic = async (): Promise<void> => {
    const files = await window.api.app.pickAudioFiles()
    if (!files.length) return
    setImporting(true)
    try {
      const results = await window.api.library.importPaths(files)
      const imported = results.filter((result) => result.ok && !result.skipped).length
      const skipped = results.filter((result) => result.skipped).length
      const failed = results.filter((result) => !result.ok)
      if (imported) {
        toast.push(
          'success',
          t('Added {count} song(s)', { count: imported }),
          skipped
            ? t('{count} duplicate(s) skipped.', { count: skipped })
            : t('Covers and info.json are ready.')
        )
      }
      if (failed.length) {
        toast.push('error', t('{count} file(s) could not be imported', { count: failed.length }), failed[0]?.error)
      }
      if (!imported && !failed.length && skipped) {
        toast.push('info', t('Everything was already in your library'))
      }
    } catch (error) {
      toast.push('error', t('Import failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setImporting(false)
    }
  }

  const quickUpload = async (songId: string): Promise<void> => {
    if (!settings?.ftp.host) {
      toast.push('warn', t('Connect your PS5 first'), t('Open the PS5 screen to enter its IP address.'))
      onNavigate('ps5')
      return
    }
    setUploading(songId)
    try {
      const result = await window.api.ftp.upload([songId], true)
      if (result.ok) {
        toast.push('success', result.message)
        onRefreshRemote()
      } else {
        toast.push('error', t('Upload failed'), result.message)
      }
    } catch (error) {
      toast.push('error', t('Upload failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setUploading(null)
    }
  }

  return (
    <div className="animate-fade-in space-y-5">
      {!engineReady ? (
        <Panel className="flex flex-wrap items-center justify-between gap-3 border-lp-warn/40 bg-lp-warn/10 px-4 py-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-lp-warn" />
            <div>
              <p className="text-sm font-semibold">{t('The audio engine is not installed yet')}</p>
              <p className="text-xs text-lp-muted">
                {t('ffmpeg is needed to convert music, read tags and build covers.')}
              </p>
            </div>
          </div>
          <Button size="sm" variant="primary" onClick={() => onNavigate('settings')}>
            {t('Install engine')}
          </Button>
        </Panel>
      ) : null}

      <Panel className="relative overflow-hidden p-7">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-lp-accent/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 right-24 h-64 w-64 rounded-full bg-lp-accent2/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <Badge tone="accent" className="mb-3">
            <Sparkles className="h-3 w-3" /> {t('Built for Leonida Player')}
          </Badge>
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            {t('Your music, ready for the PS5 wheel.')}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-lp-muted">
            {t('Import what you already own, download new tracks, fix metadata and covers, then send a perfectly formatted library to')}
            {' '}<span className="text-lp-text">/data/leonida/player</span>{' '}{t('over FTP.')}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              size="md"
              loading={importing}
              onClick={() => void addMusic()}
              className="min-w-[170px]"
            >
              <FolderPlus className="h-4 w-4" /> {t('Add local music')}
            </Button>
            <Button variant="outline" size="md" onClick={() => onNavigate('downloads')}>
              <DownloadCloud className="h-4 w-4" /> {t('Download from a link')}
            </Button>
            <span className="text-xs text-lp-muted">{t('or drop files and folders anywhere in this window')}</span>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat
          icon={<LibraryBig className="h-4 w-4" />}
          label="Local songs"
          value={String(songs.length)}
          hint={formatBytes(songs.reduce((sum, song) => sum + song.sizeBytes, 0))}
        />
        <Stat
          icon={<CheckCircle2 className="h-4 w-4" />}
          label="Ready for PS5"
          value={String(ready)}
          hint={attention ? t('{count} need attention', { count: attention }) : t('Everything looks good')}
          tone="good"
        />
        <Stat
          icon={<Gamepad2 className="h-4 w-4" />}
          label="On the PS5"
          value={connected ? String(remoteSongs) : '—'}
          hint={connected ? t('{count} slots free', { count: Math.max(0, MAX_SONGS - remoteSongs) }) : t('Not connected yet')}
          tone="accent"
        />
        <Stat
          icon={<HardDrive className="h-4 w-4" />}
          label="Library folder"
          value={settings?.libraryDir ? settings.libraryDir.split(/[\\/]/).pop() || 'Music' : '—'}
          hint={t('Click Library to manage songs')}
          tone="neutral"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel className="xl:col-span-3">
          <div className="flex items-center justify-between border-b border-lp-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">{t('Recently added')}</h2>
              <p className="text-xs text-lp-muted">{t('Newest changes in your prepared library')}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => onNavigate('library')}>
              {t('Open library')} <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          {recent.length ? (
            <div className="divide-y divide-lp-border/60">
              {recent.map((song) => (
                <div key={song.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Cover id={song.id} version={song.modifiedAt} className="h-10 w-10 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{song.title}</p>
                    <p className="truncate text-xs text-lp-muted">{song.artist}</p>
                  </div>
                  <StatusBadge status={song.status} />
                  <Button
                    size="sm"
                    variant="ghost"
                    title={t('Upload to PS5')}
                    loading={uploading === song.id}
                    onClick={() => void quickUpload(song.id)}
                    disabled={song.status === 'invalid'}
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <Music4 className="h-8 w-8 text-lp-muted" />
              <p className="text-sm font-medium">{t('Your library is empty')}</p>
              <p className="max-w-sm text-xs text-lp-muted">
                {t('Add a folder of existing music or download a track. LPMP3A converts it to a compatible MP3 and creates the folder structure automatically.')}
              </p>
            </div>
          )}
        </Panel>

        <div className="space-y-4 xl:col-span-2">
          <Panel className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t('PlayStation 5')}</h2>
              <Badge tone={connected ? 'good' : 'neutral'}>
                {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {t(connected ? 'Connected' : 'Offline')}
              </Badge>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-lp-muted">
              {connected
                ? t('Leonida Player has {count} of {max} songs. {slots} slots remain.', {
                    count: remoteSongs,
                    max: MAX_SONGS,
                    slots: Math.max(0, MAX_SONGS - remoteSongs)
                  })
                : t('Enter your PS5 IP on the PS5 screen, then test the FTP connection. The default port is 2121.')}
            </p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="primary" className="flex-1" onClick={() => onNavigate('ps5')}>
                {t(connected ? 'Manage PS5 library' : 'Connect PS5')}
              </Button>
              {connected ? (
                <Button
                  size="sm"
                  variant="ghost"
                  title={t('Refresh remote library')}
                  onClick={onRefreshRemote}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          </Panel>

          <Panel className="p-4">
            <h2 className="text-sm font-semibold">{t('Leonida format')}</h2>
            <p className="mt-1 text-xs text-lp-muted">
              {t('Each song folder contains exactly what the homebrew reads:')}
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-lp-deep/70 p-3 text-[11px] leading-relaxed text-lp-muted">
{`/data/leonida/player/
  Vice Nights/
    song.mp3
    cover.jpg
    info.json`}
            </pre>
            <ul className="mt-3 space-y-1 text-[11px] text-lp-muted">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3 w-3 text-lp-good" /> {t('Max 256 songs · 64 MB per MP3')}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3 w-3 text-lp-good" /> {t('Cover 2048×2048 max, baseline JPEG')}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3 w-3 text-lp-good" /> {t('No / \\ : * ? < > | in names')}
              </li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  )
}

function Stat({
  icon,
  label,
  value,
  hint,
  tone = 'neutral'
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
  tone?: 'neutral' | 'good' | 'accent'
}): React.JSX.Element {
  const { t } = useI18n()
  return (
    <Panel className="flex items-start gap-3 p-4">
      <div
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
          tone === 'good'
            ? 'border-lp-good/30 bg-lp-good/10 text-lp-good'
            : tone === 'accent'
              ? 'border-lp-accent/30 bg-lp-accent/10 text-lp-accent'
              : 'border-lp-border bg-lp-panel2 text-lp-muted'
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-lp-muted">{t(label)}</p>
        <p className="truncate text-lg font-semibold leading-tight">{value}</p>
        <p className="truncate text-[11px] text-lp-muted/80">{t(hint)}</p>
      </div>
    </Panel>
  )
}
