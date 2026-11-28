import { resolveLinkControl, type LinkControl } from '../../layout'
import { useViewStore } from '../../store'
import { dismissMenuFromOpener } from '../../look/menuArbiter'
import { editGateNow } from './editGate'
import { writeKeyOf, type EditSpec } from './EditForm'
import { useLaneInspector, type DetailsTarget, type Point } from './inspectorStore'

// The older details panel opens its form at this fixed point.
export const OLDER_DETAILS_FORM_ANCHOR: Point = { x: 372, y: 112 }

export function openLaneForm(spec: EditSpec, anchor?: Point, beside?: DetailsTarget, opener?: HTMLElement): boolean {
  return useLaneInspector.getState().show({ kind: 'form', spec, anchor, beside, opener, busyKey: writeKeyOf(spec) })
}

export function openLaneAdd(opener: HTMLElement): boolean {
  return dismissMenuFromOpener(opener) || (editGateNow().ok && useLaneInspector.getState().show({ kind: 'add-menu', opener }))
}

export function openLinkRemoval(control: LinkControl, opener?: HTMLElement): boolean {
  const gate = editGateNow()
  if (!gate.ok) return false
  const authority = resolveLinkControl(useViewStore.getState().view?.model, control)
  if (!authority.ok || authority.link.remove == null) return false
  // P3: the form posts the link's own Core body, as before; only its drawing id now comes from the one builder.
  return openLaneForm({ ...gate, kind: 'remove-link', remove: authority.link.remove, linkControl: control }, undefined, { kind: 'link', id: control.id }, opener)
}
