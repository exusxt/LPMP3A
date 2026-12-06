import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, HardDrive, Usb } from 'lucide-react'
import { MAX_SONGS } from '../../../shared/limits'
import type { AppSettings, LibrarySnapshot, UsbExportState } from '../../../shared/types'
import { Badge, Button, Checkbox, Panel, ProgressBar } from '../components/ui'
import { Cover } from '../components/Cover'
import { useToast } from '../components/toast'
import { formatBytes } from '../theme'
import { useI18n } from '../i18n'

export function UsbScreen({
  library,
  settings
}: {
  library: LibrarySnapshot | null
  settings: AppSettings | null
}): React.JSX.Element {
  const toast = useToast()
  const { t } = useI18n()
  const [driveRoot, setDriveRoot] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [transfer, setTransfer] = useState<UsbExportState | null>(null)
  const initializedSelection = useRef(false)
  const readySongs = library?.songs.filter((song) => song.status !== 'invalid') ?? []
  const invalidCount = (library?.songs.length ?? 0) - readySongs.length
  const active = Boolean(transfer?.active)
  // A USB drive holds at most MAX_SONGS songs, so never preselect more.
  const overLimit = selectedIds.size > MAX_SONGS
  const hiddenByLimit = Math.max(0, readySongs.length - MAX_SONGS)
  // Show the path in the separator style of the selected drive (Windows vs Linux).
  const pathSeparator = driveRoot.includes('\\') ? '\\' : '/'
  const targetPath = driveRoot
    ? `${driveRoot.replace(/[\\/]+$/g, '')}${pathSeparator}data${pathSeparator}leonida${pathSeparator}player`
    : ''

  useEffect(() => {
    if (!library || initializedSelection.current) return
    initializedSelection.current = true
    setSelectedIds(
      new Set(
        library.songs
          .filter((song) => song.status !== 'invalid')
          .slice(0, MAX_SONGS)
          .map((song) => song.id)
      )
    )
  }, [library])

  useEffect(() => {
    let active = true
    void window.api.usb.transfer().then((state) => {
      if (active) setTransfer(state)
    })
    const unsubscribe = window.api.on('usb:progress', (payload) => {
      setTransfer(payload as UsbExportState)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const chooseDrive = async (): Promise<void> => {
    try {
      const path = await window.api.app.pickUsbRoot()
      if (path) setDriveRoot(path)
    } catch (error) {
      toast.push('error', t('Could not select the USB drive'), error instanceof Error ? error.message : String(error))
    }
  }

  const prepare = async (): Promise<void> => {
    if (!driveRoot || !selectedIds.size || active) return
    try {
      const result = await window.api.usb.prepare(Array.from(selectedIds), driveRoot)
      setTransfer(await window.api.usb.transfer())
      const message = usbSummary(result.copied, result.skipped, result.failed, result.message.endsWith('cancelled'), t)
      if (result.ok) toast.push('success', message)
      else toast.push('warn', t('USB preparation finished with issues'), message)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      toast.push('error', t('Could not prepare the USB drive'), message)
    }
  }

  const toggleSong = (id: string): void => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="animate-fade-in space-y-4">
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-lp-accent/15 p-2 text-lp-accent">
              <Usb className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">{t('Prepare a USB drive')}</h2>
              <p className="mt-1 max-w-2xl text-xs text-lp-muted">
                {t('Copy ready songs in Leonida Player format to the USB drive. The app creates')}
                <code className="mx-1">data\leonida\player</code>{' '}
                {t('and never formats the drive or deletes files.')}
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            loading={active}
            disabled={
              !driveRoot || !selectedIds.size || !readySongs.length || library?.scanning || overLimit
            }
            onClick={() => void prepare()}
          >
            <HardDrive className="h-4 w-4" />
            {t('Prepare USB · {count}', { count: selectedIds.size })}
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={active} onClick={() => void chooseDrive()}>
            <HardDrive className="h-4 w-4" />
            {t(driveRoot ? 'Choose another drive' : 'Choose USB drive')}
          </Button>
          {driveRoot ? <Badge tone="good">{t('Drive selected')}</Badge> : <Badge tone="neutral">{t('No drive selected')}</Badge>}
          {invalidCount ? <Badge tone="warn">{t('{count} invalid song(s) excluded', { count: invalidCount })}</Badge> : null}
          {overLimit ? (
            <Badge tone="bad">
              {t('Select at most {count} songs per drive', { count: MAX_SONGS })}
            </Badge>
          ) : hiddenByLimit ? (
            <Badge tone="warn">
              {t('{count} more song(s) do not fit on one drive', { count: hiddenByLimit })}
            </Badge>
          ) : null}
        </div>

        {targetPath ? (
          <div className="mt-3 rounded-xl border border-lp-border bg-lp-deep/40 px-3 py-2 text-xs">
            <span className="text-lp-muted">{t('Destination: ')}</span>
            <code className="break-all text-lp-text">{targetPath}</code>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-lp-muted">
          {t('Existing song folders are skipped, not overwritten')}{' '}
          {settings?.ftp.safeFileNames
            ? t('PS5-safe ASCII folder names are enabled in PS5 settings.')
            : t('Folder names match your local library.')}
        </p>
      </Panel>

      {transfer?.message ? (
        <Panel className="px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {transfer.active ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-lp-accent border-t-transparent" />
              ) : transfer.error ? (
                <span className="text-lp-bad">!</span>
              ) : (
                <CheckCircle2 className="h-4 w-4 text-lp-good" />
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {transfer.active
                    ? t(transfer.message ?? '')
                    : usbSummary(transfer.copied, transfer.skipped, transfer.failed, transfer.message?.endsWith('cancelled') ?? false, t)}
                </p>
                <p className="text-[11px] text-lp-muted">
                  {transfer.item ? `${transfer.item} · ` : ''}
                  {transfer.current}/{transfer.total} · {t('{count} copied', { count: transfer.copied })} ·{' '}
                  {t('{count} skipped', { count: transfer.skipped })}
                </p>
                {transfer.error ?                 <p className="text-[11px] text-lp-bad">{t(transfer.error)}</p> : null}
              </div>
            </div>
            {transfer.active ? (
              <Button size="sm" variant="ghost" onClick={() => void window.api.usb.cancel()}>
                {t('Cancel')}
              </Button>
            ) : null}
          </div>
          {transfer.active ? <ProgressBar className="mt-2" value={transfer.percent} /> : null}
        </Panel>
      ) : null}

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lp-border px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold">{t('Songs to prepare')}</h3>
            <p className="text-xs text-lp-muted">
              {t('{selected} selected · {ready} ready', { selected: selectedIds.size, ready: readySongs.length })}
              {library?.scanning ? ` · ${t('Scanning library…')}` : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={active || !readySongs.length}
              onClick={() => setSelectedIds(new Set(readySongs.slice(0, MAX_SONGS).map((song) => song.id)))}
            >
              {t('Select all')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={active || !selectedIds.size}
              onClick={() => setSelectedIds(new Set())}
            >
              {t('Clear')}
            </Button>
          </div>
        </div>

        {!readySongs.length ? (
          <div className="px-4 py-12 text-center text-sm text-lp-muted">
            {t('Add ready songs to your local library before preparing a USB drive.')}
          </div>
        ) : (
          <div className="divide-y divide-lp-border/60">
            {readySongs.map((song) => (
              <div key={song.id} className="flex items-center gap-3 px-4 py-2.5">
                <Checkbox
                  label={<span className="sr-only">{t('Select {title} for USB preparation', { title: song.title })}</span>}
                  checked={selectedIds.has(song.id)}
                  disabled={active}
                  onChange={() => toggleSong(song.id)}
                  className="shrink-0"
                />
                <Cover id={song.id} version={song.modifiedAt} className="h-10 w-10 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{song.title}</p>
                  <p className="truncate text-xs text-lp-muted">{song.artist} · {song.folderName}</p>
                </div>
                <span className="text-xs text-lp-muted">{formatBytes(song.sizeBytes)}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

function usbSummary(
  copied: number,
  skipped: number,
  failed: number,
  canceled: boolean,
  t: (key: string, values?: Record<string, string | number>) => string
): string {
  const parts: string[] = []
  if (copied) parts.push(t('Prepared {count} song(s)', { count: copied }))
  if (skipped) parts.push(t('Skipped {count} existing song folder(s)', { count: skipped }))
  if (failed) parts.push(t('{count} failed', { count: failed }))
  if (canceled) parts.push(t('cancelled'))
  return parts.join('; ') || t('No songs copied')
}
