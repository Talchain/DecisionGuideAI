/**
 * THE ONE HOVER (panel-and-visual system rule 4, 20 Nov): every hover on the lane is this Tip. 150 ms after the pointer comes to rest or keyboard focus arrives
 * (a focus ring, not a mouse press); placed beside its anchor in its own region; one layout, a title line (the
 * words' first line) and an optional body (the rest), in the 12/16 type scale. `useAnchoredTip` is the one way an icon or a control gets it, so no
 * site writes a native `title` for a hover.
 *
 * THE LANE'S ONE TIP (surfaces step B, 18 Nov): the small box that says what a row cannot fit or why it cannot act. On the lane it stands in for the
 * right-click menu's own tooltip (canvas/contextMenu/MenuTooltip, a second look: rounded-lg, 11 px, grey on the page ground), which the older look,
 * off the lane, keeps until that look has been pictured. One look: the panel's ground and border, 12/16 text,
 * 240 px at most, read only (the pointer passes through, no scroll: the whole text is always drawn). Its position is written
 * to two custom properties.
 */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { typography, lookType } from '../../styles/typography'
import { isOlumiCoreLane } from '../../olumiCore/lane'
import { CANVAS_LAYER_CLASS } from '../../canvas/layers'
import { useSurfaceOpen } from './surfaceOpen'
import { placeFloat } from './placeFloat'

export { TIP_GAP } from './placeFloat'
export const TIP_DELAY = 150
export const BOARD_NOTE_DELAY = 400
const TIP_CHROME = `pointer-events-none fixed left-[var(--tip-x,0px)] top-[var(--tip-y,0px)] ${CANVAS_LAYER_CLASS.menuTooltip} ok-tip whitespace-pre-line break-words`
export const TIP_CLASS = `${TIP_CHROME} ${typography.viewPanelMeta} text-text-body`
const LOOK_TIP_CLASS = `${TIP_CHROME} ${lookType.body} text-text-body`

export type TipSpacing = 'peek' | 'list'
export type TipLine = { text: string; at: string; heading?: { text: string; at: string }; markAt?: string; mark?: ReactNode }

function anchorElement(anchor: HTMLElement | undefined): HTMLElement | undefined {
  return typeof anchor?.closest === 'function' ? anchor : undefined
}

export function Tip({ id, text, anchorRect, anchor, spacing, icon, at, lines, note }: { id?: string; text: string; anchorRect: DOMRect | null; anchor?: HTMLElement; spacing?: TipSpacing; icon?: ReactNode; at?: string; lines?: readonly TipLine[]; note?: string }): JSX.Element | null {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const t = el.current
    if (t === null || anchorRect === null) return
    placeFloat(t, { element: anchorElement(anchor) ?? null, rect: anchorRect },
      { x: '--tip-x', y: '--tip-y' }, 'anchor-container')
  }, [anchorRect, anchor, text, spacing, icon, lines])
  if (anchorRect === null || (text === '' && !lines?.length)) return null
  if (note !== undefined) return (
    <div ref={el} id={id} role="tooltip" data-testid="board-note" data-note-for={note} data-olumi-look-portal="" className={`${LOOK_TIP_CLASS} ok-float flex flex-col`}>
      {lines?.map((line) => <span key={line.markAt ?? line.at} className="flex items-start gap-1">{line.mark}<span className="min-w-0">
        {line.heading === undefined ? null : <><span data-view={line.heading.at}>{line.heading.text}</span><span>{' · '}</span></>}
        <span data-view={line.at}>{line.text}</span>
      </span></span>)}
    </div>
  )
  const [head = '', ...rest] = lines?.map((line) => line.text) ?? text.split('\n')
  const body = rest.join('\n')
  const stacked = body !== '' && spacing !== undefined && lines === undefined
  const lane = isOlumiCoreLane()
  const shell = lane
    ? `ok-float ${stacked ? 'flex flex-col' : 'ok-tip-compact'}`
    : `rounded-sm border border-panel-border bg-panel shadow-1 ${stacked ? `flex flex-col p-3 ${spacing === 'list' ? 'gap-2' : 'gap-3'}` : 'px-2 py-1'}`
  return (
    <div ref={el} id={id} role="tooltip" data-view={at} data-testid="lane-tip" data-olumi-look-portal={lane ? '' : undefined} className={`${lane ? LOOK_TIP_CLASS : TIP_CLASS} ${shell}`}>
      <span data-tip-title="" data-view={lines?.[0]?.at} className={[body === '' ? '' : lane ? `ok-tip-title ${lookType.heading}` : 'ok-tip-title', icon ? (lane ? 'flex items-start gap-2' : 'flex items-start gap-1.5') : ''].filter(Boolean).join(' ')}>
        {icon ? <><span className="shrink-0">{icon}</span><span className="min-w-0">{head}</span></> : head}
      </span>
      {body === '' ? null : <>{'\n'}<span data-tip-body="" className={stacked ? `flex flex-col ${lane ? 'gap-2' : 'gap-3'}` : undefined}>
        {lines !== undefined ? lines.slice(1).map(({ text, at }, i) => (
          <Fragment key={at}>{i === 0 ? null : '\n'}<span data-view={at}>{text}</span></Fragment>
        )) : stacked ? rest.map((line, i) => <Fragment key={i}>{i === 0 ? null : '\n'}<span>{line}</span></Fragment>) : body}
      </span></>}
    </div>
  )
}

