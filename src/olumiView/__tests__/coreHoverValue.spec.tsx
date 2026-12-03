import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import path from 'node:path'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import type { View, ViewCard } from '../client'
import { useViewStore } from '../store'
import { useCanvasStore } from '../../canvas/store'
import { ToastProvider } from '../../canvas/ToastContext'
import { CoreCard } from '../previous/CoreCard'
import { LaneInspector } from '../v12/edit/LaneInspector'
import { useLaneInspector } from '../v12/edit/inspectorStore'
import { useSimpleLevel } from '../v12/simpleStore'
import { HOVER_CARD_OPEN_DELAY_MS } from '../../canvas/components/hoverCard/hoverCardPlacement'
import { BOARD_NOTE_DELAY, TIP_DELAY } from '../look/Tip'

const read = (f: string) => JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures', f), 'utf8')) as ViewCard[]
const EU = JSON.parse(readFileSync(path.resolve('src/olumiView/reasoning/__tests__/fixtures/european-loop9.view3.json'), 'utf8')) as View
const BAKERY_ASKED = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/core-38eebca9/bakery-asked.view3.json'), 'utf8')) as View
const TARGET = read('live-target-cards.json')
const V4 = read('live-v4-cards.json')
const LIVE = [...TARGET, ...V4]
const Node = CoreCard as unknown as (p: NodeProps) => JSX.Element
beforeEach(() => { vi.stubEnv('VITE_OLUMI_CORE', '1') })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); useSimpleLevel.setState({ levels: {} }); useLaneInspector.setState({ current: null }); useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none' } as never); useCanvasStore.setState({ nodes: [], edges: [] } as never) })

const mountCard = (card: ViewCard, cards: ViewCard[], focusable = false,
  view: View = { ...EU, model: { ...EU.model!, cards: [...EU.model!.cards, ...cards] } }) => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null } as never)
  // The lane's canvas puts each card in the canvas store as canvas.ts drawViewCanvas does ({ card, label }).
  useCanvasStore.setState({ nodes: cards.map((c) => ({ id: c.id, type: 'viewCard', data: { card: c, label: c.heading }, position: { x: 0, y: 0 } })), edges: [] } as never)
  const node = <Node {...({ id: card.id, type: 'viewCard', data: { card, label: card.heading }, selected: false, dragging: false, zIndex: 0, isConnectable: false,
    positionAbsoluteX: 0, positionAbsoluteY: 0, selectable: true, deletable: false, draggable: false } as unknown as NodeProps)} />
  return render(<ToastProvider><ReactFlowProvider>{focusable ? <div className="react-flow__node" tabIndex={0}>{node}</div> : node}</ReactFlowProvider><LaneInspector /></ToastProvider>).container
}

const hover = (card: ViewCard, cards: ViewCard[] = LIVE, sel = '[data-testid="board-note"]'): HTMLElement | null => {
  vi.useFakeTimers()
  const c = mountCard(card, cards)
  fireEvent.mouseEnter(c.querySelector('[role="group"]')!)
  act(() => { vi.advanceTimersByTime(HOVER_CARD_OPEN_DELAY_MS + 50) })
  return document.querySelector<HTMLElement>(sel)
}
const faceOf = (card: ViewCard, view?: View) => {
  useSimpleLevel.setState({ levels: { [view?.id ?? EU.id]: 'simple' } })
  return mountCard(card, [card], false, view).querySelector<HTMLElement>('[data-simple-card]')!
}
const faceTip = (anchor: HTMLElement) => {
  vi.useFakeTimers()
  fireEvent.pointerEnter(anchor)
  act(() => { vi.advanceTimersByTime(TIP_DELAY) })
  return document.getElementById(anchor.getAttribute('aria-describedby')!)
}
const authorMark = (face: HTMLElement) => face.querySelector('[data-simple-foot] [data-card-author-mark]')
const occurrences = (text: string | null | undefined, words: string) => (text ?? '').split(words).length - 1
const part = (box: HTMLElement | null, id: string) => box?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null
function pin(card: ViewCard) {
  act(() => useLaneInspector.getState().open({ kind: 'card', id: card.id }))
  return document.querySelector<HTMLElement>('[data-testid="lane-inspector"]')
}

function openSource(sheet: HTMLElement | null) {
  const from = part(sheet, 'lane-inspector-from')!
  fireEvent.click(within(from).getByRole('button', { name: 'Where this comes from' }))
  return from
}

