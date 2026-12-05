/** Download queue: probe a link, pick playlist tracks, then follow progress. */

import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  DownloadCloud,
  Link2,
  ListMusic,
  Pause,
  Play,
  RotateCw,
  Scissors,
  Trash2,
  X
} from 'lucide-react'
import { formatDuration } from '../../../shared/limits'
import type {
  BinaryProgress,
  DownloadJob,
  EngineStatus,
  ProbeResult
} from '../../../shared/types'
import { Badge, Button, ContextMenu, Panel, ProgressBar, Spinner, Textarea, type ContextMenuAction } from '../components/ui'
import { useToast } from '../components/toast'
import { useI18n } from '../i18n'

const STATUS_TONE: Record<DownloadJob['status'], 'neutral' | 'accent' | 'good' | 'warn' | 'bad'> = {
  queued: 'neutral',
  probing: 'accent',
  downloading: 'accent',
  processing: 'warn',
  paused: 'warn',
  done: 'good',
  error: 'bad',
  canceled: 'neutral'
}

const STATUS_LABEL: Record<DownloadJob['status'], string> = {
  queued: 'Queued',
  probing: 'Checking',
  downloading: 'Downloading',
  processing: 'Importing',
  paused: 'Paused',
  done: 'Done',
  error: 'Failed',
  canceled: 'Cancelled'
}

