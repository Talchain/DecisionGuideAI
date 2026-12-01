import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { askAi, askAiStage } from '../../../../canvas/conversation/askAi'
import { useCanvasStore, type ResultsState } from '../../../../canvas/store'
import type { View, ViewCard, ViewLink, ViewTurn } from '../../../client'
import { useDockFrontsOlumi } from '../../../findingSurface'
import { useViewStore } from '../../../store'
import { takeMove, ViewConversation } from '../../../ViewChat'
import { useLaneInspector } from '../../edit/inspectorStore'
import { FramePage } from '../FramePage'
import { FrameOpener, FrameStage } from '../FrameStage'
import { useFrameStage } from '../useFrameStage'

vi.mock('../../../../canvas/conversation/askAi', async (original) => ({
  ...await original<typeof import('../../../../canvas/conversation/askAi')>(),
  askAi: vi.fn(),
}))
vi.mock('../../../ViewChat', async (original) => ({
  ...await original<typeof import('../../../ViewChat')>(),
  takeMove: vi.fn(),
}))

const fx: View = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/r5/effects.view3.json'), 'utf8'))
const base = fx.model!.cards.find((c) => c.family === 'goal')!
const card = (over: Record<string, unknown>): ViewCard => ({ ...base, olumi: null, bound: null, author: null, premises: [], rests_on: [], rows: [], figure: null, ...over } as unknown as ViewCard)
const OLUMI = { glyph: '◆', title: 'Proposed by Olumi' }
const bound = (text: string, olumi: typeof OLUMI | null, measured = true) => ({ text, title: text, olumi, measured })
const viewOf = (cards: ViewCard[], over: Record<string, unknown> = {}): View => ({ ...fx, model: { ...fx.model!, cards, ...over } } as unknown as View)
const mine = card({ id: 'aim_mine', family: 'goal', heading: 'Pay back within 12 months', bound: null, author: { by: 'person', text: 'Your words', title: '' } })
const olumiAim = card({ id: 'aim_olumi', family: 'goal', heading: 'Payback time within one year', olumi: OLUMI, bound: bound('at most 1 year', OLUMI) })
const limit = card({ id: 'lim_cap', family: 'limit', heading: 'Spend cap', bound: bound('at most £5,000', OLUMI), author: { by: 'person', text: 'Olumi’s wording of what you said', title: '' } })
const route = card({ id: 'opt_a', family: 'option', heading: 'Carry on as now', olumi: OLUMI })


const first = fx.chat[0]!
const testText = 'One missing input: an answer to ‘How long does training take?’'
const answered = (over: Partial<NonNullable<ViewTurn['answer']>> = {}): ViewTurn => ({
  ...first,
  said: 'An example brief.',
  answer: {
    ...first.answer!,
    answer: [{ text: 'Capacity depends on training.' }],
    why: [],
    lead: undefined,
    next: { ...first.answer!.next, move: 'other_method', label: 'Confirm timing', text: [{ text: 'Ask the team about timing.' }] },
    ...over,
  },
})

