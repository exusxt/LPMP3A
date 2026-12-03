import { cn } from '../theme'

/** App mark: a vinyl record with a music note cut-out, drawn in CSS/SVG. */
export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }): React.JSX.Element {
  const box = size === 'sm' ? 'h-7 w-7 rounded-lg' : size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-9 w-9 rounded-xl'
  const icon = size === 'sm' ? 16 : size === 'lg' ? 30 : 20
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center bg-gradient-to-br from-lp-accent to-lp-accent2 text-lp-deep shadow-glow',
        box
      )}
    >
      <svg width={icon} height={icon} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="12.5" stroke="currentColor" strokeWidth="2.2" opacity="0.9" />
        <circle cx="16" cy="16" r="4.5" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="16" cy="16" r="1.3" fill="currentColor" />
        <path
          d="M23 5.5v8.2a3.1 3.1 0 1 1-1.8-2.8V8.3l-6 1.5v8.4a3.1 3.1 0 1 1-1.8-2.8V7.2L23 5.5Z"
          fill="currentColor"
          opacity="0.95"
        />
      </svg>
    </div>
  )
}
