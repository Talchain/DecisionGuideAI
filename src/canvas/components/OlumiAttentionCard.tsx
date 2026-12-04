/**
 * The card Olumi speaks from, anchored to the element it is speaking about.
 *
 * ⭐ WHY THIS EXISTS. Every coaching intervention the product produces is
 * delivered in a side panel, one step away from the part of the model it
 * concerns. The panel says "2 risks captured, all Olumi's so far — a pre-mortem
 * typically surfaces failure modes you have not listed", and the risks it means
 * are somewhere else on screen. The intervention is right; the delivery point
 * is wrong. This puts it beside the thing.
 *
 * It renders inside React Flow's viewport transform, so it tracks the node as
 * the user pans and zooms — the card belongs to the element, not to the screen.
 *
 * ⚠ IT NEVER AUTHORS. `title`, `body` and `sourceLine` are rendered verbatim
 * from whatever produced the attention. A card that composed its own coaching
 * sentence beside a producer's finding would be exactly the fabricated-guidance
 * defect the estate forbids; the closed `move` vocabulary is the only thing
 * this file decides, and it decides only which word labels the card.
 *
 * ⭐ THE ONE THING IT DOES SAY IN ITS OWN VOICE IS A DISCLOSURE ABOUT THE MARK
 * — never a finding about the model. The staleness notice below is the existing
 * instance of that, and `attention.caveat` is the general form: a sentence about
 * what the highlight the UI just drew does and does not claim. It is a SEPARATE
 * FIELD from `note` on purpose, so a UI-authored line can never be read as the
 * producer's coaching, and it renders in the same quiet warning register.
 *
 * ⚠ A CAVEAT ALONE IS ENOUGH TO RENDER. If the card required a `note`, a
 * highlight that carries only a caveat would draw the mark and drop the
 * admission — which is the exact defect the caveat exists to close, reproduced
 * one layer down.
 *
 * ⚠ AND IT SAYS WHEN IT HAS GONE STALE rather than quietly lying. Attention
 * carries the saved model it was computed against (PR #747's objection: the
 * canvas is one global slot): CEE's graph hash, never the layout counter. If the
 * saved model has moved since, the card says so instead of continuing to present
 * the note as current.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isOlumiCoreLane } from '../../olumiCore/lane'
import { HoverButton } from '../../olumiView/look/Hover'
import { TOOLBAR_FOCUS } from '../../olumiView/look/toolbar'
import { PANEL_FRAME } from '../../olumiView/ds/panel/PanelSection'
import { useEscapeLayer } from '../../olumiView/v12/edit/escapeLayers'
import { VIEW_NOTE_SLOT, VIEW_NOTE_TURN } from '../../olumiView/note'
import { useStore } from '@xyflow/react'
import { useCanvasStore } from '../store'
import { clearOlumiAttention, type OlumiAttention } from '../utils/olumiAttention'
import { measureDockInset } from './FloatingOlumiPanel'
import { COACHING_ICON_GLYPH } from '../nodes/shared/NodeCoachingIcon'
import { revealOlumiSurface } from '../conversation/revealOlumi'
import { useIsViewer } from '../../lib/viewerMode'
import { useCurrentGoalWaitsOn } from '../../components/results/analysisNew/ViewOnlyRunChances'
import { goalTargetLine } from '../domain/goalTargetLine'
import type { GoalTargetSource } from '../domain/goalTarget'
import { useViewStore } from '../../olumiView/store'
import { returnDetailsFocus, useLaneInspector } from '../../olumiView/v12/edit/inspectorStore'
import { focusDockedOlumi } from '../conversation/dockedOlumiFocus'
import { AttentionNoteBody, ATTENTION_CARD_COPY, OLUMI_ATTENTION_CARD_TESTID } from './AttentionNoteBody'

export { ATTENTION_CARD_COPY, OLUMI_ATTENTION_CARD_TESTID, isQuestion } from './AttentionNoteBody'

const CARD_WIDTH = 268
/** The folded note's icon, square (`h-6 w-6`). */
const ICON = 24
const CARD_GAP = 14

type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/**
 * Where the note sits, in screen px: beside its card on the right, else on the left, else below, else above: the first
 * spot that fits between `roomLeft` and `roomRight` and covers no other card (Paul's pre-flight, 22 Oct: placed on the
 * left it covered the next option's title). None free beside it: the free spot in the room nearest the card. None free anywhere:
 * the spot that covers the least (served café board, 22 Oct:
 * above touched the question card by 2px while left covered O1). Unmeasured, or none fits: as before, right if it
 * fits, else left.
 */
