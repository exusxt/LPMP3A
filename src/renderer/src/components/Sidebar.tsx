/** Primary navigation rail with live library/engine/PS5 status. */

import { DownloadCloud, Gamepad2, HardDrive, Home, LibraryBig, Settings, Wifi, WifiOff, Wrench } from 'lucide-react'
import { isRemoteConnected } from '../../../shared/remote'
import type { AppInfo, EngineStatus, LibrarySnapshot, RemoteSnapshot } from '../../../shared/types'
import { cn } from '../theme'
import { Badge } from './ui'
import { useI18n } from '../i18n'

export type Screen = 'home' | 'library' | 'downloads' | 'ps5' | 'usb' | 'settings'

const ITEMS: Array<{ id: Screen; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: LibraryBig },
  { id: 'downloads', label: 'Downloads', icon: DownloadCloud },
  { id: 'ps5', label: 'PS5', icon: Gamepad2 },
  { id: 'usb', label: 'Prepare USB', icon: HardDrive },
  { id: 'settings', label: 'Settings', icon: Settings }
]

export function Sidebar({
  screen,
  onNavigate,
  library,
  engine,
  remote,
  info,
  activeDownloads
}: {
  screen: Screen
  onNavigate: (screen: Screen) => void
  library: LibrarySnapshot | null
  engine: EngineStatus | null
  remote: RemoteSnapshot | null
  info: AppInfo | null
  activeDownloads: number
}): React.JSX.Element {
  const { t } = useI18n()
  const readyCount = library?.songs.filter((song) => song.status !== 'invalid').length ?? 0
  const engineReady = Boolean(engine?.ffmpeg.installed)
  const ytdlpReady = Boolean(engine?.ytdlp.installed)
  const remoteConnected = isRemoteConnected(remote)

  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-lp-border/70 bg-lp-panel2/50 backdrop-blur">
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {ITEMS.map((item) => {
          const Icon = item.icon
          const active = screen === item.id
          const badge =
            item.id === 'library'
              ? String(library?.songs.length ?? 0)
              : item.id === 'downloads' && activeDownloads > 0
                ? String(activeDownloads)
                : null
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={cn(
                'group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-all',
                active
                  ? 'bg-lp-accent/15 font-semibold text-lp-text'
                  : 'text-lp-muted hover:bg-lp-border/30 hover:text-lp-text'
              )}
            >
              {active ? (
                <span className="absolute left-0 top-2 h-6 w-0.5 rounded-full bg-lp-accent" />
              ) : null}
              <Icon className={cn('h-4 w-4', active ? 'text-lp-accent' : '')} />
              <span className="flex-1 text-left">{t(item.label)}</span>
              {badge ? (
                <span className="rounded-full bg-lp-border/60 px-1.5 py-0.5 text-[10px] text-lp-muted">
                  {badge}
                </span>
              ) : null}
            </button>
          )
        })}
      </nav>

      <div className="space-y-2 border-t border-lp-border/70 p-3">
        <div className="flex items-center justify-between rounded-lg bg-lp-panel/60 px-2.5 py-2">
          <span className="flex items-center gap-2 text-xs text-lp-muted">
            <Wrench className="h-3.5 w-3.5" /> {t('Audio engine')}
          </span>
          <Badge tone={engineReady ? 'good' : 'warn'}>{t(engineReady ? 'Ready' : 'Missing')}</Badge>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-lp-panel/60 px-2.5 py-2">
          <span className="flex items-center gap-2 text-xs text-lp-muted">
            {remoteConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            PS5
          </span>
          <Badge tone={remoteConnected ? 'good' : 'neutral'}>
            {remoteConnected
              ? t('{count} songs', { count: remote?.songs.length ?? 0 })
              : t('Not connected')}
          </Badge>
        </div>
        <div className="flex items-center justify-between px-1 pt-1 text-[10px] text-lp-muted/80">
          <span>
            {readyCount} {t('ready · yt-dlp {state}', { state: ytdlpReady ? t('on') : t('off') })}
          </span>
          <span>v{info?.version ?? '0.1.0'}</span>
        </div>
      </div>
    </aside>
  )
}
