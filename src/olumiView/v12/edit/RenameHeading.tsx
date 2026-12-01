import { useEffect, useRef, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { TeamApiError } from '../../../olumiCore/team/api'
import { useWriteSending } from '../../../olumiCore/team/writes'
import type { ViewCard } from '../../client'
import { readAfterSave } from '../../model/editing'
import { useViewStore } from '../../store'
import { editGateNow, type EditGate } from './editGate'
import { FORM_WORDS, submitEdit } from './EditForm'
import { useLaneInspector } from './inspectorStore'
import { useEditorFocusReturn, useLaneEditor } from './editorStore'

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header'
const keyOf = (sid: string, id: string) => `${sid}:rename:${id}`
const hostOf = (id: string, face: boolean) => `${face ? 'face' : 'sheet'}:name:${id}`

export function startRename(card: ViewCard, gate: Extract<EditGate, { ok: true }>, face: boolean, opener?: HTMLElement): boolean {
  const key = keyOf(gate.sid, card.id)
  const editor = useLaneEditor.getState()
  if (!editor.start({ key, host: hostOf(card.id, face), writeKey: key, opener })) return false
  editor.update(key, { values: useLaneEditor.getState().drafts[key]?.values ?? { label: card.heading, base: String(gate.base) }, error: null })
  return true
}

export function RenameHeading({ card, gate, face = false, children }: { card: ViewCard; gate?: EditGate; face?: boolean; children?: ReactNode }): JSX.Element {
  const request = useLaneInspector((s) => !face && s.current?.kind === 'details' && s.current.target.id === card.id && s.current.edit === 'name' ? s.current : null)
  const sid = useViewStore((s) => s.sid)
  const draftKey = keyOf(sid ?? '', card.id)
  const host = hostOf(card.id, face)
  const active = useLaneEditor((s) => s.active?.host === host && s.active.key === draftKey ? s.active : null)
  const draft = useLaneEditor((s) => active === null ? undefined : s.drafts[draftKey])
  const sending = useWriteSending(draftKey)
  const input = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLButtonElement>(null)
  const at = gate ?? editGateNow()
  useEditorFocusReturn(host, draftKey)

  useEffect(() => {
    const now = editGateNow()
    if (request !== null && now.ok) startRename(card, now, false, heading.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined))
    // A new request focuses the field even if the same sheet was already open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])
  useEffect(() => {
    if (active !== null) { input.current?.focus({ preventScroll: true }); input.current?.select() }
  }, [active])
  useEffect(() => () => {
    const editor = useLaneEditor.getState()
    if (editor.active?.host === host && editor.active.key === draftKey) editor.release()
  }, [host, draftKey])

  const save = async () => {
    const now = editGateNow()
    if (active === null || draft === undefined || sid === null || sending || !now.ok || now.sid !== sid) return
    const label = draft.values.label
    if (label.trim() === '') return
    const editor = useLaneEditor.getState()
    editor.update(draftKey, { error: null })
    try {
      await submitEdit({ kind: 'rename', record: card.id, current: card.heading, sid, base: Number(draft.values.base) }, { label })
      const shown = await readAfterSave(sid)
      if (shown === 'failed') { editor.update(draftKey, { error: FORM_WORDS.notShown }); return }
      if (shown === 'moved') return
      editor.forget(draftKey)
      if (useLaneEditor.getState().active === active) editor.release(true)
    } catch (e) {
      editor.update(draftKey, { error: e instanceof TeamApiError ? e.message : FORM_WORDS.failed })
    }
  }

  const detailType = face ? typography.viewLabel : typography.viewPanelMeta
  const field = draft === undefined ? null : (
    <span className="nodrag nopan block" data-card-action="" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <input ref={input} aria-label="Name" data-testid={face ? 'face-name' : 'lane-inspector-name'} autoComplete="off" value={draft.values.label} readOnly={sending}
        className={`w-full rounded-sm border border-field bg-panel ${face ? `ok-card-badge-inset ${typography.viewTitle}` : 'px-2 py-1'} ${FOCUS}`}
        onChange={(e) => useLaneEditor.getState().update(draftKey, { values: { ...draft.values, label: e.target.value }, error: null })}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape' || e.key === 'Enter') e.preventDefault()
          if (e.key === 'Escape' && !sending) useLaneEditor.getState().release(true)
          if (e.key === 'Enter') void save()
        }} />
      {draft.error == null ? null : <span role="alert" className={`${detailType} block text-warning-ink`}>{draft.error}</span>}
      {at.ok || sending ? null : <span className={`${detailType} block text-text-light`}>{at.why}</span>}
    </span>
  )
  if (face) return <>{field ?? children}</>
  return (
    <h2 className={`${typography.panelHeader} break-words text-text-header`} data-testid="lane-inspector-title">
      {at.ok ? <button ref={heading} hidden={field !== null} type="button" className={`cursor-pointer rounded-sm text-left hover:underline ${FOCUS}`} onClick={(e) => startRename(card, at, false, e.currentTarget)}>{card.heading}</button> : field === null ? card.heading : null}
      {field}
    </h2>
  )
}