/** One tip on the screen at a time (Codex round 4: a card's tip and an icon's tip inside it opened together). The newest tip to open closes the
 *  one before; since pointerenter reaches an ancestor before its child, the innermost element's tip is the one left open. */
let openTip: { close: () => void; element: HTMLElement; focusedNote: boolean } | null = null

/** The tip's delay (default TIP_DELAY, 150 ms): shown that long after the pointer comes to rest on a row, gone at once when it leaves. */
/** A board tip (on a card, a link or a link's words) and not inside an open surface: the only tips an open sheet, form, menu or popover silences
 *  (s2-behaviour.md: board notes are suppressed while a surface is open; a control's own tip inside the surface still shows). */
const onBoard = (el: Element): boolean =>
  el.closest('.react-flow__node, .react-flow__edge, .react-flow__edgelabel-renderer') !== null
  && el.closest('.ok-float, [data-testid="lane-inspector"], [role="dialog"], [role="menu"]') === null

export function useTipDelay(delay = TIP_DELAY) {
  const lane = isOlumiCoreLane()
  const blocked = useSurfaceOpen((s) => lane && s.open)
  const [active, setActive] = useState<{ text: string; rect: DOMRect; element: HTMLElement; itemId?: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const close = useRef<() => void>(() => {})
  close.current = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setActive(null) }
  const mine = useRef(() => close.current())
  const showTooltip = (text: string, element: HTMLElement, itemId?: string, immediate = false) => {
    if (lane && onBoard(element) && useSurfaceOpen.getState().open) return
    if (timer.current) clearTimeout(timer.current)
    const show = () => {
      timer.current = null
      if (lane && onBoard(element) && useSurfaceOpen.getState().open) return
      const current = openTip
      if (current !== null && current.close !== mine.current) {
        if (current.focusedNote && current.element === element && !immediate) return
        current.close()
      }
      openTip = { close: mine.current, element, focusedNote: immediate }
      setActive({ text, rect: element.getBoundingClientRect(), element, itemId })
    }
    if (immediate) show()
    else timer.current = setTimeout(show, delay)
  }
  const hideTooltip = () => {
    close.current()
    if (openTip?.close === mine.current) openTip = null
  }
  useLayoutEffect(() => {
    if (!blocked) return
    if (openTip?.close === mine.current && onBoard(openTip.element)) {
      openTip = null
      close.current()
    } else if (timer.current !== null) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [blocked])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); if (openTip?.close === mine.current) openTip = null }, [])
  return { activeTooltip: blocked && active !== null && onBoard(active.element) ? null : active, showTooltip, hideTooltip }
}

