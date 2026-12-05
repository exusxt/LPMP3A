/**
 * Small, theme-aware UI primitives shared by every screen. All colors resolve
 * to the active theme's CSS variables.
 */

import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, ClipboardPaste, Copy, Loader2, Scissors, X } from 'lucide-react'
import { cn } from '../theme'
import { useI18n } from '../i18n'
import { useToast } from './toast'

type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'subtle' | 'good'
type Size = 'sm' | 'md' | 'icon'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-lp-accent text-lp-deep font-semibold hover:brightness-110 shadow-glow border border-transparent',
  outline:
    'border border-lp-borderlight bg-lp-panel2/60 text-lp-text hover:border-lp-accent/60 hover:bg-lp-panel',
  ghost: 'text-lp-muted hover:text-lp-text hover:bg-lp-border/40 border border-transparent',
  danger:
    'bg-lp-bad/15 text-lp-bad border border-lp-bad/40 hover:bg-lp-bad/25 font-medium',
  subtle:
    'bg-lp-panel2/80 text-lp-text border border-lp-border hover:border-lp-borderlight',
  good: 'bg-lp-good/15 text-lp-good border border-lp-good/40 hover:bg-lp-good/25 font-medium'
}

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  icon: 'h-9 w-9 rounded-lg justify-center'
}

export function Button({
  variant = 'outline',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  loading?: boolean
}): React.JSX.Element {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-lp-accent/70 disabled:cursor-not-allowed disabled:opacity-45',
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  )
}

export interface ContextMenuAction {
  label: string
  icon?: ReactNode
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
  dividerBefore?: boolean
}

export function ContextMenu({
  x,
  y,
  label,
  actions,
  onClose
}: {
  x: number
  y: number
  label: string
  actions: ContextMenuAction[]
  onClose: () => void
}): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const bounds = menu.getBoundingClientRect()
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))
    })
    menu.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
  }, [x, y])

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent): void => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) onClose()
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [onClose])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key === 'Tab') {
      onClose()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
    )
    if (!items.length) return
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (currentIndex + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[nextIndex]?.focus()
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={handleKeyDown}
      className="fixed z-50 min-w-56 rounded-xl border border-lp-borderlight bg-lp-panel p-1.5 shadow-2xl shadow-black/40"
      style={{ left: position.left, top: position.top }}
    >
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          role="menuitem"
          disabled={action.disabled}
          onClick={() => {
            onClose()
            action.onSelect()
          }}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-lp-accent/70 disabled:cursor-not-allowed disabled:opacity-40',
            action.dividerBefore && 'mt-1 border-t border-lp-border pt-2',
            action.danger
              ? 'text-lp-bad hover:bg-lp-bad/10'
              : 'text-lp-text hover:bg-lp-border/40'
          )}
        >
          {action.icon}
          {action.label}
        </button>
      ))}
    </div>,
    document.body
  )
}

