/**
 * The Olumi panel and question card share ownership of Core's `run.finding`.
 * The bakery View supplies an invented finding and, where needed, an invented lead in the newest reply.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
vi.mock('@xyflow/react', async () => ({ ...(await vi.importActual<object>('@xyflow/react')), Handle: () => null }))
const pressCard = vi.hoisted(() => vi.fn())
vi.mock('../reasoning/tabRing', async (original) => ({ ...(await original<typeof import('../reasoning/tabRing')>()), pressCard }))
vi.mock('../v12/showInWorkspace/show', async (original) => ({
  ...(await original<typeof import('../v12/showInWorkspace/show')>()),
  recordReach: vi.fn(),
  showRecord: vi.fn(),
}))
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import type { View } from '../client'
import { CoreCard } from '../previous/CoreCard'
import { ViewChat } from '../ViewChat'
import { FrameStage } from '../v12/frame/FrameStage'
import { useFrameStage } from '../v12/frame/useFrameStage'
import { QUESTION } from '../layout'
import { useViewStore } from '../store'
import { useUIStore } from '../../stores/uiStore'
import { useMe } from '../../olumiCore/me'
import { setDefaultLevel } from '../v12/simpleStore'
import { findingSurfaceOf, useDockFrontsOlumi, type FindingSurface } from '../findingSurface'
import { recordReach, showRecord } from '../v12/showInWorkspace/show'

const DIR = path.resolve('src/olumiView')
const read = (rel: string): View => structuredClone(JSON.parse(readFileSync(path.join(DIR, rel), 'utf8'))) as View
const FINDING = { text: 'An invented finding: on this model the first option is likely to meet the aim.', title: 'An invented long form.', figure: null, needs: 'An invented need: a figure for the sales target.' }
const withFinding = (v: View, finding: unknown = FINDING): View => { (v.model!.run as { finding?: unknown }).finding = finding; return v }
const withChat = (v: View): View => ({ ...v, chat: read('fixtures/session/after-find-first.view3.json').chat }) as View
const withLead = (v: View): View => {
  const t = [...v.chat].reverse().find((x) => x.answer !== null)!;
  (t.answer as unknown as { lead: unknown }).lead = { opening: 'An invented short opening that is not the whole answer.', points: [] }
  return v
}
const noResult = (v: View): View => { for (const c of v.model!.cards) if (c.family === 'option' && c.headline != null) (c.headline as { state: string }).state = 'none'; return v }
const base = (): View => withFinding(withChat(read('golden/bakery.view.json')))
const withFigure = (view: View): View => withFinding(view, { ...FINDING, figure: view.model!.cards[1]!.id })

type Screen = { fronted: boolean; frame: boolean }
/** Mount both finding surfaces and the Frame together. */
const mountSurfaces = (view: View, s: Screen) => {
  setDefaultLevel('simple')
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null } as never)
  useMe.setState({ me: { id: view.you_id, name: view.you }, status: 'ready' })
  useDockFrontsOlumi.getState().set(s.fronted)
  useFrameStage.setState({ open: s.frame, armedFor: view.id })
  return render(<ReactFlowProvider>
    <CoreCard {...({ id: QUESTION, type: 'viewQuestion', data: { question: view.model!.question }, selected: false, dragging: false, zIndex: 0, isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0, selectable: true, deletable: false, draggable: false } as unknown as NodeProps)} />
    <FrameStage /><ViewChat /></ReactFlowProvider>)
}
const drawnAt = (view: View, s: Screen): string[] => [...mountSurfaces(view, s).container.querySelectorAll('[data-finding]')]
  .map((e) => e.getAttribute('data-finding')!)
const ON = { fronted: true, frame: false }
const frameWithoutFinding = () => {
  const frame = screen.getByTestId('frame-stage')
  const page = screen.getByTestId('frame-page')
  expect(page.querySelector('[data-finding], [data-view^="run.finding"], [data-view^="model.run.finding"], [data-finding-figure]')).toBeNull()
  expect(frame).not.toHaveTextContent(FINDING.text)
  return frame
}

beforeEach(() => { useUIStore.setState({ activeOutputTab: 'olumi' } as never) })
afterEach(() => {
  cleanup(); useDockFrontsOlumi.getState().set(false); useFrameStage.setState({ open: false, armedFor: null }); setDefaultLevel('simple')
  useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none' } as never); useMe.setState({ me: null, status: 'none' })
})

