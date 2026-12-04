/** Supporting material stays out of the conversation: one quiet row, one bounded panel opened by a press. */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { focusDockedOlumi } from '../../../canvas/conversation/dockedOlumiFocus'
import { VIEW_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import { HoverButton } from '../../look/Hover'
import { OkIcon, type IconId } from '../../look/icons'
import { VIEW_NOTE_SLOT } from '../../note'
import { useEscapeLayer } from '../edit/escapeLayers'

interface Source {
  readonly id: string
  readonly label: string
  readonly labelView?: string
  readonly icon: IconId
  readonly count: number
  readonly numeral?: number
  readonly content: ReactNode | ((open: boolean) => ReactNode)
}

export function ChatFootRow({ sources, resting, trailing, ask, onAskOpened }: {
  sources: readonly Source[]
  resting?: Source
  trailing?: ReactNode
  ask?: { readonly source: string; readonly n: number } | null
  onAskOpened?: () => void
}): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  const [present, setPresent] = useState<Readonly<Record<string, boolean>>>({})
  const openedAsk = useRef<NonNullable<typeof ask> | null>(null)
  const box = useRef<HTMLDivElement>(null), row = useRef<HTMLDivElement>(null)
  const focusedSource = useRef<{ id: string; element: Element } | null>(null)
  const panelId = useId()
  const entries: readonly Source[] = [...(resting === undefined ? [] : [resting]), ...sources, { id: 'note', label: 'Olumi’s note', icon: 'olumi-mark', count: 1, content: null }]
  const available = entries.filter((source) => source.id !== resting?.id && source.count > 0 && present[source.id])
  const openAvailable = available.some((source) => source.id === open)
  const shown = open ?? resting?.id ?? null
  const close = useCallback(() => {
    setOpen(null)
    if (open !== null) row.current?.querySelector<HTMLButtonElement>(`[data-testid="view-chat-foot-${open}"]`)?.focus()
  }, [open])
  useEscapeLayer(open !== null, close)

  useLayoutEffect(() => {
    const trackFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof Element)) return
      const id = box.current?.contains(target) ? target.closest('[data-foot-source]')?.getAttribute('data-foot-source')
        : row.current?.contains(target) ? target.closest('[data-foot-chip]')?.getAttribute('data-foot-chip') : null
      focusedSource.current = id == null ? null : { id, element: target }
    }
    const trackBlur = ({ target, relatedTarget }: FocusEvent) => {
      const focused = focusedSource.current
      if (focused?.element !== target || relatedTarget !== null) return
      // Some browsers blur a control as it is removed. A connected control was blurred in place.
      queueMicrotask(() => {
        if (focusedSource.current === focused && focused.element.isConnected) focusedSource.current = null
      })
    }
    document.addEventListener('focusin', trackFocus)
    document.addEventListener('focusout', trackBlur)
    return () => {
      document.removeEventListener('focusin', trackFocus)
      document.removeEventListener('focusout', trackBlur)
    }
  }, [])

  // The existing cards own their removal state; the note arrives through a portal. Observe their mounts so
  // an empty/removed source leaves no chip, without duplicating that state or changing those components.
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return
    const read = () => {
      const next = Object.fromEntries(Array.from(el.children, (child) => [child.getAttribute('data-foot-source')!, child.hasChildNodes()]))
      setPresent((old) => Object.keys(next).length === Object.keys(old).length
        && Object.keys(next).every((key) => next[key] === old[key]) ? old : next)
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(el, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const closedSource = open !== null && !openAvailable ? open : null
    if (closedSource !== null) setOpen(null)
    const focused = focusedSource.current
    if (focused === null || (focused.id !== closedSource && (present[focused.id] || entries.some(({ id }) => id === focused.id)))) return
    focusedSource.current = null
    const active = document.activeElement
    if (active === focused.element || (active === document.body && !focused.element.isConnected)) focusDockedOlumi()
  }, [entries, open, openAvailable, present])
  useEffect(() => {
    if (ask == null || !present[ask.source] || (openedAsk.current?.source === ask.source && openedAsk.current.n === ask.n)) return
    openedAsk.current = { source: ask.source, n: ask.n }
    setOpen(ask.source === resting?.id ? null : ask.source)
    onAskOpened?.()
  }, [ask, onAskOpened, present, resting?.id])
  useEffect(() => {
    if (open === null) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target) && !row.current?.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [close, open])

  return <>
    {/* Keep every source mounted while folded: drafts survive switching chips, and the canvas always finds its note portal target. */}
    <div ref={box} id={panelId} hidden={shown === null} className="ok-float ok-pinned min-h-0 overflow-y-auto" data-testid="view-chat-pinned">
      {entries.map((source) => (
        <div key={source.id} data-foot-source={source.id} hidden={shown !== source.id}
          {...(source.id === 'note' ? { [VIEW_NOTE_SLOT]: '' } : {})}>
          {typeof source.content === 'function' ? source.content(shown === source.id) : source.content}
        </div>
      ))}
    </div>
    {available.length > 0 || trailing != null ? <div ref={row} className="shrink-0 overflow-x-auto px-3 py-2" data-testid="view-chat-foot-row">
      <div className="flex items-center gap-1 whitespace-nowrap">
        {available.map((source) => {
          const labelOnly = (source.id === 'proposal' || source.id === 'version' || source.id === 'check') && source.count === 1
          const label = labelOnly ? source.label : `${source.label} · ${source.count}`
          const numeral = source.numeral ?? (labelOnly ? null : source.count)
          return <HoverButton key={source.id} type="button" words={label} aria-label={label}
            aria-expanded={open === source.id} aria-controls={open === source.id ? panelId : undefined}
            className={`${VIEW_CHIP_CLASS} shrink-0`} data-testid={`view-chat-foot-${source.id}`} data-foot-chip={source.id} data-view={source.labelView}
            onClick={() => { if (open === source.id) close(); else setOpen(source.id) }}>
            <OkIcon id={source.icon} size={14} decorative />
            {numeral === null ? null : <span>{numeral}</span>}
          </HoverButton>
        })}
        {trailing == null ? null : <span className="ml-auto" data-testid="view-chat-latest-row">{trailing}</span>}
      </div>
    </div> : null}
  </>
}
