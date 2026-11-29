import { useId, useState, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { FoldChevron } from '../../look/FoldChevron'

export interface PanelSectionProps {
  title: ReactNode
  count?: number
  fold?: 'none' | 'open' | 'closed'
  marker?: ReactNode
  meta?: ReactNode
  children: ReactNode
}

export function PanelSection({ title, count, fold = 'none', marker, meta, children }: PanelSectionProps) {
  const bodyId = useId()
  const [open, setOpen] = useState(fold === 'open')
  const foldable = fold !== 'none'
  const expanded = !foldable || open
  const heading = (
    <>
      {marker}
      <span className="min-w-0">{title}</span>
      {count !== undefined && (
        <span className={`${typography.viewPanelMeta} tabular-nums text-text-light`}>{count}</span>
      )}
    </>
  )

  return (
    <section data-ds="panel-section" className="grid min-w-0 gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className={`${typography.viewPanelHeading} flex min-w-0 items-center gap-1 text-text-header`}>
          {foldable ? (
            <button type="button" aria-expanded={open} aria-controls={bodyId}
              className="flex min-w-0 items-center gap-1 rounded-sm text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header"
              onClick={() => setOpen((wasOpen) => !wasOpen)}>
              <FoldChevron open={open} />
              {heading}
            </button>
          ) : heading}
        </h3>
        {meta != null && <div className={`${typography.viewPanelMeta} text-text-light`}>{meta}</div>}
      </div>
      <div id={foldable ? bodyId : undefined} hidden={!expanded} className={expanded ? 'grid gap-2' : 'hidden'}>
        {children}
      </div>
    </section>
  )
}