export function Panel({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>): React.JSX.Element {
  return (
    <div
      className={cn(
        'rounded-2xl border border-lp-border bg-lp-panel shadow-lg shadow-black/10',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }
>(function Input({ className, invalid, ...props }, ref): React.JSX.Element {
  return (
    <input
      ref={ref}
      className={cn(
        'lp-form-control h-10 w-full rounded-xl border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-lp-accent/50',
        invalid ? 'border-lp-bad/70' : 'border-lp-border focus:border-lp-accent/60',
        className
      )}
      {...props}
    />
  )
})

export function ClipboardInput({
  value,
  onValueChange,
  className,
  onKeyDown,
  type = 'text',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onContextMenu'> & {
  value: string
  onValueChange: (value: string) => void
}): React.JSX.Element {
  const { t } = useI18n()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [menu, setMenu] = useState<{
    x: number
    y: number
    selectionStart: number
    selectionEnd: number
  } | null>(null)
  const [restoreCursor, setRestoreCursor] = useState<number | null>(null)

  useLayoutEffect(() => {
    if (restoreCursor === null) return
    const input = inputRef.current
    input?.focus()
    input?.setSelectionRange(restoreCursor, restoreCursor)
    setRestoreCursor(null)
  }, [restoreCursor, value])

  const openMenu = (input: HTMLInputElement, x: number, y: number): void => {
    setMenu({
      x,
      y,
      selectionStart: input.selectionStart ?? input.value.length,
      selectionEnd: input.selectionEnd ?? input.value.length
    })
  }

  const handleContextMenu = (event: React.MouseEvent<HTMLInputElement>): void => {
    event.preventDefault()
    openMenu(event.currentTarget, event.clientX, event.clientY)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    event.preventDefault()
    const bounds = event.currentTarget.getBoundingClientRect()
    openMenu(event.currentTarget, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
  }

  const paste = async (): Promise<void> => {
    if (!menu || props.disabled || props.readOnly) return
    try {
      const clipboardText = await window.api.app.readClipboardText()
      if (!clipboardText) {
        toast.push('info', t('Clipboard is empty'))
        return
      }
      const input = inputRef.current
      if (!input) return
      const nextValue =
        input.value.slice(0, menu.selectionStart) +
        clipboardText +
        input.value.slice(menu.selectionEnd)
      onValueChange(nextValue)
      setRestoreCursor(menu.selectionStart + clipboardText.length)
    } catch (error) {
      toast.push('error', t('Could not access clipboard'), error instanceof Error ? error.message : String(error))
    }
  }

  const copySelection = async (cut: boolean): Promise<void> => {
    if (!menu || menu.selectionStart === menu.selectionEnd || (cut && props.readOnly)) return
    const input = inputRef.current
    if (!input) return
    try {
      await window.api.app.writeClipboardText(input.value.slice(menu.selectionStart, menu.selectionEnd))
      if (cut) {
        onValueChange(input.value.slice(0, menu.selectionStart) + input.value.slice(menu.selectionEnd))
        setRestoreCursor(menu.selectionStart)
      }
    } catch (error) {
      toast.push('error', t('Could not access clipboard'), error instanceof Error ? error.message : String(error))
    }
  }

  const actions: ContextMenuAction[] = menu
    ? [
        {
          label: t('Paste'),
          icon: <ClipboardPaste className="h-4 w-4" />,
          disabled: props.disabled || props.readOnly,
          onSelect: () => void paste()
        },
        ...(type === 'password'
          ? []
          : [
              {
                label: t('Cut'),
                icon: <Scissors className="h-4 w-4" />,
                disabled: props.disabled || props.readOnly || menu.selectionStart === menu.selectionEnd,
                onSelect: () => void copySelection(true)
              },
              {
                label: t('Copy'),
                icon: <Copy className="h-4 w-4" />,
                disabled: props.disabled || menu.selectionStart === menu.selectionEnd,
                onSelect: () => void copySelection(false)
              }
            ]),
        {
          label: t('Select all'),
          icon: <CheckCircle2 className="h-4 w-4" />,
          onSelect: () => inputRef.current?.select()
        }
      ]
    : []

  return (
    <>
      <Input
        {...props}
        ref={inputRef}
        type={type}
        value={value}
        className={className}
        onChange={(event) => onValueChange(event.target.value)}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
      />
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={t('Text input actions')}
          actions={actions}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  )
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>): React.JSX.Element {
  return (
    <textarea
      className={cn(
        'lp-form-control w-full resize-none rounded-xl border border-lp-border px-3 py-2 text-sm focus:border-lp-accent/60 focus:outline-none focus:ring-2 focus:ring-lp-accent/50',
        className
      )}
      {...props}
    />
  )
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>): React.JSX.Element {
  return (
    <select
      className={cn(
        'lp-form-control h-10 w-full rounded-xl border border-lp-border px-3 text-sm focus:border-lp-accent/60 focus:outline-none focus:ring-2 focus:ring-lp-accent/50',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
  className
}: {
  label: string
  hint?: string
  error?: string | null
  children: ReactNode
  htmlFor?: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-xs font-semibold uppercase tracking-wide text-lp-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-lp-bad">{error}</p>
      ) : hint ? (
        <p className="text-xs text-lp-muted/80">{hint}</p>
      ) : null}
    </div>
  )
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
  className
}: {
  label: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <label
      className={cn(
        'flex cursor-pointer select-none items-center gap-2 text-sm text-lp-text',
        disabled && 'cursor-not-allowed opacity-50',
        className
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-[var(--lp-accent)]"
      />
      <span>{label}</span>
    </label>
  )
}

type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad'

const TONES: Record<Tone, string> = {
  neutral: 'bg-lp-border/40 text-lp-muted border-lp-border',
  accent: 'bg-lp-accent/15 text-lp-accent border-lp-accent/35',
  good: 'bg-lp-good/15 text-lp-good border-lp-good/35',
  warn: 'bg-lp-warn/15 text-lp-warn border-lp-warn/35',
  bad: 'bg-lp-bad/15 text-lp-bad border-lp-bad/35'
}

export function Badge({
  tone = 'neutral',
  children,
  className,
  title
}: {
  tone?: Tone
  children: ReactNode
  className?: string
  title?: string
}): React.JSX.Element {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        TONES[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

export function ProgressBar({
  value,
  tone = 'accent',
  indeterminate = false,
  className
}: {
  value: number
  tone?: 'accent' | 'good' | 'warn' | 'bad'
  indeterminate?: boolean
  className?: string
}): React.JSX.Element {
  const colors: Record<string, string> = {
    accent: 'bg-lp-accent',
    good: 'bg-lp-good',
    warn: 'bg-lp-warn',
    bad: 'bg-lp-bad'
  }
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-lp-deep/70', className)}>
      {indeterminate ? (
        <div className={cn('h-full w-1/3 animate-shimmer rounded-full', colors[tone])} />
      ) : (
        <div
          className={cn('h-full rounded-full transition-all duration-300', colors[tone])}
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      )}
    </div>
  )
}

export function Spinner({ className }: { className?: string }): React.JSX.Element {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-lp-accent', className)} />
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-lp-border px-6 py-14 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lp-panel2 text-lp-accent">
        {icon}
      </div>
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-lp-muted">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide = false
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}): React.JSX.Element | null {
  const { t } = useI18n()
  useEffect(() => {
    if (!open) return
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          'animate-fade-in flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-lp-borderlight bg-lp-panel shadow-2xl',
          wide ? 'max-w-3xl' : 'max-w-lg'
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-lp-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-lp-muted">{subtitle}</p> : null}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('Close')}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="border-t border-lp-border px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  )
}