describe('the figure routes to its record', () => {
  beforeEach(() => {
    pressCard.mockClear()
    vi.mocked(recordReach).mockReset().mockReturnValue('card')
    vi.mocked(showRecord).mockReset().mockResolvedValue(undefined)
  })

  // CHANGED BY DESIGN: the no-result figure is shown in the panel while the Frame is open.
  it.each([
    { name: 'shows a directly drawn card from the panel and closes the Frame before a result', frame: true, hasResult: false },
    { name: 'shows a directly drawn card from the panel and closes the Frame after a result', frame: true, hasResult: true },
    { name: 'shows a directly drawn card from the panel with the Frame closed', frame: false, hasResult: true },
  ])('$name', ({ frame, hasResult }) => {
    const view = withFigure(base())
    if (!hasResult) noResult(view)
    const { container } = mountSurfaces(view, { fronted: true, frame })
    expect(screen.queryByTestId('frame-stage') !== null).toBe(frame)
    if (frame) frameWithoutFinding()
    const button = container.querySelector<HTMLButtonElement>('[data-finding="panel"] [data-finding-figure]')!
    vi.mocked(showRecord).mockImplementation(async () => {
      expect(screen.queryByTestId('frame-stage')).toBeNull()
    })
    fireEvent.click(button)
    expect(vi.mocked(showRecord).mock.calls).toEqual([[view.model!.cards[1]!.id]])
    expect(pressCard).not.toHaveBeenCalled()
    expect(screen.queryByTestId('frame-stage')).toBeNull()
  })

  // CHANGED BY DESIGN: the panel figure handles both result states.
  it.each([
    { name: 'leaves the Frame open when the panel figure cannot be placed before a result', hasResult: false },
    { name: 'leaves the Frame open when the panel figure cannot be placed after a result', hasResult: true },
  ])('$name', ({ hasResult }) => {
    vi.mocked(recordReach).mockReturnValue(null)
    const view = withFigure(base())
    if (!hasResult) noResult(view)
    const { container } = mountSurfaces(view, { fronted: true, frame: true })
    const frame = frameWithoutFinding()
    const button = container.querySelector<HTMLButtonElement>('[data-finding="panel"] [data-finding-figure]')!
    fireEvent.click(button)
    expect(vi.mocked(recordReach).mock.calls).toEqual([[view.model!.cards[1]!.id]])
    expect(screen.getByTestId('frame-stage')).toBe(frame)
    expect(showRecord).not.toHaveBeenCalled()
    expect(pressCard).not.toHaveBeenCalled()
  })

  // CHANGED BY DESIGN: the panel draws the finding while the Frame is shown.
  it('draws the panel finding without a button when it names no figure', () => {
    const { container } = mountSurfaces(noResult(base()), { fronted: true, frame: true })
    frameWithoutFinding()
    const finding = container.querySelector('[data-finding="panel"]')
    expect(finding).toHaveTextContent(FINDING.text)
    expect(finding?.querySelector('[data-finding-figure]')).toBeNull()
  })
})

describe('the finding is drawn in at most one surface', () => {
  it('P1 the Olumi tab fronted, no lead on the newest reply: the panel and nothing else, whether or not the Frame is open', () => {
    expect(drawnAt(base(), ON)).toEqual(['panel'])
    cleanup()
    expect(drawnAt(base(), { fronted: true, frame: true })).toEqual(['panel'])
  })
  it('P2 the Olumi tab fronted and the newest reply draws a lead (its headline is the same fact): no surface repeats it, Frame open or not', () => {
    expect(drawnAt(withLead(base()), ON)).toEqual([])
    cleanup()
    expect(drawnAt(withLead(base()), { fronted: true, frame: true })).toEqual([])
  })
  // CHANGED BY DESIGN: with Olumi off screen, the question keeps ownership.
  it('P3 with the Olumi panel off screen and no result, the question owns the finding even while the Frame is open', () => {
    expect(drawnAt(noResult(base()), { fronted: false, frame: false })).toEqual(['question'])
    cleanup()
    expect(drawnAt(noResult(base()), { fronted: false, frame: true })).toEqual(['question'])
    frameWithoutFinding()
    const finding = document.querySelector('[data-finding="question"]')
    expect(finding?.querySelector('[data-view="run.finding.needs"]')?.textContent).toBe(FINDING.needs)
  })
  it('with a calculated result and Olumi off screen, the question owns the finding while the Frame is open', () => {
    const view = base()
    expect(findingSurfaceOf(view, { olumiFronted: false, frameShown: true })).toBe('question')
    expect(drawnAt(view, { fronted: false, frame: true })).toEqual(['question'])
    frameWithoutFinding()
  })
  // CHANGED BY DESIGN: showing the Frame gives the fronted Olumi panel ownership before any result.
  it('P4 with Olumi fronted and no calculated result, the panel draws the finding when the Frame is open', () => {
    expect(drawnAt(noResult(withFigure(base())), ON)).toEqual(['question'])
    expect(document.querySelector('[data-view="run.finding"]')).toBeNull()
    expect(document.querySelector('[data-finding="question"] [data-finding-figure]')).toBeInTheDocument()
    expect(document.querySelector('[data-finding="question"] [data-view="run.finding.needs"]')).toBeInTheDocument()
    cleanup()
    expect(drawnAt(noResult(withFigure(base())), { fronted: true, frame: true })).toEqual(['panel'])
    frameWithoutFinding()
    const finding = document.querySelector('[data-finding="panel"]')
    expect(finding?.querySelector('[data-view="run.finding"]')?.textContent).toBe(FINDING.text)
    expect(finding?.querySelector('[data-finding-figure]')).toBeInTheDocument()
    expect(finding?.querySelector('[data-view="run.finding.needs"]')?.textContent).toBe(FINDING.needs)
  })
  it('P5 CONTRAST: core sends no finding: no surface', () => {
    expect(drawnAt(withFinding(base(), null), ON)).toEqual([])
    cleanup()
    expect(drawnAt(withFinding(base(), null), { fronted: false, frame: true })).toEqual([])
  })
  // CHANGED BY DESIGN: before a result, the open Frame routes the finding to the panel only when Olumi is fronted.
  it('P6 the function itself, for every cell of the state it reads', () => {
    const cell = (v: View | null, olumiFronted: boolean, frameShown: boolean): FindingSurface | null =>
      findingSurfaceOf(v, { olumiFronted, frameShown })
    for (const [view, fronted, closed, open] of [
      [base(), true, 'panel', 'panel'],
      [withLead(base()), true, null, null],
      [base(), false, 'question', 'question'],
      [noResult(base()), false, 'question', 'question'],
      [noResult(base()), true, 'question', 'panel'],
      [noResult(withLead(base())), true, 'question', null],
      [withFinding(base(), null), true, null, null],
      [null, true, null, null],
    ] as const) {
      expect([cell(view, fronted, false), cell(view, fronted, true)]).toEqual([closed, open])
    }
  })
})