describe('Core’s value words on the Simple card face', () => {
  const option = LIVE.find((c) => c.id === 'keep_sending_cold_emails_and_seeking_warm_connections')!

  it('H2 (face): Core’s figure and its own attribution each appear once', () => {
    const estimate = V4.find((c) => c.id === 'time_until_funding_is_secured_now')!
    const target = TARGET.find((c) => c.id === 'secure_funding_within_2_months_target')!
    for (const card of [estimate, target]) {
      const face = faceOf(card)
      const figure = face.querySelector('[data-simple-figure-text], [data-simple-face="figure"]')
      expect(figure?.textContent).toBe(card.figure!.text)
      expect(occurrences(face.textContent, card.figure!.text)).toBe(1)
      expect(authorMark(face)).toHaveAttribute('data-card-author-mark', card.author!.by)
      expect(occurrences(authorMark(face)?.getAttribute('aria-label'), card.author!.text)).toBe(1)
      cleanup()
    }
  })

  it('H3: Core’s gap wording appears once in the Sheet and attribution stays on the card', () => {
    const card = LIVE.find((c) => c.id === 'monthly_spending_cut_monthly_spending_to_stretch_the_cash_that_i')!
    expect(card.figure?.text).toBe('')
    const face = faceOf(card)
    // CHANGED BY DESIGN (no empty track on a figure card, Paul 3 Dec)
    expect(face.querySelector('[data-simple-face="no-figure"], [data-face-mark]')).toBeNull()
    const sheet = pin(card)
    expect(within(openSource(sheet)).getByText(card.figure!.title, { exact: false })).toBeVisible()
    expect(occurrences(sheet?.textContent, card.figure!.title)).toBe(1)
    expect(occurrences(authorMark(face)?.getAttribute('aria-label'), card.author!.text)).toBe(1)
    expect(face.querySelector('[data-simple-figure-text], [data-simple-face="figure"], [data-simple-face="range"]')).toBeNull()
  })

  it('omits the bakery spend face mark and shows its wait once in the Sheet', () => {
    const spend = BAKERY_ASKED.model!.cards.find((card) => card.id === 'spend')!
    expect(spend.figure?.state).toBe('waits')
    const face = faceOf(spend, BAKERY_ASKED)
    expect(face.querySelector('[data-simple-face="pending"], [data-face-mark]')).toBeNull()
    const sheet = pin(spend)
    const wait = 'it waits on oven price'
    expect(within(openSource(sheet)).getByText(wait, { exact: false })).toBeVisible()
    expect(occurrences(sheet?.textContent, wait)).toBe(1)
  })

  it('H4 (face): Core’s chance headline appears once and the option’s author stays in the foot', () => {
    expect([option.figure, option.bound, option.headline?.state]).toEqual([null, null, 'chance'])
    const face = faceOf(option)
    const chance = face.querySelector<HTMLElement>('[data-simple-face="chance"]')!
    const [headline, qualifier] = option.headline!.text.split(', ', 2)
    expect(chance.querySelector('[data-simple-chance]')?.textContent).toBe(headline)
    expect(occurrences(face.textContent, headline!)).toBe(1)
    const tip = faceTip(chance)
    expect(occurrences(tip?.textContent, qualifier!)).toBe(1)
    expect(tip).not.toHaveTextContent(option.author!.text)
    expect(chance.querySelector('[data-card-author-mark]')).toBeNull()
    expect(occurrences(authorMark(face)?.getAttribute('aria-label'), option.author!.text)).toBe(1)
  })

  it('H4b: Core’s withheld sentence appears once in the Sheet', () => {
    const why = 'No chance yet: the goal has no target to meet.'
    const card = { ...option, headline: { ...option.headline!, state: 'none' as const, text: 'No chance yet', title: why, why: null } }
    const face = faceOf(card)
    // CHANGED BY DESIGN (no empty bar on an option with no result, Paul 3 Dec)
    expect(face.querySelector('[data-simple-face="no-chance"], [data-face-mark="chance"]')).toBeNull()
    expect(face).not.toHaveTextContent(why)
    const sheet = pin(card)
    expect(part(sheet, 'lane-inspector-basis')).toHaveTextContent(why)
    expect(occurrences(sheet?.textContent, why)).toBe(1)
    expect(face.querySelector('[data-simple-chance]')).toBeNull()
  })

  it('H5 (face): live cards never say “Not on record”', () => {
    for (const card of LIVE) {
      const face = faceOf(card)
      expect(face, card.id).toBeInTheDocument()
      expect(face.textContent, card.id).not.toContain('Not on record')
      expect(face.querySelector('[aria-label*="Not on record"]'), card.id).toBeNull()
      cleanup()
    }
  })
})

