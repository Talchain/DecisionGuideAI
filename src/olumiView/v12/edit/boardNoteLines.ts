import type { ViewCard, ViewLink, ViewModel } from '../../client'
import { QUESTION } from '../../layout'
import type { IconId } from '../../look/icons'
import type { AuthorFact } from '../cards/authorFacts'
import { ADOPTED_LEAD } from '../cards/words'
import { linkKey } from '../fields/fields'

type NoteText = { text: string; at: string }
export type BoardNoteLine = NoteText & { heading?: NoteText; marks?: readonly IconId[]; markAt?: string }

const signs = { increases: 'link-raises', decreases: 'link-lowers', none: 'link-none', unknown: 'link-unknown' } as const
const directions = { raises: 'link-raises', lowers: 'link-lowers', depends: 'link-depends', disputed: 'link-disputed', unknown: 'link-unknown' } as const
const authors = { theirs: ['person-mark'], olumi: ['olumi-mark'], mixed: ['person-mark', 'olumi-mark'] } as const

const present = (text: string | undefined | null): text is string => text != null && text !== ''

export function cardAttributionText(facts: readonly AuthorFact[]): string {
  return facts.map(({ about, words, adoptedBy }) => {
    const line = `${about} · ${words}`
    return adoptedBy === undefined ? line : `${line} · ${ADOPTED_LEAD} ${adoptedBy}`
  }).join('\n')
}

function cardLine(card: ViewCard, text: string | undefined, path: string, marks?: readonly IconId[]): BoardNoteLine[] {
  return present(text) ? [{ text, at: `${card.id}.${path}`, marks }] : []
}

export function restsOnNoteLines(card: ViewCard): BoardNoteLine[] {
  return (card.rests_on ?? []).flatMap((r, i) => cardLine(card, r.label, `rests_on.${i}.label`, authors[r.whose]))
}

export function disputeNoteLines(card: ViewCard): BoardNoteLine[] {
  return (card.disputed ?? []).flatMap((d, i) => cardLine(card, d.line, `disputed.${i}.line`))
}

export function worthCheckingNoteLines(card: ViewCard): BoardNoteLine[] {
  return (card.worth_checking ?? []).flatMap((w, i) => cardLine(card, w.text, `worth_checking.${i}.text`))
}

export function workedNoteLines(card: ViewCard): BoardNoteLine[] {
  return (card.worked?.steps ?? []).flatMap((step, i) => [
    ...cardLine(card, step.label, `worked.steps.${i}.label`),
    ...cardLine(card, step.coefficient?.label, `worked.steps.${i}.coefficient.label`),
  ])
}

export function cardNoteLines(card: ViewCard, effects: readonly BoardNoteLine[], questions: readonly BoardNoteLine[]): readonly BoardNoteLine[] {
  return [
    ...effects,
    ...restsOnNoteLines(card),
    ...disputeNoteLines(card),
    ...worthCheckingNoteLines(card),
    ...questions,
    ...workedNoteLines(card),
  ]
}

export function effectNoteLine(link: ViewLink, target: NoteText | undefined, at: string): BoardNoteLine | null {
  if (target === undefined || !present(target.text)) return null
  if (present(link.causal?.text)) return { text: link.causal.text, at: `${at}.causal.text`, heading: target }
  const mark = link.causal?.sign == null ? undefined : signs[link.causal.sign]
  return mark === undefined ? null : { ...target, marks: [mark], markAt: `${at}.causal.sign` }
}

function routeEffectNoteLine(link: ViewLink, target: NoteText | undefined, at: string): BoardNoteLine | null {
  if (target === undefined || !present(target.text)) return null
  const mark = link.direction === 'raises' || link.direction === 'lowers' ? directions[link.direction] : 'model-link-to'
  const glyph = { marks: [mark], markAt: `${at}.direction` } as const
  if (link.causal?.text?.trim()) return { ...glyph, text: link.causal.text, at: `${at}.causal.text`, heading: target }
  if (present(link.effect?.title)) return { ...glyph, text: link.effect.title, at: `${at}.effect.title`, heading: target }
  return { ...target, ...glyph }
}

export function linkNoteLines(link: ViewLink, headings: ReadonlyMap<string, string>, at: string, key: ViewModel['key'] = []): readonly BoardNoteLine[] {
  const ends = [headings.get(link.from), headings.get(link.to)].filter(present).join(' → ')
  const mark = link.causal?.sign == null ? undefined : signs[link.causal.sign]
  const direction = mark ?? (link.direction == null ? undefined : directions[link.direction])
  const wording = present(link.causal?.text) ? link.causal.text : link.title
  const keyItem = link.causal == null ? linkKey(link, key).item : null
  return [
    ...(!ends && direction === undefined ? [] : [{ text: ends, at, marks: direction === undefined ? undefined : [direction] }]),
    ...(present(wording) ? [{ text: wording, at: `${at}.${present(link.causal?.text) ? 'causal.text' : 'title'}` }] : []),
    ...(present(keyItem?.text) && keyItem.text !== wording ? [{ text: keyItem.text, at: `key.${key.indexOf(keyItem)}.text` }] : []),
    ...(present(link.size?.text) ? [{ text: link.size.text, at: `${at}.size.text` }] : []),
    ...(present(link.effect?.title) && link.effect.title !== wording && link.effect.title !== link.size?.text ? [{ text: link.effect.title, at: `${at}.effect.title` }] : []),
    ...(present(link.causal?.author?.text) ? [{ text: link.causal.author.text, at: `${at}.causal.author.text` }] : []),
  ]
}

export function indexBoardNotes(model: ViewModel) {
  const targets = new Map(model.cards.map((card) => [card.id, { text: card.heading, at: `${card.id}.heading` }]))
  targets.set(QUESTION, { text: model.question.text, at: 'question.text' })
  for (const card of model.cards) {
    for (const id of card.badge?.records ?? []) if (!targets.has(id)) targets.set(id, targets.get(card.id)!)
  }
  const headings = new Map(Array.from(targets, ([id, target]) => [id, target.text]))
  const options = new Set(model.cards.filter((card) => card.family === 'option').map((card) => card.id))
  const effects = new Map<string, BoardNoteLine[]>()
  const routeEffects = new Map<string, BoardNoteLine[]>()
  const questions = new Map<string, BoardNoteLine[]>()
  const add = (index: Map<string, BoardNoteLine[]>, id: string, line: BoardNoteLine) => {
    const rows = index.get(id)
    if (rows === undefined) index.set(id, [line])
    else rows.push(line)
  }
  model.links.forEach((link, i) => {
    const at = `links.${i}`
    const target = targets.get(link.to)
    const effect = effectNoteLine(link, target, at)
    if (effect !== null) add(effects, link.from, effect)
    if (!options.has(link.from) || link.role === 'reason') return
    const connection = link.role === 'effect' ? routeEffectNoteLine(link, target, at) : effect
    if (connection !== null) add(routeEffects, link.from, connection)
  })
  model.questions?.forEach(({ about, text }, i) => {
    if (about !== null && present(text)) add(questions, about, { text, at: `questions.${i}.text` })
  })
  const cards = new Map(model.cards.map((card) => [card.id, cardNoteLines(card, effects.get(card.id) ?? [], questions.get(card.id) ?? [])]))
  return { cards, headings, effects, routeEffects, questions }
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
