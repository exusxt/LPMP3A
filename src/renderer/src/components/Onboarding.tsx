/**
 * First-run wizard: library folder, audio engine and PS5 connection. Everything
 * can be changed later in Settings, and the PS5 step can be skipped.
 */

import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Folder,
  Gamepad2,
  Music2,
  Wrench
} from 'lucide-react'
import type { AppSettings, EngineStatus } from '../../../shared/types'
import { Button, Checkbox, Field, Input, Spinner } from './ui'
import { Logo } from './Logo'
import { cn } from '../theme'
import { useI18n } from '../i18n'

const STEPS = [
  { title: 'Your music folder', icon: Folder },
  { title: 'Audio engine', icon: Wrench },
  { title: 'Connect your PS5', icon: Gamepad2 }
]

export function Onboarding({
  settings,
  engine,
  onDone
}: {
  settings: AppSettings
  engine: EngineStatus | null
  onDone: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const [libraryDir, setLibraryDir] = useState(settings.libraryDir)
  const [host, setHost] = useState(settings.ftp.host)
  const [port, setPort] = useState(String(settings.ftp.port))
  const [user, setUser] = useState(settings.ftp.user)
  const [password, setPassword] = useState(settings.ftp.password)
  const [secure, setSecure] = useState(settings.ftp.secure)
  const [busy, setBusy] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  const engineReady = Boolean(engine?.ffmpeg.installed)
  const ytdlpReady = Boolean(engine?.ytdlp.installed)

  const pickFolder = async (): Promise<void> => {
    const chosen = await window.api.app.pickFolder()
    if (!chosen) return
    setLibraryDir(chosen)
    await window.api.settings.update({ libraryDir: chosen })
  }

  const install = async (kind: 'ffmpeg' | 'ytdlp'): Promise<void> => {
    setBusy(kind)
    try {
      if (kind === 'ffmpeg') await window.api.engine.installFfmpeg()
      else await window.api.engine.installYtdlp()
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setBusy(null)
    }
  }

  const testConnection = async (): Promise<void> => {
    setBusy('ftp')
    setTestResult(null)
    try {
      const ftp = {
        host: host.trim(),
        port: Number(port) || 2121,
        user,
        password,
        secure,
        safeFileNames: settings.ftp.safeFileNames,
        remoteRoot: settings.ftp.remoteRoot,
        timeoutMs: settings.ftp.timeoutMs,
        retries: settings.ftp.retries
      }
      await window.api.settings.update({ ftp })
      setTestResult(await window.api.ftp.test(ftp))
    } catch (error) {
      setTestResult({ ok: false, message: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(null)
    }
  }

  const finish = async (): Promise<void> => {
    await window.api.settings.update({ onboarded: true })
    onDone()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-lp-deep/85 p-6 backdrop-blur-md">
      <div className="animate-fade-in w-full max-w-xl overflow-hidden rounded-3xl border border-lp-borderlight bg-lp-panel shadow-2xl">
        <div className="border-b border-lp-border px-7 py-6">
          <div className="flex items-center gap-3">
            <Logo size="lg" />
            <div>
              <h1 className="text-xl font-semibold">{t('Welcome to LPMP3A')}</h1>
              <p className="text-sm text-lp-muted">
                {t('Prepare, preview and send your music library to Leonida Player.')}
              </p>
            </div>
          </div>
          <div className="mt-5 flex items-center gap-2">
            {STEPS.map((item, index) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="flex flex-1 items-center gap-2">
                  <div
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-full border text-xs',
                      index < step
                        ? 'border-lp-good/50 bg-lp-good/15 text-lp-good'
                        : index === step
                          ? 'border-lp-accent/60 bg-lp-accent/15 text-lp-accent'
                          : 'border-lp-border text-lp-muted'
                    )}
                  >
                    {index < step ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                  </div>
                  <span
                    className={cn(
                      'hidden text-xs sm:block',
                      index === step ? 'font-medium text-lp-text' : 'text-lp-muted'
                    )}
                  >
                    {t(item.title)}
                  </span>
                  {index < STEPS.length - 1 ? (
                    <div className={cn('h-px flex-1', index < step ? 'bg-lp-good/40' : 'bg-lp-border')} />
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>

        <div className="min-h-[290px] px-7 py-6">
          {step === 0 ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Folder className="h-4 w-4 text-lp-accent" /> {t('Where should your prepared songs live?')}
              </div>
              <p className="text-sm text-lp-muted">
                {t('Every song becomes its own folder with')}
                <code>song.mp3</code>, <code>cover.jpg</code> {t('and')}
                <code>info.json</code> {t('— exactly the layout Leonida Player expects. Your original files are never moved or deleted.')}
              </p>
              <div className="rounded-xl border border-lp-border bg-lp-panel2/60 p-3">
                <p className="break-all text-sm">{libraryDir}</p>
                <Button className="mt-3" variant="subtle" onClick={() => void pickFolder()}>
                  <Folder className="h-4 w-4" /> {t('Choose another folder')}
                </Button>
              </div>
              <p className="flex items-center gap-2 text-xs text-lp-muted">
                <Music2 className="h-3.5 w-3.5" /> {t('You can add music from files, folders or links later.')}
              </p>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-3">
              <p className="text-sm text-lp-muted">
                {t('LPMP3A manages ffmpeg and yt-dlp for you. ffmpeg is required to convert audio and create covers. yt-dlp is only needed for downloading from links.')}
              </p>
              <div className="rounded-xl border border-lp-border bg-lp-panel2/60 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">ffmpeg + ffprobe</p>
                    <p className="text-xs text-lp-muted">{t('Required · converts to MP3 and reads metadata')}</p>
                  </div>
                  {engineReady ? (
                    <span className="flex items-center gap-1.5 text-xs text-lp-good">
                      <CheckCircle2 className="h-4 w-4" /> {t('Ready')}
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busy === 'ffmpeg' || Boolean(engine?.ffmpeg.busy)}
                      onClick={() => void install('ffmpeg')}
                    >
                      {t('Install')}
                    </Button>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-lp-border bg-lp-panel2/60 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">yt-dlp</p>
                    <p className="text-xs text-lp-muted">{t('Optional · downloads music from links')}</p>
                  </div>
                  {ytdlpReady ? (
                    <span className="flex items-center gap-1.5 text-xs text-lp-good">
                      <CheckCircle2 className="h-4 w-4" /> {t('Ready')}
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busy === 'ytdlp' || Boolean(engine?.ytdlp.busy)}
                      onClick={() => void install('ytdlp')}
                    >
                      {t('Install')}
                    </Button>
                  )}
                </div>
              </div>
              {busy === 'ffmpeg' || busy === 'ytdlp' ? (
                <div className="flex items-center gap-2 text-xs text-lp-muted">
                  <Spinner className="h-4 w-4" /> {t('Downloading and installing — this can take a minute.')}
                </div>
              ) : null}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              <p className="text-sm text-lp-muted">
                {t('Enter the IP shown on your PS5. The default FTP port is 2121. Username and password are usually both empty on a PS5.')}
              </p>
              <div className="grid grid-cols-3 gap-3">
                <Field label={t('PS5 IP address')} className="col-span-2">
                  <Input
                    value={host}
                    onChange={(event) => setHost(event.target.value)}
                    placeholder="192.168.1.50"
                  />
                </Field>
                <Field label={t('Port')}>
                  <Input value={port} onChange={(event) => setPort(event.target.value)} inputMode="numeric" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('Username (optional)')}>
                  <Input value={user} onChange={(event) => setUser(event.target.value)} placeholder={t('anonymous')} />
                </Field>
                <Field label={t('Password (optional)')}>
                  <Input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={t('none')}
                  />
                </Field>
              </div>
              <Checkbox
                label={t('Use FTPS (only if your PS5 FTP server requires it)')}
                checked={secure}
                onChange={setSecure}
              />
              <div className="flex items-center gap-3">
                <Button variant="subtle" loading={busy === 'ftp'} onClick={() => void testConnection()}>
                  {t('Test connection')}
                </Button>
                {testResult ? (
                  <span className={cn('text-xs', testResult.ok ? 'text-lp-good' : 'text-lp-bad')}>
                    {testResult.message}
                  </span>
                ) : (
                  <span className="text-xs text-lp-muted">{t('You can skip this and connect later.')}</span>
                )}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-lp-border px-7 py-4">
          <Button variant="ghost" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0}>
            <ArrowLeft className="h-4 w-4" /> {t('Back')}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => void finish()}>
              {t('Skip setup')}
            </Button>
            {step < STEPS.length - 1 ? (
              <Button variant="primary" onClick={() => setStep((current) => current + 1)}>
                {t('Continue')} <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button variant="primary" onClick={() => void finish()}>
                <Check className="h-4 w-4" /> {t('Start using LPMP3A')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
