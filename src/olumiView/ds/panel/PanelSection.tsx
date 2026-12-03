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
  /** Attributes for the fold's toggle button: data hooks, aria, and handlers such as a Tip's (never a class or style). */
  toggle?: PanelPass
  /** Let the toggle and its focus outline fit the text in a wide grid. */
  fitToggle?: boolean
  /** `quiet`: an inline fold inside running content ("+3 more", a reply's history): a meta-size toggle line, no h3. */
  variant?: 'section' | 'quiet'
  /** Controlled fold: the caller owns the state. */
  open?: boolean
  onToggle?: () => void
  children: ReactNode
}

export function PanelSection({ heading: title, count, fold = 'none', marker, meta, open: controlled, onToggle, note, toggle, fitToggle = false, variant = 'section', children, ...pass }: PanelSectionProps) {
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

  const quiet = variant === 'quiet'
  const press = (
    <button type="button" {...toggle} aria-expanded={open} aria-controls={bodyId}
      className={`flex min-w-0 ${quiet ? 'items-start' : 'items-center'}${fitToggle ? ' justify-self-start -mx-2 px-2' : ''} gap-1 rounded-sm text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header${quiet ? ` ${typography.viewPanelMeta} text-text-header` : ''}`}
      onClick={() => { if (onToggle) onToggle(); if (controlled === undefined) setOwn((wasOpen) => !wasOpen) }}>
      <FoldChevron open={open} />
      {heading}
    </button>
  )
  if (quiet) return (
    <div {...pass} data-ds="panel-section" data-variant="quiet" className="grid grid-cols-1 min-w-0 gap-1">
      {press}
      {note}
      <div id={bodyId} hidden={!open} className={open ? 'grid grid-cols-1 gap-1' : 'hidden'}>{children}</div>
    </div>
  )

  return (
    <section {...pass} data-ds="panel-section" className="grid grid-cols-1 min-w-0 gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className={`${typography.viewPanelHeading} flex min-w-0 items-center gap-1 text-text-header`}>
          {foldable ? press : heading}
        </h3>
        {meta != null && <div className={`${typography.viewPanelMeta} text-text-light`}>{meta}</div>}
      </div>
      {note}
      <div id={foldable ? bodyId : undefined} hidden={!expanded} className={expanded ? 'grid grid-cols-1 gap-2' : 'hidden'}>
        {children}
      </div>
    </section>
  )
}
