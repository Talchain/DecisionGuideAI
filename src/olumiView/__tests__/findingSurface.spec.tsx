/**
 * The Olumi panel and question card share ownership of core's `run.finding`. The Frame is mounted alongside them to check that it never
 * draws the finding. The bakery View supplies the fixture with an invented finding and, where needed, an invented lead in the newest reply.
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
/** The three surfaces mounted together. */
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
  expect(frame.querySelector('[data-finding], [data-view="run.finding"], [data-finding-figure]')).toBeNull()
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

  it.each([
    { name: 'keeps a reachable figure on the question card and out of the Frame', fronted: false, frame: true },
    { name: 'shows a directly drawn card from the panel and closes the Frame', fronted: true, frame: true },
    { name: 'shows a directly drawn card from the panel with the Frame closed', fronted: true, frame: false },
  ])('$name', ({ fronted, frame }) => {
    const view = withFigure(base())
    const { container } = mountSurfaces(view, { fronted, frame })
    expect(screen.queryByTestId('frame-stage') !== null).toBe(frame)
    if (frame) frameWithoutFinding()
    if (!fronted) {
      expect(container.querySelector('[data-finding="question"] [data-finding-figure]')).toBeInTheDocument()
      return
    }
    const button = container.querySelector<HTMLButtonElement>('[data-finding="panel"] [data-finding-figure]')!
    vi.mocked(showRecord).mockImplementation(async () => {
      expect(screen.queryByTestId('frame-stage')).toBeNull()
    })
    fireEvent.click(button)
    expect(vi.mocked(showRecord).mock.calls).toEqual([[view.model!.cards[1]!.id]])
    expect(pressCard).not.toHaveBeenCalled()
    expect(screen.queryByTestId('frame-stage')).toBeNull()
  })

  it.each([
    { name: 'keeps an unplaceable figure on the question card and out of the Frame', fronted: false },
    { name: 'leaves the Frame open when the panel figure cannot be placed', fronted: true },
  ])('$name', ({ fronted }) => {
    vi.mocked(recordReach).mockReturnValue(null)
    const view = withFigure(base())
    const { container } = mountSurfaces(view, { fronted, frame: true })
    const frame = frameWithoutFinding()
    if (!fronted) {
      expect(container.querySelector('[data-finding="question"] [data-finding-figure]')).toBeInTheDocument()
      return
    }
    const button = container.querySelector<HTMLButtonElement>('[data-finding="panel"] [data-finding-figure]')!
    fireEvent.click(button)
    expect(vi.mocked(recordReach).mock.calls).toEqual([[view.model!.cards[1]!.id]])
    expect(screen.getByTestId('frame-stage')).toBe(frame)
    expect(showRecord).not.toHaveBeenCalled()
    expect(pressCard).not.toHaveBeenCalled()
  })

  it('keeps a finding with no figure on the question card and out of the Frame', () => {
    const { container } = mountSurfaces(base(), { fronted: false, frame: true })
    frameWithoutFinding()
    const finding = container.querySelector('[data-finding="question"]')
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
  it('P3 the question card owns the finding with the Olumi panel off screen, whether the Frame is open or closed', () => {
    expect(drawnAt(base(), { fronted: false, frame: false })).toEqual(['question'])
    cleanup()
    expect(drawnAt(base(), { fronted: false, frame: true })).toEqual(['question'])
  })
  it('P4 with no calculated result, the question card keeps the figure and needs rows, whether the Frame is open or closed', () => {
    expect(drawnAt(noResult(base()), ON)).toEqual(['question'])
    cleanup()
    expect(drawnAt(noResult(base()), { fronted: true, frame: true })).toEqual(['question'])
  })
  it('P5 CONTRAST: core sends no finding: no surface', () => {
    expect(drawnAt(withFinding(base(), null), ON)).toEqual([])
    cleanup()
    expect(drawnAt(withFinding(base(), null), { fronted: false, frame: true })).toEqual([])
  })
  it('P6 the function itself, for every cell of the state it reads', () => {
    const cell = (v: View | null, olumiFronted: boolean): FindingSurface | null => findingSurfaceOf(v, { olumiFronted })
    expect([cell(base(), true), cell(withLead(base()), true), cell(base(), false),
      cell(noResult(base()), true), cell(withFinding(base(), null), true), cell(null, true)]).toEqual(['panel', null, 'question', 'question', null, null])
  })
})
