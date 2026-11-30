import type { ViewCard, ViewLink, ViewModel } from '../../client'
import { QUESTION } from '../../layout'
import type { IconId } from '../../look/icons'

export type BoardNoteLine = { text: string; at: string; marks?: readonly IconId[] }

const signs = { increases: 'link-raises', decreases: 'link-lowers', none: 'link-none', unknown: 'link-unknown' } as const
const directions = { raises: 'link-raises', lowers: 'link-lowers', depends: 'link-depends', disputed: 'link-disputed', unknown: 'link-unknown' } as const
const authors = { theirs: ['person-mark'], olumi: ['olumi-mark'], mixed: ['person-mark', 'olumi-mark'] } as const

const present = (text: string | undefined | null): text is string => text != null && text !== ''

export function cardNoteLines(card: ViewCard, effects: readonly BoardNoteLine[], questions: readonly BoardNoteLine[]): readonly BoardNoteLine[] {
  const line = (text: string | undefined, path: string, marks?: readonly IconId[]): BoardNoteLine[] =>
    present(text) ? [{ text, at: `${card.id}.${path}`, marks }] : []
  return [
    ...effects,
    ...(card.rests_on ?? []).flatMap((r, i) => line(r.label, `rests_on.${i}.label`, authors[r.whose])),
    ...(card.disputed ?? []).flatMap((d, i) => line(d.line, `disputed.${i}.line`)),
    ...(card.worth_checking ?? []).flatMap((w, i) => line(w.text, `worth_checking.${i}.text`)),
    ...questions,
    ...(card.worked?.steps ?? []).flatMap((step, i) => [
      ...line(step.label, `worked.steps.${i}.label`),
      ...line(step.coefficient?.label, `worked.steps.${i}.coefficient.label`),
    ]),
  ]
}

export function effectNoteLine(link: ViewLink, target: string | undefined, at: string): BoardNoteLine | null {
  if (!present(target)) return null
  if (present(link.causal?.text)) return { text: `${target} · ${link.causal.text}`, at: `${at}.causal.text` }
  const mark = link.causal?.sign == null ? undefined : signs[link.causal.sign]
  return mark === undefined ? null : { text: target, at: `${at}.causal.sign`, marks: [mark] }
}

export function linkNoteLines(link: ViewLink, headings: ReadonlyMap<string, string>, at: string): readonly BoardNoteLine[] {
  const ends = [headings.get(link.from), headings.get(link.to)].filter(present).join(' → ')
  const mark = link.causal?.sign == null ? undefined : signs[link.causal.sign]
  const direction = mark ?? (link.direction == null ? undefined : directions[link.direction])
  const wording = present(link.causal?.text) ? link.causal.text : link.title
  return [
    ...(!ends && direction === undefined ? [] : [{ text: ends, at, marks: direction === undefined ? undefined : [direction] }]),
    ...(present(wording) ? [{ text: wording, at: `${at}.${present(link.causal?.text) ? 'causal.text' : 'title'}` }] : []),
    ...(present(link.size?.text) ? [{ text: link.size.text, at: `${at}.size.text` }] : []),
    ...(present(link.causal?.author?.text) ? [{ text: link.causal.author.text, at: `${at}.causal.author.text` }] : []),
  ]
}

export function indexBoardNotes(model: ViewModel) {
  const headings = new Map(model.cards.map((card) => [card.id, card.heading]))
  headings.set(QUESTION, model.question.text)
  for (const card of model.cards) {
    for (const id of card.badge?.records ?? []) if (!headings.has(id)) headings.set(id, card.heading)
  }
  const effects = new Map<string, BoardNoteLine[]>()
  const questions = new Map<string, BoardNoteLine[]>()
  const add = (index: Map<string, BoardNoteLine[]>, id: string, line: BoardNoteLine) => {
    const rows = index.get(id)
    if (rows === undefined) index.set(id, [line])
    else rows.push(line)
  }
  model.links.forEach((link, i) => {
    const at = `links.${i}`
    const effect = effectNoteLine(link, headings.get(link.to), at)
    if (effect !== null) add(effects, link.from, effect)
  })
  model.questions?.forEach(({ about, text }, i) => {
    if (about !== null && present(text)) add(questions, about, { text, at: `questions.${i}.text` })
  })
  const cards = new Map(model.cards.map((card) => [card.id, cardNoteLines(card, effects.get(card.id) ?? [], questions.get(card.id) ?? [])]))
  return { cards, headings }
}

const notes = new WeakMap<ViewModel, ReturnType<typeof indexBoardNotes>>()
export function boardNotesOf(model: ViewModel) {
  let indexed = notes.get(model)
  if (indexed === undefined) {
    indexed = indexBoardNotes(model)
    notes.set(model, indexed)
  }
  return indexed
}
