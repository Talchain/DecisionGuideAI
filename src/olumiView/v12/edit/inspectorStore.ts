/** The canvas's pinned sheet, menu or form. The active title and value field live in editorStore. */
import { useId, useLayoutEffect, useRef } from 'react'
import { create } from 'zustand'
import type { ContextTarget } from '../../../canvas/contextMenu/types'
import { useWrites } from '../../../olumiCore/team/writes'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { useViewStore } from '../../store'
import { dismissMenuForSurface } from '../../look/menuArbiter'
import type { EditSpec } from './EditForm'
import { linkAtId } from '../../linkIds'
import { editorBusy, useLaneEditor } from './editorStore'
import { useSurfaceOpen } from '../../look/surfaceOpen'
import type { OutputTab } from '../../../stores/uiStore'

/** What the details panel is showing: a card (by its record id) or a link (by its canvas edge id, `from->to:kind`). */
export type DetailsTarget = { readonly kind: 'card' | 'link'; readonly id: string }
export type Point = { readonly x: number; readonly y: number }

export type Surface =
  | { readonly kind: 'details'; readonly target: DetailsTarget; readonly opener?: HTMLElement | SVGElement; /** Focus the shared field. `try` opens it for a what-if only. `aside` says the pending change was set aside. */ readonly edit?: 'value' | 'try' | 'aside' | 'name'; readonly tab?: OutputTab; /** The press that opened these details points to a section: it is drawn open. */ readonly section?: 'differ' | 'check' | 'note' }
  | { readonly kind: 'add-menu'; readonly opener: HTMLElement }
  | { readonly kind: 'menu'; readonly target: ContextTarget }
  | { readonly kind: 'form'; readonly spec: EditSpec; readonly anchor?: Point; /** The lane's form stands beside this card or link, or is centred when absent. */ readonly beside?: DetailsTarget; readonly opener?: HTMLElement; readonly busyKey: string }
  | { readonly kind: 'editor'; readonly key: string; readonly busyKey: string }
  | { readonly kind: 'add'; readonly busyKey: string }
/** The open one; `n` is new for every showing, so a form opened again starts from its own words and not the last one's. */
export type Showing = Surface & { readonly n: number }
export type Drafts = Readonly<Record<string, Readonly<Record<string, string>>>>
type LocalSheet = { readonly id: string; readonly close?: () => void }

type State = {
  readonly current: Showing | null
  readonly drafts: Drafts
  readonly localSheets: ReadonlySet<LocalSheet>
  /** Details panel: show a card or link. (Kept as the name the canvas, the bands and the specs already use.) */
  readonly open: (t: DetailsTarget, opener?: HTMLElement | SVGElement) => void
  /** Pin the sheet and focus the shared value field. */
  readonly openFigure: (t: DetailsTarget, how?: 'value' | 'try' | 'aside', opts?: { readonly tab?: OutputTab; readonly opener?: HTMLElement }) => boolean
  /** Show any surface in place of whatever is open. False, nothing changed, when the open one is saving. */
  readonly show: (s: Surface) => boolean
  /** Close the open surface if it is of this kind (and, for an editor, this key): a surface lets go of itself, whatever else is open stays. */
  readonly close: (kind?: Surface['kind'], key?: string) => void
  /** Escape or a press on empty canvas: close what is open unless it is saving. `explicit` (Escape) also drops a form's draft. True: there was something open. */
  readonly dismiss: (explicit: boolean) => boolean
  readonly setDraft: (key: string, values: Readonly<Record<string, string>>) => void
  readonly forgetDraft: (key: string) => void
}

let seq = 0
/**
 * The details panel's Value row is its item's one figure field, so it writes under the figure's own keys: a card's `${sid}:edit:${id}` (FigureEdit's setFigure) and,
 * where core offers its chance and size or its strength as `route: 'size'`, `${sid}:size:${record}` (EditForm's `writeKeyOf`); a link's is the size key alone.
 */
const detailsKeys = (sid: string, t: DetailsTarget): string[] => {
  const m = useViewStore.getState().view?.model
  if (t.kind === 'card') {
    const e = m?.cards.find((c) => c.id === t.id)?.figure?.edit as { route?: string; record?: unknown } | null | undefined // EditForm's `isSizeEdit`, which this module cannot import (it imports this one)
    return [`${sid}:edit:${t.id}`, `${sid}:rename:${t.id}`, ...(e != null && e.route === 'size' && typeof e.record === 'string' ? [`${sid}:size:${e.record}`] : [])]
  }
  const l = m == null ? null : linkAtId(m, t.id)?.link
  const r = (l?.size?.edit as { record?: unknown } | null | undefined)?.record
  return typeof r === 'string' ? [`${sid}:size:${r}`] : []
}
const busyKeysOf = (s: Showing | null): string[] => {
  if (s === null) return []
  if (s.kind === 'form' || s.kind === 'editor' || s.kind === 'add') return [s.busyKey]
  if (s.kind === 'details') { const sid = useViewStore.getState().sid; return sid === null ? [] : detailsKeys(sid, s.target) }
  return []
}
/** Is the open surface sending a write? Its keys are the writers' own (`${sid}:edit:${id}`, `writeKeyOf(spec)`, `${sid}:add-figure`). */
export const surfaceBusy = (s: Showing | null): boolean => busyKeysOf(s).some((k) => useWrites.getState().sending[k] === true)

