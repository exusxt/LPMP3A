/**
 * PS5 screen: FTP settings, remote library, local-vs-remote comparison and
 * transfer progress. Nothing is deleted remotely without explicit selection.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  DownloadCloud,
  Gamepad2,
  HardDrive,
  Image,
  Info,
  RefreshCw,
  Send,
  Trash2,
  UploadCloud,
  Wifi,
  WifiOff
} from 'lucide-react'
import { MAX_SONGS, describeFtpError, formatBytes } from '../../../shared/limits'
import { compareLibraries, getSyncUploadIds } from '../../../shared/compare'
import type {
  AppSettings,
  CompareStatus,
  FtpSettings,
  LibrarySnapshot,
  RemoteSnapshot,
  RemoteSong,
  TransferState
} from '../../../shared/types'
import { Badge, Button, Checkbox, Field, Input, Panel, ProgressBar, Select, Spinner } from '../components/ui'
import { Cover } from '../components/Cover'
import { useToast } from '../components/toast'
import { cn } from '../theme'

type Tab = 'remote' | 'compare'
type CompareFilter = 'all' | CompareStatus

const COMPARE_TONE: Record<CompareStatus, 'neutral' | 'good' | 'warn' | 'accent' | 'bad'> = {
  synced: 'good',
  'local-only': 'accent',
  'remote-only': 'warn',
  different: 'bad'
}

const COMPARE_LABEL: Record<CompareStatus, string> = {
  synced: 'In sync',
  'local-only': 'Only local',
  'remote-only': 'Only on PS5',
  different: 'Different'
}

export function Ps5Screen({
  settings,
  library,
  remote,
  transfer,
  onRefreshRemote
}: {
  settings: AppSettings | null
  library: LibrarySnapshot | null
  remote: RemoteSnapshot | null
  transfer: TransferState | null
  onRefreshRemote: (ftp?: FtpSettings) => Promise<RemoteSnapshot | null>
}): React.JSX.Element {
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('remote')
  const [host, setHost] = useState(settings?.ftp.host ?? '')
  const [port, setPort] = useState(String(settings?.ftp.port ?? 2121))
  const [user, setUser] = useState(settings?.ftp.user ?? '')
  const [password, setPassword] = useState(settings?.ftp.password ?? '')
  const [secure, setSecure] = useState(settings?.ftp.secure ?? false)
  const [safeFileNames, setSafeFileNames] = useState(settings?.ftp.safeFileNames ?? false)
  const [root, setRoot] = useState(settings?.ftp.remoteRoot ?? '/data/leonida/player')
  const [timeoutSec, setTimeoutSec] = useState(String(Math.round((settings?.ftp.timeoutMs ?? 15000) / 1000)))
  const [retries, setRetries] = useState(String(settings?.ftp.retries ?? 1))
  const ftpSignatureRef = useRef(settings ? JSON.stringify(settings.ftp) : '')
  const [busy, setBusy] = useState<string | null>(null)
  const [remoteSelected, setRemoteSelected] = useState<Set<string>>(new Set())
  const [localSelected, setLocalSelected] = useState<Set<string>>(new Set())
  const [compareFilter, setCompareFilter] = useState<CompareFilter>('all')

  useEffect(() => {
    if (!settings) return
    // Only apply saved FTP settings when they actually changed. Background
    // library refreshes reload the settings object, and without this guard
    // they would overwrite anything the user is currently typing.
    const signature = JSON.stringify(settings.ftp)
    if (signature === ftpSignatureRef.current) return
    ftpSignatureRef.current = signature
    setHost(settings.ftp.host)
    setPort(String(settings.ftp.port))
    setUser(settings.ftp.user)
    setPassword(settings.ftp.password)
    setSecure(settings.ftp.secure)
    setSafeFileNames(settings.ftp.safeFileNames)
    setRoot(settings.ftp.remoteRoot)
    setTimeoutSec(String(Math.round(settings.ftp.timeoutMs / 1000)))
    setRetries(String(settings.ftp.retries))
  }, [settings])

  const songs = library?.songs ?? []
  const remoteSongs = remote?.songs ?? []
  const connected = Boolean(remote && !remote.error && remote.lastScanAt)
  const remoteError = remote?.error ?? null
  const localReady = songs.filter((song) => song.status !== 'invalid')
  const freeSlots = Math.max(0, MAX_SONGS - remoteSongs.length)

  const compare = useMemo(() => compareLibraries(songs, remoteSongs), [songs, remoteSongs])

  const filteredCompare = compare.filter((entry) => compareFilter === 'all' || entry.status === compareFilter)
  const syncSongIds = getSyncUploadIds(compare, new Set(localReady.map((song) => song.id)))

  const persistFtp = async (): Promise<FtpSettings> => {
    const ftp: FtpSettings = {
      host: host.trim(),
      port: Number(port) || 2121,
      user,
      password,
      secure,
      safeFileNames,
      remoteRoot: root.trim() || '/data/leonida/player',
      timeoutMs: Math.min(60, Math.max(5, Number(timeoutSec) || 15)) * 1000,
      retries: Math.min(5, Math.max(0, Math.round(Number(retries) || 0)))
    }
    await window.api.settings.update({ ftp })
    return ftp
  }

  const testConnection = async (): Promise<void> => {
    setBusy('test')
    try {
      const ftp = await persistFtp()
      const result = await window.api.ftp.test(ftp)
      if (result.ok) {
        toast.push('success', 'PS5 connected', result.message)
        await onRefreshRemote(ftp)
      } else {
        toast.push('error', 'Could not connect to the PS5', result.message)
      }
    } catch (error) {
      toast.push('error', 'Connection failed', describeFtpError(error))
    } finally {
      setBusy(null)
    }
  }

  const refresh = async (): Promise<void> => {
    setBusy('refresh')
    try {
      const ftp = await persistFtp()
      const snapshot = await onRefreshRemote(ftp)
      if (snapshot?.error) toast.push('error', 'Could not read the PS5 library', snapshot.error)
    } catch (error) {
      toast.push('error', 'Refresh failed', describeFtpError(error))
    } finally {
      setBusy(null)
    }
  }

  const upload = async (ids: string[]): Promise<void> => {
    if (!ids.length) return
    if (!host.trim()) {
      toast.push('warn', 'Enter your PS5 IP address first')
      return
    }
    setBusy('upload')
    try {
      const ftp = await persistFtp()
      const result = await window.api.ftp.upload(ids, true)
      if (result.ok) {
        toast.push('success', result.message)
      } else {
        toast.push('error', 'Upload finished with problems', result.message)
      }
      await onRefreshRemote(ftp)
      setLocalSelected(new Set())
    } catch (error) {
      toast.push('error', 'Upload failed', describeFtpError(error))
    } finally {
      setBusy(null)
    }
  }

  const download = async (ids: string[]): Promise<void> => {
    if (!ids.length) return
    setBusy('download')
    try {
      const ftp = await persistFtp()
      const result = await window.api.ftp.download(ids)
      if (result.ok) toast.push('success', result.message)
      else toast.push('error', 'Download finished with problems', result.message)
      setRemoteSelected(new Set())
      await onRefreshRemote(ftp)
    } catch (error) {
      toast.push('error', 'Download failed', describeFtpError(error))
    } finally {
      setBusy(null)
    }
  }

  const removeRemote = async (ids: string[]): Promise<void> => {
    if (!ids.length) return
    if (
      !window.confirm(
        `Delete ${ids.length} song(s) from the PS5?\n\nThis removes their folders from ${root} and cannot be undone.`
      )
    ) {
      return
    }
    setBusy('delete')
    try {
      const ftp = await persistFtp()
      const result = await window.api.ftp.remove(ids)
      if (result.ok) toast.push('success', result.message)
      else toast.push('error', 'Delete finished with problems', result.message)
      setRemoteSelected(new Set())
      await onRefreshRemote(ftp)
    } catch (error) {
      toast.push('error', 'Delete failed', describeFtpError(error))
    } finally {
      setBusy(null)
    }
  }

  const toggleRemote = (id: string): void => {
    setRemoteSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleLocal = (id: string): void => {
    setLocalSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const transferActive = Boolean(transfer?.active)
  const transferTone =
    transfer?.error ? 'bad' : transfer?.active ? 'accent' : transfer?.message ? 'good' : 'neutral'

  return (
    <div className="animate-fade-in space-y-4">
      <Panel className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Gamepad2 className="h-5 w-5 text-lp-accent" />
            <div>
              <h2 className="text-sm font-semibold">PS5 FTP connection</h2>
              <p className="text-xs text-lp-muted">
                Leonida Player reads <code>{root || '/data/leonida/player'}</code> on port{' '}
                {port || '2121'}.
              </p>
            </div>
          </div>
          <Badge tone={connected ? 'good' : 'neutral'}>
            {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {connected ? `Connected · ${remoteSongs.length} songs` : 'Not connected'}
          </Badge>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_1fr_120px_1fr_1fr]">
          <Field label="PS5 IP address">
            <Input value={host} onChange={(event) => setHost(event.target.value)} placeholder="192.168.1.50" />
          </Field>
          <Field label="Username (optional)">
            <Input value={user} onChange={(event) => setUser(event.target.value)} placeholder="anonymous" />
          </Field>
          <Field label="Port">
            <Input value={port} onChange={(event) => setPort(event.target.value)} inputMode="numeric" />
          </Field>
          <Field label="Password (optional)">
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="none"
            />
          </Field>
          <Field label="Remote folder">
            <Input value={root} onChange={(event) => setRoot(event.target.value)} />
          </Field>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[150px_150px_1fr]">
          <Field label="Timeout (seconds)">
            <Input
              value={timeoutSec}
              onChange={(event) => setTimeoutSec(event.target.value)}
              inputMode="numeric"
            />
          </Field>
          <Field label="Retries">
            <Input
              value={retries}
              onChange={(event) => setRetries(event.target.value)}
              inputMode="numeric"
            />
          </Field>
          <p className="self-end text-xs text-lp-muted">
            Used when the PS5 is slow or briefly drops the connection. Retries apply to the next
            transfer attempt.
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" loading={busy === 'test'} onClick={() => void testConnection()}>
            <Wifi className="h-4 w-4" /> Test & connect
          </Button>
          <Button variant="outline" loading={busy === 'refresh'} onClick={() => void refresh()}>
            <RefreshCw className="h-4 w-4" /> Refresh library
          </Button>
          <Checkbox label="Use FTPS" checked={secure} onChange={setSecure} />
          <Checkbox
            label="Use PS5-safe file and folder names"
            checked={safeFileNames}
            onChange={setSafeFileNames}
          />
          <span className="text-xs text-lp-muted">
            Leave username and password empty for a standard PS5. The password is encrypted on this PC.
          </span>
        </div>
        <p className="mt-2 text-xs text-lp-muted">
          Names normally match your local library. Enable this only if a file or folder name cannot be
          read on the PS5. Required names like <code>song.mp3</code> stay unchanged.
        </p>
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CapacityCard icon={<HardDrive className="h-4 w-4" />} label="Local songs" value={String(songs.length)} hint={`${localReady.length} uploadable`} />
        <CapacityCard icon={<CheckCircle2 className="h-4 w-4" />} label="On the PS5" value={connected ? String(remoteSongs.length) : '—'} hint={`of ${MAX_SONGS} maximum`} tone="good" />
        <CapacityCard icon={<Gamepad2 className="h-4 w-4" />} label="Free PS5 slots" value={connected ? String(freeSlots) : '—'} hint={freeSlots ? 'Room for more music' : 'Remove songs first'} tone={freeSlots ? 'accent' : 'bad'} />
        <CapacityCard icon={<ArrowRightLeft className="h-4 w-4" />} label="Needs upload" value={connected ? String(syncSongIds.length) : '—'} hint="Local-only or changed" tone={syncSongIds.length ? 'warn' : 'good'} />
      </div>

      {transfer?.message ? (
        <Panel
          className={cn(
            'px-4 py-3',
            transfer.error ? 'border-lp-bad/40 bg-lp-bad/5' : 'border-lp-good/30 bg-lp-good/5'
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {transfer.active ? (
                <Spinner className="h-4 w-4" />
              ) : transfer.error ? (
                <AlertTriangle className="h-4 w-4 text-lp-bad" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-lp-good" />
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{transfer.message}</p>
                <p className="text-[11px] text-lp-muted">
                  {transfer.item ? `${transfer.item} · ` : ''}
                  {transfer.current}/{transfer.total} · {transfer.kind ?? 'transfer'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={transferTone === 'bad' ? 'bad' : transferTone === 'accent' ? 'accent' : 'good'}>
                {transfer.percent}%
              </Badge>
              {transfer.active ? (
                <Button size="sm" variant="ghost" onClick={() => void window.api.ftp.cancel()}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
          {transfer.active ? <ProgressBar className="mt-2" value={transfer.percent} /> : null}
        </Panel>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-lp-border bg-lp-panel2/60 p-1">
          <Button size="sm" variant={tab === 'remote' ? 'subtle' : 'ghost'} onClick={() => setTab('remote')}>
            <Gamepad2 className="h-3.5 w-3.5" /> On the PS5
          </Button>
          <Button size="sm" variant={tab === 'compare' ? 'subtle' : 'ghost'} onClick={() => setTab('compare')}>
            <ArrowRightLeft className="h-3.5 w-3.5" /> Compare
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="md"
            variant="primary"
            loading={busy === 'upload'}
            disabled={!connected || transferActive || !syncSongIds.length}
            title="Uploads local-only and changed songs. PS5-only songs are left untouched."
            onClick={() => void upload(syncSongIds)}
          >
            <RefreshCw className="h-4 w-4" />
            Sync to PS5
            {syncSongIds.length ? <span className="opacity-75">· {syncSongIds.length}</span> : null}
          </Button>
          {tab === 'remote' ? (
            <>
              <Button
                size="sm"
                variant="primary"
                loading={busy === 'download'}
                disabled={!connected || !remoteSelected.size}
                onClick={() => void download(Array.from(remoteSelected))}
              >
                <DownloadCloud className="h-3.5 w-3.5" /> Download selected
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={busy === 'delete'}
                disabled={!connected || !remoteSelected.size}
                onClick={() => void removeRemote(Array.from(remoteSelected))}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete selected
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="primary"
              loading={busy === 'upload'}
              disabled={!connected || !localSelected.size}
              onClick={() => void upload(Array.from(localSelected))}
            >
              <UploadCloud className="h-3.5 w-3.5" /> Upload selected
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            loading={busy === 'upload'}
            disabled={!connected || !localReady.length || freeSlots === 0}
            onClick={() => void upload(localReady.map((song) => song.id).slice(0, freeSlots))}
          >
            <Send className="h-3.5 w-3.5" /> Upload all ready
          </Button>
        </div>
      </div>

      {!connected ? (
        <Panel className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <WifiOff className="h-8 w-8 text-lp-muted" />
          <p className="text-sm font-semibold">Not connected to a PS5</p>
          <p className="max-w-md text-xs text-lp-muted">
            {remoteError
              ? remoteError
              : 'Turn on the FTP server on your PS5 (port 2121), enter its IP above and press “Test & connect”.'}
          </p>
        </Panel>
      ) : tab === 'remote' ? (
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-lp-border px-4 py-2.5">
            <p className="text-sm font-semibold">Remote library</p>
            <div className="flex items-center gap-2">
              <p className="text-xs text-lp-muted">
                {remoteSelected.size ? `${remoteSelected.size} selected · ` : ''}
                {remoteSongs.length} songs
              </p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRemoteSelected((current) =>
                    current.size === remoteSongs.length
                      ? new Set()
                      : new Set(remoteSongs.map((song) => song.id))
                  )
                }}
                disabled={transferActive}
              >
                {remoteSelected.size === remoteSongs.length ? 'Clear all' : 'Select all'}
              </Button>
            </div>
          </div>
          {!remoteSongs.length ? (
            <div className="px-4 py-12 text-center text-sm text-lp-muted">
              The PS5 library is empty. Upload some songs from the Compare tab.
            </div>
          ) : (
            <div className="divide-y divide-lp-border/60">
              {remoteSongs.map((song) => (
                <RemoteRow
                  key={song.id}
                  song={song}
                  checked={remoteSelected.has(song.id)}
                  onToggle={() => toggleRemote(song.id)}
                  onDownload={() => void download([song.id])}
                  onDelete={() => void removeRemote([song.id])}
                  disabled={transferActive}
                />
              ))}
            </div>
          )}
        </Panel>
      ) : (
        <Panel className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lp-border px-4 py-2.5">
            <p className="text-sm font-semibold">Local vs PS5</p>
            <div className="flex items-center gap-2">
              <Select
                value={compareFilter}
                onChange={(event) => setCompareFilter(event.target.value as CompareFilter)}
                className="h-8 w-[150px] text-xs"
              >
                <option value="all">All differences</option>
                <option value="different">Different</option>
                <option value="local-only">Only local</option>
                <option value="remote-only">Only on PS5</option>
                <option value="synced">In sync</option>
              </Select>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (localSelected.size) setLocalSelected(new Set())
                  else setLocalSelected(new Set(filteredCompare.filter((entry) => entry.status !== 'remote-only').map((entry) => entry.songId)))
                }}
              >
                {localSelected.size ? 'Clear' : 'Select visible'}
              </Button>
            </div>
          </div>
          {!filteredCompare.length ? (
            <div className="px-4 py-12 text-center text-sm text-lp-muted">Nothing matches this filter.</div>
          ) : (
            <div className="divide-y divide-lp-border/60">
              {filteredCompare.map((entry) => {
                const local = songs.find((song) => song.id === entry.songId)
                const remoteSong = remoteSongs.find((song) => song.id === entry.songId)
                return (
                  <div key={`${entry.status}-${entry.songId}`} className="flex items-center gap-3 px-4 py-2.5">
                    {entry.status !== 'remote-only' ? (
                      <input
                        type="checkbox"
                        checked={localSelected.has(entry.songId)}
                        onChange={() => toggleLocal(entry.songId)}
                        className="h-4 w-4 accent-[var(--lp-accent)]"
                        aria-label={`Select ${entry.title}`}
                      />
                    ) : (
                      <span className="w-4" />
                    )}
                    {local ? (
                      <Cover id={local.id} version={local.modifiedAt} className="h-10 w-10 rounded-lg" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-lp-deep text-lp-muted">
                        <Gamepad2 className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{entry.title}</p>
                      <p className="truncate text-xs text-lp-muted">
                        {entry.artist} · {entry.folderName}
                      </p>
                    </div>
                    <Badge tone={COMPARE_TONE[entry.status]}>{COMPARE_LABEL[entry.status]}</Badge>
                    {entry.status === 'remote-only' ? (
                      <Button size="sm" variant="ghost" onClick={() => void download([entry.songId])} disabled={transferActive}>
                        <DownloadCloud className="h-3.5 w-3.5" /> Download
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void upload([entry.songId])}
                        disabled={!connected || transferActive}
                      >
                        <UploadCloud className="h-3.5 w-3.5" /> Upload
                      </Button>
                    )}
                    {remoteSong && remoteSong.kind === 'loose' ? (
                      <Badge tone="neutral" title="Loose MP3 at the root">
                        loose
                      </Badge>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}

function CapacityCard({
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
  tone?: 'neutral' | 'good' | 'accent' | 'warn' | 'bad'
}): React.JSX.Element {
  const tones: Record<string, string> = {
    neutral: 'border-lp-border bg-lp-panel2/50 text-lp-muted',
    good: 'border-lp-good/30 bg-lp-good/5 text-lp-good',
    accent: 'border-lp-accent/30 bg-lp-accent/5 text-lp-accent',
    warn: 'border-lp-warn/30 bg-lp-warn/5 text-lp-warn',
    bad: 'border-lp-bad/30 bg-lp-bad/5 text-lp-bad'
  }
  return (
    <Panel className={cn('flex items-center gap-3 p-3', tones[tone])}>
      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-current/20 bg-lp-panel2/60">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide opacity-80">{label}</p>
        <p className="text-lg font-semibold leading-tight text-lp-text">{value}</p>
        <p className="truncate text-[11px] text-lp-muted">{hint}</p>
      </div>
    </Panel>
  )
}

function RemoteRow({
  song,
  checked,
  onToggle,
  onDownload,
  onDelete,
  disabled
}: {
  song: RemoteSong
  checked: boolean
  onToggle: () => void
  onDownload: () => void
  onDelete: () => void
  disabled: boolean
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="h-4 w-4 accent-[var(--lp-accent)]"
        aria-label={`Select ${song.title}`}
      />
      {song.coverUrl ? (
        <img
          src={song.coverUrl}
          alt=""
          className="h-10 w-10 rounded-lg object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-lp-deep text-lp-muted">
          {song.kind === 'folder' ? <Gamepad2 className="h-4 w-4" /> : <HardDrive className="h-4 w-4" />}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{song.title}</p>
          {song.kind === 'loose' ? <Badge tone="neutral">loose MP3</Badge> : null}
          {song.issues.length ? <Badge tone="warn">{song.issues.length} issue(s)</Badge> : null}
        </div>
        <p className="truncate text-xs text-lp-muted">
          {song.artist} · {formatBytes(song.sizeBytes)}
        </p>
        {song.issues.length ? <p className="text-[11px] text-lp-warn">{song.issues.join(' · ')}</p> : null}
      </div>
      <div className="flex items-center gap-1 text-lp-muted">
        <span title={song.hasAudio ? 'song.mp3 present' : 'Missing song.mp3'}>
          <CheckCircle2 className={cn('h-3.5 w-3.5', song.hasAudio ? 'text-lp-good' : 'text-lp-bad')} />
        </span>
        <span title={song.hasCover ? 'cover present' : 'No cover'}>
          <Image className={cn('h-3.5 w-3.5', song.hasCover ? 'text-lp-good' : 'text-lp-muted/50')} />
        </span>
        <span title={song.hasInfoJson ? 'info.json present' : 'No info.json'}>
          <Info className={cn('h-3.5 w-3.5', song.hasInfoJson ? 'text-lp-good' : 'text-lp-muted/50')} />
        </span>
      </div>
      <Button size="sm" variant="ghost" onClick={onDownload} disabled={disabled}>
        <DownloadCloud className="h-3.5 w-3.5" /> Download
      </Button>
      <Button size="icon" variant="ghost" className="h-8 w-8" title="Delete from PS5" onClick={onDelete} disabled={disabled}>
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
