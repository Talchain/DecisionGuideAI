import type { View, ViewModel } from '../client'
import { sharedLinksClause } from '../layout'
import { optionCards } from '../model/selectors'
import type { IconId } from '../look/icons'
import { cardOf, findOutOf } from '../port/pick'
import type { Question } from '../reasoning/answer'
import { examineOf, type Examine } from '../reasoning/examine'
import { CHECK_WORDS } from './words'

export { CHECK_WORDS } from './words'

type Words = { text: string; at: string }
type Edit = { prompt: string; ask: string }
type Action =
  | { kind: 'edit'; id: string; edit: Edit; label: string; lead?: Words }
  | { kind: 'method'; id: string; words: Words }
  | { kind: 'answer'; question: Question }
  | { kind: 'fill'; text: string }
  | { kind: 'show'; id: string }
  | { kind: 'none' }

type NeedKind = 'blocks' | 'waits' | 'size' | 'worth'
export type CheckItem = {
  key: string
  kind: NeedKind | 'find' | Examine['kind']
  icon: IconId
  short: string
  after?: string
  at: string
  long: Words[]
  options?: { id: string; short: string; at: string; long: Words[] }[]
  value?: Words
  mark?: { glyph: string; title: string; at: string }
  cards: string[]
  action: Action
}

export type CheckBlock = { key: string; heading?: Words; line?: Words; items: CheckItem[] }
export type CheckGroup = {
  kind: 'needs' | 'find' | 'examine'
  heading: string
  at?: string
  blocks: CheckBlock[]
}

const ICON_OF: Record<NeedKind, IconId> = {
  blocks: 'state-no-chance', waits: 'state-waits', size: 'state-not-sized', worth: 'worth-checking',
}
const MARK: Record<Examine['kind'], IconId> = {
  challenge: 'challenged', method: 'olumi-mark', question: 'olumi-mark', widen: 'olumi-mark',
}
const NONE = { kind: 'none' } as const
const wordsAt = (text: string | null | undefined, at: string): Words[] => text ? [{ text, at }] : []

export function checkNeedsOf(model: ViewModel): CheckItem[] {
  const items: CheckItem[] = []
  const seen = new Set<string>()
  const push = (key: string, kind: NeedKind, short: string, at: string, id: string | null, edit: Edit | null, long: Words[] = [], options?: CheckItem['options'], after = '') => {
    if (short === '') return
    if (id !== null && (kind === 'waits' || kind === 'size')) {
      if (seen.has(id)) return
      seen.add(id)
    }
    const card = cardOf(model, id)
    // A waits figure has no card: its edit goes to its own record id (Core schema.ts:80).
    const editId = card?.id ?? id
    const action: Action = edit !== null && editId !== null
      ? { kind: 'edit', id: editId, edit, label: card?.heading ?? long[0]?.text ?? short }
      : NONE
    items.push({ key, kind, icon: ICON_OF[kind], short, at, long, cards: id === null ? [] : [id], action, ...(options === undefined ? {} : { options }), ...(after === '' ? {} : { after }) })
  }

  const run = model.run
  const blockers = run?.shared_blockers ?? []
  blockers.forEach((b, i) => {
    seen.add(b.aim_id)
    push(`blocks:${i}`, 'blocks', b.text, `run.shared_blockers.${i}.text`, b.aim_id, cardOf(model, b.aim_id)?.figure?.edit ?? null,
      [], undefined, sharedLinksClause(model, b))
  })
  const options = optionCards(model)
  const missingOptions = new Map<string, NonNullable<CheckItem['options']>>()
  for (const card of options) card.rows.forEach((row, i) => {
    // Core's comparison baseline (aim_role 'reference') is not a need, so its refs hide nothing.
    if (row.kind !== 'none' || row.aim_role === 'reference') return
    if (blockers.some((b) => b.aim_id === row.aim_id && (b.options ?? []).includes(card.id))) return
    const id = row.blocked_by?.[0]?.ref ?? row.aim_id ?? null
    const at = `${card.id}.rows.${i}`
    const key = `none|${id}|${row.aim_id ?? ''}`
    if (row.text !== '') {
      const entry = { id: card.id, short: row.text, at: `${at}.text`, long: wordsAt(row.title, `${at}.title`) }
      const blocker = cardOf(model, id)
      const existing = blocker === null ? undefined : missingOptions.get(key)
      if (existing !== undefined) existing.push(entry)
      else {
        const entries = [entry]
        // Card-less rows have no tile detail for multiple options.
        if (blocker !== null) missingOptions.set(key, entries)
        push(`none:${card.id}.${i}`, 'blocks', entry.short, entry.at, id, blocker?.figure?.edit ?? null, entry.long, entries)
      }
    }
    // Only the explicit blocker a displayed row stands for is covered (not its aim fallback, which can keep its own wait); a hidden row's refs
    // and a displayed row's further refs (an editable wait) stay listed.
    const shown = row.blocked_by?.[0]?.ref
    if (shown != null && row.text !== '') seen.add(shown)
  })
  for (const card of options) card.rows.forEach((row, i) => {
    if (row.kind !== 'chance' || Number.isFinite(row.chance)) return
    const at = `${card.id}.rows.${i}`
    const entry = { id: card.id, short: row.value, at: `${at}.value`, long: wordsAt(row.title, `${at}.title`) }
    push(`held:${card.id}.${i}`, 'blocks', entry.short, entry.at, card.id, null, entry.long, [entry])
  })

  const waits = run?.waits_on?.items ?? []
  waits.forEach((row, i) => {
    const at = `run.waits_on.items.${i}`
    push(`waits:${row.id}`, 'waits', row.text, `${at}.text`, row.id, row.edit ?? null, wordsAt(row.title, `${at}.title`))
  })
  for (const card of model.cards) {
    const f = card.figure
    if (f?.edit != null && f.text === '' && card.status === null && card.kind !== 'result' && card.values == null) {
      push(`size:${card.id}`, 'size', card.heading, `${card.id}.heading`, card.id, f.edit, wordsAt(f.title, `${card.id}.figure.title`))
    }
  }
  for (const card of model.cards) (card.worth_checking ?? []).forEach((row, j) => {
    const at = `${card.id}.worth_checking.${j}`
    push(`worth:${card.id}.${j}`, 'worth', row.title, `${at}.title`, card.id, null, wordsAt(row.text, `${at}.text`))
  })
  return items
}

