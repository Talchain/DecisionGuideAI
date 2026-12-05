import { modelEditNow } from '../../model/editing'
import { useViewStore } from '../../store'
import { useLaneInspector } from './inspectorStore'

// A leaf (no component imports), so a card's own press can open its Sheet without importing LaneInspector (which imports the card).
/** Open a card's Sheet, with edit intent only when the current View allows editing. */
export function openCardSheet(cardId: string, { edit = false, opener }: { edit?: boolean; opener?: HTMLElement | SVGElement } = {}): boolean {
  const target = { kind: 'card', id: cardId } as const
  const current = useLaneInspector.getState().current
  const same = current?.kind === 'details' && current.target.kind === 'card' && current.target.id === cardId ? current : null
  const back = opener ?? same?.opener
  return useLaneInspector.getState().show({
    kind: 'details', target,
    ...(back === undefined ? {} : { opener: back }),
    ...(edit && canOpenCardEditor(cardId) ? { edit: 'value' as const } : {}),
  })
}

function canOpenCardEditor(id: string): boolean {
  return modelEditNow().base !== null && useViewStore.getState().view?.model?.cards.some((card) => card.id === id && card.figure?.edit != null) === true
}
