import { useLayoutEffect, useRef, useState } from 'react'
import { useShowToast } from '../../../canvas/ToastContext'
import { TeamApiError } from '../../../olumiCore/team/api'
import { runWrite } from '../../../olumiCore/team/writes'
import { VIEW_ICON_BUTTON_CLASS } from '../../../v5/blocks/chipClass'
import { useViewFocusCard } from '../../canvas'
import type { ViewCard } from '../../client'
import { OkIcon } from '../../look/icons'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../../look/Menu.tsx'
import { canvasChromeMenuBoundary } from '../../look/menu'
import { readAfterSave, useModelEdit } from '../../model/editing'
import { noteEditSaved } from '../../notice'
import { useViewStore } from '../../store'
import { CONNECT_HOST, CONNECT_TO, CONNECT_WORDS, linkTargetReason, pickConnectionTarget, startConnection } from './connect'
import { laneWrites, type CreateLink, type LinkDirection } from './editRoutes'
import { FORM_WORDS } from './EditForm'
import { useEditorFocusReturn, useLaneEditor, type Connection } from './editorStore'

export function ConnectHandle({ card }: { card: ViewCard }) {
  const { base } = useModelEdit()
  const focused = useViewFocusCard((s) => s.id === card.id)
  const dragging = useLaneEditor((s) => s.active?.connection?.step === 'drag' && s.active.connection.from === card.id)
  if (base === null && !dragging) return null
  const visible = focused || dragging ? '' : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto'
  return <button type="button" aria-label={`Connect from ${card.heading}`} aria-haspopup="menu"
    className={`${VIEW_ICON_BUTTON_CLASS} absolute right-0 top-1/2 z-10 translate-x-1/2 -translate-y-1/2 bg-panel shadow-2 nodrag nopan ${visible}`}
    onPointerDown={(e) => {
      if (e.button !== 0 || e.pointerType === 'touch') return
      e.preventDefault()
      e.stopPropagation()
      startConnection(card.id, { step: 'drag', pointer: e.pointerId }, e.currentTarget)
    }}
    onClick={(e) => {
      e.stopPropagation()
      if (e.detail === 0) startConnection(card.id, { step: 'target', anchor: e.currentTarget }, e.currentTarget)
    }}>
    <OkIcon id="model-link-to" size={14} decorative inherit />
  </button>
}

export function ConnectionEditor() {
  const active = useLaneEditor((s) => s.active?.connection === undefined ? null : s.active)
  const returningKey = useLaneEditor((s) => s.focusReturn?.host === CONNECT_HOST ? s.focusReturn.key : '')
  const model = useViewStore((s) => s.view?.model)
  const connection = active?.connection
  useEditorFocusReturn(CONNECT_HOST, returningKey)
  useLayoutEffect(() => {
    if (connection?.step !== 'drag') return
    const cancel = () => {
      const editor = useLaneEditor.getState()
      if (editor.active?.connection === connection) editor.release(true)
    }
    const stop = (event: PointerEvent) => { if (event.pointerId === connection.pointer) cancel() }
    const move = (event: PointerEvent) => { if (event.buttons === 0) stop(event) }
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    const drop = (event: PointerEvent) => {
      if (event.pointerId !== connection.pointer) return
      const under = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target
      const card = under instanceof Element ? under.closest<HTMLElement>('[data-link-card]') : null
      const to = card?.dataset.linkCard
      if (card === null || to === undefined || !pickConnectionTarget(connection, to, card)) cancel()
    }
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('pointermove', move)
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', keydown)
    return () => {
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', keydown)
    }
  }, [connection])
  if (active === null || connection === undefined || connection.step === 'drag') return null
  const close = () => {
    const editor = useLaneEditor.getState()
    if (editor.active === active) editor.release(true)
  }
  const { opener, writeKey } = active
  if (connection.step === 'sign') return <LinkSign connection={connection} opener={opener} writeKey={writeKey} close={close} />
  const from = model?.cards.find((card) => card.id === connection.from)
  if (model == null || from === undefined) return null
  return (
    <Menu anchor={connection.anchor} opener={opener} request={connection} label={CONNECT_TO} onClose={close}
      boundary={canvasChromeMenuBoundary} iconColumn={false}>
      {model.cards.map((card) => {
        const reason = linkTargetReason(model, from, card)
        return <MenuItem key={card.id} id={card.id} label={card.heading} disabled={reason !== null} disabledReason={reason ?? undefined}
          closeOnSelect={false} onSelect={() => pickConnectionTarget(connection, card.id, connection.anchor)} />
      })}
      <MenuSeparator />
      <MenuItem id="cancel" label={FORM_WORDS.cancel} />
    </Menu>
  )
}

function LinkSign({ connection, opener, writeKey, close }: {
  connection: Extract<Connection, { step: 'sign' }>
  opener?: HTMLElement
  writeKey: string
  close: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const sending = useRef(false)
  const showToast = useShowToast()
  const save = async (direction: LinkDirection) => {
    const { sid, base, from, to } = connection
    const state = useViewStore.getState()
    if (sending.current || useLaneEditor.getState().active?.connection !== connection || state.sid !== sid || state.at !== null) return
    sending.current = true
    setSaving(true)
    setError(null)
    const request: CreateLink = { base, from, to, direction, confidence: 'unsure' }
    try {
      const result = await runWrite(writeKey, { op: true }, request, (op) => laneWrites.createLink(sid, request, op!))
      if (useViewStore.getState().sid === sid) noteEditSaved(result)
      const reading = readAfterSave(sid)
      close()
      if (await reading === 'failed') showToast(FORM_WORDS.notShown, 'warning')
    } catch (e) {
      const words = e instanceof TeamApiError ? e.message : FORM_WORDS.failed
      if (useLaneEditor.getState().active?.connection === connection) setError(words)
      else if (useViewStore.getState().sid === sid) showToast(words, 'error')
    } finally {
      sending.current = false
      setSaving(false)
    }
  }
  return (
    <Menu anchor={connection.anchor} opener={opener} request={connection} label={CONNECT_WORDS.chooseDirection}
      boundary={canvasChromeMenuBoundary} onClose={close}>
      <MenuLabel>{connection.fromLabel} → {connection.toLabel}</MenuLabel>
      <MenuItem id="up" icon={<OkIcon id="link-raises" size={14} decorative inherit />} label={CONNECT_WORDS.increases} disabled={saving} closeOnSelect={false} onSelect={() => void save('up')} />
      <MenuItem id="down" icon={<OkIcon id="link-lowers" size={14} decorative inherit />} label={CONNECT_WORDS.decreases} disabled={saving} closeOnSelect={false} onSelect={() => void save('down')} />
      <MenuSeparator />
      <MenuItem id="cancel" label={FORM_WORDS.cancel} disabled={saving} />
      {error === null ? null : <MenuLabel><span role="alert">{error}</span></MenuLabel>}
    </Menu>
  )
}
