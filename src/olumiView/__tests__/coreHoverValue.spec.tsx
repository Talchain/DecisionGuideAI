import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import path from 'node:path'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import type { View, ViewCard } from '../client'
import { useViewStore } from '../store'
import { useCanvasStore } from '../../canvas/store'
import { ToastProvider } from '../../canvas/ToastContext'
import { CoreCard } from '../previous/CoreCard'
import { LaneInspector } from '../v12/edit/LaneInspector'
import { useLaneInspector } from '../v12/edit/inspectorStore'
import { HOVER_CARD_OPEN_DELAY_MS } from '../../canvas/components/hoverCard/hoverCardPlacement'

const read = (f: string) => JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures', f), 'utf8')) as ViewCard[]
const EU = JSON.parse(readFileSync(path.resolve('src/olumiView/reasoning/__tests__/fixtures/european-loop9.view3.json'), 'utf8')) as View
const LIVE = [...read('live-target-cards.json'), ...read('live-v4-cards.json')]
const Node = CoreCard as unknown as (p: NodeProps) => JSX.Element
beforeEach(() => { vi.stubEnv('VITE_OLUMI_CORE', '1') })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); useLaneInspector.setState({ current: null }); useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none' } as never); useCanvasStore.setState({ nodes: [], edges: [] } as never) })

/** Hover the card as Paul hovers it, with the lane's one box mounted beside it. `sel`: what to read (the lane's preview, or the older look's pop-up). */
const hover = (card: ViewCard, cards: ViewCard[] = LIVE, sel = '[data-testid="board-note"]'): HTMLElement | null => {
  vi.useFakeTimers()
  const view = { ...EU, model: { ...EU.model!, cards: [...EU.model!.cards, ...cards] } } as View
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null } as never)
  // The lane's canvas puts each card in the canvas store as canvas.ts drawViewCanvas does ({ card, label }).
  useCanvasStore.setState({ nodes: cards.map((c) => ({ id: c.id, type: 'viewCard', data: { card: c, label: c.heading }, position: { x: 0, y: 0 } })), edges: [] } as never)
  const c = render(<ToastProvider><ReactFlowProvider><Node {...({ id: card.id, type: 'viewCard', data: { card, label: card.heading }, selected: false, dragging: false, zIndex: 0, isConnectable: false,
    positionAbsoluteX: 0, positionAbsoluteY: 0, selectable: true, deletable: false, draggable: false } as unknown as NodeProps)} /></ReactFlowProvider><LaneInspector /></ToastProvider>).container
  fireEvent.mouseEnter(c.querySelector('[role="group"]')!)
  act(() => { vi.advanceTimersByTime(HOVER_CARD_OPEN_DELAY_MS + 50) })
  return document.querySelector<HTMLElement>(sel)
}
const part = (box: HTMLElement | null, id: string) => box?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null
function pin(card: ViewCard) {
  act(() => useLaneInspector.getState().open({ kind: 'card', id: card.id }))
  return document.querySelector<HTMLElement>('[data-testid="lane-inspector"]')
}

describe('Board notes and pinned authorship', () => {
  it('reads only served context and leaves the title and figure on the face', () => {
    const card = { ...LIVE[0]!, rests_on: [{ id: 'input', whose: 'mixed', label: 'The staffing assumption' }] } satisfies ViewCard
    const note = hover(card, [card])
    expect(note).toHaveTextContent('The staffing assumption')
    expect(note).not.toHaveTextContent(card.heading)
    expect(note?.querySelector('[data-tip-title]')).toBeNull()
    expect(note?.querySelectorAll('[role="img"]')).toHaveLength(2)
    expect(document.querySelector('[data-testid="node-title"]')).not.toHaveAttribute('title')
  })

  it('omits the note where the card has no served lines', () => {
    const card = { ...LIVE[0]!, id: 'quiet-test-card', rests_on: [], disputed: [], worth_checking: [], worked: null as never }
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
  const rows = (card: ViewCard): HTMLElement[] => {
    hover(card, [card])
    return [part(pin(card), 'lane-inspector-value')!]
  }
  const item = (row: HTMLElement, option: string) => row.querySelector<HTMLElement>(`[data-option-value="${option}"]`)
  expect(EU.proposal, 'precondition: the board holds a pending proposal').not.toBeNull()

  it('P1-1 mixed: the moved option carries core\'s "if approved; now …" beside ITS value, the current option carries none (RED before: the joined line, no mark)', () => {
    for (const row of rows(calc([value(A.id, TA, null), value(B.id, TB, { glyph: '↻', title: NOW })]))) {
      expect(item(row, A.id)?.textContent).toBe(`${A.heading}: ${TA}`)
      expect(item(row, B.id)?.textContent?.replace(/\s+/g, ' ')).toBe(`${B.heading}: ${TB} ↻ ${NOW}`)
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
  it('P1-3 a single option whose value a proposal moves keeps core\'s mark (not the bare line); CONTROL a single current value is the one line, as before', () => {
    for (const row of rows(calc([value(B.id, TB, { glyph: '↻', title: NOW })]))) {
      expect(item(row, B.id)?.textContent?.replace(/\s+/g, ' ')).toBe(`${B.heading}: ${TB} ↻ ${NOW}`)
    }
    cleanup(); vi.useRealTimers(); useLaneInspector.setState({ current: null })
    const one = calc([value(A.id, TA, null)])
    hover(one, [one])
    expect(part(pin(one), 'lane-inspector-figure')).toBeNull()
  })
  it('P1-4 an option core could not work out is core\'s reason alone: no number and no approval mark for it; the other option keeps its own', () => {
    const WHY = '170 samples gave a time below zero'
    const card = calc([value(A.id, TA, { glyph: '↻', title: NOW })], { values_withheld: [{ option: B.id, text: WHY, cause: 'invalid_domain' }] })
    for (const row of rows(card)) {
      expect(item(row, B.id)?.textContent).toBe(`${B.heading}: ${WHY}`)
      expect(item(row, B.id)?.getAttribute('data-option-withheld')).toBe('true')
      expect(item(row, B.id)!.querySelector('[data-testid="lane-inspector-if-approved"]')).toBeNull()
      expect(item(row, A.id)?.textContent?.replace(/\s+/g, ' ')).toBe(`${A.heading}: ${TA} ↻ ${NOW}`)
    }
  })
})
