/**
 * V11 pixel pass (9 Nov; the re-score's first loss): a board that opens with part of the model below the window's foot (a large first
 * model's story starts below its head) says so, at the foot of the free canvas: "11 more cards below". Pressing it brings the next part of
 * the board up (DL-538: to the board's foot, so one press reaches the goal); it goes once nothing is below. Words are the lane's own; nothing of core's is read but where the cards are.
 */
import { useLayoutEffect, useState } from 'react'
import { useReactFlow, useStore, useStoreApi } from '@xyflow/react'
import { OkIcon } from './look/icons'
import { HoverButton } from './look/Hover'
import { LOOK_TOOLBAR_RAIL_COUNTED_ICON } from './look/toolbar'
import { FOOT_GUTTER } from './footClear'
import { computeFitPadding } from '../canvas/utils/computeFitPadding'
import { paddingToInsets } from '../canvas/utils/cameraComfort'
import { FOOT_CONTROLS } from './regions'
import { VIEW_CARD } from './canvas'

/** The top of the free canvas the board's next part is brought to: under the header and the lens row (ViewCanvas's frame top). */
export const FREE_TOP = 120
type Box = { y: number; h: number }
/** How many cards extend past the window's foot, with half a pixel of tolerance. */
export const cardsBelowOf = (cards: readonly Box[], ty: number, zoom: number, height: number): number => {
  let n = 0
  for (const c of cards) if ((c.y + c.h) * zoom + ty > height + 0.5) n += 1
  return n
}
/** How far one press pans the board up: to its foot, so one press brings the last row (the measure and the goal) wholly into view
 *  (DL-538 item 1: the goal reachable without hunting); the rows passed over stay a pan away. */
export const panUpOf = (cards: readonly Box[], ty: number, zoom: number, height: number): number =>
  Math.max(0, Math.max(...cards.map((c) => (c.y + c.h) * zoom + ty)) - (height - FOOT_GUTTER))
const boxesOf = (nodes: readonly { type?: string; position: { y: number }; measured?: { height?: number } }[]): Box[] => {
  const out: Box[] = []
  for (const n of nodes) if (n.type === VIEW_CARD) out.push({ y: n.position.y, h: n.measured?.height ?? 0 })
  return out
}

/**
 * DL 1128 fault (4): a card cut by the panel's edge on the right says so, as the cue below does: "N more cards to the right". `right` is the
 * free canvas's right edge in screen pixels (the dock covers the pane's right part: the framing's own inset). One press brings the board's
 * right edge into view.
 */
type XBox = { x: number; w: number }
export const cardsRightOf = (cards: readonly XBox[], tx: number, zoom: number, right: number): number => {
  let n = 0
  for (const c of cards) if ((c.x + c.w) * zoom + tx > right + 0.5) n += 1
  return n
}
export const panLeftOf = (cards: readonly XBox[], tx: number, zoom: number, right: number): number =>
  Math.max(0, Math.max(...cards.map((c) => (c.x + c.w) * zoom + tx)) - right + 16)
const xBoxesOf = (nodes: readonly { type?: string; position: { x: number }; measured?: { width?: number } }[]): XBox[] => {
  const out: XBox[] = []
  for (const n of nodes) if (n.type === VIEW_CARD) out.push({ x: n.position.x, w: n.measured?.width ?? 0 })
  return out
}
const freeRight = (width: number): number => width - paddingToInsets(computeFitPadding()).right
function useCardsRight(): number {
  return useStore((s) => cardsRightOf(xBoxesOf(s.nodes), s.transform[0], s.transform[2], freeRight(s.width)))
}


/** The secondary drafting board's left edge, 12 px right of the viewport controls. */
export function useBesideZoom(): number {
  const [left, setLeft] = useState(16)
  useLayoutEffect(() => {
    const read = () => { const z = document.querySelector(FOOT_CONTROLS[0])?.getBoundingClientRect(); if (z) setLeft(Math.ceil(z.right + 12)) }
    read()
    const t = setInterval(read, 500)
    window.addEventListener('resize', read)
    return () => { clearInterval(t); window.removeEventListener('resize', read) }
  }, [])
  return left
}

/** Simple's count of cards whose bottoms extend past the window's foot. */
export const cardsBehindOf = (cards: readonly Box[], ty: number, zoom: number, height: number): number =>
  cards.filter((c) => (c.y + c.h) * zoom + ty > height + 0.5).length
/** One press of the cue, in whole px: up by at least `panUpOf`, so the board's foot ends at or above the controls’ gutter, never a fraction past it. */
export const pressUpOf = (cards: readonly Box[], ty: number, zoom: number, height: number): number => Math.ceil(panUpOf(cards, ty, zoom, height))

export function BelowCue({ onPress, edge = false }: { /** The person's own move (ViewCanvas handOf): told before the board moves. */ onPress?: () => void; /** Uses Simple's count. */ edge?: boolean } = {}): JSX.Element | null {
  const below = useStore((s) => (edge ? cardsBehindOf : cardsBelowOf)(boxesOf(s.nodes), s.transform[1], s.transform[2], s.height)), right = useCardsRight()
  const { getViewport, setViewport } = useReactFlow()
  const store = useStoreApi()
  if (below === 0 && right === 0) return null
  const pan = () => { onPress?.(); const v = getViewport(), st = store.getState(); void setViewport({ ...v, x: v.x - Math.floor(panLeftOf(xBoxesOf(st.nodes), v.x, v.zoom, freeRight(st.width))) }, { duration: 300 }) }
  const up = () => { onPress?.(); const v = getViewport(), st = store.getState(); void setViewport({ ...v, y: v.y - pressUpOf(boxesOf(st.nodes), v.y, v.zoom, st.height) }, { duration: 300 }) }
  return (
    <>
      {below > 0 && <CueChip count={below} direction="below" onClick={up} testId="view-below-cue" />}
      {right > 0 && <CueChip count={right} direction="to the right" onClick={pan} testId="view-right-cue" />}
    </>
  )
}

function CueChip({ count, direction, onClick, testId }: {
  count: number
  direction: 'below' | 'to the right'
  onClick: () => void
  testId: string
}): JSX.Element {
  const words = `${count} more ${count === 1 ? 'card' : 'cards'} ${direction}`
  return (
    <HoverButton type="button" words={words} aria-label={words} onClick={onClick}
      data-testid={testId} className={LOOK_TOOLBAR_RAIL_COUNTED_ICON}>
      <OkIcon id="more-cards" variant={direction === 'below' ? undefined : 'alt'} size={14} decorative inherit />
      {count}
    </HoverButton>
  )
}
