/**
 * WHAT A CARD IS CONNECTED TO, FOR ITS ONE BOX (surfaces step A, 18 Nov): the cards the DRAWN links join it to, by name, each with the shape the board
 * draws it in (`drawKindOf`, from the View; never the canvas node's type, which on the lane is not a kind: the old pop-up listed options under
 * "Driven by" for that reason). An option "Changes" what its links lead to; any other card "Affects" what its links lead to and is "Driven by" the
 * non-option cards whose links lead into it. The drawn-name list excludes reason links. Core's outgoing note rows can add a destination to
 * the same group. Names are Core's headings; the group headings and "+N" are the board's fixed notation words.
 */
import type { ViewCard, ViewModel } from '../../client'
import { drawKindOf, QUESTION } from '../../layout'
import { isDashedCardKind } from '../cards/kind'
import type { BoardNoteLine } from '../edit/boardNoteLines'

export const CONNECTION_WORDS = { changes: 'Changes', affects: 'Affects', drivenBy: 'Driven by' } as const
/** Names drawn per group before adding any destinations with a causal note. */
export const CONNECTIONS_SHOWN = 3

export type Connected = { readonly id: string; readonly name: string; readonly kind: ReturnType<typeof drawKindOf> | null; readonly dashed: boolean; readonly effects?: readonly BoardNoteLine[] }
export type ConnectionGroup = { readonly heading: string; readonly items: readonly Connected[]; readonly remaining: readonly Connected[] }
type Drawn = { readonly source: string; readonly target: string; readonly data?: unknown }
/** A drawn link that says one card bears on another. A reason link (a card that explains a link, evidence for a card) is not that, and neither end of one is listed. */
const bears = (e: Drawn): boolean => (e.data as { link?: { kind?: unknown } } | undefined)?.link?.kind !== 'reason'

export function connectionsOf(model: ViewModel, card: ViewCard, edges: readonly Drawn[], effects: readonly BoardNoteLine[] = []): ConnectionGroup[] {
  const byId = new Map(model.cards.map((c) => [c.id, c]))
  const connection = (c: ViewCard): Connected => ({ id: c.id, name: c.heading, kind: drawKindOf(c, model), dashed: isDashedCardKind(c) })
  const named = (ids: readonly string[], keep: (c: ViewCard) => boolean = () => true): Connected[] => {
    const out: Connected[] = []
    for (const id of new Set(ids)) {
      const c = byId.get(id)
      if (c === undefined || c.id === card.id || c.heading === '' || !keep(c)) continue
      out.push(connection(c))
    }
    return out
  }
  const group = (heading: string, all: Connected[]): ConnectionGroup | null => (all.length === 0 ? null : { heading, items: all.slice(0, CONNECTIONS_SHOWN), remaining: all.slice(CONNECTIONS_SHOWN) })
  const drawn = edges.filter(bears)
  const to = named(drawn.filter((e) => e.source === card.id).map((e) => e.target), (c) => drawKindOf(c, model) !== 'option')
  const byTarget = new Map<string, { target: Pick<BoardNoteLine, 'at' | 'text'>; lines: BoardNoteLine[] }>()
  for (const effect of effects) {
    const target = effect.heading ?? effect
    const entry = byTarget.get(target.at)
    if (entry === undefined) byTarget.set(target.at, { target, lines: [effect] })
    else entry.lines.push(effect)
  }
  // Add the note rows to the same outgoing names, including ones outside the drawn list or its cap.
  const outgoing: Connected[] = []
  const remaining: Connected[] = []
  to.forEach((item, i) => {
    const at = `${item.id}.heading`
    const note = byTarget.get(at)
    if (note !== undefined) outgoing.push({ ...item, effects: note.lines })
    else if (i < CONNECTIONS_SHOWN) outgoing.push(item)
    else remaining.push(item)
    byTarget.delete(at)
  })
  if (byTarget.size > 0) {
    const cardsByHeading = new Map(model.cards.map((c) => [`${c.id}.heading`, c]))
    for (const { target, lines } of byTarget.values()) {
      const c = cardsByHeading.get(target.at)
      const item = c === undefined ? { id: QUESTION, name: target.text, kind: null, dashed: false } : connection(c)
      outgoing.push({ ...item, effects: lines })
    }
  }
  const option = drawKindOf(card, model) === 'option'
  const out = outgoing.length === 0 ? null : { heading: option ? CONNECTION_WORDS.changes : CONNECTION_WORDS.affects, items: outgoing, remaining }
  if (option) return out === null ? [] : [out]
  const from = named(drawn.filter((e) => e.target === card.id).map((e) => e.source), (c) => drawKindOf(c, model) !== 'option')
  return [out, group(CONNECTION_WORDS.drivenBy, from)].filter((g): g is ConnectionGroup => g !== null)
}
