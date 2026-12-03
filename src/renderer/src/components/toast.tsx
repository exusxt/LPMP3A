/** Lightweight toast notifications used for import/transfer feedback. */

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '../theme'

type Tone = 'success' | 'error' | 'info' | 'warn'

interface ToastItem {
  id: number
  tone: Tone
  title: string
  message?: string
}

interface ToastContextValue {
  push: (tone: Tone, title: string, message?: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warn: AlertTriangle,
  info: Info
}

const TONES: Record<Tone, string> = {
  success: 'border-lp-good/40 text-lp-good',
  error: 'border-lp-bad/40 text-lp-bad',
  warn: 'border-lp-warn/40 text-lp-warn',
  info: 'border-lp-accent/40 text-lp-accent'
}

export function ToastProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const counter = useRef(0)

  const remove = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const push = useCallback(
    (tone: Tone, title: string, message?: string) => {
      counter.current += 1
      const id = counter.current
      setToasts((current) => [...current.slice(-4), { id, tone, title, message }])
      window.setTimeout(() => remove(id), tone === 'error' ? 7000 : 4500)
    },
    [remove]
  )

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[70] flex w-[340px] flex-col gap-2">
        {toasts.map((toast) => {
          const Icon = ICONS[toast.tone]
          return (
            <div
              key={toast.id}
              className={cn(
                'animate-slide-in pointer-events-auto flex items-start gap-3 rounded-xl border bg-lp-panel/95 p-3 shadow-xl backdrop-blur',
                TONES[toast.tone]
              )}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-lp-text">{toast.title}</p>
                {toast.message ? (
                  <p className="mt-0.5 break-words text-xs text-lp-muted">{toast.message}</p>
                ) : null}
              </div>
              <button
                onClick={() => remove(toast.id)}
                className="text-lp-muted transition-colors hover:text-lp-text"
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