export function attentionCardSpot(anchor: Box, card: { readonly w: number; readonly h: number }, others: readonly Box[],
  roomLeft: number, roomRight: number, roomTop = -Infinity, roomBottom = Infinity, controls: readonly Box[] = []): { left: number; top: number } {
  const right = { left: anchor.x + anchor.w + CARD_GAP, top: anchor.y }
  const left = { left: anchor.x - card.w - CARD_GAP, top: anchor.y }
  const fits = (s: { left: number }) => s.left >= roomLeft && s.left + card.w <= roomRight
  // The note's own card counts too (R2 witness, 4 Nov: the canvas-wide search took the free room around it, on top of it).
  const covered = (s: { left: number; top: number }) => [anchor, ...others].reduce((area, o) =>
    area + Math.max(0, Math.min(s.left + card.w, o.x + o.w) - Math.max(s.left, o.x))
      * Math.max(0, Math.min(s.top + card.h, o.y + o.h) - Math.max(s.top, o.y)), 0)
  const before = right.left + card.w <= roomRight ? right : left
  if (!(card.h > 0)) return before
  const below = { left: anchor.x, top: anchor.y + anchor.h + CARD_GAP }
  const above = { left: anchor.x, top: anchor.y - card.h - CARD_GAP }
  const spots = [right, left, below, above]
  // ⛔ NEVER OVER A CARD (DL 23 Oct: the "most sensitive" link note covered F5's right edge on a cold reopen): when none
  // of the four is free, slide each along its side, nearest first, and take the first spot that covers nothing.
  for (let k = 1; k <= SLIDE_STEPS; k++) {
    const d = k * SLIDE_PX
    spots.push(
      { ...right, top: right.top + d }, { ...right, top: right.top - d }, { ...left, top: left.top + d }, { ...left, top: left.top - d },
      { ...below, left: below.left + d }, { ...below, left: below.left - d }, { ...above, left: above.left + d }, { ...above, left: above.left - d },
    )
  }
  // ⛔ NEVER OVER A CONTROL (live olumi-core-v3, 4 Nov: the note sat on the zoom controls): a spot touching one is no spot at all, not
  // merely a costly one, so neither the free search nor the least-covered fallback can take it.
  const onControl = (s: { left: number; top: number }) => controls.some((o) =>
    s.left < o.x + o.w && s.left + card.w > o.x && s.top < o.y + o.h && s.top + card.h > o.y)
  const room = spots.filter((s) => fits(s) && s.top >= roomTop && s.top + card.h <= roomBottom && !onControl(s))
  const free = room.find((s) => covered(s) === 0)
  if (free) return free
  // ⛔ NONE BESIDE IT FREE, ON A DENSE BOARD (real capacity model on the causal graph, 4 Nov: the least-covered spot sat on the goal and a
  // risk while the canvas had room elsewhere): the free spot in the whole canvas nearest the card, before any spot that covers one.
  if (Number.isFinite(roomTop) && Number.isFinite(roomBottom)) {
    const cx = anchor.x + anchor.w / 2, cy = anchor.y + anchor.h / 2
    let near: { left: number; top: number } | null = null, far = Infinity
    for (let top = roomTop; top + card.h <= roomBottom; top += SLIDE_PX) {
      for (let left = roomLeft; left + card.w <= roomRight; left += SLIDE_PX) {
        const s = { left, top }, d = Math.hypot(left + card.w / 2 - cx, top + card.h / 2 - cy)
        if (d < far && !onControl(s) && covered(s) === 0) { near = s; far = d }
      }
    }
    if (near) return near
  }
  // Nothing free anywhere: the spot that covers least (strictly less, so the earlier, nearer spot wins a tie).
  const least = room.reduce<{ left: number; top: number } | null>(
    (best, s) => (best === null || covered(s) < covered(best) ? s : best), null)
  if (least) return least
  // No spot is inside the room at all: the note still stays on screen, clamped into it, never off an edge.
  const inside = (s: { left: number; top: number }) => ({
    left: Math.max(roomLeft, Math.min(s.left, roomRight - card.w)),
    top: Math.max(Number.isFinite(roomTop) ? roomTop : 0, Math.min(s.top, Number.isFinite(roomBottom) ? roomBottom - card.h : s.top)),
  })
  return inside(before)
}