export const focusRing = (e: SyntheticEvent<HTMLElement>): boolean => {
  try { return e.currentTarget.matches(':focus-visible') } catch { return true }
}

/** The anchor moves under a scroll or a resize and the tip keeps its first measure: close it rather than leave it detached. The one place that rule lives (an icon, a button and the context menu all use it). */
export function useTipDismissOnMove(shown: boolean, hide: () => void) {
  const latest = useRef(hide)
  latest.current = hide
  useEffect(() => {
    if (!shown) return
    const close = () => latest.current()
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [shown])
}

/**
 * The one way an element gets the one hover. Spread `handlers` on the element and draw `tip` beside it (it is portalled to the body, so no
 * transformed ancestor moves it). Opens on the pointer's rest (mouse and pen) and on keyboard focus; closes on leave, blur, Escape, or `dismiss()`
 * (call it on press). `describedBy` is the tip's id while it is open.
 */
export function useAnchoredTip(words: string | undefined, spacing?: TipSpacing, icon?: ReactNode, at?: string, lines?: readonly TipLine[], note?: { id: string; blocked: boolean }) {
  const id = useId()
  const { activeTooltip, showTooltip, hideTooltip } = useTipDelay(note === undefined ? TIP_DELAY : BOARD_NOTE_DELAY)
  // Two ways to be active, tracked apart: the tip closes only when neither is left (or on Escape / press / scroll / resize).
  const sources = useRef({ pointer: false, focus: false })
  const text = words ?? ''
  const available = !note?.blocked && (text !== '' || Boolean(lines?.length))
  const open = (e: SyntheticEvent<HTMLElement>, immediate = false) => {
    if (available) showTooltip(text, e.currentTarget, undefined, immediate)
  }
  const release = (source: 'pointer' | 'focus') => { sources.current[source] = false; if (!sources.current.pointer && !sources.current.focus) hideTooltip() }
  const dismiss = () => { sources.current.pointer = false; sources.current.focus = false; hideTooltip() }
  const handlers = {
    onPointerEnter: (e: SyntheticEvent<HTMLElement> & { pointerType?: string }) => { if (e.pointerType !== 'touch') { sources.current.pointer = true; open(e) } },
    onPointerLeave: () => release('pointer'),
    onFocus: (e: SyntheticEvent<HTMLElement>) => { if (focusRing(e)) { sources.current.focus = true; open(e, note !== undefined) } },
    onBlur: () => release('focus'),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Escape') hideTooltip() },
  }
  const shown = activeTooltip !== null && available
  const anchor = anchorElement(activeTooltip?.element)
  useLayoutEffect(() => {
    if (note?.blocked) dismiss()
    // Only a new hover or focus can open the note after the surface closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.blocked])
  useTipDismissOnMove(shown, hideTooltip)
  const tip = shown && typeof document !== 'undefined' ? createPortal(<Tip id={id} text={text} anchorRect={activeTooltip.rect} anchor={anchor} spacing={spacing} icon={icon} at={at} lines={lines} note={note?.id} />, document.body) : null
  return { handlers, tip, describedBy: shown ? id : undefined, dismiss }
}

/** What a menu row's tip says: its label WHOLE when the row cut it (one line per row), then its own note; just the note when the label fits. */
export function rowTipOf(row: HTMLElement, label: string, note: string | undefined): string | null {
  const drawn = row.querySelector<HTMLElement>('[data-menu-label]')
  const cut = drawn !== null && drawn.scrollWidth > drawn.clientWidth
  const said = note !== undefined && note !== '' ? note : null
  if (!cut) return said
  return said === null || said === label || said.startsWith(label) ? said ?? label : `${label}\n${said}`
}