const setView = (view: View) => useViewStore.setState({ sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
const page = (view: View, onClose = vi.fn()) => {
  setView(view)
  return render(<FramePage view={view} onClose={onClose} />)
}

beforeEach(() => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  useFrameStage.setState({ open: false, armedFor: null })
  useLaneInspector.setState({ current: null })
})
afterEach(() => {
  cleanup()
  useDockFrontsOlumi.getState().set(false)
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('the Frame page', () => {
  it('binds the decision, aims, routes and Explore to their fields', () => {
    const v = viewOf([mine, limit, route, card({ id: 'f1', family: 'quantity', heading: 'A factor' })])
    const onClose = vi.fn()
    page(v, onClose)
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.model!.question.text)
    expect(screen.getByTestId('frame-question')).toHaveAttribute('data-view', 'model.question.text')
    expect(screen.getByTestId('frame-question')).toHaveClass('text-lg')
    expect(screen.getByTestId('frame-card-aim_mine')).toHaveTextContent(mine.heading)
    expect(screen.getByTestId('frame-card-lim_cap')).toHaveTextContent(limit.heading)
    expect(screen.getByTestId('frame-route-opt_a')).toHaveTextContent(route.heading)
    expect(screen.queryByText('A factor')).toBeNull()
    expect(screen.getByTestId('frame-card-count')).toHaveTextContent('4 cards')
    expect(screen.getByTestId('frame-card-count')).toHaveAttribute('data-view', 'model.cards')
    expect(screen.getByTestId('frame-routes')).toHaveClass('grid-cols-2')
    const explore = screen.getByRole('button', { name: 'Explore the model' })
    expect(explore).toHaveAttribute('data-testid', 'frame-full-graph')
    expect(explore).toHaveClass('bg-success')
    fireEvent.click(explore)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('uses the scenario title when the question is blank and counts an empty model', () => {
    const v = { ...viewOf([], { question: { ...fx.model!.question, text: ' ' } }), title: 'Original scenario title' }
    page(v)
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.title)
    expect(screen.getByTestId('frame-question')).toHaveAttribute('data-view', 'title')
    expect(screen.getByTestId('frame-card-count')).toHaveTextContent('0 cards')
    expect(screen.queryByTestId('frame-aims')).toBeNull()
    expect(screen.queryByTestId('frame-routes')).toBeNull()
  })

  it('an Olumi bound on the person\'s own card is marked on the bound alone (not on the card, and no "yours")', () => {
    page(viewOf([limit]))
    const c = screen.getByTestId('frame-card-lim_cap')
    expect(c).not.toHaveAttribute('data-olumi-card')
    expect(c.querySelector('[data-frame="heading"] [data-olumi-mark], [data-frame="heading"] [data-person-mark]')).toBeNull()
    expect(c.querySelector('[data-frame="bound"] [data-olumi-mark]')).not.toBeNull()
    expect(c.querySelector('[data-person-mark]')).toBeNull()
    expect(within(c).getByText('at most £5,000')).toBeInTheDocument()
  })
  it('the person\'s aim and Olumi\'s aim are both shown, each with its own mark, never merged; an aim with no bound draws no bound line (PL a350f889)', () => {
    page(viewOf([mine, olumiAim]))
    const a = screen.getByTestId('frame-card-aim_mine'), o = screen.getByTestId('frame-card-aim_olumi')
    expect(screen.getByTestId('frame-aims').querySelectorAll('li')).toHaveLength(2)
    expect(a.textContent).toContain('Pay back within 12 months'); expect(o.textContent).toContain('Payback time within one year')
    expect(a.querySelector('[data-person-mark]')).not.toBeNull(); expect(a.querySelector('[data-olumi-mark]')).toBeNull()
    expect(a.querySelector('[data-frame="bound"]')).toBeNull()
    expect(o).toHaveAttribute('data-olumi-card'); expect(o.querySelector('[data-olumi-mark]')).not.toBeNull(); expect(o.querySelector('[data-person-mark]')).toBeNull()
    expect(a.querySelector('[data-person-mark]')!.getAttribute('aria-label')).toBe('Your words')
  })
})

describe('an Olumi bound is marked on the bound alone whether or not it is measured', () => {
  it('measured or not, the bound line is Core\'s own words with the mark on Olumi\'s bounds alone (PL a350f889)', () => {
    const unmeasured = card({ id: 'lim_u', family: 'limit', heading: 'Cap', bound: bound('hidden words', OLUMI, false) })
    const plain = card({ id: 'lim_p', family: 'limit', heading: 'Cap two', bound: bound('hidden words', null, false) })
    page(viewOf([limit, unmeasured, plain]))
    const at = (id: string) => screen.getByTestId(`frame-card-${id}`).querySelector('[data-frame="bound"]')!
    expect(at('lim_cap').textContent).toBe('at most £5,000'); expect(at('lim_cap').querySelector('[data-olumi-mark]')).not.toBeNull()
    expect(at('lim_u').textContent).toBe('hidden words'); expect(at('lim_u').querySelector('[data-olumi-mark]')).not.toBeNull()
    expect(at('lim_p').textContent).toBe('hidden words'); expect(at('lim_p').querySelector('[data-olumi-mark]')).toBeNull()
  })
})

describe('the Question frame says Core\'s bound words (PL a350f889)', () => {
  it('draws the bound text verbatim whenever Core supplies a bound', () => {
    const uncheckedLimit = 'at most £5,000; not checked yet: nothing in the model is counted against it'
    page(viewOf([
      card({ id: 'aim_waiting', family: 'goal', bound: bound('needs a target', null, false) }),
      card({ id: 'aim_budget', family: 'goal', bound: bound('£40,000', null, false) }),
      card({
        id: 'budget_bar', family: 'quantity', bar_of: 'aim_budget',
        figure: { text: '£40,000', title: '£40,000', edit: { prompt: 'New figure', ask: 'Type a new figure.' } },
      }),
      card({ id: 'limit_unchecked', family: 'limit', bound: bound(uncheckedLimit, null, false) }),
      card({ id: 'aim_words', family: 'goal', bound: bound('kept in words, not measured', null, false) }),
      card({ id: 'aim_measured', family: 'goal', bound: bound('at least 20%', null) }),
      card({ id: 'aim_no_bound', family: 'goal', bound: null }),
    ]))
    const cardAt = (id: string) => screen.getByTestId(`frame-card-${id}`)
    const boundAt = (id: string) => cardAt(id).querySelector('[data-frame="bound"]')
    expect(boundAt('aim_waiting')?.textContent).toBe('needs a target')
    expect(boundAt('aim_budget')?.textContent).toBe('£40,000')
    expect(cardAt('aim_budget').textContent).not.toContain('kept in words')
    expect(cardAt('aim_budget').textContent).not.toContain('chance')
    expect(boundAt('limit_unchecked')?.textContent).toBe(uncheckedLimit)
    expect(boundAt('aim_words')?.textContent).toBe('kept in words, not measured')
    expect(boundAt('aim_measured')?.textContent).toBe('at least 20%')
    expect(boundAt('aim_no_bound')).toBeNull()
  })
})

describe('the stage', () => {
  const setView = (v: View) => useViewStore.setState({ uuid: 'u', sid: v.id, view: v, status: 'ready', error: null, stale: false, at: null })
  it('opens once when the scenario loads with a model; Explore the model hides it; the opener brings it back and is pressed', () => {
    setView(viewOf([mine]))
    render(<><FrameOpener /><FrameStage /></>)
    expect(screen.getByTestId('frame-stage')).toBeInTheDocument()
    expect(screen.getByTestId('frame-opener')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByTestId('frame-full-graph'))
    expect(screen.queryByTestId('frame-stage')).toBeNull()
    fireEvent.click(screen.getByTestId('frame-opener'))
    expect(screen.getByTestId('frame-stage')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('frame-stage')).toBeNull()
  })
})

describe('Framing v3', () => {
  const setWithheldRun = () => useCanvasStore.setState({
    hasCompletedFirstRun: true,
    analysisFreshness: { freshness: 'fresh', freshnessReason: 'graph_hash_match' },
    analysisFreshnessDirty: false,
    results: {
      status: 'complete',
      progress: 100,
      report: {
        inference_warnings: [{ code: 'GOAL_FIGURES_TARGET_NOT_TESTABLE', message: 'Figures withheld.' }],
      } as unknown as ResultsState['report'],
    },
  })
  afterEach(() => {
    const { hasCompletedFirstRun, analysisFreshness, analysisFreshnessDirty, results } = useCanvasStore.getInitialState()
    useCanvasStore.setState({ hasCompletedFirstRun, analysisFreshness, analysisFreshnessDirty, results })
  })

  const nextRow = (text: string) => ({ kind: 'none', aim_id: mine.id, text: 'Not calculated', title: 'Not calculated', next_test: text })
  const question = {
    id: 'offered-deadline', text: 'Is 31 March your deadline?', about: null, role: 'due', unit: 'day',
    choices: [{ id: 'c1', label: '31 March', value: 90 }, { id: 'c2', label: 'Something else', value: null }],
  }

  it('omits the old read, forecast, path, next step, brief, context and editing shortcuts', () => {
    const forecast = 'About 51% chance'
    const lead = 'Chance of reaching the aim'
    const finding = { text: 'The model finding', title: 'Current finding', figure: null, needs: null }
    const turn = answered({ lead: { opening: 'Opening reserved for the panel.', points: [] } })
    const v = viewOf([mine, { ...route, headline: { text: forecast, state: 'chance' } } as ViewCard], {
      edit_base: null, questions: [question], run: { ...fx.model!.run, lead, finding },
    })
    page({ ...v, chat: [turn] })
    for (const id of ['frame-read', 'frame-finding', 'frame-path', 'frame-more', 'frame-edit-question', 'view-model-question']) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    const frame = within(screen.getByTestId('frame-page'))
    for (const words of [
      turn.said, turn.answer!.lead!.opening, turn.answer!.next.label, 'Ask the team about timing.', question.text,
      forecast, lead, finding.text, 'Olumi’s read', 'Next step', 'Copy to share', 'Ask Olumi', 'Your brief',
      'Model context', 'Full graph', 'Add an aim', 'Add aim', 'Add a route', 'Add route', 'Use this wording',
    ]) expect(frame.queryByText(words)).toBeNull()
    expect(frame.queryByRole('button', { name: /edit|change/i })).toBeNull()
  })

  it('opens the editable bar for a figure aim and details for a words aim only on an edit base', () => {
    const bar = card({ id: 'deadline_bar', family: 'quantity', bar_of: mine.id,
      figure: { text: '10 weeks', title: '10 weeks', edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    const held = viewOf([mine, bar, olumiAim, limit], { edit_base: null })
    const onClose = vi.fn()
    const { rerender } = page(held, onClose)
    expect(screen.getByText('10 weeks')).toHaveAttribute('data-view', 'deadline_bar.figure.text')
    expect(within(screen.getByTestId('frame-aims')).queryByRole('button', { name: /^Edit:/ })).toBeNull()
    expect(screen.queryByText('Set aside and edit')).toBeNull()
    const editable = viewOf([mine, bar, olumiAim, limit], { edit_base: 13 })
    act(() => setView(editable))
    rerender(<FramePage view={editable} onClose={onClose} />)
    fireEvent.click(screen.getByTestId(`frame-edit-${mine.id}`))
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: bar.id }, edit: 'value' })
    expect(onClose).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByTestId(`frame-edit-${olumiAim.id}`))
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: olumiAim.id } })
    expect(useLaneInspector.getState().current).not.toHaveProperty('edit')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('shows route sets and outgoing effects before Olumi and mixed premises, then the served observation', () => {
    const option = card({
      ...route,
      headline: { state: 'chance', text: 'About 51% chance', rank: 1 },
      sets: [{ id: 's1', lever: 'factor', label: 'People on the team', figure: { text: '2 people', title: '2 people' }, whose: 'olumi', author: 'Olumi’s estimate' }],
      premises: [{ id: 'p1', text: 'Existing capacity', olumi: null, title: 'Team’s figure' },
        { id: 'p2', text: 'Training takes time', olumi: OLUMI, title: 'Olumi’s estimate' }],
      rests_on: [{ id: 'm', label: 'Shared training range', whose: 'mixed', author: 'A shared estimate' },
        { id: 'p1', label: 'Existing capacity', whose: 'theirs', author: 'Team’s figure' }],
      rows: [nextRow(testText)],
    })
    const baseLink: ViewLink = { ...fx.model!.links[0]!, causal: null, effect: null }
    const links: ViewLink[] = [
      { ...baseLink, from: route.id, to: mine.id, role: 'effect', label: 'More cover' },
      { ...baseLink, from: route.id, to: limit.id, role: 'reason', label: 'Unrelated reason' },
      { ...baseLink, from: limit.id, to: route.id, role: 'effect', label: 'Incoming effect' },
    ]
    const emptyRoute = card({ id: 'opt_b', family: 'option', heading: 'Try a pilot' })
    page(viewOf([option, emptyRoute, mine, limit], { links }))
    const drawn = screen.getByTestId('frame-route-opt_a')
    expect(drawn.firstElementChild).toHaveTextContent(route.heading)
    expect(drawn).not.toHaveTextContent(/chance|51%|rank|best/i)
    expect(drawn.querySelector('[data-view="opt_a.olumi.title"] [data-olumi-mark]')).toBeInTheDocument()
    expect(Array.from(drawn.children).slice(1).map((section) => section.getAttribute('data-frame'))).toEqual(['changes', 'assumptions', 'observation'])
    expect(within(drawn).getByText('People on the team')).toHaveAttribute('data-view', 'opt_a.sets.0.label')
    expect(within(drawn).getByText('2 people')).toHaveAttribute('data-view', 'opt_a.sets.0.figure.text')
    expect(drawn.querySelector('[data-view="opt_a.sets.0.whose"] [data-olumi-mark]')).toBeInTheDocument()
    expect(within(drawn).getByText('More cover')).toHaveAttribute('data-view', 'model.links.0.label')
    expect(drawn).not.toHaveTextContent(/Unrelated reason|Incoming effect/)
    const assumptions = within(drawn).getByRole('list', { name: 'Assumptions to challenge' })
    expect(within(assumptions).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Training takes time', 'Shared training range', 'Existing capacity'])
    expect(within(assumptions).getByText('Training takes time')).toHaveAttribute('data-view', 'opt_a.premises.1.text')
    const mixed = within(assumptions).getByText('Shared training range')
    expect(mixed).toHaveAttribute('data-view', 'opt_a.rests_on.m.label')
    expect(mixed.closest('li')?.querySelectorAll('[data-olumi-mark], [data-person-mark]')).toHaveLength(2)
    expect(within(drawn).getByText(testText)).toHaveAttribute('data-view', 'opt_a.rows.0.next_test')
    expect(screen.getByTestId('frame-route-opt_b').children).toHaveLength(1)
  })

  it('offers only the served pre-mortem move and Skip, and leaves its Core words in the panel', async () => {
    vi.mocked(takeMove).mockResolvedValue(true)
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    const turn = answered({ next })
    const view = { ...viewOf([route], { questions: [question] }), chat: [turn, { ...turn, id: turn.id + 1, answer: null }] }
    page(view)
    act(() => useViewStore.setState({ sid: null }))
    const pass = screen.getByTestId('frame-pass')
    expect(pass).toHaveAttribute('data-view', 'chat.0.answer.next.move')
    expect(within(pass).getAllByRole('button').map((button) => button.textContent)).toEqual(['Start pre-mortem', 'Skip'])
    expect(pass).not.toHaveTextContent(/Aims|Question|Premise|Routes/)
    expect(screen.queryByText(next.label)).toBeNull()
    const start = within(pass).getByRole('button', { name: 'Start pre-mortem' })
    expect(start).toBeDisabled()
    act(() => useViewStore.setState({ sid: view.id }))
    await act(async () => { fireEvent.click(start) })
    expect(takeMove).toHaveBeenCalledWith(turn.id, next)
    expect(askAi).not.toHaveBeenCalled()
  })

  it('uses the registered ask as UI chrome when Core supplies no pre-mortem move, and Skip sends nothing', () => {
    setWithheldRun()
    vi.mocked(askAi).mockReturnValue('sent')
    const v = { ...viewOf([mine, route], { questions: [question] }), chat: [answered()] }
    page(v)
    let pass = screen.getByTestId('frame-pass')
    expect(pass).not.toHaveAttribute('data-view')
    expect(within(pass).getAllByRole('button').map((button) => button.textContent)).toEqual(['Ask for a pre-mortem', 'Skip'])
    expect(pass).not.toHaveTextContent(/Aims|Question|Premise|Routes/)
    fireEvent.click(within(pass).getByRole('button', { name: 'Skip' }))
    expect(screen.queryByTestId('frame-pass')).toBeNull()
    expect(askAi).not.toHaveBeenCalled()
    cleanup()
    page(v)
    pass = screen.getByTestId('frame-pass')
    fireEvent.click(within(pass).getByRole('button', { name: 'Ask for a pre-mortem' }))
    expect(askAi).toHaveBeenCalledWith({ intent: 'pre-mortem', pressId: 'agent-next-pre-mortem' })
  })

  it('hides the ask when the live stage has no typed pre-mortem press and Core supplies no move', () => {
    setWithheldRun()
    page({ ...viewOf([route]), chat: [answered()] })
    expect(screen.getByRole('button', { name: 'Ask for a pre-mortem' })).toBeInTheDocument()
    act(() => useCanvasStore.setState({ analysisFreshnessDirty: true }))
    expect(askAiStage()).toBe('stale')
    expect(screen.queryByTestId('frame-pass')).toBeNull()
  })

  // S4 red-first rows (pass card Core-only brief): the press reaches Core's own move route, and nothing renders without a served move.
  it('the Start click reaches takeMove once with the served turn and move', async () => {
    vi.mocked(takeMove).mockResolvedValue(true)
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true }
    const turn = answered({ next })
    page({ ...viewOf([route]), chat: [turn] })
    const start = within(screen.getByTestId('frame-pass')).getByRole('button', { name: 'Start pre-mortem' })
    expect(start).toBeEnabled()
    await act(async () => { fireEvent.click(start) })
    expect(takeMove).toHaveBeenCalledTimes(1)
    expect(takeMove).toHaveBeenCalledWith(turn.id, next)
  })

  it('renders no pass card and no pre-mortem words when Core serves no pre-mortem move', () => {
    setWithheldRun()
    page({ ...viewOf([mine, route]), chat: [answered()] })
    expect(screen.queryByTestId('frame-pass')).toBeNull()
    expect(screen.getByTestId('frame-page')).not.toHaveTextContent(/pre-mortem/i)
  })

  it('hides the pass without an option card even when Core serves a pre-mortem move', () => {
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true }
    page({ ...viewOf([mine]), chat: [answered({ next })] })
    expect(screen.queryByTestId('frame-pass')).toBeNull()
  })

  it('never shows the word Premise in the Frame', () => {
    const option = card({ ...route, premises: [{ id: 'p1', text: 'Training takes time', olumi: OLUMI, title: 'Olumi’s estimate' }] })
    page(viewOf([mine, option]))
    const frame = screen.getByTestId('frame-page')
    expect(within(frame).getByText('Training takes time')).toBeInTheDocument()
    expect(frame).not.toHaveTextContent(/\bPremise\b/i)
  })

  it('says the shared observation once when the Olumi panel is visible', () => {
    const turn = answered({ answer: [{ text: testText }] })
    const v = { ...viewOf([card({ ...route, rows: [nextRow(testText)] })]), chat: [turn] }
    setView(v)
    useDockFrontsOlumi.getState().set(true)
    render(<><FramePage view={v} onClose={vi.fn()} /><ViewConversation chat={v.chat} /></>)
    const frame = screen.getByTestId('frame-page')
    expect(within(frame).queryByText(testText)).toBeNull()
    expect(screen.getAllByText(testText)).toHaveLength(1)
    expect(within(frame).queryByText(turn.answer!.next.label)).toBeNull()
  })
})