/** Whether a note at `s` covers any of `cards`. */
export const spotCovers = (s: { left: number; top: number }, card: { readonly w: number; readonly h: number }, cards: readonly Box[]): boolean =>
  cards.some((o) => s.left < o.x + o.w && s.left + card.w > o.x && s.top < o.y + o.h && s.top + card.h > o.y)

/** How far the note slides along a side looking for a free spot (screen px), and how many steps it tries. */
const SLIDE_PX = 16
const SLIDE_STEPS = 24

const OlumiMark = COACHING_ICON_GLYPH.Icon

/**
 * Every card React Flow has drawn except the anchor, as boxes in the note's own frame (its offset parent). Measured, not
 * guessed: the store's nodes can lack `measured`, and the 240 × 80 fallback is narrower and shorter than a real card.
 */
function drawnCardBoxes(note: HTMLElement | null, anchorId: string): Box[] {
  const frame = note?.offsetParent?.getBoundingClientRect()
  if (!note || !frame) return []
  const flow = note.closest('.react-flow') ?? document
  return Array.from(flow.querySelectorAll<HTMLElement>('.react-flow__node'))
    .filter((el) => el.getAttribute('data-id') !== anchorId)
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.left - frame.left, y: r.top - frame.top, w: r.width, h: r.height }))
}

/**
 * The controls drawn over the canvas that a note must never sit under (the tool rail on the left, the zoom controls, the Olumi focus chip),
 * as boxes in the note's own frame. Measured from what is drawn, never guessed.
 */
const CONTROL_SELECTORS = ['nav[aria-label="Canvas tools"]', 'nav[aria-label="Viewport controls"]', '[data-testid="assistant-focus-chip"]', '[role="banner"]', '[data-testid="lens-bar"]']
export function controlBoxes(note: HTMLElement | null): Box[] {
  const frame = note?.offsetParent?.getBoundingClientRect()
  if (!note || !frame) return []
  return CONTROL_SELECTORS.flatMap((sel) => Array.from(document.querySelectorAll<HTMLElement>(sel)))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.left - frame.left - 6, y: r.top - frame.top - 6, w: r.width + 12, h: r.height + 12 }))
}

/** A link's anchor, in flow units: the midpoint along its drawn path (where its label sits), else between its cards. */
function linkMidpoint(edgeId: string): { x: number; y: number } | null {
  if (typeof document === 'undefined') return null
  const path = document.querySelector<SVGPathElement>(`.react-flow__edge[data-id="${CSS.escape(edgeId)}"] path.react-flow__edge-path`)
  const length = path && typeof path.getTotalLength === 'function' ? path.getTotalLength() : 0
  if (!path || !(length > 0)) return null
  const p = path.getPointAtLength(length / 2)
  return { x: Math.round(p.x), y: Math.round(p.y) }
}

/**
 * `held`: a note that is not the assistant's slot (the canvas's one suggested move, pinned on its link by
 * `ArtefactOffer`), with its own dismissal and press. Absent: the store's `olumiAttention`, as always.
 */
