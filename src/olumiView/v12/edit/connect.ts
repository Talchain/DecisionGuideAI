import { useWrites } from '../../../olumiCore/team/writes'
import type { ViewCard, ViewModel } from '../../client'
import { useViewStore } from '../../store'
import { editGateNow } from './editGate'
import { editorBusy, useLaneEditor, type Connection, type ConnectionStep } from './editorStore'
import { surfaceBusy, useLaneInspector } from './inspectorStore'

export const CONNECT_TO = 'Connect to…'
export const CONNECT_HOST = 'board-connect'
export const CONNECT_WORDS = {
  chooseDirection: 'Choose the link direction',
  increases: 'Increases',
  decreases: 'Decreases',
  selfLink: 'A link joins two different cards.',
  duplicateLink: (from: string, to: string) => `"${from}" is already linked to "${to}". Remove that link first, or set its strength.`,
}

export function linkTargetReason(model: ViewModel, from: ViewCard, to: ViewCard): string | null {
  if (from.id === to.id) return CONNECT_WORDS.selfLink
  // A drawn line can also be a formula term, setting or folded path. Only a
  // direct influence establishes the duplicate Core checks for.
  const duplicate = model.links.some((link) => link.from === from.id && link.to === to.id && !link.proposed &&
    link.kind === 'plain' && (link.remove?.part === null || (link.role === 'effect' && link.effect == null && link.causal != null)))
  return duplicate ? CONNECT_WORDS.duplicateLink(from.heading, to.heading) : null
}

type Start = Extract<Connection, { step: 'drag' | 'target' }>

export function startConnection(from: string, step: Exclude<ConnectionStep, { step: 'sign' }>, opener?: HTMLElement): boolean {
  const gate = editGateNow()
  if (!gate.ok || !useViewStore.getState().view?.model?.cards.some((card) => card.id === from)) return false
  const inspector = useLaneInspector.getState()
  const writeKey = `${gate.sid}:create-link`
  if (editorBusy() || surfaceBusy(inspector.current) || useWrites.getState().sending[writeKey]) return false
  inspector.dismiss(false)
  return useLaneEditor.getState().start({
    key: writeKey, host: CONNECT_HOST, writeKey, opener,
    connection: { ...step, sid: gate.sid, base: gate.base, from },
  })
}

export function pickConnectionTarget(connection: Start, to: string, anchor: Extract<Connection, { step: 'sign' }>['anchor']): boolean {
  const { active } = useLaneEditor.getState()
  const { sid, view } = useViewStore.getState()
  const model = view?.model
  if (active?.connection !== connection || sid !== connection.sid || model == null) return false
  const source = model.cards.find((card) => card.id === connection.from)
  const target = model.cards.find((card) => card.id === to)
  if (source === undefined || target === undefined || linkTargetReason(model, source, target) !== null) return false
  useLaneEditor.setState({ active: { ...active, connection: {
    sid, base: connection.base, from: source.id, step: 'sign', to, anchor, fromLabel: source.heading, toLabel: target.heading,
  } } })
  return true
}