describe('Board notes and pinned authorship', () => {
  it('shows served context immediately on keyboard focus and keeps the heading on the face', () => {
    const card = { ...LIVE[0]!, rests_on: [{ id: 'input', whose: 'mixed', label: 'The staffing assumption' }] } satisfies ViewCard
    vi.useFakeTimers()
    const root = mountCard(card, [card], true)
    const host = root.querySelector<HTMLElement>('.react-flow__node')!
    fireEvent.mouseEnter(host.querySelector('[role="group"]')!)
    act(() => { vi.advanceTimersByTime(BOARD_NOTE_DELAY) })
    // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): mouse entry opens no note at 400 ms. Keyboard focus opens the context immediately.
    expect(document.querySelector('[data-testid="board-note"]')).toBeNull()
    act(() => host.focus())
    const note = document.querySelector<HTMLElement>('[data-testid="board-note"]')!
    expect(note).toHaveTextContent('The staffing assumption')
    expect(within(note).queryByText(card.heading, { exact: true })).toBeNull()
    expect(note?.querySelector('[data-tip-title]')).toBeNull()
    expect(note?.querySelectorAll('[role="img"]')).toHaveLength(2)
    expect(document.querySelector('[data-testid="node-title"]')).not.toHaveAttribute('title')
  })

  it('opens no pointer note for a card with no served lines', () => {
    const card = { ...LIVE[0]!, id: 'quiet-test-card', rests_on: [], disputed: [], worth_checking: [], worked: null as never }
    // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): mouse entry opens no note, including on cards with no served rows.
    expect(hover(card, [card])).toBeNull()
  })

  it('keeps the card author, bound author and held proposal with its source folded', () => {
    const base = LIVE.find((c) => c.bound != null)!
    const card = { ...base, id: 'author-test', author: { by: 'person', text: 'Stated by Ana', title: 'Ana stated the aim' }, bound: { ...base.bound!, olumi: { glyph: '◆', title: 'Bound inferred by Olumi' } }, change: { kind: 'changed', glyph: '↻', title: 'Held change' } } satisfies ViewCard
    hover(card, [card])
    const sheet = pin(card)
    expect(part(sheet, 'lane-inspector-author')).toHaveTextContent(card.author!.text)
    expect(part(sheet, 'lane-inspector-value-source')).toHaveTextContent('Bound inferred by Olumi')
    expect(part(sheet, 'lane-inspector-change')).toHaveTextContent('Held change')
    expect(part(sheet, 'lane-inspector-kind')).toBeNull()
    expect(part(sheet, 'lane-inspector-figure')).toBeNull()
    expect(part(sheet, 'lane-inspector-from')?.querySelector('button')).toHaveAttribute('aria-expanded', 'false')
  })

  it('does not attribute a bound to the aim’s author when Core supplies no bound author', () => {
    const base = LIVE.find((c) => c.bound != null)!
    const card = { ...base, id: 'bound-test', author: { by: 'person' as const, text: 'Stated by Ana', title: 'Ana stated the aim' }, bound: { ...base.bound!, olumi: null } }
    hover(card, [card])
    const sheet = pin(card)
    expect(part(sheet, 'lane-inspector-author')).toBeInTheDocument()
    expect(part(sheet, 'lane-inspector-value-source')).toBeNull()
  })

  it('keeps the older look’s hover off the lane', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0')
    const card = LIVE.find((c) => c.figure?.text)!
    expect(hover(card, LIVE, '[data-testid="node-hover-card"]')).toHaveTextContent(card.figure!.text)
    expect(document.querySelector('[data-testid="board-note"]')).toBeNull()
  })
})

