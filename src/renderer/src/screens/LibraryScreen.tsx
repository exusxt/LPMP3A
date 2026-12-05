/**
 * Local library: search, filter, inspect and edit songs. Everything the PS5
 * reads lives in a song folder; the detail drawer edits that folder in place.
 */

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileAudio,
  FolderOpen,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  List,
  Music4,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Wand2,
  X
} from 'lucide-react'
import { formatBytes, formatDuration } from '../../../shared/limits'
import type {
  AppSettings,
  EngineStatus,
  LibrarySnapshot,
  LibrarySong,
  SongStatus
} from '../../../shared/types'
import { Badge, Button, Checkbox, ContextMenu, Field, Input, Panel, Select, Spinner, type ContextMenuAction } from '../components/ui'
import { Cover, StatusBadge } from '../components/Cover'
import { useToast } from '../components/toast'
import { cn } from '../theme'
import { useI18n } from '../i18n'

type Filter = 'all' | SongStatus
type Sort = 'recent' | 'title' | 'artist' | 'size'
type View = 'grid' | 'list'

interface SongContextMenuState {
  song: LibrarySong
  x: number
  y: number
}

export function LibraryScreen({
  library,
  engine,
  settings,
  onRefreshRemote
}: {
  library: LibrarySnapshot | null
  engine: EngineStatus | null
  settings: AppSettings | null
  onRefreshRemote: () => void
}): React.JSX.Element {
  const toast = useToast()
  const { t } = useI18n()
  const songs = library?.songs ?? []
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [artist, setArtist] = useState('all')
  const [sort, setSort] = useState<Sort>('recent')
  const [view, setView] = useState<View>('grid')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [detailId, setDetailId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<SongContextMenuState | null>(null)
  const [title, setTitle] = useState('')
  const [artistField, setArtistField] = useState('')
  const [renameFolder, setRenameFolder] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [scanning, setScanning] = useState(false)

  const artists = useMemo(
    () => Array.from(new Set(songs.map((song) => song.artist))).sort((a, b) => a.localeCompare(b)),
    [songs]
  )

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    let list = songs.filter((song) => {
      if (filter !== 'all' && song.status !== filter) return false
      if (artist !== 'all' && song.artist !== artist) return false
      if (!query) return true
      return `${song.title} ${song.artist} ${song.folderName}`.toLowerCase().includes(query)
    })
    list = [...list]
    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title))
    else if (sort === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist))
    else if (sort === 'size') list.sort((a, b) => b.sizeBytes - a.sizeBytes)
    else list.sort((a, b) => b.modifiedAt - a.modifiedAt)
    return list
  }, [songs, search, filter, artist, sort])

  const detail = detailId ? (songs.find((song) => song.id === detailId) ?? null) : null
  const engineReady = Boolean(engine?.ffmpeg.installed)

  useEffect(() => {
    if (!detailId) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDetailId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detailId])

  const openDetail = (song: LibrarySong): void => {
    setContextMenu(null)
    setDetailId(song.id)
    setTitle(song.title)
    setArtistField(song.artist)
    setRenameFolder(false)
  }

  const openSongContextMenu = (song: LibrarySong, x: number, y: number): void => {
    setContextMenu({ song, x, y })
  }

  const handleSongContextMenu = (event: React.MouseEvent, song: LibrarySong): void => {
    event.preventDefault()
    event.stopPropagation()
    openSongContextMenu(song, event.clientX, event.clientY)
  }

  const handleSongContextMenuKey = (event: React.KeyboardEvent, song: LibrarySong): void => {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    event.preventDefault()
    const bounds = event.currentTarget.getBoundingClientRect()
    openSongContextMenu(song, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
  }

  const toggle = (id: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const importSummary = (results: Awaited<ReturnType<typeof window.api.library.importPaths>>): void => {
    const imported = results.filter((result) => result.ok && !result.skipped).length
    const skipped = results.filter((result) => result.skipped).length
    const failed = results.filter((result) => !result.ok)
    if (imported) {
      toast.push(
        'success',
        t('Added {count} song(s)', { count: imported }),
        skipped ? t('{count} duplicate(s) skipped.', { count: skipped }) : t('Ready to send to the PS5.')
      )
    }
    if (failed.length) {
      toast.push('error', t('{count} file(s) failed', { count: failed.length }), failed[0]?.error)
    }
    if (!imported && !failed.length && skipped) toast.push('info', t('All selected songs were already present'))
  }

  const addFiles = async (): Promise<void> => {
    const files = await window.api.app.pickAudioFiles()
    if (!files.length) return
    setImporting(true)
    try {
      importSummary(await window.api.library.importPaths(files))
    } catch (error) {
      toast.push('error', t('Import failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setImporting(false)
    }
  }

  const addFolder = async (): Promise<void> => {
    const folder = await window.api.app.pickFolder()
    if (!folder) return
    setImporting(true)
    try {
      importSummary(await window.api.library.importPaths([folder]))
    } catch (error) {
      toast.push('error', t('Import failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setImporting(false)
    }
  }

  const rescan = async (): Promise<void> => {
    setScanning(true)
    try {
      await window.api.library.scan()
      toast.push('info', t('Library refreshed'))
    } finally {
      setScanning(false)
    }
  }

  const removeSong = async (song: LibrarySong): Promise<void> => {
    if (
      !window.confirm(
        t('Delete “{title}” from the local library?\n\nThe song folder and its files will be removed.', {
          title: song.title
        })
      )
    ) {
      return
    }
    setBusy(`delete-${song.id}`)
    try {
      await window.api.library.remove(song.id)
      setSelected((current) => {
        const next = new Set(current)
        next.delete(song.id)
        return next
      })
      if (detailId === song.id) setDetailId(null)
      toast.push('success', t('Song deleted'))
    } catch (error) {
      toast.push('error', t('Could not delete song'), error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const saveDetails = async (): Promise<void> => {
    if (!detail) return
    setBusy('save')
    try {
      const updated = await window.api.library.update(detail.id, {
        title: title.trim(),
        artist: artistField.trim(),
        renameFolder
      })
      setDetailId(updated.id)
      toast.push('success', t('Song details saved'), renameFolder ? t('The folder was renamed too.') : undefined)
    } catch (error) {
      toast.push('error', t('Could not save details'), error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const setCover = async (type: 'lookup' | 'generated' | 'file'): Promise<void> => {
    if (!detail) return
    setBusy(`cover-${type}`)
    try {
      if (type === 'file') {
        const path = await window.api.app.pickImage()
        if (!path) return
        await window.api.library.setCover(detail.id, { type: 'file', path })
        toast.push('success', t('Cover updated'))
      } else {
        await window.api.library.setCover(detail.id, { type })
        toast.push('success', t(type === 'lookup' ? 'Cover downloaded' : 'New cover generated'))
      }
    } catch (error) {
      toast.push(
        'error',
        t(type === 'lookup' ? 'No cover found' : 'Could not update cover'),
        error instanceof Error ? error.message : String(error)
      )
    } finally {
      setBusy(null)
    }
  }

  const replaceAudio = async (): Promise<void> => {
    if (!detail) return
    const files = await window.api.app.pickAudioFiles()
    if (!files.length) return
    setBusy('audio')
    try {
      await window.api.library.replaceAudio(detail.id, files[0])
      toast.push('success', t('Audio file replaced'))
    } catch (error) {
      toast.push('error', t('Could not replace audio'), error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const upload = async (ids: string[]): Promise<void> => {
    if (!ids.length) return
    if (!settings?.ftp.host) {
      toast.push('warn', t('Connect your PS5 first'), t('Enter the PS5 IP on the PS5 screen.'))
      return
    }
    setBusy('upload')
    try {
      const result = await window.api.ftp.upload(ids, true)
      if (result.ok) {
        toast.push('success', result.message)
        onRefreshRemote()
      } else {
        toast.push('error', t('Upload problem'), t(result.message))
      }
    } catch (error) {
      toast.push('error', t('Upload failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const batchDelete = async (): Promise<void> => {
    const ids = Array.from(selected)
    if (!ids.length) return
    if (!window.confirm(t('Delete {count} song(s) from the local library?', { count: ids.length }))) return
    setBusy('batch-delete')
    try {
      for (const id of ids) await window.api.library.remove(id)
      setSelected(new Set())
      toast.push('success', t('Deleted {count} song(s)', { count: ids.length }))
    } catch (error) {
      toast.push('error', t('Delete failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const batchCovers = async (): Promise<void> => {
    const ids = Array.from(selected)
    if (!ids.length) return
    setBusy('batch-covers')
    let fetched = 0
    let missing = 0
    try {
      for (const id of ids) {
        try {
          await window.api.library.setCover(id, { type: 'lookup' })
          fetched += 1
        } catch {
          missing += 1
        }
      }
      if (fetched) {
        toast.push('success', t('Updated {count} cover(s)', { count: fetched }), missing ? t('{count} had no online match.', { count: missing }) : undefined)
      } else {
        toast.push('info', t('No online covers found'), t('Try again later or generate covers instead.'))
      }
    } finally {
      setBusy(null)
    }
  }

  const readySelected = Array.from(selected).filter(
    (id) => songs.find((song) => song.id === id)?.status !== 'invalid'
  )

  return (
    <div className="animate-fade-in space-y-4">
      <Panel className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lp-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Search title, artist or folder…')}
              className="pl-9"
            />
          </div>
          <Select value={filter} onChange={(event) => setFilter(event.target.value as Filter)} className="w-[140px]">
            <option value="all">{t('All statuses')}</option>
            <option value="ready">{t('Ready')}</option>
            <option value="warning">{t('Needs a check')}</option>
            <option value="invalid">{t('Needs fixing')}</option>
          </Select>
          <Select value={artist} onChange={(event) => setArtist(event.target.value)} className="w-[160px]">
            <option value="all">{t('All artists')}</option>
            {artists.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className="w-[140px]">
            <option value="recent">{t('Recently changed')}</option>
            <option value="title">{t('Title A–Z')}</option>
            <option value="artist">{t('Artist A–Z')}</option>
            <option value="size">{t('Largest first')}</option>
          </Select>
          <div className="flex items-center gap-1 rounded-lg border border-lp-border p-0.5">
            <Button
              size="icon"
              variant={view === 'grid' ? 'subtle' : 'ghost'}
              className="h-8 w-8"
              onClick={() => setView('grid')}
              title={t('Grid view')}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant={view === 'list' ? 'subtle' : 'ghost'}
              className="h-8 w-8"
              onClick={() => setView('list')}
              title={t('List view')}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" loading={importing} onClick={() => void addFiles()}>
              <FolderPlus className="h-3.5 w-3.5" /> {t('Add files')}
            </Button>
            <Button size="sm" variant="outline" loading={importing} onClick={() => void addFolder()}>
              <FolderOpen className="h-3.5 w-3.5" /> {t('Add folder')}
            </Button>
            <Button size="sm" variant="ghost" loading={scanning} onClick={() => void rescan()}>
              <RefreshCw className="h-3.5 w-3.5" /> {t('Rescan')}
            </Button>
          </div>
          <div className="flex items-center gap-2 text-xs text-lp-muted">
            <span>
              {t('{count} of {total} songs', { count: filtered.length, total: songs.length })}
            </span>
            {!engineReady ? <Badge tone="warn">{t('Engine missing')}</Badge> : null}
          </div>
        </div>
      </Panel>

      {selected.size > 0 ? (
        <Panel className="flex flex-wrap items-center justify-between gap-2 border-lp-accent/30 bg-lp-accent/5 px-3 py-2">
          <span className="text-sm">
            <span className="font-semibold">{selected.size}</span> {t('selected')}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              loading={busy === 'batch-covers'}
              onClick={() => void batchCovers()}
            >
              <ImagePlus className="h-3.5 w-3.5" /> {t('Fetch covers')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={busy === 'upload'}
              disabled={!readySelected.length}
              onClick={() => void upload(readySelected)}
            >
              <Send className="h-3.5 w-3.5" /> {t('Upload ready')}
            </Button>
            <Button size="sm" variant="danger" loading={busy === 'batch-delete'} onClick={() => void batchDelete()}>
              <Trash2 className="h-3.5 w-3.5" /> {t('Delete')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              {t('Clear')}
            </Button>
          </div>
        </Panel>
      ) : null}

      {!songs.length ? (
        <Panel className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lp-panel2 text-lp-accent">
            <Music4 className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t('No songs yet')}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-lp-muted">
              {t('Add files or a whole folder. LPMP3A converts everything to a compatible MP3, creates covers and writes the')}
              <code>info.json</code> {t('Leonida Player needs.')}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => void addFiles()}>
              <FolderPlus className="h-4 w-4" /> {t('Add files')}
            </Button>
            <Button variant="outline" onClick={() => void addFolder()}>
              <FolderOpen className="h-4 w-4" /> {t('Add folder')}
            </Button>
          </div>
        </Panel>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {filtered.map((song) => (
            <div
              key={song.id}
              className={cn(
                'group relative cursor-pointer overflow-hidden rounded-2xl border bg-lp-panel transition-all hover:-translate-y-0.5 hover:border-lp-accent/40 hover:shadow-glow',
                selected.has(song.id) ? 'border-lp-accent/70' : 'border-lp-border'
              )}
              onClick={() => openDetail(song)}
              onContextMenu={(event) => handleSongContextMenu(event, song)}
              onKeyDown={(event) => handleSongContextMenuKey(event, song)}
            >
              <div className="relative aspect-square overflow-hidden bg-lp-deep">
                <Cover
                  id={song.id}
                  version={song.modifiedAt}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div className="absolute left-2 top-2" onClick={(event) => event.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selected.has(song.id)}
                    onChange={() => toggle(song.id)}
                    className="h-4 w-4 accent-[var(--lp-accent)]"
                    aria-label={t('Select {title}', { title: song.title })}
                  />
                </div>
                <div className="absolute right-2 top-2">
                  <StatusBadge status={song.status} />
                </div>
                <div className="absolute inset-x-0 bottom-0 flex translate-y-2 items-center justify-end gap-1 bg-gradient-to-t from-black/80 to-transparent p-2 opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                  <Button size="icon" variant="subtle" className="h-7 w-7" title={t('Edit')} onClick={(event) => { event.stopPropagation(); openDetail(song) }}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="subtle"
                    className="h-7 w-7"
                    title={t('Upload to PS5')}
                    disabled={song.status === 'invalid'}
                    onClick={(event) => { event.stopPropagation(); void upload([song.id]) }}
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="danger"
                    className="h-7 w-7"
                    title={t('Delete')}
                    onClick={(event) => { event.stopPropagation(); void removeSong(song) }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="p-3">
                <p className="truncate text-sm font-semibold">{song.title}</p>
                <p className="truncate text-xs text-lp-muted">{song.artist}</p>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-lp-muted/80">
                  <span>{formatBytes(song.sizeBytes)}</span>
                  <span>{formatDuration(song.durationSec)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Panel className="overflow-hidden">
          <div className="grid grid-cols-[28px_1fr_140px_90px_90px_110px] items-center gap-3 border-b border-lp-border px-3 py-2 text-[11px] uppercase tracking-wide text-lp-muted">
            <span />
            <span>{t('Song')}</span>
            <span>{t('Artist')}</span>
            <span>{t('Status')}</span>
            <span>{t('Size')}</span>
            <span className="text-right">{t('Actions')}</span>
          </div>
          <div className="divide-y divide-lp-border/60">
            {filtered.map((song) => (
              <div
                key={song.id}
                className="grid grid-cols-[28px_1fr_140px_90px_90px_110px] items-center gap-3 px-3 py-2 hover:bg-lp-border/20"
                onContextMenu={(event) => handleSongContextMenu(event, song)}
                onKeyDown={(event) => handleSongContextMenuKey(event, song)}
              >
                <input
                  type="checkbox"
                  checked={selected.has(song.id)}
                  onChange={() => toggle(song.id)}
                  className="h-4 w-4 accent-[var(--lp-accent)]"
                  aria-label={t('Select {title}', { title: song.title })}
                />
                <button className="flex min-w-0 items-center gap-2 text-left" onClick={() => openDetail(song)}>
                  <Cover id={song.id} version={song.modifiedAt} className="h-9 w-9 shrink-0 rounded-lg" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{song.title}</span>
                    <span className="block truncate text-[11px] text-lp-muted">{song.folderName}</span>
                  </span>
                </button>
                <span className="truncate text-xs text-lp-muted">{song.artist}</span>
                <StatusBadge status={song.status} />
                <span className="text-xs text-lp-muted">{formatBytes(song.sizeBytes)}</span>
                <div className="flex items-center justify-end gap-1">
                  <Button size="icon" variant="ghost" className="h-7 w-7" title={t('Edit')} onClick={() => openDetail(song)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    title={t('Upload')}
                    disabled={song.status === 'invalid'}
                    onClick={() => void upload([song.id])}
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" title={t('Delete')} onClick={() => void removeSong(song)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {detail ? (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailId(null)
          }}
        >
          <div className="animate-slide-in flex h-full w-full max-w-[480px] flex-col overflow-y-auto border-l border-lp-borderlight bg-lp-panel shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-lp-border bg-lp-panel/95 px-4 py-3 backdrop-blur">
              <div>
                <h2 className="text-sm font-semibold">{t('Song details')}</h2>
                <p className="text-[11px] text-lp-muted">{detail.folderName}</p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setDetailId(null)} aria-label={t('Close')}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-4 p-4">
              <div className="relative overflow-hidden rounded-2xl border border-lp-border">
                <Cover id={detail.id} version={detail.modifiedAt} className="aspect-square w-full" />
                <div className="absolute bottom-2 left-2 flex gap-1">
                  <StatusBadge status={detail.status} />
                  <Badge tone="neutral">{formatBytes(detail.sizeBytes)}</Badge>
                  <Badge tone="neutral">{formatDuration(detail.durationSec)}</Badge>
                </div>
              </div>

              {detail.issues.length ? (
                <div className="space-y-1.5 rounded-xl border border-lp-warn/30 bg-lp-warn/5 p-3">
                  {detail.issues.map((item) => (
                    <div key={item.code} className="flex items-start gap-2 text-xs">
                      {item.level === 'error' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lp-bad" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lp-warn" />
                      )}
                      <span className={item.level === 'error' ? 'text-lp-bad' : 'text-lp-warn'}>
                        {item.message}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-lp-good/30 bg-lp-good/5 p-3 text-xs text-lp-good">
                  <CheckCircle2 className="h-4 w-4" /> {t('This song is fully compatible with Leonida Player.')}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Field label={t('Title')}>
                  <Input value={title} onChange={(event) => setTitle(event.target.value)} />
                </Field>
                <Field label={t('Artist')}>
                  <Input value={artistField} onChange={(event) => setArtistField(event.target.value)} />
                </Field>
              </div>
              <Checkbox
                label={t('Also rename the song folder to match the title')}
                checked={renameFolder}
                onChange={setRenameFolder}
              />
              <Button
                variant="primary"
                className="w-full"
                loading={busy === 'save'}
                disabled={!title.trim() || !artistField.trim()}
                onClick={() => void saveDetails()}
              >
                {t('Save title and artist')}
              </Button>

              <div className="rounded-xl border border-lp-border bg-lp-panel2/50 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-lp-muted">{t('Preview')}</p>
                <audio key={detail.id} controls src={window.api.library.previewUrl(detail.id)} className="w-full" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" loading={busy === 'cover-lookup'} onClick={() => void setCover('lookup')}>
                  <ImagePlus className="h-3.5 w-3.5" /> {t('Fetch cover')}
                </Button>
                <Button size="sm" variant="outline" loading={busy === 'cover-file'} onClick={() => void setCover('file')}>
                  <ImagePlus className="h-3.5 w-3.5" /> {t('Choose cover')}
                </Button>
                <Button size="sm" variant="outline" loading={busy === 'cover-generated'} onClick={() => void setCover('generated')}>
                  <Wand2 className="h-3.5 w-3.5" /> {t('Generate cover')}
                </Button>
                <Button size="sm" variant="outline" loading={busy === 'audio'} onClick={() => void replaceAudio()}>
                  <FileAudio className="h-3.5 w-3.5" /> {t('Replace audio')}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy === 'upload'}
                  disabled={detail.status === 'invalid'}
                  onClick={() => void upload([detail.id])}
                >
                  <Send className="h-3.5 w-3.5" /> {t('Upload to PS5')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void window.api.library.openFolder(detail.id)}>
                  <ExternalLink className="h-3.5 w-3.5" /> {t('Open folder')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className="col-span-2"
                  loading={busy === `delete-${detail.id}`}
                  onClick={() => void removeSong(detail)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {t('Delete from library')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {library?.scanning ? (
        <div className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-lp-border bg-lp-panel px-4 py-2 text-xs shadow-xl">
          <Spinner className="h-3.5 w-3.5" /> {t('Scanning library…')}
        </div>
      ) : null}
      {contextMenu ? (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          label={t('Song actions')}
          onClose={() => setContextMenu(null)}
          actions={[
            {
              label: t('Edit details'),
              icon: <Pencil className="h-4 w-4" />,
              onSelect: () => openDetail(contextMenu.song)
            },
            {
              label: t('Upload to PS5'),
              icon: <Send className="h-4 w-4" />,
              disabled: contextMenu.song.status === 'invalid',
              onSelect: () => void upload([contextMenu.song.id])
            },
            {
              label: t(selected.has(contextMenu.song.id) ? 'Deselect song' : 'Select song'),
              icon: <CheckCircle2 className="h-4 w-4" />,
              onSelect: () => toggle(contextMenu.song.id)
            },
            {
              label: t('Delete from library'),
              icon: <Trash2 className="h-4 w-4" />,
              danger: true,
              dividerBefore: true,
              onSelect: () => void removeSong(contextMenu.song)
            }
          ] satisfies ContextMenuAction[]}
        />
      ) : null}
    </div>
  )
}
