import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useCanvasStore, type ResultsState } from '../../../../canvas/store'
import { setPagePerson, setTeamFetch } from '../../../../olumiCore/team/api'
import { resetWrites } from '../../../../olumiCore/team/writes'
import type { View, ViewCard, ViewLink, ViewTurn } from '../../../client'
import { SAVED_NOT_SHOWN } from '../../../FigureEdit'
import { useDockFrontsOlumi } from '../../../findingSurface'
import { useViewStore } from '../../../store'
import { writes } from '../../../client'
import { useLaneInspector } from '../../edit/inspectorStore'
import { FramePage } from '../FramePage'
import { FrameOpener, FrameStage } from '../FrameStage'
import { useFrameStage } from '../useFrameStage'

vi.mock('../../../client', async (original) => {
  const real = await original<typeof import('../../../client')>()
  return { ...real, writes: { ...real.writes, move: vi.fn() } }
})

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
  setTeamFetch(null)
  setPagePerson(null)
  resetWrites()
  useFrameStage.setState({ open: false, armedFor: null })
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
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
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
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
    expect(screen.getByTestId('frame-card-count')).toHaveTextContent('0 cards')
    expect(screen.queryByTestId('frame-aims')).toBeNull()
    expect(screen.queryByTestId('frame-routes')).toBeNull()
  })

  const questionView = (edit?: NonNullable<View['model']>['question']['edit']) => {
    const { edit: _edit, ...question } = fx.model!.question
    return { ...viewOf([], { edit_base: 13, question: edit === undefined ? question : { ...question, edit } }), title: 'Original scenario title' }
  }

  it.each([null, undefined])('shows no question editor when question.edit is %s despite an edit base', (edit) => {
    const offered = questionView({ base: 13 })
    const { rerender } = page(offered)
    expect(screen.getByRole('button', { name: 'Edit question' })).toBeInTheDocument()
    const withheld = questionView(edit)
    act(() => setView(withheld))
    rerender(<FramePage view={withheld} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Question' })).toBeNull()
  })

  it.each(['failed', 'stopped'] as const)('shows no question editor for a first draft with draft.status = %s and model = null', (status) => {
    const view: View = {
      ...fx, version: null, proposal: null, model: null,
      draft: { status, reason: null, at: '2026-12-01T12:00:00Z' },
    }
    page(view)
    expect(screen.queryByTestId('frame-page')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Question' })).toBeNull()
  })

  it('shows no question editor on a blocked first draft with proposal.problem and model.question.edit = null', () => {
    const v = questionView(null)
    const view: View = {
      ...v, version: null,
      draft: { status: 'done', reason: null, at: '2026-12-01T12:00:00Z' },
      proposal: { id: 13, base: null, heading: 'Olumi proposes a change', on: 'new scenario', removed: null,
        problem: 'The model could not run.', marks: [], changes: [], groups: null, from: null },
      model: { ...v.model!, first_draft: true, edit_base: null },
    }
    page(view)
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.model!.question.text)
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Question' })).toBeNull()
  })

  it('a frozen View offers no question or aim editor', () => {
    const v = questionView({ base: 13 })
    v.model!.cards = [mine]
    page(v)
    expect(screen.getByRole('button', { name: 'Edit question' })).toBeInTheDocument()
    act(() => useViewStore.setState({ at: 1 }))
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.model!.question.text)
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull()
    expect(screen.queryByTestId('frame-edit-aim_mine')).toBeNull()
  })

  function LiveQuestion() {
    const view = useViewStore((s) => s.view)!
    return <FramePage view={view} onClose={() => undefined} />
  }

  it('saves only the person’s question on the base served by the question row and draws the re-read', async () => {
    const v = questionView({ base: 19 })
    const next = { ...v, model: { ...v.model!, question: { ...v.model!.question, text: 'What would shorten onboarding?' } } }
    const fetch = vi.fn(async (url: string, init?: RequestInit) => new Response(JSON.stringify(
      url === '/api/me' ? { me: null } : init?.method === 'POST' ? { version: 20, n: 2, receipt: 'question:20' } : next,
    ), { status: init?.method === 'POST' ? 201 : 200 }))
    setTeamFetch(fetch as unknown as typeof globalThis.fetch)
    setView(v)
    render(<LiveQuestion />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const input = screen.getByRole('textbox', { name: 'Question' })
    expect(input).toHaveValue('')
    expect(screen.queryByText('Use this wording')).toBeNull()
    fireEvent.change(input, { target: { value: next.model.question.text } })
    fireEvent.click(screen.getByRole('button', { name: 'Save question' }))
    await waitFor(() => expect(screen.getByTestId('frame-question')).toHaveTextContent(next.model.question.text))
    expect(fetch.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['GET', '/api/me'], ['POST', `/api/scenarios/${v.id}/question`], ['GET', `/api/scenarios/${v.id}/view?schema=3`],
    ])
    expect(JSON.parse(String(fetch.mock.calls[1]![1]?.body))).toEqual({ base: 19, text: next.model.question.text, op: expect.any(String) })
    expect(useViewStore.getState().view?.title).toBe(v.title)
  })

  it('closes an acknowledged question save despite a failed re-read and clears the warning on a successful refresh', async () => {
    const v = questionView({ base: 19 })
    const submitted = 'What would shorten onboarding?'
    const next: View = {
      ...v, version: { ...v.version!, id: 20, n: 2, label: 'Version 2' },
      model: { ...v.model!, edit_base: 20, question: { ...v.model!.question, edit: { base: 20 }, text: submitted } },
    }
    let serveSavedView = false
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/me') return new Response('{"me":null}')
      if (init?.method === 'POST') return new Response('{"version":20,"n":2,"receipt":"question:20"}', { status: 201 })
      return serveSavedView ? new Response(JSON.stringify(next)) : new Response('{"error":"The View is unavailable."}', { status: 503 })
    })
    setTeamFetch(fetch as unknown as typeof globalThis.fetch)
    setView(v)
    render(<LiveQuestion />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Question' }), { target: { value: submitted } })
    fireEvent.click(screen.getByRole('button', { name: 'Save question' }))

    expect((await screen.findByRole('alert')).textContent).toBe(SAVED_NOT_SHOWN)
    expect(useViewStore.getState().stale).toBe(true)
    expect(screen.queryByRole('textbox', { name: 'Question' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.model!.question.text)

    await act(async () => { await useViewStore.getState().refresh() })
    expect(screen.getByRole('alert').textContent).toBe(SAVED_NOT_SHOWN)

    serveSavedView = true
    await act(async () => { await useViewStore.getState().refresh() })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('frame-question')).toHaveTextContent(submitted)
    expect(screen.queryByRole('textbox', { name: 'Question' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveValue('')
  })

  it('keeps the person’s typing and shows Core’s question refusal verbatim', async () => {
    const words = 'This question changed. Read it again before rewording it.'
    const fetch = vi.fn(async (url: string) => url === '/api/me' ? new Response('{"me":null}') : new Response(JSON.stringify({ error: words }), { status: 409 }))
    setTeamFetch(fetch as unknown as typeof globalThis.fetch)
    const v = questionView({ base: 13 })
    page(v)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const input = screen.getByRole('textbox', { name: 'Question' })
    fireEvent.change(input, { target: { value: 'My question' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save question' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(words)
    expect(input).toHaveValue('My question')
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.model!.question.text)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/me', `/api/scenarios/${v.id}/question`])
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
  const mountStage = () => render(
    <>
      <FrameOpener />
      <div data-testid="view-canvas-root">
        <div data-testid="canvas-graph"><button type="button">Graph control</button></div>
        <button type="button">Canvas toolbar control</button>
        <aside data-testid="outputs-dock"><button type="button">Dock control</button></aside>
        <FrameStage />
      </div>
    </>,
  )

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

  it('opening the Frame from its opener moves focus to the decision heading', () => {
    const v = viewOf([mine])
    setView(v)
    useFrameStage.setState({ open: false, armedFor: v.id })
    mountStage()
    const opener = screen.getByTestId('frame-opener')
    opener.focus()
    fireEvent.click(opener)
    const heading = screen.getByTestId('frame-question')
    expect(heading).toHaveFocus()
    expect(heading).toHaveAttribute('tabindex', '-1')
  })

  it('an automatic open leaves focus where it was', () => {
    const v = viewOf([mine])
    setView({ ...v, model: null })
    mountStage()
    const dockControl = screen.getByRole('button', { name: 'Dock control' })
    dockControl.focus()
    expect(dockControl).toHaveFocus()
    expect(screen.queryByTestId('frame-stage')).toBeNull()
    act(() => setView(v))
    expect(screen.getByTestId('frame-stage')).toBeInTheDocument()
    expect(dockControl).toHaveFocus()
  })

  it('while the Frame stands, no canvas control is focusable, and Tab from the last Frame control reaches the dock, never a canvas control', async () => {
    const user = userEvent.setup()
    setView(viewOf([mine]))
    mountStage()
    const canvasControls = ['Graph control', 'Canvas toolbar control'].map((name) => screen.getByText(name))
    // JSDOM does not apply inert to focus. Assert each control inherits it and check Tab order separately.
    for (const control of canvasControls) expect(control.closest('[inert]')).not.toBeNull()
    const dock = screen.getByTestId('outputs-dock')
    expect(dock.closest('[inert]')).toBeNull()
    const explore = screen.getByTestId('frame-full-graph')
    explore.focus()
    await user.tab()
    expect(within(dock).getByRole('button', { name: 'Dock control' })).toHaveFocus()
    fireEvent.click(explore)
    for (const control of canvasControls) expect(control.closest('[inert]')).toBeNull()
  })

  it('closing the Frame returns focus to the opener', () => {
    const v = viewOf([mine])
    setView(v)
    useFrameStage.setState({ open: false, armedFor: v.id })
    mountStage()
    const opener = screen.getByTestId('frame-opener')
    opener.focus()
    fireEvent.click(opener)
    const explore = screen.getByTestId('frame-full-graph')
    explore.focus()
    fireEvent.click(explore)
    expect(screen.queryByTestId('frame-stage')).toBeNull()
    expect(opener).toHaveFocus()
    fireEvent.click(opener)
    const reopened = screen.getByTestId('frame-full-graph')
    reopened.focus()
    fireEvent.keyDown(reopened, { key: 'Escape' })
    expect(screen.queryByTestId('frame-stage')).toBeNull()
    expect(opener).toHaveFocus()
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

  it('omits the old read, forecast, path, next step, brief and context, keeps editing unavailable without an offer, and draws Core’s finding once', () => {
    const forecast = 'About 51% chance'
    const lead = 'Chance of reaching the aim'
    const finding = { text: 'The model finding', title: 'Current finding', figure: null, needs: null }
    const turn = answered({ lead: { opening: 'Opening reserved for the panel.', points: [] } })
    const v = viewOf([mine, { ...route, headline: { text: forecast, state: 'chance' } } as ViewCard], {
      edit_base: null, questions: [question], run: { ...fx.model!.run, lead, finding },
    })
    useFrameStage.getState().show()
    const { container } = page({ ...v, chat: [turn] })
    for (const id of ['frame-read', 'frame-finding', 'frame-path', 'frame-more', 'frame-edit-question', 'view-model-question']) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    const frame = within(screen.getByTestId('frame-page'))
    for (const words of [
      turn.said, turn.answer!.lead!.opening, turn.answer!.next.label, 'Ask the team about timing.', question.text,
      forecast, lead, 'Olumi’s read', 'Next step', 'Copy to share', 'Ask Olumi', 'Your brief',
      'Model context', 'Full graph', 'Add an aim', 'Add aim', 'Add a route', 'Add route', 'Use this wording',
    ]) expect(frame.queryByText(words)).toBeNull()
    const findingLine = frame.getByText(finding.text, { exact: true })
    expect(findingLine).toHaveAttribute('data-view', 'run.finding')
    expect([...container.querySelectorAll('[data-finding]')]).toEqual([screen.getByTestId('frame-question').nextElementSibling])
    expect(findingLine.parentElement).toHaveAttribute('data-finding', 'frame')
    expect(frame.queryByRole('button', { name: /edit|change/i })).toBeNull()
  })

  it('a bootstrap Version 1 opens the served figure edit and keeps a words aim as details', () => {
    const bar = card({ id: 'deadline_bar', family: 'quantity', bar_of: mine.id,
      figure: { text: '10 weeks', title: '10 weeks', edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    const held = viewOf([mine, bar, olumiAim, limit], { edit_base: null })
    const onClose = vi.fn()
    const { rerender } = page(held, onClose)
    expect(screen.getByText('10 weeks')).toHaveAttribute('data-view', 'deadline_bar.figure.text')
    expect(within(screen.getByTestId('frame-aims')).queryByRole('button', { name: /^(Edit|Details):/ })).toBeNull()
    expect(screen.queryByText('Set aside and edit')).toBeNull()
    const editable = {
      ...viewOf([mine, bar, olumiAim, limit], { edit_base: 13 }),
      proposal: null, version: { ...fx.version!, id: 13, n: 1, label: 'Version 1' },
    }
    act(() => setView(editable))
    rerender(<FramePage view={editable} onClose={onClose} />)
    const edit = screen.getByRole('button', { name: `Edit: ${mine.heading}` })
    expect(edit).toHaveTextContent(/^Edit$/)
    expect(edit).toHaveAttribute('data-view', `${bar.id}.figure.edit`)
    fireEvent.click(edit)
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: bar.id }, edit: 'value' })
    expect(onClose).toHaveBeenCalledOnce()
    const details = screen.getByRole('button', { name: `Details: ${olumiAim.heading}` })
    expect(details).toHaveTextContent(/^Details$/)
    expect(details).not.toHaveAttribute('data-view')
    fireEvent.click(details)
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

  // S4 red-first rows (pass card Core-only brief): the press reaches Core's own move route, and nothing renders without a served move.
  it('the Start click sends Core\'s served pre-mortem move once through the real write (writes.move), as the panel\'s MoveTap does', async () => {
    vi.mocked(writes.move).mockResolvedValue({ proposal: null })
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    const turn = answered({ next })
    const view = { ...viewOf([route], { questions: [question] }), chat: [turn, { ...turn, id: turn.id + 1, answer: null }] }
    page(view)
    const pass = screen.getByTestId('frame-pass')
    expect(pass).toHaveAttribute('data-view', 'chat.0.answer.next.move')
    expect(within(pass).getAllByRole('button').map((button) => button.textContent)).toEqual(['Start pre-mortem', 'Skip'])
    expect(pass).not.toHaveTextContent(/Aims|Question|Premise|Routes/)
    expect(screen.queryByText(next.label)).toBeNull()
    const start = within(pass).getByRole('button', { name: 'Start pre-mortem' })
    expect(start).toBeEnabled()
    await act(async () => { fireEvent.click(start) })
    expect(writes.move).toHaveBeenCalledTimes(1)
    expect(writes.move).toHaveBeenCalledWith(view.id, 'pre_mortem', next.at, expect.any(String))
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

  it('a served next_test is drawn on its route card whatever any chat or floor text contains', () => {
    const floorText = 'Ask a second team how long the same training takes.'
    const turn = answered({ answer: [{ text: `We could check this. ${testText}` }] })
    const option = card({ ...route, rows: [nextRow(testText), nextRow(floorText), nextRow(testText)] })
    const other = card({ ...route, id: 'opt_b', rows: [nextRow(testText)] })
    useDockFrontsOlumi.getState().set(true)
    page({
      ...viewOf([option, other]),
      chat: [turn],
      floor: [{ job: 42, at: '2026-12-01T12:00:00Z', by: 'Person', by_id: 'person', said: 'What else?', text: floorText }],
    })
    const firstRoute = within(screen.getByTestId('frame-route-opt_a'))
    expect(firstRoute.getByText(testText)).toHaveAttribute('data-view', 'opt_a.rows.0.next_test')
    expect(firstRoute.getByText(floorText)).toHaveAttribute('data-view', 'opt_a.rows.1.next_test')
    expect(within(screen.getByTestId('frame-route-opt_b')).getByText(testText)).toHaveAttribute('data-view', 'opt_b.rows.0.next_test')
  })

  it("two served premises with identical text and different ids both render; within a whose group they keep Core's order", () => {
    const sameText = 'Training takes time'
    const option = card({
      ...route,
      premises: [
        { id: 'z-theirs', text: 'A staff member is available', title: 'Staffing', olumi: null },
        { id: 'z-olumi', text: sameText, title: 'First estimate', olumi: OLUMI },
        { id: 'a-olumi', text: sameText, title: 'Second estimate', olumi: OLUMI },
        { id: 'a-theirs', text: 'Training can start in May', title: 'Timing', olumi: null },
      ],
      rests_on: [
        { id: 'z-olumi', label: 'This repeats the premise by id', whose: 'olumi', author: 'First estimate' },
        { id: 'm', label: 'Training sessions are shared', whose: 'mixed', author: 'Shared estimate' },
        { id: 'z-theirs', label: 'A staff member is available', whose: 'theirs', author: 'Staffing' },
        { id: 'a-theirs', label: 'Training can start in May', whose: 'theirs', author: 'Timing' },
      ],
    })
    page(viewOf([option]))
    const assumptions = within(screen.getByRole('list', { name: 'Assumptions to challenge' }))
    expect(assumptions.getAllByText(sameText).map((entry) => entry.getAttribute('data-view')))
      .toEqual(['opt_a.premises.1.text', 'opt_a.premises.2.text'])
    expect(assumptions.getAllByRole('listitem').map((item) => item.textContent))
      .toEqual([sameText, sameText, 'Training sessions are shared', 'A staff member is available', 'Training can start in May'])
  })

  it("each effect line's icon and text are one no-wrap leading group, with the text in a min-w-0 flex-1 span", () => {
    const causalText = 'More time spent on training reduces the hours available to handle incoming work in the first month.'
    const baseLink: ViewLink = { ...fx.model!.links[0]!, from: route.id, to: mine.id, role: 'effect', causal: null, effect: null }
    const links: ViewLink[] = [
      { ...baseLink, causal: {
        sign: 'decreases', of: 'choosing_from', target: mine.heading, disputed: false, author: null, text: causalText,
        strength: { state: 'in_words', figure: null, low: null, likely: null, high: null, unit: null, per: null, share: null, relative_to: null },
      } },
      { ...baseLink, to: limit.id, label: 'More cover', effect: { text: 'Two extra shifts', title: 'Expected cover', figure: '2' } },
    ]
    page(viewOf([route, mine, limit], { links }))
    const lines = [...screen.getByTestId('frame-route-opt_a').querySelectorAll('[data-view$=".role"]')]
    expect(lines).toHaveLength(2)
    for (const line of lines) {
      expect(line).toHaveClass('flex', 'flex-nowrap', 'items-start')
      expect(line.children).toHaveLength(2)
      const [icon, text] = Array.from(line.children)
      expect(icon).toHaveClass('shrink-0')
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(text!.tagName).toBe('SPAN')
      expect(text).toHaveClass('min-w-0', 'flex-1', 'break-words')
    }
    expect(lines[0]!.lastElementChild).toHaveTextContent(causalText)
    expect(lines[1]!.lastElementChild).toHaveTextContent('Spend cap More cover Two extra shifts')
  })
})