export const useLaneInspector = create<State>()((set, get) => ({
  current: null, drafts: {}, localSheets: new Set(),
  open: (target, opener) => { get().show({ kind: 'details', target, ...(opener === undefined ? {} : { opener }) }) },
  openFigure: (target, how = 'value', opts = {}) => get().show({ kind: 'details', target, edit: how, ...(opts.tab !== undefined ? { tab: opts.tab } : {}), ...(opts.opener !== undefined ? { opener: opts.opener } : {}) }),
  show: (s) => {
    const cur = get().current
    // A write in flight keeps its surface until it settles.
    if (surfaceBusy(cur) || editorBusy()) return false
    useLaneEditor.getState().release()
    for (const sheet of get().localSheets) sheet.close?.()
    // The same item's details asked for again (a second press on its card): the section a mark opened stays open, never shut under the reader.
    const section = s.kind === 'details' && s.section === undefined && cur !== null && cur.kind === 'details' && cur.target.kind === s.target.kind && cur.target.id === s.target.id ? cur.section : undefined
    set({ current: { ...s, ...(section !== undefined ? { section } : {}), n: ++seq } })
    if (isOlumiCoreLane() && s.kind !== 'menu' && s.kind !== 'add-menu') {
      // The store change already unmounts the Add menu when its own form takes the slot.
      const handoffOpener = cur?.kind === 'add-menu' && s.kind === 'form' && s.opener === cur.opener ? cur.opener : undefined
      dismissMenuForSurface(handoffOpener)
    }
    return true
  },
  close: (kind = 'details', key) => {
    const c = get().current
    if (c === null || c.kind !== kind || (c.kind === 'editor' && key !== undefined && c.key !== key)) return
    if (c.kind === 'details') {
      if (surfaceBusy(c) || editorBusy()) return
      useLaneEditor.getState().release()
    }
    set({ current: null })
  },
  dismiss: (explicit) => {
    const c = get().current
    if (editorBusy() || surfaceBusy(c)) return true
    if (c === null && useLaneEditor.getState().active !== null) { useLaneEditor.getState().release(explicit); return true }
    if (c === null) return false
    useLaneEditor.getState().release()
    if (explicit && c.kind === 'form') get().forgetDraft(draftKeyOf(c.spec))
    set({ current: null })
    return true
  },
  setDraft: (key, values) => set((st) => ({ drafts: { ...st.drafts, [key]: values } })),
  forgetDraft: (key) => set((st) => { if (!(key in st.drafts)) return st; const { [key]: _gone, ...rest } = st.drafts; return { drafts: rest } }),
}))

/** A form's draft is kept under the write it would make. */
export const draftKeyOf = (spec: EditSpec): string => {
  switch (spec.kind) {
    case 'rename': return `${spec.sid}:rename:${spec.record}`
    case 'figure-add': return `${spec.sid}:add-figure`
    case 'item': return `${spec.sid}:item:${spec.item}:${spec.concerns.join(',')}`
    case 'figure-edit': return `${spec.sid}:edit:${spec.record}`
    case 'size': return `${spec.sid}:size:${spec.edit.record}`
    case 'remove-link': return `${spec.sid}:remove-link:${spec.remove.record}.${spec.remove.part ?? ''}`
  }
}

/** The details panel's target, or null while something else (or nothing) is open. */
export const detailsOf = (s: { readonly current: Showing | null }): DetailsTarget | null => (s.current !== null && s.current.kind === 'details' ? s.current.target : null)
/** Details closed on the lane (Escape or their own close control): focus goes back to the press that opened them, else the card itself. */
export function returnDetailsFocus(closed: Showing | null): void {
  if (closed === null || closed.kind !== 'details' || useLaneInspector.getState().current !== null || !isOlumiCoreLane()) return
  const back = closed.opener?.isConnected ? closed.opener : closed.target.kind === 'card'
    ? Array.from(document.querySelectorAll<HTMLElement>('.react-flow__node[data-id]')).find((node) => node.dataset.id === closed.target.id)
    : undefined
  back?.focus({ preventScroll: true })
}
export const anySurfaceOpen = (s: Pick<State, 'current' | 'localSheets'>): boolean => s.current !== null || s.localSheets.size > 0
// The tip layer reads whether a surface is open from the leaf, never from this store (see surfaceOpen.ts).
useLaneInspector.subscribe((s) => { const open = anySurfaceOpen(s); if (useSurfaceOpen.getState().open !== open) useSurfaceOpen.setState({ open }) })

/** A local pop-up with a close handler shares the canvas surface lifecycle. Other sheets register their presence. */
export function useLocalBoardSheet(open: boolean, close?: () => void): void {
  const id = useId()
  const closeRef = useRef(close)
  closeRef.current = close
  const replaceable = close !== undefined
  useLayoutEffect(() => {
    if (!open) return
    if (replaceable) {
      const inspector = useLaneInspector.getState()
      inspector.dismiss(false)
      if (useLaneInspector.getState().current !== null || editorBusy()) {
        closeRef.current?.()
        return
      }
      dismissMenuForSurface()
      // One thing open: another local pop-up that can close (a floating working, a mark's list, a result popover) closes for this one.
      for (const other of useLaneInspector.getState().localSheets) if (other.id !== id) other.close?.()
    }
    const sheet: LocalSheet = { id, close: replaceable ? () => closeRef.current?.() : undefined }
    useLaneInspector.setState(({ localSheets }) => ({ localSheets: new Set([...localSheets, sheet]) }))
    return () => useLaneInspector.setState(({ localSheets }) => ({
      localSheets: new Set([...localSheets].filter((sheet) => sheet.id !== id)),
    }))
  }, [id, open, replaceable])
}

/** A board edit takes the inspector's place while it has focus. */
export function prepareFaceEdit(): boolean {
  if (editorBusy()) return false
  useLaneInspector.getState().dismiss(false)
  if (useLaneInspector.getState().current !== null) return false
  dismissMenuForSurface()
  return true
}
