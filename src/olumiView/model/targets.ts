/**
 * WHERE A ROW'S EDIT LANDS, FROM CORE'S OWN VIEW (no id is invented here):
 * - an aim's target or a limit's bound is its own figure card, which core links to the aim with a line titled `target` or `bound` (core
 *   `src/view/model.ts` measure links; every golden with a target carries one). The aim's row offers that figure's editor, in its words;
 * - a link's strength is a figure too (`links[].effect.figure`, core view.ts): editable where that figure is a card core offers an edit on;
 * - a card's links are the View's lines that start or end at it, each with its place in `links` (its View path).
 * Each answer is null where core offers no edit, so nothing is drawn that core would refuse.
 */
import type { ViewCard, ViewLink, ViewModel } from '../client'
import { barCardOf, QUESTION } from '../layout'

const targetLinksByModel = new WeakMap<ViewModel, Map<string, string>>()
const editableCardsByModel = new WeakMap<ViewModel, Map<string, ViewCard>>()

const editable = (model: ViewModel, id: string | null | undefined): ViewCard | null => {
  if (id == null) return null
  let cards = editableCardsByModel.get(model)
  if (cards === undefined) {
    cards = new Map(model.cards.filter((card) => card.figure?.edit != null).map((card) => [card.id, card]))
    editableCardsByModel.set(model, cards)
  }
  return cards.get(id) ?? null
}

export function targetCardOf(model: ViewModel, card: ViewCard): ViewCard | null {
  if (card.family !== 'goal' && card.family !== 'limit') return null
  let links = targetLinksByModel.get(model)
  if (links === undefined) {
    links = new Map()
    for (const link of model.links) {
      if ((link.title === 'target' || link.title === 'bound') && !links.has(link.to)) links.set(link.to, link.from)
    }
    targetLinksByModel.set(model, links)
  }
  return editable(model, links.get(card.id))
}

export function aimEditOf(model: ViewModel | null, card: ViewCard) {
  if (model === null) return { bar: null, editTarget: null }
  const bar = barCardOf(model, card.id)
  // A folded bar is the figure represented on the aim, including when Core makes it read-only.
  const editTarget = bar === null ? targetCardOf(model, card) : bar.figure?.edit != null ? bar : null
  return { bar, editTarget }
}

export const strengthCardOf = (model: ViewModel, link: ViewLink): ViewCard | null => editable(model, link.effect?.figure)

export const linksOf = (model: ViewModel, id: string): { l: ViewLink; i: number }[] =>
  model.links.map((l, i) => ({ l, i })).filter(({ l }) => l.from === id || l.to === id)

/**
 * A link's row in this tab, by what it joins, never by where it sits in `links`: a line removed above it (here, or by a teammate) never
 * moves an open detail, editor or receipt onto the next line (UI audit of e8ebab94). Core sends no link id (asked of the DL); no View in
 * 17 goldens and wires has two lines between the same two cards, and a second one would still get its own row (`#1`).
 */
export function linkRowOf(model: ViewModel, i: number): string {
  const l = model.links[i]!
  const before = model.links.slice(0, i).filter((k) => k.from === l.from && k.to === l.to).length
  return before === 0 ? `link:${l.from}>${l.to}` : `link:${l.from}>${l.to}#${before}`
}

/**
 * The View path of a link end's words, as `linkEndHeading` draws them (UI audit of 3f7817bd: every model word carries its path): the
 * question's text, or the heading of the card at that end (the card itself, or the card whose badge holds that record). None where the
 * end draws no words.
 */
export function linkEndPath(model: ViewModel, id: string): string | undefined {
  if (id === QUESTION) return 'model.question.text'
  const card = model.cards.find((c) => c.id === id) ?? model.cards.find((c) => c.badge?.records.includes(id) === true)
  return card === undefined ? undefined : `${card.id}.heading`
}
