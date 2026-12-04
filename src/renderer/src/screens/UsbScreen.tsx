import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, HardDrive, Usb } from 'lucide-react'
import type { AppSettings, LibrarySnapshot, UsbExportState } from '../../../shared/types'
import { Badge, Button, Checkbox, Panel, ProgressBar } from '../components/ui'
import { Cover } from '../components/Cover'
import { useToast } from '../components/toast'
import { formatBytes } from '../theme'

export function UsbScreen({
  library,
  settings
}: {
  library: LibrarySnapshot | null
  settings: AppSettings | null
}): React.JSX.Element {
  const toast = useToast()
  const [driveRoot, setDriveRoot] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [transfer, setTransfer] = useState<UsbExportState | null>(null)
  const initializedSelection = useRef(false)
  const readySongs = library?.songs.filter((song) => song.status !== 'invalid') ?? []
  const invalidCount = (library?.songs.length ?? 0) - readySongs.length
  const active = Boolean(transfer?.active)
  const targetPath = driveRoot
    ? `${driveRoot.replace(/[\\/]+$/g, '')}\\data\\leonida\\player`
    : ''

  useEffect(() => {
    if (!library || initializedSelection.current) return
    initializedSelection.current = true
    setSelectedIds(new Set(library.songs.filter((song) => song.status !== 'invalid').map((song) => song.id)))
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
      toast.push('error', 'Could not select the USB drive', error instanceof Error ? error.message : String(error))
    }
  }

  const prepare = async (): Promise<void> => {
    if (!driveRoot || !selectedIds.size || active) return
    try {
      const result = await window.api.usb.prepare(Array.from(selectedIds), driveRoot)
      setTransfer(await window.api.usb.transfer())
      if (result.ok) toast.push('success', result.message)
      else toast.push('warn', 'USB preparation finished with issues', result.message)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      toast.push('error', 'Could not prepare the USB drive', message)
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
              <h2 className="text-sm font-semibold">Prepare a USB drive</h2>
              <p className="mt-1 max-w-2xl text-xs text-lp-muted">
                Copy ready songs in Leonida Player format to the USB drive. The app creates
                <code className="mx-1">data\leonida\player</code> and never formats the drive or deletes files.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            loading={active}
            disabled={!driveRoot || !selectedIds.size || !readySongs.length || library?.scanning}
            onClick={() => void prepare()}
          >
            <HardDrive className="h-4 w-4" />
            Prepare USB · {selectedIds.size}
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={active} onClick={() => void chooseDrive()}>
            <HardDrive className="h-4 w-4" />
            {driveRoot ? 'Choose another drive' : 'Choose USB drive'}
          </Button>
          {driveRoot ? <Badge tone="good">Drive selected</Badge> : <Badge tone="neutral">No drive selected</Badge>}
          {invalidCount ? <Badge tone="warn">{invalidCount} invalid song(s) excluded</Badge> : null}
        </div>

        {targetPath ? (
          <div className="mt-3 rounded-xl border border-lp-border bg-lp-deep/40 px-3 py-2 text-xs">
            <span className="text-lp-muted">Destination: </span>
            <code className="break-all text-lp-text">{targetPath}</code>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-lp-muted">
          Existing song folders are skipped, not overwritten.{' '}
          {settings?.ftp.safeFileNames
            ? 'PS5-safe ASCII folder names are enabled in PS5 settings.'
            : 'Folder names match your local library.'}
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
                <p className="truncate text-sm font-medium">{transfer.message}</p>
                <p className="text-[11px] text-lp-muted">
                  {transfer.item ? `${transfer.item} · ` : ''}
                  {transfer.current}/{transfer.total} · {transfer.copied} copied · {transfer.skipped} skipped
                </p>
                {transfer.error ? <p className="text-[11px] text-lp-bad">{transfer.error}</p> : null}
              </div>
            </div>
            {transfer.active ? (
              <Button size="sm" variant="ghost" onClick={() => void window.api.usb.cancel()}>
                Cancel
              </Button>
            ) : null}
          </div>
          {transfer.active ? <ProgressBar className="mt-2" value={transfer.percent} /> : null}
        </Panel>
      ) : null}

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lp-border px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold">Songs to prepare</h3>
            <p className="text-xs text-lp-muted">
              {selectedIds.size} selected · {readySongs.length} ready
              {library?.scanning ? ' · scanning library…' : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={active || !readySongs.length}
              onClick={() => setSelectedIds(new Set(readySongs.map((song) => song.id)))}
            >
              Select all
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={active || !selectedIds.size}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear
            </Button>
          </div>
        </div>

        {!readySongs.length ? (
          <div className="px-4 py-12 text-center text-sm text-lp-muted">
            Add ready songs to your local library before preparing a USB drive.
          </div>
        ) : (
          <div className="divide-y divide-lp-border/60">
            {readySongs.map((song) => (
              <div key={song.id} className="flex items-center gap-3 px-4 py-2.5">
                <Checkbox
                  label={<span className="sr-only">Select {song.title} for USB preparation</span>}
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
