import type { ViewLink, ViewModel } from '../../client'

// Core src/view/layout.ts:248–262 emits these consideration links (16 Nov correction D).
export function isConsiderationLink(model: ViewModel, link: ViewLink): boolean {
  return link.kind === 'reason' && link.label === ''
    && model.cards.find((card) => card.id === link.from)?.family === 'option'
    && model.cards.find((card) => card.id === link.to)?.family === 'goal'
}