export function OlumiAttentionCard({ held, onDismiss, onPress }: {
  held?: OlumiAttention | null
  onDismiss?: () => void
  onPress?: (actionId: string) => void
} = {}) {
  const fromStore = useCanvasStore((s) => s.olumiAttention)
  const attention = held !== undefined ? held : fromStore
  const nodes = useCanvasStore((s) => s.nodes)
  const edges = useCanvasStore((s) => s.edges)
  const savedModel = useCanvasStore((s) => s.lastServerGraphHash)
  const lane = isOlumiCoreLane()
  const anchorNodeId = attention?.nodeIds[0]
  const viewCard = useViewStore((s) => lane && s.view?.model?.cards.some((c) => c.id === anchorNodeId) === true)
  // Re-render on camera moves so the card stays with its element.
  const transform = useStore((s) => s.transform)

  const dismiss = useCallback(() => (onDismiss ? onDismiss() : clearOlumiAttention()), [onDismiss])
  // A note on a LINK (no card attended): anchored at the link's midpoint, measured from its drawn path after render.
  const linkId = attention && attention.nodeIds.length === 0 ? (attention.edgeIds[0] ?? null) : null
  const [linkPoint, setLinkPoint] = useState<{ x: number; y: number } | null>(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- after every render; an equal point bails out
  useLayoutEffect(() => {
    const p = linkId ? linkMidpoint(linkId) : null
    if (p?.x !== linkPoint?.x || p?.y !== linkPoint?.y) setLinkPoint(p)
  })
  const viewer = useIsViewer()
  const waitsOn = useCurrentGoalWaitsOn()
  const [answer, setAnswer] = useState('')
  // The card's own height, for a spot that covers no other card (`attentionCardSpot`); 0 until measured.
  const cardRef = useRef<HTMLDivElement>(null)
  const [cardHeight, setCardHeight] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- after every render; an equal height bails out
  useLayoutEffect(() => { const h = cardRef.current?.offsetHeight ?? 0; if (h !== cardHeight) setCardHeight(h) })
  // ⛔ …AND WHENEVER IT CHANGES SIZE (fit-real-model, 4 Nov: the hiring note covered a card 1 run in 4): its words can re-wrap with no render
  // of this note (the font arriving), and the cards' sizes reach it through the store while its own did not. Observed, so it is placed again.
  const observedEl = useRef<HTMLElement | null>(null)
  const observer = useRef<ResizeObserver | null>(null)
  // After every render; the same element keeps its observer.
  useLayoutEffect(() => {
    const el = cardRef.current
    if (el === observedEl.current) return
    observer.current?.disconnect()
    observedEl.current = el
    observer.current = el !== null && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => setCardHeight(el.offsetHeight)) : null
    if (el !== null) observer.current?.observe(el)
  })
  useEffect(() => () => observer.current?.disconnect(), [])
  // ⛔ THE CARDS WHERE THEY ARE DRAWN NOW (4 Nov, the causal graph: after a pan the note sat on the card Ada had panned to). Read during
  // render, the DOM still holds the frame before it, so the note placed itself by where the cards had been. The cards and controls are
  // read on the frame after this render is on the page (whole px; at most once a frame, so a card still easing does not loop), and the
  // note is placed again when they moved.
  const anchorRef = useRef('')
  // In the panel: the Olumi tab is opened for the note, once each time it moves there (`inPanelNow`, set where the spot is worked out).
  const inPanelNow = useRef(false)
  const [panelOpened, setPanelOpened] = useState(false)
  useEffect(() => {
    if (inPanelNow.current && !panelOpened) { revealOlumiSurface(); setPanelOpened(true) }
    if (!inPanelNow.current && panelOpened) setPanelOpened(false)
  })
  // ⭐ ON THE CORE LANE OLUMI'S NEXT STEP IS AN ICON UNTIL PRESSED (DL 4 Nov R1.1, Paul's screen): its words are in the Olumi tab
  // already (Next step, the chat), so the canvas shows them once only on a press, and never covers cards on its own. The card keeps
  // core's focus ring; the icon sits at its edge. Which reply's note was opened, so a newer reply's starts folded again.
  const [openedKey, setOpenedKey] = useState<string | null>(null)
  // ⛔ THE WHY'S OPEN STATE IS THE NOTE'S, NOT THE COPY'S (R6 witness, 5 Nov: open after the press, folded 1 s later, no newer reply).
  // Opening it makes the note taller; with no room left on a real board the note is placed again in the Olumi tab, a new element, and
  // an uncontrolled <details> there opened folded. Held here, every copy (canvas, tab, the measured one) draws it as the person left it;
  // a newer reply's note starts folded, as `openedKey` does.
  const whyKey = attention?.turnId ?? attention?.nodeIds[0] ?? attention?.edgeIds?.[0] ?? ''
  const [whyOpenFor, setWhyOpenFor] = useState<string | null>(null)
  // The icon never sits under the top bar or the lens bar (DL 4 Nov): the lowest bottom of those over its column, in its frame, measured
  // after each render (an equal value bails out).
  const iconRef = useRef<HTMLButtonElement>(null)
  const dockedNoteRef = useRef<HTMLDivElement>(null)
  const focusOpenedNote = useRef<string | null>(null)
  const returnToMarker = useRef(false)
  const [drawnNow, setDrawnNow] = useState<{ key: string; cards: Box[]; controls: Box[] }>({ key: '', cards: [], controls: [] })
  useLayoutEffect(() => {
    if (returnToMarker.current && iconRef.current !== null) {
      returnToMarker.current = false
      iconRef.current.focus({ preventScroll: true })
    }
    if (focusOpenedNote.current !== null && focusOpenedNote.current === attention?.turnId && cardHeight > 0 && drawnNow.key !== '') {
      const liveNote = inPanelNow.current ? dockedNoteRef.current : cardRef.current
      const close = liveNote?.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')
      close?.focus({ preventScroll: true })
      if (close !== undefined && document.activeElement === close) focusOpenedNote.current = null
    }
  })
  const iconLeft = useRef(0)
  const [iconFloor, setIconFloor] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- after every render; an equal floor bails out
  useLayoutEffect(() => {
    const frame = iconRef.current?.offsetParent?.getBoundingClientRect()
    if (!frame) return
    let floor = 0
    for (const sel of ['[role="banner"]', '[data-testid="lens-bar"]']) {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      if (r && r.width > 0 && r.left - frame.left < iconLeft.current + ICON && r.right - frame.left > iconLeft.current) floor = Math.max(floor, Math.round(r.bottom - frame.top + 4))
    }
    if (floor !== iconFloor) setIconFloor(floor)
  })
  useEffect(() => {
    // Folded (or not yet measured): what was measured for an earlier note, or another board, is dropped, so an opened note is shown only
    // once the cards are measured for it (option a2, 6 Nov: opened on the real hiring board after the capacity one, it was placed against
    // capacity's cards and painted on the canvas for a frame before it moved to the Olumi tab).
    if (!(cardHeight > 0)) { setDrawnNow((was) => (was.key === '' ? was : { key: '', cards: [], controls: [] })); return }
    const raf = requestAnimationFrame(() => {
      // Whole px, rounded OUTWARD: a card a fraction of a pixel into a spot is in the way (rounded to the nearest, 0.4 px over read as free).
      const px = (b: Box): Box => { const x = Math.floor(b.x), y = Math.floor(b.y); return { x, y, w: Math.ceil(b.x + b.w) - x, h: Math.ceil(b.y + b.h) - y } }
      const cards = drawnCardBoxes(cardRef.current, anchorRef.current).map(px), controls = controlBoxes(cardRef.current).map(px)
      const key = JSON.stringify([cards, controls])
      setDrawnNow((was) => (was.key === key ? was : { key, cards, controls }))
    })
    return () => cancelAnimationFrame(raf)
  })

  /*
   * Escape folds a marker-opened note. Otherwise it releases the hold, even
   * when the hold has no visible note.
   *
   * Attention dims the whole model around its target, but the DIM is derived
   * from `olumiAttention` alone while this card renders only when there is a
   * NOTE — so attention held without one dims everything and shows no card,
   * and therefore no Dismiss button. Nothing reaches that state today (the
   * `ui_directive` path only accumulates targets inside `if (attentionNote)`,
   * and `focusModelTarget` only holds when it was given a note), but the exit
   * must not depend on that staying true.
   *
   * Placed before the `return null` so the listener is bound whenever ANY
   * attention is held, note or no note. Escape is also simply the key a user
   * reaches for first when the screen dims.
   */
  const isHeld = held === undefined && attention != null
  const dismissNote = () => {
    focusOpenedNote.current = null
    setOpenedKey(null)
    const anchorId = attention?.nodeIds[0]
    const active = document.activeElement
    dismiss()
    if (anchorId !== undefined) {
      returnDetailsFocus({ kind: 'details', target: { kind: 'card', id: anchorId }, n: 0 })
    } else if (linkId !== null) {
      Array.from(document.querySelectorAll<SVGElement>('.react-flow__edge[data-id]'))
        .find((el) => el.dataset.id === linkId)?.focus({ preventScroll: true })
    }
    const atTarget = active instanceof HTMLElement && active.matches('.react-flow__node[data-id]') && active.dataset.id === anchorId
      || active instanceof SVGElement && active.matches('.react-flow__edge[data-id]') && active.dataset.id === linkId
    if (!atTarget && document.activeElement === active && useLaneInspector.getState().current === null) focusDockedOlumi()
  }
  const escapeNote = () => {
    if (openedKey !== null && openedKey === attention?.turnId) {
      focusOpenedNote.current = null
      returnToMarker.current = true
      setOpenedKey(null)
      return
    }
    dismissNote()
  }
  useEscapeLayer(lane && (isHeld || (attention != null && onDismiss !== undefined)), escapeNote, attention)
  useEffect(() => {
    if (lane || !isHeld) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); clearOlumiAttention() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lane, isHeld])

  if (!attention || (!attention.note && !attention.caveat)) return null
  const anchorId = attention.nodeIds[0] ?? linkId
  if (!anchorId) return null
  const anchor = nodes.find((n) => n.id === anchorId)
  const link = anchor ? undefined : edges.find((e) => e.id === anchorId)
  if (!anchor && !link) return null
  // Before the path is measured (or with none drawn), the link's anchor is the midpoint between its two cards' centres.
  const between = (): { x: number; y: number } | null => {
    const ends = [link?.source, link?.target].map((id) => nodes.find((n) => n.id === id))
    if (!ends[0] || !ends[1]) return null
    const c = (n: (typeof nodes)[number]) => ({ x: n.position.x + (n.measured?.width ?? 240) / 2, y: n.position.y + (n.measured?.height ?? 80) / 2 })
    return { x: (c(ends[0]).x + c(ends[1]).x) / 2, y: (c(ends[0]).y + c(ends[1]).y) / 2 }
  }
  const point = link ? (linkPoint ?? between()) : null
  if (link && !point) return null

  const measured = (anchor as { measured?: { width?: number; height?: number } } | undefined)?.measured
  const w = anchor ? (measured?.width ?? 240) : 0
  const [tx, ty, zoom] = transform
  // Beside the card it is about, never over another card: right, else left (the dock is the right edge), else below/above.
  const roomRight = typeof window === 'undefined' ? Infinity : window.innerWidth - measureDockInset() - CARD_GAP
  const screenBox = (n: { position: { x: number; y: number }; measured?: { width?: number; height?: number } }): Box => ({
    x: n.position.x * zoom + tx, y: n.position.y * zoom + ty, w: (n.measured?.width ?? 240) * zoom, h: (n.measured?.height ?? 80) * zoom })
  const anchorBox: Box = anchor
    ? { ...screenBox(anchor as never), w: w * zoom }
    : { x: point!.x * zoom + tx, y: point!.y * zoom + ty, w: 0, h: 0 }
  const opensNote = anchor !== undefined && viewCard
  const folded = lane && attention.turnId?.startsWith(VIEW_NOTE_TURN) === true && openedKey !== attention.turnId
  if (opensNote || folded) {
    inPanelNow.current = false
    const label = attention.note?.title ?? ATTENTION_CARD_COPY.olumi
    // On the card's top-right corner, straddling its edge, so it reads as the card's own note (Paul's A11 board, 12 Nov: 2 px off the edge
    // it floated like a stray mark); where that has no room (under the dock: the real capacity board, R3), on its top-left corner.
    const right = anchorBox.x + anchorBox.w - ICON / 2
    iconLeft.current = right + ICON <= roomRight ? right : Math.max(0, anchorBox.x - ICON / 2)
    return (
      <HoverButton ref={iconRef} type="button" data-testid={`${OLUMI_ATTENTION_CARD_TESTID}-icon`} data-anchor-id={anchorId} words={label} aria-label={label}
        onClick={(e) => {
          if (opensNote) useLaneInspector.getState().show({ kind: 'details', target: { kind: 'card', id: anchorId }, section: 'note', opener: e.currentTarget })
          else {
            focusOpenedNote.current = attention.turnId ?? null
            setOpenedKey(attention.turnId ?? null)
          }
        }}
        className={`pointer-events-auto inline-flex h-6 w-6 items-center justify-center rounded-full border border-panel-border bg-panel shadow-panel ${TOOLBAR_FOCUS}`}
        style={{ position: 'absolute', left: iconLeft.current, top: Math.max(anchorBox.y - ICON / 2, iconFloor), zIndex: 95 }}>
        <OlumiMark size={14} aria-hidden="true" />
      </HoverButton>
    )
  }
  // The cards as drawn (their real rects, in this note's frame); the store's sizes only where the DOM has none (tests).
  anchorRef.current = anchorId
  const drawn = cardHeight > 0 && drawnNow.key !== '' ? drawnNow.cards : []
  const occupiedControlBoxes = cardHeight > 0 && drawnNow.key !== '' ? drawnNow.controls : []
  const others = cardHeight > 0
    ? [...(drawn.length > 0 ? drawn : nodes.filter((n) => n.id !== anchorId).map((n) => screenBox(n as never))), ...occupiedControlBoxes]
    : []
  // The frame the note lives in bounds it on every side: never clipped at an edge, never under the controls.
  const frameRect = cardRef.current?.offsetParent?.getBoundingClientRect()
  const roomBottom = frameRect ? frameRect.height - CARD_GAP : Infinity
  const { left, top } = attentionCardSpot(anchorBox, { w: CARD_WIDTH, h: cardHeight }, others, CARD_GAP, roomRight, CARD_GAP, roomBottom, occupiedControlBoxes)
  // ⛔ NEVER OVER A CARD ON THE CORE LANE (DL 4 Nov, the real capacity model's witness): where even the whole canvas has no free spot,
  // the note goes into the Olumi tab, under Next step (`VIEW_NOTE_SLOT`), which is opened for it; never over a card.
  const inPanel = lane && drawn.length > 0 && spotCovers({ left, top }, { w: CARD_WIDTH, h: cardHeight }, drawn)
  inPanelNow.current = inPanel
  const slot = inPanel && typeof document !== 'undefined' ? document.querySelector<HTMLElement>(`[${VIEW_NOTE_SLOT}]`) : null

  const note = attention.note
  // ⭐ A NOTE ON A GOAL WHOSE CHANCE WAITS says the target as the goal card says it and what CEE says the result waits on,
  // each answerable label opening its card's answer box (Paul, 24 Oct: the threshold and notes go "In Olumi's note").
  // Read, never composed: the card's own target line and CEE's `goal_chance.waits_on`, in its order and words.
  const goalWaits = Boolean(note) && anchor?.type === 'goal' && waitsOn.length > 0
  const goalTarget = goalWaits ? goalTargetLine(anchor?.data as GoalTargetSource) : null
  const body = (live: boolean) => (
    <AttentionNoteBody attention={attention} anchorId={anchorId} nodes={nodes} savedModel={savedModel}
      lane={lane} link={link !== undefined} live={live} viewer={viewer} waitsOn={goalWaits ? waitsOn : undefined} goalTarget={goalTarget}
      answer={answer} setAnswer={setAnswer} whyOpen={whyOpenFor === whyKey}
      setWhyOpen={(open) => setWhyOpenFor(open ? whyKey : null)} dismiss={lane ? dismissNote : dismiss} onPress={onPress} />
  )
  const content = body(true)
  const shellClass = lane ? `ok-float ${PANEL_FRAME} flex flex-col [&>*]:mt-0` : 'rounded-lg border border-panel-border bg-panel shadow-panel p-3'
  const shell = (props: Record<string, unknown>, inside: JSX.Element, surfaceClass = shellClass) => (
    <div
      {...props}
      data-anchor-id={anchorId}
      {...(link ? { 'data-anchor-kind': 'link' } : {})}
      {...(note ? { 'data-move': note.move } : {})}
      className={`pointer-events-auto ${surfaceClass}`}
      role="complementary"
      aria-label={`Olumi on ${anchorId}`}
    >
      {inside}
    </div>
  )
  // The note on the canvas, where it is placed and measured; in the panel instead (below), it stays there unseen, so it is measured still.
  // In the panel case the canvas copy is only measured: no test id, hidden from screen readers and inert (nothing in it focusable), invisible.
  // ⛔ NEVER PAINTED BEFORE ITS SPOT IS KNOWN (integrator, 4 Nov, 900×560: on the canvas for a frame, then in the tab). On the lane the
  // note's place rests on the cards as drawn, measured a frame after it mounts; until then `inPanel` cannot be known, so it is drawn
  // invisible (still measured) and shown only once placed.
  const placed = !lane || (cardHeight > 0 && drawnNow.key !== '')
  const unseen = inPanel || !placed
  const onCanvas = shell({ ref: cardRef, ...(inPanel ? { 'data-note-measure': '', 'aria-hidden': true, inert: '' } : { 'data-testid': OLUMI_ATTENTION_CARD_TESTID }),
    style: { position: 'absolute', left, top, width: CARD_WIDTH, zIndex: 95, ...(unseen ? { visibility: 'hidden', pointerEvents: 'none' } : {}) } }, inPanel ? body(false) : content)
  if (!inPanel || slot === null) return onCanvas
  return <>{onCanvas}{createPortal(shell({ ref: dockedNoteRef, 'data-testid': OLUMI_ATTENTION_CARD_TESTID, 'data-in-panel': true }, content, ''), slot)}</>
}
