/**
 * DL-529 (14 Nov): Olumi's look on the board, slices (1) and (2), on the real View projection. Fixtures are the served Views of the two
 * gate boards (core f6447f70, read on my :4051 from .backup copies, zero writes): run 2's approved board (s_e399f8a9d922, version 2) and
 * run 1's fresh pending first model (s_a30668165d74). Bound by card id; every expected word is core's own field.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import path from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import type { View, ViewCard } from '../client'
import { useViewStore } from '../store'
import { tipOf } from './tipHelpers'
import { useMe } from '../../olumiCore/me'
import { CoreCard, farChanceOf, leadLineOf, withheldWords } from '../previous/CoreCard'
import { sharedQualifier } from '../v12/detailed/said'
import { ROW_WORDS_MAX } from '../v12/detailed/marks'
import { isWorkedOut, joinOf, workedStepsOf } from '../look/WorkedSteps'

const load = (f: string) => JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures', f), 'utf8')) as View
const RUN2 = load('live-v51-run2-approved.view.json'), RUN1 = load('live-v51-run1-pending.view.json')
const Node = CoreCard as unknown as (p: NodeProps) => JSX.Element
const draw = (view: View, card: ViewCard, width?: number): HTMLElement => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null } as never)
  useMe.setState({ me: { id: view.you_id, name: view.you }, status: 'ready' })
  return render(<ReactFlowProvider><Node {...({ id: card.id, type: 'viewCard', data: { card, label: card.heading, ...(width === undefined ? {} : { width }) }, selected: false, dragging: false, zIndex: 0, isConnectable: false,
    positionAbsoluteX: 0, positionAbsoluteY: 0, selectable: true, deletable: false, draggable: false } as unknown as NodeProps)} /></ReactFlowProvider>).container
}
afterEach(() => { cleanup(); useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none' } as never); useMe.setState({ me: null, status: 'none' }) })
const cardOf = (v: View, pick: (c: ViewCard) => boolean) => v.model!.cards.find(pick)!

it('keeps older CoreCard title type on the shared BaseNode path', () => {
  vi.stubEnv('VITE_OLUMI_CORE', '0')
  try {
    const card = cardOf(RUN2, (candidate) => candidate.family === 'quantity')
    const title = draw(RUN2, card).querySelector('[data-testid="node-title"]')!
    expect(title.className).toBe('group/edit text-[length:calc(14px*var(--canvas-label-scale,1))] tracking-[calc(-0.08px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.3] text-text-header break-words ') // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
  } finally {
    vi.unstubAllEnvs()
  }
})

it('keeps the aim bound pill radius at half its single-line height when it wraps', () => {
  const css = readFileSync('src/olumiView/look/olumiLook.css', 'utf8')
  const rule = css.match(/\.olumi-look \.ok-pill\.ok-bound\s*\{([^}]*)\}/)?.[1]
  expect(rule).toContain('border-radius: calc((var(--type-card-label-line) * var(--o-s, 1) + 2 * var(--ok-pill-padding-block) + 2 * var(--ok-pill-border-width)) / 2);') // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
})

describe('slice (1): the option card shows its headline as the View serves it', () => {
  // CHANGED BY DESIGN (Detailed redesign, Paul 17 Nov: "not overwhelming but truly valuable"; each fact said once, whose it is a mark): every option with a chance here carries the
  // same clause, so the question's rail says it once (v12/detailed/said.ts sharedQualifier) and the option draws none; a clause of its own is its line.
  it('L1 a chance: core\'s words up to core\'s own first clause are the one headline; the clause is the qualifier under it unless every option says it (then the rail says it once), never cut into the headline', () => {
    const o = cardOf(RUN1, (c) => c.family === 'option' && c.headline?.state === 'chance')
    const head = farChanceOf(o)!
    expect(head, 'precondition: core\'s chance line has its clause').not.toBe(o.headline!.text)
    const clause = o.headline!.text.slice(head.length + 2)
    expect(sharedQualifier(RUN1.model!), 'precondition: every option with a chance carries this clause').toBe(clause)
    const el = draw(RUN1, o)
    expect([el.querySelector(`[data-core-lead="${o.id}"] .ok-chance [data-core-lead-clamp]`)?.textContent, el.querySelector(`[data-view="${o.id}.headline.qualifier"]`)]).toEqual([head, null])
    // the track is core's number at true scale (rows[].chance), bound by the headline's aim
    const row = o.rows.find((r) => r.kind === 'chance' && r.aim_id === o.headline!.aim_id) as { chance: number }
    expect((el.querySelector(`[data-view="${o.id}.chance.track"] > span`) as HTMLElement).style.getPropertyValue('--chart-width')).toBe(`${row.chance * 100}%`)
    cleanup()
    // CONTRAST: a clause of this option's own (invented) is its qualifier line, whole; DL-543: never cut to shorten the card
    const ownClause = 'on an invented condition of this option alone'
    const own = { ...o, headline: { ...o.headline!, text: `${head}, ${ownClause}` } }
    const mine = draw({ ...RUN1, model: { ...RUN1.model!, cards: RUN1.model!.cards.map((c) => (c.id === o.id ? own : c)) } }, own)
    expect(mine.querySelector(`[data-view="${o.id}.headline.qualifier"]`)?.textContent).toBe(ownClause)
    expect(mine.querySelector(`[data-view="${o.id}.headline.qualifier"]`)!.className).not.toMatch(/line-clamp/)
  })

  it('L2 no chance yet (R6, 16 Nov; contract 3): the face is ONE quiet line, core\'s next step (headline.add); its why and the step are the hover; never the bare "No chance yet", no press, no "?", no empty track', async () => {
    const o = cardOf(RUN2, (c) => c.family === 'option' && c.headline?.state === 'none' && c.headline.add != null)
    const el = draw(RUN2, o)
    expect(o.headline!.why, 'precondition: core sent a reason').toBeTruthy()
    expect(o.headline!.text, 'precondition: the bare text is not the reason').not.toBe(o.headline!.why)
    const face = el.querySelector<HTMLElement>(`[data-core-lead="${o.id}"]`)!, line = face.querySelector<HTMLElement>('.ok-quiet')!
    expect([line.textContent, line.getAttribute('data-view'), await tipOf(line)]).toEqual([o.headline!.add, `${o.id}.headline.add`, `${o.headline!.why}\n${o.headline!.add}`])
    expect(face.querySelectorAll('.ok-quiet').length, 'one line').toBe(1)
    expect(face.querySelector('details, summary, .ok-pill, .ok-empty, .ok-q, [data-testid$="-empty-bar"]'), 'no press, no pill, no "?", no empty track').toBeNull()
    expect(face.textContent, 'the bare words are not drawn').not.toContain(o.headline!.text)
    for (const e of face.querySelectorAll('*')) expect(e.className.toString()).not.toMatch(/line-clamp|truncate/)
  })

  it('L2b withheldWords picks by field: why, else title, else text; they are the quiet line\'s hover with the next step, and the line is the step (else the bare text). CONTRAST: a chance and a fixed result have none', async () => {
    const o = cardOf(RUN2, (c) => c.family === 'option' && c.headline?.state === 'none' && c.headline.add != null)
    const other = cardOf(RUN2, (c) => c.family === 'option' && c.headline?.state === 'none' && c.id !== o.id && (c.headline.why ?? '') !== '')
    const h = o.headline!
    expect(h.title, 'precondition: core sent a title').not.toBe('')
    expect(h.title, 'precondition: title and text differ').not.toBe(h.text)
    expect(other.headline!.why, 'precondition: a second reason, different from the first').not.toBe(h.why)
    const variants: Array<[string, ViewCard, string, string]> = [
      ['why wins over title and text', { ...o, headline: { ...h, why: other.headline!.why } } as ViewCard, other.headline!.why!, 'why'],
      ['title where there is no why', { ...o, headline: { ...h, why: null } } as ViewCard, h.title, 'title'],
      ['an empty why is no why', { ...o, headline: { ...h, why: '' } } as ViewCard, h.title, 'title'],
      ['the bare text only where core sends neither', { ...o, headline: { ...h, why: null, title: '' } } as ViewCard, h.text, 'text'],
    ]
    for (const [name, card, words, field] of variants) {
      expect(withheldWords(card.headline!), name).toBe(words)
      expect(leadLineOf(card), `${name}: the zoomed-out lead line`).toBe(words)
      const line = draw(RUN2, card).querySelector<HTMLElement>(`[data-core-lead="${card.id}"] .ok-quiet`)!
      // The face is the next step whatever field the reason came from; the reason is the hover, and the bare text is never the reason's stand-in.
      expect([name, line.textContent, await tipOf(line)]).toEqual([name, h.add, field === 'text' ? h.add : `${words}\n${h.add}`])
      cleanup()
    }
    // With no next step the headline's own text is the line.
    const noStep = { ...o, headline: { ...h, add: null } } as ViewCard
    expect(draw(RUN2, noStep).querySelector(`[data-core-lead="${o.id}"] .ok-quiet`)?.textContent).toBe(h.text)
    cleanup()
    const chance = cardOf(RUN1, (c) => c.family === 'option' && c.headline?.state === 'chance')
    const fixed = cardOf(RUN2, (c) => c.family === 'option' && c.headline?.state === 'fixed')
    expect([withheldWords(chance.headline!), withheldWords(fixed.headline!)]).toEqual([null, null])
    expect([leadLineOf(chance), leadLineOf(fixed)]).toEqual([chance.headline!.text, fixed.headline!.text])
  })

  it('L3 a fixed result is said as fixed, in core\'s words, never as a chance', () => {
    const o = cardOf(RUN2, (c) => c.family === 'option' && c.headline?.state === 'fixed')
    const el = draw(RUN2, o)
    expect([el.querySelector(`[data-core-lead="${o.id}"]`)?.getAttribute('data-ok-face'), el.querySelector(`[data-core-lead="${o.id}"] .ok-fixed`)?.textContent]).toEqual(['fixed', o.headline!.text])
    expect(el.querySelector('.ok-chance'), 'CONTRAST: no chance headline').toBeNull()
  })

  // CHANGED BY DESIGN (Detailed redesign, Paul 17 Nov: "not overwhelming but truly valuable"; each fact said once, whose it is a mark): whose a figure is, is the author mark at the
  // card's foot with core's words as its name; the words are no longer drawn.
  it('L4 Olumi\'s estimate is underlined in Olumi\'s blue and carries Olumi\'s mark; the person\'s figure is solid with the person\'s mark, core\'s author words its name', () => {
    const est = cardOf(RUN2, (c) => c.family === 'quantity' && c.olumi != null && (c.figure?.text ?? '') !== '' && c.figure?.edit != null && c.author?.by === 'olumi')
    const theirs = cardOf(RUN2, (c) => c.family === 'quantity' && (c.figure?.text ?? '') !== '' && c.author?.by === 'person')
    const a = draw(RUN2, est)
    expect([a.querySelector(`[data-core-lead-clamp="${est.id}"]`)?.className.includes('ok-fig-olumi'), a.querySelector(`[data-core-author="${est.id}"] [data-card-author-mark]`)?.getAttribute('data-card-author-mark')]).toEqual([true, 'olumi']); cleanup()
    const b = draw(RUN2, theirs)
    const mark = b.querySelector<HTMLElement>(`[data-core-author="${theirs.id}"] [data-card-author-mark]`)!
    expect([b.querySelector(`[data-core-lead-clamp="${theirs.id}"]`)?.className.includes('ok-fig-olumi'), mark.getAttribute('data-card-author-mark'), mark.getAttribute('aria-label')?.includes(theirs.author!.text)]).toEqual([false, 'person', true])
    expect(b.querySelector(`[data-core-author="${theirs.id}"]`)?.textContent, 'the words are the mark\'s name, not drawn').toBe('')
  })

  it('L5 the aim foot groups the bound and aim attributions, with the bound path retained', () => {
    const g = cardOf(RUN2, (c) => c.bound?.olumi != null)
    const el = draw(RUN2, g)
    expect(el.querySelector(`[data-view="${g.id}.bound.olumi"]`)).not.toBeNull()
    expect(el.querySelector('[data-card-author-mark]')?.getAttribute('aria-label')).toContain(g.bound!.olumi!.title)
    expect(el.querySelector(`[data-core-author="${g.id}"] [data-card-author-mark]`)?.getAttribute('aria-label')?.includes(g.author!.text)).toBe(true)
    expect(el.querySelector(`[data-core-card="${g.id}"]`)?.textContent).not.toContain(g.bound!.olumi!.title)
  })
})

describe('slice (2): how a worked-out figure is worked out, step by step, from the View\'s structure', () => {
  const D = cardOf(RUN2, (c) => workedStepsOf(RUN2, c.id).length > 0)

  it('W1 the derived card lists one step per link into it that carries the relation: the base with its figure, each option\'s term with core\'s effect words', () => {
    const [w] = workedStepsOf(RUN2, D.id)
    const links = RUN2.model!.links.filter((l) => l.to === D.id && (l.records ?? []).includes(w!.relation.id))
    const el = draw(RUN2, D)
    const steps = [...el.querySelectorAll(`[data-view="${D.id}.worked.${w!.relation.id}"] li`)]
    expect(steps.map((s) => s.getAttribute('data-step-from'))).toEqual(links.map((l) => l.from))
    const base = links.find((l) => l.kind === 'plain')!, from = RUN2.model!.cards.find((c) => c.id === base.from)!
    expect(steps.find((s) => s.getAttribute('data-step') === 'base')!.querySelector('b')!.textContent).toBe(from.figure!.text)
    for (const l of links.filter((x) => x.kind === 'through')) expect(steps.find((s) => s.getAttribute('data-step-from') === l.from)!.querySelector('b')!.textContent).toBe((l as { effect: { text: string } }).effect.text)
  })

  it('W2 CONTRAST: a relation in words (no sized term) is not a calculation and shows no steps; a card with none draws none', () => {
    const inWords = RUN2.model!.cards.filter((c) => RUN2.model!.links.some((l) => l.to === c.id && (l.records ?? []).length > 0 && (l as { effect?: unknown }).effect == null) && workedStepsOf(RUN2, c.id).length === 0)
    expect(inWords.length, 'precondition: a card a relation in words points into').toBeGreaterThan(0)
    for (const c of inWords) expect(draw(RUN2, c).querySelector('.ok-steps'), c.id).toBeNull()
  })
})

describe('slice (3): an option\'s limits are drawn in the same structure as its aim', () => {
  const WS = load('live-loop11-workshop-r3-pending.view.json')
  const limitRows = (c: ViewCard) => c.rows.map((r, i) => ({ r: r as { kind: string; aim_id?: string | null; value?: string | null; text?: string | null }, i })).filter(({ r }) => r.aim_id != null && r.aim_id !== c.headline?.aim_id)

  // CHANGED BY DESIGN (Detailed redesign, Paul 17 Nov: "not overwhelming but truly valuable"; each fact said once, whose it is a mark): an option's result on a limit is on the limit's
  // own card, by the option's letter (v12/detailed/marks.tsx AimResults); the option card no longer names the limit.
  it('M1 a worked-out limit: core\'s row value on the limit\'s card, in the option\'s row, bound by the row; the option card draws no limit row', () => {
    const o = cardOf(WS, (c) => c.family === 'option' && limitRows(c).some(({ r }) => r.kind === 'limit'))
    const { r, i } = limitRows(o).find(({ r }) => r.kind === 'limit')!
    const aim = cardOf(WS, (c) => c.id === r.aim_id)
    const el = draw(WS, aim)
    expect(el.querySelector(`[data-aim-result="${o.id}"] [data-view="${o.id}.rows.${i}.value"]`)?.textContent).toBe(r.value)
    cleanup()
    const card = draw(WS, o)
    expect([card.querySelectorAll('[data-ok-limit]').length, card.querySelector(`[data-view="${o.id}.rows.${i}.value"]`)], 'CONTRAST: not on the option card').toEqual([0, null])
  })

  it('M2 (R6, 16 Nov) a limit not worked out: its name and ONE quiet line of core\'s own state words, its reason the hover; no "Why not", no "?", no track; never a value', async () => {
    // CHANGED BY DESIGN (Detailed redesign, Paul 17 Nov: "not overwhelming but truly valuable"; each fact said once, whose it is a mark): the row is on the limit's card, by the option's letter; a long reason is one press away (v12/detailed/marks.tsx RowWords).
    const o = cardOf(WS, (c) => c.family === 'option' && limitRows(c).some(({ r }) => r.kind === 'none'))
    const { r, i } = limitRows(o).find(({ r }) => r.kind === 'none')!
    const el = draw(WS, cardOf(WS, (c) => c.id === r.aim_id))
    const row = el.querySelector<HTMLElement>(`[data-view="${o.id}.rows.${i}"]`)!
    expect(await tipOf(row), 'core\'s reason, whole, on the row\'s hover').toContain(r.text!)
    expect(row.querySelector('details, summary, .ok-q, .ok-empty, [data-testid$="-empty-bar"]'), 'no press, no "?", no empty track').toBeNull()
    const state = (r as { state_text?: string | null }).state_text
    const words = state || r.text || null, said = row.querySelector<HTMLElement>(`[data-row-words="${o.id}.rows.${i}"]`)!
    expect(words!.length > ROW_WORDS_MAX ? said.querySelector('button')?.getAttribute('aria-label') : said.textContent, 'core\'s state words where it sends them, else core\'s own reason: never the name alone (Line reviewer F2)').toBe(words)
    expect(el.querySelector(`[data-view="${o.id}.rows.${i}.value"]`)).toBeNull()
  })
})

describe('a figure worked out from others is a quiet status line, never a headline figure', () => {
  it('L6 by the View\'s structure (a relation link into the card): the derived card\'s words as a status line; CONTRAST: the person\'s figure keeps the headline figure', () => {
    // The loop11 workshop's "Change in extra spend" (worked out, waiting): one value, so its words are the face's lead line.
    const WS = load('live-loop11-workshop-r3-pending.view.json')
    const d = cardOf(WS, (c) => (c.figure?.text ?? '') !== '' && (c.values?.length ?? 0) <= 1 && isWorkedOut(WS, c.id))
    const own = cardOf(RUN2, (c) => (c.figure?.text ?? '') !== '' && c.author?.by === 'person' && !isWorkedOut(RUN2, c.id))
    const a = draw(WS, d)
    expect([a.querySelector(`[data-core-lead="${d.id}"]`)?.getAttribute('data-ok-face'), a.querySelector(`[data-core-lead="${d.id}"] .ok-status [data-core-lead-clamp]`)?.textContent]).toEqual(['worked', d.figure!.text]); cleanup()
    expect(draw(RUN2, own).querySelector(`[data-core-lead="${own.id}"]`)?.getAttribute('data-ok-face')).toBe('figure')
  })
})

describe('DL-538: a card drawn at the stage\'s width', () => {
  it('S1 the card is drawn at exactly the width the layout placed it at, its floor included (a wider floor drew each card over its neighbour)', () => {
    const o = cardOf(RUN2, (c) => c.family === 'option')
    const g = draw(RUN2, o, 140).querySelector('[role="group"][aria-label]') as HTMLElement
    expect([g.style.width, g.style.maxWidth, g.style.minWidth]).toEqual(['140px', '140px', '140px'])
    cleanup()
    // CONTRAST: at the full card's width the floor is the layout floor, unchanged
    const full = draw(RUN2, o).querySelector('[role="group"][aria-label]') as HTMLElement
    expect(parseFloat(full.style.minWidth)).toBeLessThanOrEqual(parseFloat(full.style.width))
  })
})

describe('DL j3: core\'s own working (card.worked) is drawn verbatim where core sends it', () => {
  // The served View of a twin of Paul's copy (engine 4352bfa3, seed cut13-draft-only, approved and the target set: version 2), read on my
  // :4051 with AI off (0 calls), 14 Nov. Core 4352bfa3 projects `worked` on the one derived card it can work out.
  const TWIN = load('live-4352bfa3-twin-cut13-v2.view.json')
  it('J3-1 every step of core\'s working: its role, its record, core\'s label, core\'s figure and whose it is, in core\'s order, bound by step', () => {
    const card = cardOf(TWIN, (c) => c.worked != null)
    const el = draw(TWIN, card)
    expect(el.querySelector(`[data-view="${card.id}.worked"]`)?.getAttribute('data-worked-form')).toBe(card.worked!.form)
    card.worked!.steps.forEach((s, i) => {
      const li = el.querySelector(`[data-view="${card.id}.worked.steps.${i}"]`)!
      expect([li.getAttribute('data-step'), li.getAttribute('data-step-from'), li.querySelector('.ok-step-name')?.textContent, li.querySelector('b')?.textContent, li.querySelector('.ok-step-by')?.textContent])
        .toEqual([s.role, s.id, s.label, s.figure.text, ` · ${s.author!.text}`])
    })
    expect(el.querySelectorAll(`[data-view^="${card.id}.worked.steps."]`).length).toBe(card.worked!.steps.length)
  })
  it('J3-1 its ✎ is core\'s own edit for that step\'s record; the card\'s face is not turned into a worked-out status line by it', () => {
    const card = cardOf(TWIN, (c) => c.worked != null && c.worked.steps.some((s) => s.edit != null))
    const el = draw(TWIN, card), s = card.worked!.steps.findIndex((x) => x.edit != null)
    expect(el.querySelector(`[data-view="${card.id}.worked.steps.${s}"] [data-figure-edit-wrap]`)).not.toBeNull()
    expect(isWorkedOut(TWIN, card.id)).toBe(workedStepsOf(TWIN, card.id).length > 0)
  })
  it('J3-1 CONTRAST: on core f6447f70 (no `worked`), no card draws core\'s working and the link derivation is unchanged', () => {
    expect(RUN2.model!.cards.some((c) => c.worked != null)).toBe(false)
    const card = cardOf(RUN2, (c) => isWorkedOut(RUN2, c.id))
    const el = draw(RUN2, card)
    expect(el.querySelector(`[data-view="${card.id}.worked"]`)).toBeNull()
    expect(el.querySelector(`[data-view^="${card.id}.worked."]`)).not.toBeNull()
  })
})

describe('DL 09:00Z item 1: "How it is worked out" says how the figures combine, from core\'s form and each step\'s sign or power only', () => {
  // The served View of my copy of the cd6305e5 run store (s_49a808d28e8a, pending first model), read on my :4051 with AI off (0 calls), 14 Nov.
  const STORE = load('live-cd6305e5-store-pending.view.json')
  const joins = (el: HTMLElement, id: string, n: number) => Array.from({ length: n }, (_, i) => el.querySelector(`[data-view="${id}.worked.steps.${i}"] > [data-step-join]`)?.getAttribute('data-step-join') ?? null)
  it('WJ1 a product: the second part is "divided by" where core serves power -1 (runway = cash divided by monthly spending), bound by step', () => {
    const card = cardOf(STORE, (c) => c.id === 'months_of_runway_left')
    expect([card.worked!.form, card.worked!.steps.map((s) => s.power)]).toEqual(['product', [1, -1]])
    const el = draw(STORE, card)
    expect(joins(el, card.id, 2)).toEqual([null, 'divided by'])
    expect(el.querySelector(`[data-view="${card.id}.worked.steps.1"] .ok-step-name`)?.textContent).toBe(card.worked!.steps[1]!.label)
  })
  it('WJ2 a sum: each part after the first is "plus" where core serves sign 1 (funding = angels plus grants or loans plus firms)', () => {
    const card = cardOf(STORE, (c) => c.id === 'total_funding_secured_within_2_months')
    expect([card.worked!.form, card.worked!.steps.map((s) => s.sign)]).toEqual(['sum', [1, 1, 1]])
    expect(joins(draw(STORE, card), card.id, 3)).toEqual([null, 'plus', 'plus'])
  })
  it('WJ3 the joining word comes only from the served field: a part taken away is "minus"; a step missing its sign or power gets no word', () => {
    const [a, b] = cardOf(STORE, (c) => c.id === 'total_funding_secured_within_2_months').worked!.steps
    expect([joinOf('sum', { ...b!, sign: -1 }, false), joinOf('sum', { ...a!, sign: -1 }, true), joinOf('product', { ...b!, power: undefined }, false), joinOf('sum', { ...b!, sign: undefined }, false)])
      .toEqual(['minus', 'minus', null, null])
  })
  it('WJ4 an event (a risk) carries no working in this View: core serves no chance, amount or timing for it, so nothing is drawn as steps', () => {
    const events = STORE.model!.cards.filter((c) => c.family === 'risk' && c.figure == null)
    expect(events.map((c) => c.id)).toEqual(['one_approached_angel_commits_a_cheque', 'one_grant_or_loan_application_is_approved'])
    for (const c of events) expect([c.worked ?? null, draw(STORE, c).querySelector('[data-step-join]'), (cleanup(), null)]).toEqual([null, null, null])
  })
})
