import { lookType } from '../styles/typography'
/**
 * A revealed stance on a link (core `collab.link_marks`, olumi-core PR #22, API v1.30): one chip on the line it is about ("Priya doubts
 * this link"), core's words whole, each holder's stance in their own words as its hover and name (`title`, `label`). The chip is found by
 * the line's `holds` (the record and part it stands for), never by its two ends: two lines between the same cards are different links.
 * A mark core sets off the line (`line: false`) is drawn on its card instead (RevealMarks), never here.
 * Selecting either chip opens the Team tab with its link picked where the person says where they stand on it (olumiCore/team/linkPick.ts, Paul's step 6).
 */
import { controls, chipTextChrome } from '../styles/controls'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EdgeLabelRenderer } from '@xyflow/react'
import { linkWordsAt } from '../canvas/edges/linkWordsPlace'
import { useAnchoredTip } from './look/Tip'
import { placeAt } from './v12/links/place'
import type { View, ViewLink } from './client'
import { useViewStore } from './store'
import { lineStanceAllowed, openLinkStance } from '../olumiCore/team/linkPick'
import { isOlumiCoreLane } from '../olumiCore/lane'
import { lineMarkAt, markHover } from './linkMarkRules'

type Box = { readonly id?: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export type LinkMark = NonNullable<View['collab']['link_marks']>[number]
const initial = (by: string) => by.trim().charAt(0).toUpperCase()

/** Core's mark for this line, keyed on the record (and part) the line holds; null when core sends none, or keeps it off the line
 *  (linkMarkRules.ts: one chip per link, no part said as null or '' alike). */
export function linkMarkOf(view: View | null, link: Pick<ViewLink, 'holds'>): LinkMark | null {
  return lineMarkAt(view, null, link.holds)
}

/** DL ruling, 9 Nov: a line carrying core's disagreement chip is drawn at rest, a reason link or a route's rail too: a disagreement the team
 *  cannot see defeats the point. The chip alone marks it; the line keeps its sign's colour (V11), so a link never carries two encodings. */
export const useLineMarked = (i: number, link: Pick<ViewLink, 'holds'>): boolean =>
  useViewStore((s) => s.at === null && lineMarkAt(s.view, i, link.holds) !== null)

export function LinkMarkChip({ id, i, link, path, cards, midX, midY, actionStep }: { id: string; i: number; link: ViewLink; path: string; cards: readonly Box[]; midX: number; midY: number; actionStep?: ReactNode }): JSX.Element | null {
  const control = { id, link }
  const lane = isOlumiCoreLane()
  // Drawn once per link, on the first line holding it; on an earlier version nothing is drawn (it is shown as it was, without the dock).
  const mark = useViewStore((s) => {
    const found = s.at === null ? lineMarkAt(s.view, i, link.holds) : null
    return found !== null && (!lane || lineStanceAllowed(s.view?.model, control)) ? found : null
  })
  const hover = useAnchoredTip(mark === null ? undefined : markHover(mark), 'peek')
  const [size, setSize] = useState({ w: 0, h: 0 })
  const seen = useRef<ResizeObserver | null>(null)
  const chipRef = useRef<HTMLElement | null>(null)
  const attach = useCallback((el: HTMLElement | null) => {
    seen.current?.disconnect(); seen.current = null
    chipRef.current = el
    if (!el) return
    const read = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }))
    read()
    if (typeof ResizeObserver !== 'undefined') { seen.current = new ResizeObserver(read); seen.current.observe(el) }
  }, [])
  // At the point along the line nearest its middle where the chip touches no card and no card's chip rail (the edge passes the rails as
  // obstacles, railBoxes.ts), and not this line's own words: the link words' own rule (linkWordsPlace.ts).
  const at = useMemo(() => (size.w === 0 ? null : linkWordsAt(path, cards, size, { x: midX, y: midY })), [path, cards, size, midX, midY])
  // Where the chip stands is geometry: two custom properties (links/place.ts), turned into the transform by olumiLook.css `.ok-link-chip`.
  useLayoutEffect(() => { placeAt(chipRef.current, at?.x ?? midX, at?.y ?? midY) })
  if (mark === null && actionStep == null) return null
  const people = mark === null ? [] : [...new Map(mark.stances.map((s) => [s.by_id, s.by] as const)).entries()]
  const markButton = mark === null ? null : (
    <button type="button" ref={actionStep == null ? attach : undefined} aria-label={mark.label} aria-describedby={hover.describedBy} {...hover.handlers} data-link-mark={`links.${i}`} data-link-mark-kind={mark.kind}
      onClick={(e) => { e.stopPropagation(); openLinkStance(mark.link, lane ? control : undefined) }}
      className={`${lane ? `${chipTextChrome} ${lookType.controlCompact}` : /* @look-type-older */ controls.chipText}${actionStep == null ? ` ok-link-chip${at === null ? ' ok-link-hidden' : ''}` : ''} nodrag nopan inline-flex max-w-[240px] cursor-pointer items-center gap-1.5 border border-panel-border bg-panel text-left text-text-header shadow-1 transition-shadow duration-fast hover:shadow-2`}>
      <span aria-hidden="true" className="inline-flex flex-none">
        {people.map(([pid, by], k) => <span key={pid} className={`inline-grid h-[18px] w-[18px] place-items-center rounded-full border border-panel-border bg-canvas text-text-body ${k > 0 ? '-ml-1.5' : ''}`}>{initial(by)}</span>)}
      </span>
      <span className="min-w-0" data-view={`collab.link_marks.${link.holds?.record}.text`}>{mark.text}</span>
    </button>
  )
  return (
    <EdgeLabelRenderer>
      {actionStep == null ? markButton : (
        <div ref={attach} className="ok-link-chip nodrag nopan inline-flex items-center gap-2" data-link-for={id}>
          {markButton}{actionStep}
        </div>
      )}
      {hover.tip}
    </EdgeLabelRenderer>
  )
}

export function LinkMarkCardChip({ mark }: { mark: LinkMark }): JSX.Element {
  const hover = useAnchoredTip(markHover(mark), 'peek')
  const people = [...new Map(mark.stances.map((s) => [s.by_id, s.by] as const)).entries()]
  return (
    <>
    <button type="button" aria-label={mark.label} aria-describedby={hover.describedBy} {...hover.handlers} data-link-mark-card={mark.card ?? undefined} data-link-mark-kind={mark.kind}
      onClick={(e) => { e.stopPropagation(); openLinkStance(mark.link) }}
      className={`${isOlumiCoreLane() ? `${chipTextChrome} ${lookType.controlCompact}` : /* @look-type-older */ controls.chipText} pointer-events-auto inline-flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border border-panel-border bg-panel text-left text-text-header shadow-1 transition-shadow duration-fast hover:shadow-2`}>
      <span aria-hidden="true" className="inline-flex flex-none">
        {people.map(([pid, by], k) => <span key={pid} className={`inline-grid h-[18px] w-[18px] place-items-center rounded-full border border-panel-border bg-canvas text-text-body ${k > 0 ? '-ml-1.5' : ''}`}>{initial(by)}</span>)}
      </span>
      <span className="min-w-0">{mark.text}</span>
    </button>
      {hover.tip}
    </>
  )
}
