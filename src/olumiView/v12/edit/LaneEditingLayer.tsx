/**
 * THE LANE'S EDITING LAYER: the one thing the lane's canvas mounts for hand editing beyond its right-click menu.
 *   - watches the person's own card drags, so a move can be undone (./undo.ts);
 *   - notes when the saved model moves to a new version, so Undo knows which act is newer;
 *   - ⌘Z (undo) and ⇧⌘Z (put a moved card back) (Ctrl on Windows), never while typing in a field;
 *   - the details panel (./LaneInspector.tsx) and the one small edit form (./EditForm.tsx), each shown through the one surface store (./inspectorStore.ts);
 *   - the open canvas surface as an Escape layer (./escapeLayers.ts): it closes on an Escape nothing else handled.
 * Mount it once inside the lane's canvas, within its ToastProvider: `<LaneEditingLayer />`.
 */
import { useEffect, useRef } from 'react'
import { ContextRows } from '../../../canvas/contextMenu/ContextRows'
import { addMenuRows } from '../../../canvas/contextMenu/laneMenu'
import { Menu } from '../../look/Menu.tsx'
import { useModelEdit } from '../../model/editing'
import { editGateNow } from './editGate'
import { openLaneForm } from './structuralEdits'
import { useShowToast } from '../../../canvas/ToastContext'
import { useViewStore } from '../../store'
import { LaneEditForm } from './EditForm'
import { LaneInspector } from './LaneInspector'
import { useCanvasStore } from '../../../canvas/store'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { editorBusy, useLaneEditor } from './editorStore'
import { useLaneInspector } from './inspectorStore'
import { useEscapeLayer } from './escapeLayers'
import { RangeBar } from '../scale/RangeBar'
import { useFrameStage } from '../frame/useFrameStage'
import { clearLayoutUndo, noteSavedVersion, pressUndo, trackLayoutMoves, undoChoicesNow } from './undo'

/** Is the keyboard's target a place text is typed? ⌘Z there is the field's own undo. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (el === null || typeof el.closest !== 'function') return false
  return el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null
}

/**
 * The canvas's open surface as an Escape layer (escapeLayers.ts: newest layer first, so a Record form opened earlier never takes a press meant for a details
 * box opened after it). A press that a menu, a dialog or a field of another surface handled never gets here. A canvas surface is open: it closes (unless it is
 * saving). The shared menu registers its own chain with the stack.
 */
function escapeSurface(): void {
  const store = useLaneInspector.getState(), open = store.current
  if (useLaneEditor.getState().active !== null) {
    if (!editorBusy()) useLaneEditor.getState().release(true)
    return
  }
  if (open === null) return
  // Escape puts the form away and keeps what was typed in it (the draft store): pressing the form's own Cancel is what forgets it.
  const closed = store.dismiss(false)
  // The card's details box and its selection chip go together (Paul's bar: nothing is left standing in the composer after Escape).
  if (closed && open.kind === 'details' && useLaneInspector.getState().current === null) {
    useCanvasStore.getState().clearSelection()
    if (!isOlumiCoreLane()) return
    const opener = open.opener?.isConnected ? open.opener : open.target.kind === 'card'
      ? Array.from(document.querySelectorAll<HTMLElement>('.react-flow__node[data-id]')).find((node) => node.dataset.id === open.target.id)
      : undefined
    opener?.focus({ preventScroll: true })
  }
}

/** The one small edit form, wherever it was asked for (a right-click row or the details panel). A form opened again starts from its own words. */
function SurfaceForm(): JSX.Element | null {
  const open = useLaneInspector((s) => s.current?.kind === 'form' ? s.current : null)
  useEffect(() => () => {
    if (open?.opener?.isConnected && document.activeElement === document.body) open.opener.focus({ preventScroll: true })
  }, [open])
  if (open === null) return null
  return <LaneEditForm key={open.n} spec={open.spec} anchor={open.anchor} beside={open.beside}
    onClose={() => { if (useLaneInspector.getState().current === open) useLaneInspector.getState().close('form') }} />
}

function AddMenu(): JSX.Element | null {
  const open = useLaneInspector((s) => s.current?.kind === 'add-menu' ? s.current : null)
  const model = useViewStore((s) => s.view?.model ?? null)
  const { base } = useModelEdit()
  useEffect(() => { if (open !== null && base === null) useLaneInspector.getState().close('add-menu') }, [base, open])
  if (open === null || base === null) return null
  const rows = addMenuRows({ gate: editGateNow(), model }, (spec) => {
    openLaneForm(spec, undefined, undefined, open.opener)
  })
  return (
    <Menu anchor={open.opener} label="Add to model" request={open} iconColumn
      onClose={() => useLaneInspector.getState().close('add-menu')}>
      <ContextRows items={rows} lane />
    </Menu>
  )
}

export function LaneEditingLayer(): JSX.Element {
  const showToast = useShowToast()
  const sid = useViewStore((s) => s.sid), n = useViewStore((s) => s.view?.version?.n ?? null)
  useEffect(() => trackLayoutMoves(), [])
  // Another scenario: nothing of the last one's moves can be put back.
  useEffect(() => { clearLayoutUndo() }, [sid])
  // Another scenario: nothing of the last one's is left open (a form, an editor, the details panel, a menu).
  const lastSid = useRef(sid)
  useEffect(() => { if (lastSid.current !== sid) { lastSid.current = sid; useLaneEditor.getState().release(); useLaneInspector.setState({ current: null }) } }, [sid])
  // The canvas going away leaves nothing open over the next one.
  useEffect(() => () => { useLaneEditor.getState().release(); useLaneInspector.setState({ current: null }) }, [])
  const shown = useLaneInspector((st) => st.current)
  const active = useLaneEditor((state) => state.active)
  useEscapeLayer(active !== null || (shown !== null && shown.kind !== 'menu' && shown.kind !== 'add-menu'), escapeSurface, active ?? shown?.n)
  const seen = useRef<{ sid: string | null; n: number | null }>({ sid, n })
  useEffect(() => {
    if (seen.current.sid === sid && seen.current.n !== null && n !== null && n !== seen.current.n) noteSavedVersion()
    seen.current = { sid, n }
  }, [sid, n])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useFrameStage.getState().open) return
      if (e.defaultPrevented || e.altKey || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || isTypingTarget(e.target)) return
      // Nothing to undo or redo: the key does nothing (no error toast for a stray press; the control's tooltip carries core's words).
      if (undoChoicesNow()[e.shiftKey ? 'redo' : 'undo'].kind === 'none') return
      e.preventDefault()
      void pressUndo(e.shiftKey ? 'redo' : 'undo').then((r) => { if (!r.ok) showToast(r.words, 'error'); else if (r.kind === 'saved' && r.warning !== undefined) showToast(r.warning, 'warning') })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showToast])
  const view = useViewStore((s) => s.view)
  return (
    <>
      <LaneInspector range={(card) => (view === null ? null : <RangeBar card={card} view={view} />)} />
      <SurfaceForm />
      <AddMenu />
    </>
  )
}
