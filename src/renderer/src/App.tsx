/**
 * Application shell: bootstraps state from the main process, mirrors every
 * service event into React state and hosts the screen router, title bar and
 * global drag-and-drop import target.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, DownloadCloud, Gamepad2, RefreshCw, Settings2, Shuffle, Wifi, WifiOff } from 'lucide-react'
import type {
  AppInfo,
  AppSettings,
  BinaryProgress,
  DownloadJob,
  EngineStatus,
  FtpSettings,
  LibrarySnapshot,
  RemoteSnapshot,
  TransferState,
  UpdateState
} from '../../shared/types'
import { formatBytes } from '../../shared/limits'
import { isRemoteConnected } from '../../shared/remote'
import { applyTheme, isGalleryTheme } from './theme'
import { BACKGROUNDS } from './backgrounds'
import { ToastProvider, useToast } from './components/toast'
import { TitleBar } from './components/TitleBar'
import { Sidebar, type Screen } from './components/Sidebar'
import { Onboarding } from './components/Onboarding'
import { Badge, Button, Spinner } from './components/ui'
import { HomeScreen } from './screens/HomeScreen'
import { LibraryScreen } from './screens/LibraryScreen'
import { DownloadsScreen } from './screens/DownloadsScreen'
import { Ps5Screen } from './screens/Ps5Screen'
import { UsbScreen } from './screens/UsbScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { I18nProvider, translate } from './i18n'

const SCREEN_TITLES: Record<Screen, { title: string; subtitle: string }> = {
  home: { title: 'Home', subtitle: 'Everything you need to get music onto your PS5' },
  library: { title: 'Library', subtitle: 'Prepare songs, fix details and send them to Leonida Player' },
  downloads: { title: 'Downloads', subtitle: 'Fetch audio from a link and add it to your library' },
  ps5: { title: 'PlayStation 5', subtitle: 'Transfer music over FTP and keep both libraries in sync' },
  usb: { title: 'Prepare USB', subtitle: 'Copy prepared songs to a USB drive for transfer to your PS5' },
  settings: { title: 'Settings', subtitle: 'Appearance, audio engine, updates and diagnostics' }
}

export default function App(): React.JSX.Element {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  )
}

function AppShell(): React.JSX.Element {
  const toast = useToast()
  const [screen, setScreen] = useState<Screen>('home')
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [library, setLibrary] = useState<LibrarySnapshot | null>(null)
  const [downloads, setDownloads] = useState<DownloadJob[]>([])
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  const [engineProgress, setEngineProgress] = useState<BinaryProgress | null>(null)
  const [remote, setRemote] = useState<RemoteSnapshot | null>(null)
  const [transfer, setTransfer] = useState<TransferState | null>(null)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [loading, setLoading] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null)
  const [remoteBusy, setRemoteBusy] = useState(false)
  const [galleryBg, setGalleryBg] = useState<string | null>(null)
  const [pendingDownloadUrl, setPendingDownloadUrl] = useState<string | null>(null)
  const theme = settings?.theme ?? 'gallery'
  const language = settings?.language ?? 'en'
  const settingsRef = useRef<AppSettings | null>(null)
  const remoteRef = useRef<RemoteSnapshot | null>(null)
  const remoteBusyRef = useRef(false)
  const dragDepth = useRef(0)
  const updateNoticeShown = useRef(false)
  // Set once a live library event arrives, so the slower bootstrap snapshot
  // cannot overwrite fresher state (which could leave "Scanning…" stuck).
  const libraryEventSeen = useRef(false)

  useEffect(() => {
    settingsRef.current = settings
    if (settings) applyTheme(settings.theme)
  }, [settings])

  useEffect(() => {
    remoteRef.current = remote
  }, [remote])

  useEffect(() => {
    if (!isGalleryTheme(theme)) {
      setGalleryBg(null)
      return
    }
    setGalleryBg(
      BACKGROUNDS.length > 0 ? BACKGROUNDS[Math.floor(Math.random() * BACKGROUNDS.length)] : null
    )
  }, [theme])

  useEffect(() => {
    if (update?.status !== 'available' || updateNoticeShown.current) return
    updateNoticeShown.current = true
    toast.push(
      'info',
      translate(language, 'LPMP3A {version} is available', { version: update.version ?? 'update' }),
      translate(language, 'Open Settings → Updates to install or download it.')
    )
  }, [update, toast, language])

  const shuffleBackground = useCallback((): void => {
    setGalleryBg((previous) => {
      if (BACKGROUNDS.length === 0) return previous
      if (BACKGROUNDS.length === 1) return BACKGROUNDS[0]
      let next = previous
      while (next === previous) {
        next = BACKGROUNDS[Math.floor(Math.random() * BACKGROUNDS.length)]
      }
      return next
    })
  }, [])

  const reloadSettings = useCallback(async (): Promise<void> => {
    const next = await window.api.settings.get()
    setSettings(next)
  }, [])

  const refreshRemote = useCallback(
    async (override?: FtpSettings): Promise<RemoteSnapshot | null> => {
      const ftp = override ?? settingsRef.current?.ftp
      if (!ftp?.host || remoteBusyRef.current) return null
      remoteBusyRef.current = true
      setRemoteBusy(true)
      try {
        const snapshot = await window.api.ftp.list(ftp)
        setRemote(snapshot)
        const latest = await window.api.settings.get()
        setSettings(latest)
        return snapshot
      } catch (error) {
        const snapshot: RemoteSnapshot = {
          root: ftp.remoteRoot,
          songs: [],
          error: error instanceof Error ? error.message : String(error),
          lastScanAt: null,
          live: false
        }
        setRemote(snapshot)
        return snapshot
      } finally {
        remoteBusyRef.current = false
        setRemoteBusy(false)
      }
    },
    []
  )

  const importPaths = useCallback(
    async (paths: string[]): Promise<void> => {
      if (!paths.length) return
      setImporting(true)
      try {
        const results = await window.api.library.importPaths(paths)
        const imported = results.filter((result) => result.ok && !result.skipped).length
        const skipped = results.filter((result) => result.skipped).length
        const failed = results.filter((result) => !result.ok)
        if (imported) {
          toast.push(
            'success',
            translate(language, 'Added {count} song(s)', { count: imported }),
            skipped
              ? translate(language, '{count} duplicate(s) skipped.', { count: skipped })
              : translate(language, 'Converted and ready for the PS5.')
          )
        }
        if (failed.length) {
          toast.push(
            'error',
            translate(language, '{count} file(s) failed', { count: failed.length }),
            failed[0]?.error
          )
        }
        if (!imported && !failed.length && skipped) {
          toast.push('info', translate(language, 'Those songs are already in your library'))
        }
      } catch (error) {
        toast.push('error', translate(language, 'Import failed'), error instanceof Error ? error.message : String(error))
      } finally {
        setImporting(false)
        setImportProgress(null)
      }
    },
    [toast, language]
  )

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const [nextSettings, snapshot, jobs, engineStatus, appInfo, updateState, transferState, cachedRemote] =
          await Promise.all([
            window.api.settings.get(),
            window.api.library.snapshot(),
            window.api.downloads.list(),
            window.api.engine.status(),
            window.api.app.info(),
            window.api.updater.state(),
            window.api.ftp.transfer(),
            window.api.ftp.cached()
          ])
        if (!active) return
        setSettings(nextSettings)
        // The startup scan may have finished while these bootstrapping calls
        // were in flight. If a live event already updated the library, keep it.
        if (!libraryEventSeen.current) setLibrary(snapshot)
        setDownloads(jobs)
        setEngine(engineStatus)
        setInfo(appInfo)
        setUpdate(updateState)
        setTransfer(transferState)
        if (cachedRemote && nextSettings.ftp.host) setRemote(cachedRemote)
        if (nextSettings.ftp.host) {
          void window.api.ftp
            .list(nextSettings.ftp)
            .then((remoteSnapshot) => {
              if (active) setRemote(remoteSnapshot)
            })
            .catch(() => undefined)
        }
      } catch (error) {
        toast.push(
          'error',
          translate(language, 'Could not start LPMP3A'),
          error instanceof Error ? error.message : String(error)
        )
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
    // Bootstrapping runs exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let timer: number | null = null
    const unsubscribers = [
      window.api.on('library:changed', (payload) => {
        libraryEventSeen.current = true
        setLibrary(payload as LibrarySnapshot)
      }),
      window.api.on('library:scan', (payload) => {
        const progress = payload as { current?: number; total?: number } | null
        if (progress && typeof progress.total === 'number' && typeof progress.current === 'number') {
          setImportProgress({ current: progress.current, total: progress.total })
        }
      }),
      window.api.on('downloads:changed', (payload) => setDownloads(payload as DownloadJob[])),
      window.api.on('engine:changed', (payload) => setEngine(payload as EngineStatus)),
      window.api.on('engine:progress', (payload) => {
        const progress = payload as BinaryProgress
        setEngineProgress(progress)
        if (progress.percent >= 100) {
          window.setTimeout(() => setEngineProgress(null), 2500)
        }
      }),
      window.api.on('transfer:changed', (payload) => setTransfer(payload as TransferState)),
      window.api.on('update:changed', (payload) => setUpdate(payload as UpdateState)),
      window.api.on('ftp:changed', (payload) => {
        const reason = (payload as { reason?: string } | null)?.reason
        const current = remoteRef.current
        const connected = isRemoteConnected(current)
        // A local rescan, import or edit cannot change what is on the PS5, and
        // the remote library is only rescanned in the background while the PS5
        // is actually connected. The PS5 screen can still connect on demand.
        if (reason !== 'remote' || !connected) return
        // Transfers and imports can fire many events in a row; coalesce them.
        if (timer !== null) window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          timer = null
          void refreshRemote()
        }, 500)
      })
    ]
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      unsubscribers.forEach((off) => off())
    }
  }, [refreshRemote])

  useEffect(() => {
    const isFileDrag = (event: DragEvent): boolean =>
      Boolean(event.dataTransfer?.types.includes('Files'))
    const isTextDrag = (event: DragEvent): boolean =>
      Boolean(
        event.dataTransfer?.types.includes('text/uri-list') ||
          event.dataTransfer?.types.includes('text/plain')
      )
    const enter = (event: DragEvent): void => {
      if (!isFileDrag(event) && !isTextDrag(event)) return
      dragDepth.current += 1
      setDragging(true)
    }
    const over = (event: DragEvent): void => {
      if (!isFileDrag(event) && !isTextDrag(event)) return
      event.preventDefault()
      event.dataTransfer!.dropEffect = 'copy'
    }
    const leave = (): void => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    }
    const drop = (event: DragEvent): void => {
      if (!isFileDrag(event) && !isTextDrag(event)) return
      event.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      const paths = Array.from(event.dataTransfer?.files ?? [])
        .map((file) => window.api.app.pathForFile(file))
        .filter(Boolean)
      if (paths.length) {
        void importPaths(paths)
        return
      }
      const text = event.dataTransfer?.getData('text/uri-list') || event.dataTransfer?.getData('text/plain')
      const url = text
        ?.split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => /^https?:\/\//i.test(line))
      if (url) {
        setPendingDownloadUrl(url)
        setScreen('downloads')
      }
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [importPaths])

  const handleScan = async (): Promise<void> => {
    try {
      const snapshot = await window.api.library.scan()
      setLibrary(snapshot)
    } catch (error) {
      toast.push('error', translate(language, 'Scan failed'), error instanceof Error ? error.message : String(error))
    }
  }

  const songs = library?.songs ?? []
  const libraryBytes = songs.reduce((sum, song) => sum + song.sizeBytes, 0)
  const activeDownloads = downloads.filter((job) =>
    ['downloading', 'processing', 'queued', 'probing'].includes(job.status)
  ).length
  const remoteConnected = isRemoteConnected(remote)
  const engineReady = Boolean(engine?.ffmpeg.installed)
  const onboarding = Boolean(settings && !settings.onboarded)
  const heading = {
    title: translate(language, SCREEN_TITLES[screen].title),
    subtitle: translate(language, SCREEN_TITLES[screen].subtitle)
  }

  if (loading) {
    return (
      <I18nProvider language={language}>
        <div className="flex h-full flex-col">
          <TitleBar />
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <Spinner className="h-7 w-7" />
            <p className="text-sm text-lp-muted">{translate(language, 'Waking up your music library…')}</p>
          </div>
        </div>
      </I18nProvider>
    )
  }

  return (
    <I18nProvider language={language}>
    <div className="relative flex h-full flex-col overflow-hidden">
      {isGalleryTheme(theme) && galleryBg ? (
        <>
          <img
            src={galleryBg}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
          />
          <div
            className="pointer-events-none absolute inset-0 z-0"
            style={{ background: 'var(--lp-gallery-overlay)' }}
          />
        </>
      ) : null}

      <div className="relative z-10 shrink-0">
        <TitleBar />
      </div>
      <div className="relative z-10 flex min-h-0 flex-1">
        <Sidebar
          screen={screen}
          onNavigate={setScreen}
          library={library}
          engine={engine}
          remote={remote}
          info={info}
          activeDownloads={activeDownloads}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-lp-border/70 px-5">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold">{heading.title}</h1>
              <p className="truncate text-xs text-lp-muted">{heading.subtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              {importing || library?.scanning ? (
                <Badge tone="accent">
                  <Spinner className="h-3 w-3" />{' '}
                  {importing && importProgress
                    ? translate(language, 'Adding music… {current}/{total}', importProgress)
                    : translate(language, importing ? 'Adding music…' : 'Scanning…')}
                </Badge>
              ) : null}
              {transfer?.active ? (
                <Badge tone="accent" title={transfer.item ?? undefined}>
                  <DownloadCloud className="h-3 w-3" /> {transfer.percent}% · {translate(language, transfer.kind ?? 'transfer')}
                </Badge>
              ) : null}
              {isGalleryTheme(theme) && BACKGROUNDS.length > 1 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  title={translate(language, 'Shuffle gallery background')}
                  onClick={shuffleBackground}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                title={translate(language, 'Rescan the local library')}
                onClick={() => void handleScan()}
                disabled={importing}
              >
                <RefreshCw className={library?.scanning ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
                {translate(language, 'Rescan')}
              </Button>
              {screen !== 'settings' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  title={translate(language, 'Settings')}
                  onClick={() => setScreen('settings')}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
              <div className="mx-1 h-6 w-px bg-lp-border" />
              <Badge tone={engineReady ? 'good' : 'warn'} title={translate(language, 'Audio engine status')}>
                {translate(language, engineReady ? 'Engine ready' : 'Engine missing')}
              </Badge>
              <Badge tone={remoteConnected ? 'good' : 'neutral'} title={translate(language, 'PS5 connection')}>
                {remoteConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {remoteConnected
                  ? translate(language, '{count} on PS5', { count: remote?.songs.length ?? 0 })
                  : translate(language, 'PS5 offline')}
              </Badge>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {screen === 'home' ? (
              <HomeScreen
                library={library}
                engine={engine}
                remote={remote}
                settings={settings}
                onNavigate={setScreen}
                onRefreshRemote={() => void refreshRemote()}
              />
            ) : null}
            {screen === 'library' ? (
              <LibraryScreen
                library={library}
                engine={engine}
                settings={settings}
                onRefreshRemote={() => void refreshRemote()}
              />
            ) : null}
            {screen === 'downloads' ? (
              <DownloadsScreen
                downloads={downloads}
                engine={engine}
                engineProgress={engineProgress}
                onNavigateLibrary={() => setScreen('library')}
                pendingUrl={pendingDownloadUrl}
                onPendingUrlHandled={() => setPendingDownloadUrl(null)}
              />
            ) : null}
            {screen === 'ps5' ? (
              <Ps5Screen
                settings={settings}
                library={library}
                remote={remote}
                transfer={transfer}
                onRefreshRemote={(ftp) => refreshRemote(ftp)}
              />
            ) : null}
            {screen === 'usb' ? <UsbScreen library={library} settings={settings} /> : null}
            {screen === 'settings' ? (
              <SettingsScreen
                settings={settings}
                engine={engine}
                engineProgress={engineProgress}
                info={info}
                update={update}
                libraryBytes={libraryBytes}
                libraryCount={songs.length}
                onSettingsChanged={() => void reloadSettings()}
                onRestartOnboarding={async () => {
                  const next = await window.api.settings.update({ onboarded: false })
                  setSettings(next)
                }}
              />
            ) : null}
          </div>
        </main>
      </div>

      {remoteBusy ? (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-30 -translate-x-1/2">
          <span className="flex items-center gap-2 rounded-full border border-lp-border bg-lp-panel px-3 py-1.5 text-[11px] text-lp-muted shadow-xl">
            <Spinner className="h-3 w-3" /> {translate(language, 'Reading the PS5 library…')}
          </span>
        </div>
      ) : null}

      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-lp-deep/70 backdrop-blur-sm">
          <div className="animate-fade-in flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-lp-accent/70 bg-lp-panel/90 px-16 py-12 text-center shadow-2xl">
            <DownloadCloud className="h-10 w-10 text-lp-accent" />
            <p className="text-lg font-semibold">{translate(language, 'Drop music or a link')}</p>
            <p className="max-w-sm text-sm text-lp-muted">
              {translate(
                language,
                'Files and folders are converted to Leonida-compatible MP3. Links open in the download queue.'
              )}
            </p>
          </div>
        </div>
      ) : null}

      {onboarding && settings ? (
        <Onboarding
          settings={settings}
          engine={engine}
          onDone={() => {
            void window.api.settings.get().then(setSettings)
          }}
        />
      ) : null}

      {update?.status === 'available' && !onboarding ? (
        <div className="pointer-events-none fixed bottom-10 right-4 z-20">
          <button
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-lp-accent/40 bg-lp-accent/10 px-3 py-1.5 text-[11px] text-lp-accent shadow-lg backdrop-blur"
            onClick={() => setScreen('settings')}
          >
            <DownloadCloud className="h-3.5 w-3.5" />
            {translate(language, 'Update {version} available — open Settings', {
              version: update.version ?? ''
            })}
          </button>
        </div>
      ) : null}

      {!engineReady && !onboarding ? (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 -translate-x-1/2">
          <button
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-lp-warn/40 bg-lp-warn/10 px-3 py-1.5 text-[11px] text-lp-warn shadow-lg backdrop-blur"
            onClick={() => setScreen('settings')}
          >
            <AlertTriangle className="h-3.5 w-3.5" />{' '}
            {translate(language, 'Audio engine not installed — open Settings')}
          </button>
        </div>
      ) : null}

      <footer className="relative z-10 flex h-7 shrink-0 items-center justify-between border-t border-lp-border/60 bg-lp-deep/40 px-4 text-[10px] text-lp-muted/70">
        <span className="flex items-center gap-2">
          <Gamepad2 className="h-3 w-3" /> Leonida Player MP3 Assistant
        </span>
        <span>
          {songs.length} song{songs.length === 1 ? '' : 's'} · {formatBytes(libraryBytes)} · v
          {info?.version ?? '0.1.0'}
        </span>
      </footer>
    </div>
    </I18nProvider>
  )
}
