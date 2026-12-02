import type { View, ViewCard, ViewLink, ViewModel } from '../../client'
import { QUESTION } from '../../layout'

export type ReviewChange = Pick<NonNullable<View['proposal']>['changes'][number], 'id' | 'top' | 'text' | 'detail' | 'family' | 'olumi'>
  & { together?: { why: string } | null }

export const changeKey = (change: ReviewChange) => `${change.top ? 'top' : 'rec'}:${change.id}`
const CHANGE_KINDS = ['aim', 'options', 'risks', 'factors', 'links', 'other'] as const
type ChangeKind = typeof CHANGE_KINDS[number]

const kindOf = (family: string): ChangeKind => {
  switch (family) {
    case 'aim': case 'goal': case 'limit': return 'aim'
    case 'option': return 'options'
    case 'risk': return 'risks'
    case 'factor': case 'quantity': case 'assumption': return 'factors'
    case 'link': case 'relation': return 'links'
    default: return 'other'
  }
}

type ModelIndex = { cards: Map<string, ViewCard>; links: Map<string, ViewLink | null>; question?: string }
const emptyIndex: ModelIndex = { cards: new Map(), links: new Map() }
const modelIndexes = new WeakMap<ViewModel, ModelIndex>()

function indexOf(model: ViewModel | null | undefined): ModelIndex {
  if (model == null) return emptyIndex
  const cached = modelIndexes.get(model)
  if (cached !== undefined) return cached
  const cards = new Map(model.cards.map((card) => [card.id, card]))
  const links = new Map<string, ViewLink | null>()
  for (const link of model.links) {
    for (const id of new Set(link.records)) {
      const prior = links.get(id)
      // A calculation can appear on several links. Only name a single pair of ends when the record identifies it.
      if (prior === undefined) links.set(id, link)
      else if (prior !== null && (prior.from !== link.from || prior.to !== link.to)) links.set(id, null)
    }
  }
  const index = { cards, links, question: model.question.text }
  modelIndexes.set(model, index)
  return index
}

export function changeRowOf(model: ViewModel | null | undefined, change: Pick<ReviewChange, 'id' | 'top' | 'family' | 'text'>) {
  const index = indexOf(model)
  const card = change.top ? undefined : index.cards.get(change.id)
  const link = !change.top && kindOf(card?.family ?? change.family) === 'links' ? index.links.get(change.id) : undefined
  const endOf = (id: string) => {
    const heading = id === QUESTION ? index.question : index.cards.get(id)?.heading
    return heading ? { heading, at: id === QUESTION ? 'question.text' : `${id}.heading` } : null
  }
  const from = link == null ? null : endOf(link.from), to = link == null ? null : endOf(link.to)
  const detail = card?.detail || link?.causal?.text || link?.title
  const amount = card?.figure?.text || link?.effect?.text
  return {
    name: from && to ? `${from.heading} to ${to.heading}` : card?.heading || change.text,
    ends: from && to ? { from, to } : null,
    headingAt: card?.heading ? `${card.id}.heading` : null,
    kind: kindOf(card?.family ?? change.family),
    card,
    recordDetail: amount && !detail?.includes(amount) ? [detail, amount].filter(Boolean).join('\n') : detail,
    linkAuthor: link?.causal?.author,
  }
}

export function groupChangeRows(model: ViewModel | null | undefined, changes: readonly ReviewChange[], lines?: readonly number[]) {
  const groups = new Map<ChangeKind, Array<{ change: ReviewChange; index: number; row: ReturnType<typeof changeRowOf> }>>()
  for (const index of lines ?? changes.keys()) {
    const change = changes[index]
    if (change === undefined) continue
    const row = changeRowOf(model, change)
    const group = groups.get(row.kind) ?? []
    group.push({ change, index, row })
    groups.set(row.kind, group)
  }
  return CHANGE_KINDS.flatMap((kind) => {
    const rows = groups.get(kind)
    return rows === undefined ? [] : [{ kind, rows }]
  })
}

export function reviewBrief(view: View | null, changes: readonly ReviewChange[], fromBrief: boolean) {
  if (!view?.brief || (!fromBrief && !changes.some((change) => change.detail === view.brief))) return null
  return { text: view.brief, by: view.members.find((member) => member.id === view.brief_by)?.name }
}

const changeIndexes = new WeakMap<readonly ReviewChange[], ReadonlyMap<string, number>>()

export function badgeChangeLines(changes: readonly ReviewChange[], records: readonly string[]): number[] {
  let index = changeIndexes.get(changes)
  if (index === undefined) {
    index = new Map(changes.flatMap((change, i) => change.top ? [] : [[change.id, i] as const]))
    changeIndexes.set(changes, index)
  }
  return [...new Set(records)].flatMap((id) => {
    const line = index.get(id)
    return line === undefined ? [] : [line]
  }).sort((a, b) => a - b)
}