describe('The pinned sheet keeps approval marks on their own values', () => {
  const OPTS = EU.model!.cards.filter((c) => c.family === 'option').slice(0, 2)
  const [A, B] = [OPTS[0]!, OPTS[1]!]
  const NOW = 'if approved; now about 7.5 hours/week (6.29 to 8.69 hours/week)'
  const TA = 'about 11.7 hours/week (9.92 to 13.5 hours/week)', TB = 'about 8.7 hours/week (7.49 to 9.89 hours/week)'
  const base = LIVE.find((c) => c.family === 'quantity' && (c.figure?.text ?? '') !== '')!
  const value = (option: string, text: string, if_approved: { glyph: string; title: string } | null) => ({ option, text, p10: 1, p50: 2, p90: 3, if_absent: [], olumi: true, if_approved })
  const calc = (values: ReturnType<typeof value>[], extra: Record<string, unknown> = {}) => ({ ...base, id: 'weekly_dispatch_hours', heading: 'Weekly dispatch hours',
    figure: { ...base.figure!, text: values.map((v) => `${OPTS.find((o) => o.id === v.option)!.heading}: ${v.text}`).join(' · '), edit: null }, values, ...extra }) as unknown as ViewCard
  const current = () => {
    const card = calc([value(A.id, TA, null)])
    return { ...card, figure: { ...card.figure!, edit: { prompt: 'New figure for weekly dispatch hours', ask: 'Enter hours per week.' } } }
  }
  const rows = (card: ViewCard): HTMLElement[] => {
    hover(card, [card])
    return [part(pin(card), 'lane-inspector-value')!]
  }
  const item = (row: HTMLElement, option: string) => row.querySelector<HTMLElement>(`[data-option-value="${option}"]`)
  expect(EU.proposal, 'precondition: the board holds a pending proposal').not.toBeNull()

  it('P1-1 mixed: the moved option carries core\'s "if approved; now …" beside ITS value, the current option carries none (RED before: the joined line, no mark)', () => {
    for (const row of rows(calc([value(A.id, TA, null), value(B.id, TB, { glyph: '↻', title: NOW })]))) {
      expect(item(row, A.id)?.textContent).toBe(`${A.heading}: ${TA}`)
      expect(item(row, B.id)?.textContent?.replace(/\s+/g, ' ')).toBe(`${B.heading}: ${TB} ${NOW}`) // the mark is the registry icon, not the glyph
      expect(item(row, B.id)!.querySelector('[data-testid="lane-inspector-if-approved-icon"]')).not.toBeNull()
      expect(row.querySelectorAll('[data-testid="lane-inspector-if-approved"]').length, 'once, on its own value').toBe(1)
      expect(item(row, A.id)!.querySelector('[data-testid="lane-inspector-if-approved"]')).toBeNull()
    }
  })
  it('P1-2 CONTROL all current with an unrelated pending proposal: each option\'s value, and no approval mark anywhere', () => {
    for (const row of rows(calc([value(A.id, TA, null), value(B.id, TB, null)]))) {
      expect([item(row, A.id)?.textContent, item(row, B.id)?.textContent]).toEqual([`${A.heading}: ${TA}`, `${B.heading}: ${TB}`])
      expect(row.querySelector('[data-testid="lane-inspector-if-approved"]')).toBeNull()
      expect(row.textContent).not.toMatch(/if approved/)
    }
  })
  it('P1-3 a single option whose value a proposal moves keeps core\'s mark; CONTROL a single current value keeps its editor and author in the sheet', () => {
    for (const row of rows(calc([value(B.id, TB, { glyph: '↻', title: NOW })]))) {
      expect(item(row, B.id)?.textContent?.replace(/\s+/g, ' ')).toBe(`${B.heading}: ${TB} ${NOW}`) // the mark is the registry icon, not the glyph
      expect(item(row, B.id)!.querySelector('[data-testid="lane-inspector-if-approved-icon"]')).not.toBeNull()
    }
    cleanup(); vi.useRealTimers(); useLaneInspector.setState({ current: null })
    const one = current()
    hover(one, [one])
    const sheet = pin(one)
    // GRAPH-EDITING-v2.md:52 — “the sheet drops its repeated header lines but keeps its authorship marks”.
    expect(part(sheet, 'lane-inspector-figure')).toBeNull()
    // GRAPH-EDITING-v2.md:22 — the editable field and its authorship stay in the sheet.
    expect(part(sheet, 'inspector-figure-typed')).toHaveAccessibleName(one.figure.edit.prompt)
    expect(part(sheet, 'lane-inspector-author')).toHaveTextContent(one.author!.text)
    expect(part(sheet, 'lane-inspector-if-approved')).toBeNull()
  })
  it('P1-3 CONTROL (face): the single current value is on its own option band', () => {
    const face = faceOf(current())
    expect(face.querySelectorAll('[data-simple-band]')).toHaveLength(1)
    expect(face.querySelector(`[data-simple-band="${A.id}"] [role="img"]`)).toHaveAccessibleName(`${A.heading} · ${TA}`)
  })
  it('P1-4 an option core could not work out is core\'s reason alone: no number and no approval mark for it; the other option keeps its own', () => {
    const WHY = '170 samples gave a time below zero'
    const card = calc([value(A.id, TA, { glyph: '↻', title: NOW })], { values_withheld: [{ option: B.id, text: WHY, cause: 'invalid_domain' }] })
    for (const row of rows(card)) {
      expect(item(row, B.id)?.textContent).toBe(`${B.heading}: ${WHY}`)
      expect(item(row, B.id)?.getAttribute('data-option-withheld')).toBe('true')
      expect(item(row, B.id)!.querySelector('[data-testid="lane-inspector-if-approved"]')).toBeNull()
      expect(item(row, A.id)?.textContent?.replace(/\s+/g, ' ')).toBe(`${A.heading}: ${TA} ${NOW}`) // CHANGED BY DESIGN (PH-sheet f202a22a6): the mark is the registry icon, not the glyph
      expect(item(row, A.id)!.querySelector('[data-testid="lane-inspector-if-approved-icon"]')).not.toBeNull()
    }
  })
})
