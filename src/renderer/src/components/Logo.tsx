import iconUrl from '../assets/icon.png'
import { cn } from '../theme'

/** App mark: the LPMP3A icon. */
export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }): React.JSX.Element {
  const box =
    size === 'sm' ? 'h-7 w-7 rounded-lg' : size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-9 w-9 rounded-xl'
  return (
    <div className={cn('flex shrink-0 items-center justify-center overflow-hidden shadow-glow', box)}>
      <img
        src={iconUrl}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="h-full w-full object-cover"
      />
    </div>
  )
}
