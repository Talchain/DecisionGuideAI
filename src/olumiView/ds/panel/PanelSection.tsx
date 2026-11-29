import { useId, useState, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { FoldChevron } from '../../look/FoldChevron'
import type { PanelPass } from './pass'

export interface PanelSectionProps extends PanelPass {
  heading: ReactNode
  count?: number
  fold?: 'none' | 'open' | 'closed'
  marker?: ReactNode
  meta?: ReactNode
  /** A line under the heading that shows whether the fold is open or closed. */
  note?: ReactNode
  /** Hooks for the fold's toggle button (data-* only). */
  toggle?: { [k: `data-${string}`]: string | undefined }
  /** Controlled fold: the caller owns the state. */
  open?: boolean
  onToggle?: () => void
  children: ReactNode
}

export function PanelSection({ heading: title, count, fold = 'none', marker, meta, open: controlled, onToggle, note, toggle, children, ...pass }: PanelSectionProps) {
  const bodyId = useId()
  const [own, setOwn] = useState(fold === 'open')
  const open = controlled ?? own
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
    <section {...pass} data-ds="panel-section" className="grid min-w-0 gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className={`${typography.viewPanelHeading} flex min-w-0 items-center gap-1 text-text-header`}>
          {foldable ? (
            <button type="button" {...toggle} aria-expanded={open} aria-controls={bodyId}
              className="flex min-w-0 items-center gap-1 rounded-sm text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header"
              onClick={() => { if (onToggle) onToggle(); if (controlled === undefined) setOwn((wasOpen) => !wasOpen) }}>
              <FoldChevron open={open} />
              {heading}
            </button>
          ) : heading}
        </h3>
        {meta != null && <div className={`${typography.viewPanelMeta} text-text-light`}>{meta}</div>}
      </div>
      {note}
      <div id={foldable ? bodyId : undefined} hidden={!expanded} className={expanded ? 'grid gap-2' : 'hidden'}>
        {children}
      </div>
    </section>
  )
}
