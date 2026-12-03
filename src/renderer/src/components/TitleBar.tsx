/** Frameless window title bar with drag region and window controls. */

import { Minus, Square, X } from 'lucide-react'
import { Logo } from './Logo'

export function TitleBar(): React.JSX.Element {
  return (
    <div className="drag-region flex h-9 w-full shrink-0 items-center justify-between border-b border-lp-border/70 bg-lp-deep/60 pl-3 backdrop-blur">
      <div className="flex items-center gap-2">
        <Logo size="sm" />
        <span className="text-xs font-semibold tracking-wide text-lp-text">LPMP3A</span>
        <span className="text-[10px] uppercase tracking-widest text-lp-muted">Leonida Player MP3 Assistant</span>
      </div>
      <div className="no-drag flex h-full items-stretch">
        <button
          onClick={() => window.api.app.minimize()}
          className="flex w-11 items-center justify-center text-lp-muted transition-colors hover:bg-lp-border/50 hover:text-lp-text"
          aria-label="Minimize"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => window.api.app.toggleMaximize()}
          className="flex w-11 items-center justify-center text-lp-muted transition-colors hover:bg-lp-border/50 hover:text-lp-text"
          aria-label="Maximize"
        >
          <Square className="h-3 w-3" />
        </button>
        <button
          onClick={() => window.api.app.close()}
          className="flex w-11 items-center justify-center text-lp-muted transition-colors hover:bg-lp-bad hover:text-white"
          aria-label="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
