import { useId, useState, type ReactNode, type Ref } from 'react'
import { lookType } from '../../../styles/typography'
import { FoldChevron } from '../../look/FoldChevron'
import type { PanelPass } from './pass'

export interface PanelSectionProps extends PanelPass {
  heading?: ReactNode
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
  /** The lane owns spacing here. Use an inset only at a surface boundary. */
  lane?: boolean
  inset?: boolean
  frame?: boolean
  action?: ReactNode
  foot?: ReactNode
  headingLevel?: 'h2' | 'h3' | 'h4'
  sectionRef?: Ref<HTMLElement>
  bodyRef?: Ref<HTMLDivElement>
  bodyProps?: PanelPass
  children: ReactNode
}

export const PANEL_FRAME = 'ok-float border-panel-border bg-panel'
export const PANEL_SECTION_HEADER = 'flex min-w-0 items-start justify-between gap-2'
export const PANEL_SECTION_BODY = 'grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2'
export const PANEL_SECTION_STACK = 'space-y-4'

export function PanelSection({ heading: title, count, fold = 'none', marker, meta, open: controlled, onToggle, note, toggle, fitToggle = false, variant = 'section',
  lane = false, inset = false, frame = false, action, foot, headingLevel: Heading = 'h3', sectionRef, bodyRef, bodyProps, children, ...pass }: PanelSectionProps) {
  const bodyId = useId()
  const [own, setOwn] = useState(fold === 'open')
  const open = controlled ?? own
  const foldable = fold !== 'none'
  const expanded = !foldable || open
  const heading = (
    <>
      {marker}
      {title == null ? null : <span className={lane ? 'min-w-0 flex-1' : 'min-w-0'}>{title}</span>}
      {count !== undefined && (
        <span className={`${lookType.meta} tabular-nums text-text-light`}>{count}</span>
      )}
    </>
  )

  const quiet = variant === 'quiet'
  const press = (
    <button type="button" {...toggle} aria-expanded={open} aria-controls={bodyId}
      className={`flex min-w-0 ${quiet && !lane ? 'items-start' : 'items-center'}${fitToggle ? ' justify-self-start -mx-2 px-2' : ''} gap-1 rounded-sm text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header ${quiet ? `${lookType.controlCompact} text-text-header` : lane ? lookType.heading : lookType.control}`}
      onClick={() => { if (onToggle) onToggle(); if (controlled === undefined) setOwn((wasOpen) => !wasOpen) }}>
      <FoldChevron open={open} />
      {heading}
    </button>
  )
  if (lane) {
    const hasHeading = title != null || marker != null || count !== undefined || foldable
    return (
      <section {...pass} ref={sectionRef} data-ds="panel-section" data-variant={quiet ? 'quiet' : undefined} data-panel-recipe="lane"
        className={`${lookType.body} grid min-w-0 w-full grid-cols-[minmax(0,1fr)] gap-1 ${frame ? PANEL_FRAME : inset ? 'p-3' : ''}`}>
        {hasHeading || meta != null || action != null ? (
          <div data-panel-header="" className={PANEL_SECTION_HEADER}>
            {hasHeading && (quiet ? press : (
              <Heading className={`${lookType.heading} m-0 flex min-w-0 flex-1 items-center gap-1 text-text-header`}>
                {foldable ? press : heading}
              </Heading>
            ))}
            {meta == null ? null : <div className={`${lookType.meta} text-text-light`}>{meta}</div>}
            {action == null ? null : <div className="ml-auto shrink-0">{action}</div>}
          </div>
        ) : null}
        {note}
        <div {...bodyProps} ref={bodyRef} id={foldable ? bodyId : bodyProps?.id}
          hidden={!expanded || bodyProps?.hidden || undefined} data-panel-body="" className={expanded && !bodyProps?.hidden ? PANEL_SECTION_BODY : 'hidden'}>
          {children}
        </div>
        {foot == null ? null : <div data-panel-foot="" className={PANEL_SECTION_BODY}>{foot}</div>}
      </section>
    )
  }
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
        <h3 className={`${lookType.heading} flex min-w-0 items-center gap-1 text-text-header`}>
          {foldable ? press : heading}
        </h3>
        {meta != null && <div className={`${lookType.meta} text-text-light`}>{meta}</div>}
      </div>
      {note}
      <div id={foldable ? bodyId : undefined} hidden={!expanded} className={expanded ? 'grid grid-cols-1 gap-2' : 'hidden'}>
        {children}
      </div>
    </section>
  )
}