export function DownloadsScreen({
  downloads,
  engine,
  engineProgress,
  onNavigateLibrary,
  pendingUrl,
  onPendingUrlHandled
}: {
  downloads: DownloadJob[]
  engine: EngineStatus | null
  engineProgress: BinaryProgress | null
  onNavigateLibrary: () => void
  pendingUrl?: string | null
  onPendingUrlHandled?: () => void
}): React.JSX.Element {
  const toast = useToast()
  const { t } = useI18n()
  const [url, setUrl] = useState('')
  const [probe, setProbe] = useState<ProbeResult | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [probing, setProbing] = useState(false)
  const [installing, setInstalling] = useState<string | null>(null)
  const [linkMenu, setLinkMenu] = useState<{ x: number; y: number; selectionStart: number; selectionEnd: number } | null>(null)
  const linkInputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!pendingUrl) return
    setUrl(pendingUrl)
    setProbe(null)
    onPendingUrlHandled?.()
  }, [pendingUrl, onPendingUrlHandled])

  const ready = Boolean(engine?.ytdlp.installed && engine?.ffmpeg.installed)
  const active = downloads.filter((job) => ['downloading', 'processing', 'queued', 'probing'].includes(job.status))
  const finished = downloads.filter((job) => !active.includes(job))

  const install = async (kind: 'ffmpeg' | 'ytdlp'): Promise<void> => {
    setInstalling(kind)
    try {
      if (kind === 'ffmpeg') await window.api.engine.installFfmpeg()
      else await window.api.engine.installYtdlp()
    } catch (error) {
      toast.push('error', t('Install failed'), error instanceof Error ? error.message : String(error))
    } finally {
      setInstalling(null)
    }
  }

  const checkLink = async (): Promise<void> => {
    const value = url.trim()
    if (!value) return
    setProbing(true)
    setProbe(null)
    try {
      const result = await window.api.downloads.probe(value)
      setProbe(result)
      setSelected(new Set(result.entries.map((entry) => entry.index)))
    } catch (error) {
      toast.push('error', t('Could not read this link'), error instanceof Error ? error.message : String(error))
    } finally {
      setProbing(false)
    }
  }

  const enqueue = async (items: Array<{ url: string; title?: string; artist?: string; thumbnail?: string | null; durationSec?: number | null }>): Promise<void> => {
    if (!items.length) return
    try {
      const jobs = await window.api.downloads.enqueue(items)
      if (jobs.length) toast.push('success', t('Added {count} download(s) to the queue', { count: jobs.length }))
      else toast.push('info', t('Those links are already queued or downloaded'))
      setProbe(null)
      setUrl('')
    } catch (error) {
      toast.push('error', t('Could not start download'), error instanceof Error ? error.message : String(error))
    }
  }

  const downloadProbe = async (): Promise<void> => {
    if (!probe) return
    if (!probe.entries.length) {
      await enqueue([
        {
          url: probe.url,
          title: probe.title,
          artist: probe.artist,
          thumbnail: probe.thumbnail,
          durationSec: probe.durationSec
        }
      ])
      return
    }
    const items = probe.entries
      .filter((entry) => selected.has(entry.index))
      .map((entry) => ({
        url: entry.url,
        title: entry.title,
        artist: entry.uploader,
        thumbnail: entry.thumbnail,
        durationSec: entry.durationSec
      }))
    await enqueue(items)
  }

  const showLinkContextMenu = (event: React.MouseEvent<HTMLTextAreaElement>): void => {
    event.preventDefault()
    linkInputRef.current = event.currentTarget
    const bounds = event.currentTarget.getBoundingClientRect()
    setLinkMenu({
      x: event.clientX || bounds.left + bounds.width / 2,
      y: event.clientY || bounds.top + bounds.height / 2,
      selectionStart: event.currentTarget.selectionStart,
      selectionEnd: event.currentTarget.selectionEnd
    })
  }

  const pasteLink = async (): Promise<void> => {
    const input = linkInputRef.current
    if (!input || !linkMenu) return
    try {
      const clipboardText = await window.api.app.readClipboardText()
      if (!clipboardText) {
        toast.push('info', t('Clipboard is empty'))
        return
      }
      const nextUrl =
        url.slice(0, linkMenu.selectionStart) + clipboardText + url.slice(linkMenu.selectionEnd)
      const cursor = linkMenu.selectionStart + clipboardText.length
      setUrl(nextUrl)
      setProbe(null)
      requestAnimationFrame(() => {
        input.focus()
        input.setSelectionRange(cursor, cursor)
      })
    } catch (error) {
      toast.push('error', t('Could not access clipboard'), error instanceof Error ? error.message : String(error))
    }
  }

  const copyLinkSelection = async (cut: boolean): Promise<void> => {
    if (!linkMenu) return
    const { selectionStart, selectionEnd } = linkMenu
    if (selectionStart === selectionEnd) return
    try {
      await window.api.app.writeClipboardText(url.slice(selectionStart, selectionEnd))
      if (cut) {
        const nextUrl = url.slice(0, selectionStart) + url.slice(selectionEnd)
        setUrl(nextUrl)
        setProbe(null)
        requestAnimationFrame(() => {
          linkInputRef.current?.focus()
          linkInputRef.current?.setSelectionRange(selectionStart, selectionStart)
        })
      }
    } catch (error) {
      toast.push('error', t('Could not access clipboard'), error instanceof Error ? error.message : String(error))
    }
  }

  const linkContextActions: ContextMenuAction[] = linkMenu
    ? [
        {
          label: t('Paste'),
          icon: <ClipboardPaste className="h-4 w-4" />,
          onSelect: () => void pasteLink()
        },
        {
          label: t('Cut'),
          icon: <Scissors className="h-4 w-4" />,
          disabled: linkMenu.selectionStart === linkMenu.selectionEnd,
          onSelect: () => void copyLinkSelection(true)
        },
        {
          label: t('Copy'),
          icon: <Copy className="h-4 w-4" />,
          disabled: linkMenu.selectionStart === linkMenu.selectionEnd,
          onSelect: () => void copyLinkSelection(false)
        },
        {
          label: t('Select all'),
          icon: <CheckCircle2 className="h-4 w-4" />,
          onSelect: () => linkInputRef.current?.select()
        },
        {
          label: t('Check link'),
          icon: <ListMusic className="h-4 w-4" />,
          dividerBefore: true,
          disabled: !url.trim() || !ready || probing,
          onSelect: () => void checkLink()
        },
        {
          label: t('Quick add'),
          icon: <DownloadCloud className="h-4 w-4" />,
          disabled: !url.trim() || !ready,
          onSelect: () => void enqueue([{ url: url.trim() }])
        }
      ]
    : []

  return (
    <div className="animate-fade-in space-y-4">
      {!ready ? (
        <Panel className="border-lp-warn/40 bg-lp-warn/5 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-lp-warn" />
            <div className="flex-1">
              <p className="text-sm font-semibold">{t('Downloads need the audio engine')}</p>
              <p className="mt-1 text-xs text-lp-muted">
                {t('yt-dlp fetches the audio, ffmpeg converts it to MP3 and prepares the Leonida folder. Install both to enable downloads.')}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={engine?.ffmpeg.installed ? 'good' : 'primary'}
                  loading={installing === 'ffmpeg' || Boolean(engine?.ffmpeg.busy)}
                  onClick={() => void install('ffmpeg')}
                >
                  {t(engine?.ffmpeg.installed ? 'ffmpeg ready' : 'Install ffmpeg')}
                </Button>
                <Button
                  size="sm"
                  variant={engine?.ytdlp.installed ? 'good' : 'outline'}
                  loading={installing === 'ytdlp' || Boolean(engine?.ytdlp.busy)}
                  onClick={() => void install('ytdlp')}
                >
                  {t(engine?.ytdlp.installed ? 'yt-dlp ready' : 'Install yt-dlp')}
                </Button>
              </div>
              {engineProgress ? (
                <div className="mt-3">
                  <p className="mb-1 text-[11px] text-lp-muted">{t(engineProgress.message)}</p>
                  <ProgressBar value={engineProgress.percent} />
                </div>
              ) : null}
            </div>
          </div>
        </Panel>
      ) : null}

      <Panel className="p-4">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-lp-accent" />
          <h2 className="text-sm font-semibold">{t('Download from a link')}</h2>
          <Badge tone="neutral">yt-dlp</Badge>
        </div>
        <p className="mt-1 text-xs text-lp-muted">
          {t('Paste a video or playlist URL. LPMP3A keeps the best audio, converts it to MP3 and imports it directly into your library. Only download content you own or are allowed to use.')}
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Textarea
            rows={2}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onContextMenu={showLinkContextMenu}
            placeholder="https://www.youtube.com/watch?v=…"
            className="flex-1"
          />
          <div className="flex gap-2 sm:flex-col">
            <Button
              variant="primary"
              className="flex-1 sm:flex-none"
              loading={probing}
              disabled={!ready || !url.trim()}
              onClick={() => void checkLink()}
            >
              <ListMusic className="h-4 w-4" /> {t('Check link')}
            </Button>
            <Button
              variant="outline"
              className="flex-1 sm:flex-none"
              disabled={!ready || !url.trim()}
              onClick={() =>
                void enqueue([{ url: url.trim(), title: undefined, artist: undefined }]).catch(() => undefined)
              }
            >
              <DownloadCloud className="h-4 w-4" /> {t('Quick add')}
            </Button>
          </div>
        </div>

        {probe ? (
          <div className="mt-4 rounded-xl border border-lp-border bg-lp-panel2/60 p-3">
            <div className="flex items-start gap-3">
              {probe.thumbnail ? (
                <img src={probe.thumbnail} alt="" className="h-16 w-24 rounded-lg object-cover" />
              ) : (
                <div className="flex h-16 w-24 items-center justify-center rounded-lg bg-lp-deep text-lp-muted">
                  <DownloadCloud className="h-6 w-6" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{probe.title}</p>
                <p className="truncate text-xs text-lp-muted">{probe.artist || t('Unknown artist')}</p>
                <div className="mt-1 flex items-center gap-2">
                  {probe.playlistTitle ? (
                    <Badge tone="accent">{t('{count} tracks', { count: probe.entries.length })}</Badge>
                  ) : (
                    <Badge tone="neutral">{formatDuration(probe.durationSec)}</Badge>
                  )}
                </div>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setProbe(null)} aria-label={t('Dismiss')}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {probe.entries.length ? (
              <div className="mt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs text-lp-muted">{t('{count} selected', { count: selected.size })}</span>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelected(new Set(probe.entries.map((entry) => entry.index)))}
                    >
                      {t('Select all')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                      {t('Clear')}
                    </Button>
                  </div>
                </div>
                <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                  {probe.entries.map((entry) => (
                    <label
                      key={entry.index}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-lp-border/30"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(entry.index)}
                        onChange={() =>
                          setSelected((current) => {
                            const next = new Set(current)
                            if (next.has(entry.index)) next.delete(entry.index)
                            else next.add(entry.index)
                            return next
                          })
                        }
                        className="h-4 w-4 accent-[var(--lp-accent)]"
                      />
                      <span className="w-6 shrink-0 text-right text-[11px] text-lp-muted">{entry.index}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{entry.title}</span>
                        <span className="block truncate text-[11px] text-lp-muted">{entry.uploader}</span>
                      </span>
                      <span className="text-[11px] text-lp-muted">{formatDuration(entry.durationSec)}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-3 flex justify-end">
              <Button
                variant="primary"
                disabled={probe.entries.length > 0 && selected.size === 0}
                onClick={() => void downloadProbe()}
              >
                <DownloadCloud className="h-4 w-4" />
                {probe.entries.length
                  ? t('Download {count} track(s)', { count: selected.size })
                  : t('Add to queue')}
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-lp-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">{t('Queue')}</h2>
            <p className="text-xs text-lp-muted">
              {active.length ? t('{count} active', { count: active.length }) : t('Nothing downloading')} ·{' '}
              {t('{count} total', { count: downloads.length })}
            </p>
          </div>
          {downloads.some((job) => ['done', 'error', 'canceled'].includes(job.status)) ? (
            <Button size="sm" variant="ghost" onClick={() => void window.api.downloads.clearFinished()}>
              {t('Clear finished')}
            </Button>
          ) : null}
        </div>

        {!downloads.length ? (
          <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
            <DownloadCloud className="h-8 w-8 text-lp-muted" />
            <p className="text-sm font-medium">{t('The queue is empty')}</p>
            <p className="max-w-sm text-xs text-lp-muted">
              {t('Paste a link above and press “Check link” to preview a single track or a playlist.')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-lp-border/60">
            {[...active, ...finished].map((job) => (
              <div key={job.id} className="flex items-start gap-3 px-4 py-3">
                {job.thumbnail ? (
                  <img src={job.thumbnail} alt="" className="h-12 w-12 rounded-lg object-cover" />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-lp-deep text-lp-muted">
                    <DownloadCloud className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{job.title}</p>
                    <Badge tone={STATUS_TONE[job.status]}>{t(STATUS_LABEL[job.status])}</Badge>
                  </div>
                  <p className="truncate text-xs text-lp-muted">{job.artist}</p>
                  {['downloading', 'processing', 'queued'].includes(job.status) ? (
                    <div className="mt-2">
                      <ProgressBar value={job.progress} />
                      <div className="mt-1 flex items-center justify-between text-[11px] text-lp-muted">
                        <span>{job.status === 'processing' ? t('Preparing library folder…') : `${job.progress}%`}</span>
                        <span>
                          {job.speed ?? ''}
                          {job.eta ? ` · ${t('ETA')} ${job.eta}` : ''}
                        </span>
                      </div>
                    </div>
                  ) : null}
                  {job.error ? <p className="mt-1 text-[11px] text-lp-bad">{job.error}</p> : null}
                  {job.status === 'done' ? (
                    <button
                      onClick={onNavigateLibrary}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] text-lp-good hover:underline"
                    >
                      <CheckCircle2 className="h-3 w-3" /> {t('View in library')}
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  {job.status === 'downloading' || job.status === 'queued' ? (
                    <Button size="icon" variant="ghost" className="h-8 w-8" title={t('Pause')} onClick={() => void window.api.downloads.pause(job.id)}>
                      <Pause className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  {job.status === 'paused' ? (
                    <Button size="icon" variant="ghost" className="h-8 w-8" title={t('Resume')} onClick={() => void window.api.downloads.resume(job.id)}>
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  {['downloading', 'processing', 'queued', 'probing', 'paused'].includes(job.status) ? (
                    <Button size="icon" variant="ghost" className="h-8 w-8" title={t('Cancel')} onClick={() => void window.api.downloads.cancel(job.id)}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  {['error', 'canceled', 'done'].includes(job.status) ? (
                    <>
                      <Button size="icon" variant="ghost" className="h-8 w-8" title={t('Retry')} onClick={() => void window.api.downloads.retry(job.id)}>
                        <RotateCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8" title={t('Remove')} onClick={() => void window.api.downloads.remove(job.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {probing ? (
        <div className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-lp-border bg-lp-panel px-4 py-2 text-xs shadow-xl">
          <Spinner className="h-3.5 w-3.5" /> {t('Reading link metadata…')}
        </div>
      ) : null}
      {linkMenu ? (
        <ContextMenu
          x={linkMenu.x}
          y={linkMenu.y}
          label={t('Link actions')}
          actions={linkContextActions}
          onClose={() => setLinkMenu(null)}
        />
      ) : null}
    </div>
  )
}