function examineItem(e: Examine): CheckItem {
  const item = { key: e.key, kind: e.kind, icon: MARK[e.kind], cards: [], long: [], action: NONE }
  switch (e.kind) {
    case 'challenge': {
      const { card } = e
      const long = card.detail ? wordsAt(card.detail, `${card.id}.detail`) : wordsAt(card.reason, `${card.id}.reason`)
      return { ...item, short: card.heading, at: `${card.id}.heading`, cards: [card.id], long }
    }
    case 'method': {
      const { s, method } = e
      const at = `sharpen.${e.i}`
      return {
        ...item, short: s.lead || s.emphasis, at: s.lead ? `${at}.lead` : `${at}.emphasis`,
        long: [...wordsAt(s.emphasis, `${at}.emphasis`), ...wordsAt(s.rationale, `${at}.rationale`)],
        action: method === null ? NONE : {
          kind: 'method', id: method.m.id, words: { text: method.m.text, at: `session.methods.${method.at}.text` },
        },
      }
    }
    case 'question':
      return { ...item, short: e.q, at: e.typed === null ? `coaching_questions.${e.i}` : `questions.${e.i}.text`,
        action: e.typed === null ? { kind: 'fill', text: e.q } : { kind: 'answer', question: e.typed } }
    case 'widen':
      return { ...item, short: e.w.label, at: `model_words.${e.w.k}`, action: { kind: 'fill', text: e.w.draft } }
  }
}

export function checkExamineOf(model: ViewModel, view: View | null): Examine[] {
  const dissent = new Set((view?.collab.dissent ?? []).map((d) => d.id))
  return examineOf(model, view?.session?.methods ?? null, view?.model_words ?? null, dissent)
}

export function checkItemsOf(model: ViewModel, view: View | null): CheckGroup[] {
  const run = model.run ?? null
  const find: CheckBlock[] = findOutOf(run).aims.map(({ aim, a }) => {
    const card = cardOf(model, aim.aim)
    const at = `run.find_out.${a}`
    return {
      key: at,
      heading: card === null ? undefined : { text: card.heading, at: `${card.id}.heading` },
      line: aim.line === '' ? undefined : { text: aim.line, at: `${at}.line` },
      items: aim.figures.map((figure, j) => {
        const path = `${at}.figures.${j}`
        return {
          key: `f:${a}:${figure.id}`, kind: 'find', icon: 'worth-checking',
          short: figure.label, at: `${path}.label`, cards: [figure.id],
          long: wordsAt(figure.line, `${path}.line`),
          value: wordsAt(figure.estimate_text, `${path}.estimate_text`)[0],
          mark: figure.mark == null ? undefined : { ...figure.mark, at: `${path}.mark.glyph` },
          action: figure.give == null ? NONE : {
            kind: 'edit', id: figure.id, edit: figure.give.edit, label: figure.label,
            lead: { text: figure.give.text, at: `${path}.give.text` },
          },
        }
      }),
    }
  })
  const figures = new Set(find.flatMap((block) => block.items.flatMap((item) => item.cards)))
  const needs = checkNeedsOf(model).filter((item) => item.kind !== 'size' || !figures.has(item.cards[0]!))
  const examine = checkExamineOf(model, view).map(examineItem)
  return [
    { kind: 'needs', heading: CHECK_WORDS.needs, blocks: [{ key: 'needs', items: needs }] },
    { kind: 'find', heading: run?.find_out_heading || CHECK_WORDS.find, at: run?.find_out_heading ? 'run.find_out_heading' : undefined, blocks: find },
    { kind: 'examine', heading: CHECK_WORDS.examine, blocks: [{ key: 'examine', items: examine }] },
  ]
}
