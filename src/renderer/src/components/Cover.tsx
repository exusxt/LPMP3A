import { useState } from 'react'
import { Music2 } from 'lucide-react'
import type { SongStatus } from '../../../shared/types'
import { cn } from '../theme'
import { Badge } from './ui'
import { useI18n } from '../i18n'

/** Cover thumbnail with a themed fallback when the image is missing. */
export function Cover({
  id,
  version,
  className,
  iconClassName
}: {
  id: string | null
  version?: number
  className?: string
  iconClassName?: string
}): React.JSX.Element {
  // Remember which image URL failed so a freshly replaced cover gets a new
  // attempt instead of staying on the fallback for the life of the component.
  const imageKey = `${id ?? ''}:${version ?? 0}`
  const [failedKey, setFailedKey] = useState<string | null>(null)
  if (!id || failedKey === imageKey) {
    return (
      <div className={cn('cover-fallback flex items-center justify-center text-white/70', className)}>
        <Music2 className={cn('h-1/3 w-1/3', iconClassName)} />
      </div>
    )
  }
  return (
    <img
      src={`${window.api.library.coverUrl(id)}?v=${version ?? 0}`}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailedKey(imageKey)}
      className={cn('object-cover', className)}
    />
  )
}

export function StatusBadge({ status }: { status: SongStatus }): React.JSX.Element {
  const { t } = useI18n()
  if (status === 'ready') return <Badge tone="good">{t('Ready')}</Badge>
  if (status === 'warning') return <Badge tone="warn">{t('Check')}</Badge>
  return <Badge tone="bad">{t('Fix')}</Badge>
}
