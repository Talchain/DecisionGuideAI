import { lookType } from '../../../../styles/typography'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../../../../canvas/ToastContext'
import { useCanvasStore, type ResultsState } from '../../../../canvas/store'
import { setTeamFetch } from '../../../../olumiCore/team/api'
import type { View, ViewCard, ViewModel, ViewTurn } from '../../../client'
import { type SessionMethod } from '../../../layout'
import { useViewStore } from '../../../store'
import { writes } from '../../../client'
import { moveKey, useViewChat } from '../../../ViewChat'
import { useLaneInspector } from '../../edit/inspectorStore'
import { LaneInspector } from '../../edit/LaneInspector'
import { FramePage } from '../FramePage'
import { FrameOpener, FrameStage } from '../FrameStage'
import { useFrameStage } from '../useFrameStage'

vi.mock('../../../client', async (original) => {
  const real = await original<typeof import('../../../client')>()
  return { ...real, writes: { ...real.writes, method: vi.fn(), move: vi.fn() } }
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
type ModelQuestions = NonNullable<ViewModel['questions']>
const question: ModelQuestions[number] = {
  id: 'offered-deadline', text: 'Is 31 March your deadline?', about: null, role: 'due', unit: 'day',
  // CHANGED BY DESIGN (DL GO 5 Dec, schema reconcile): c2 "Something else" with no figure replaced by a second figure, as the schema now types it; Core Strip C4a 93c93fc1e deleted the deadline/bar/level offer arms, their "Something else" and c3 (Paul YES Q1/Q2); Core serves choices on a value question only (app/answers.ts choiceFigures).
  choices: [{ id: 'c1', label: '31 March', value: 90 }, { id: 'c2', label: '30 April', value: 120 }],
}


const first = fx.chat[0]!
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
  useFrameStage.setState({ open: false, armedFor: null })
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
    expect(screen.getByTestId('frame-question')).toHaveClass(lookType.heading)
    expect(screen.getByTestId('frame-card-aim_mine')).toHaveTextContent(mine.heading)
    expect(screen.getByTestId('frame-card-lim_cap')).toHaveTextContent(limit.heading)
    expect(screen.getByTestId('frame-route-opt_a')).toHaveTextContent(route.heading)
    expect(screen.queryByText('A factor')).toBeNull()
    expect(screen.getByTestId('frame-card-count')).toHaveTextContent(/^4 cards · your edits carry into the model$/)
    expect(screen.getByTestId('frame-card-count')).toHaveAttribute('data-view', 'model.cards')
    expect(screen.getByTestId('frame-routes')).toHaveClass('grid-cols-2', 'items-stretch')
    const explore = screen.getByRole('button', { name: 'Explore the model' })
    expect(explore).toHaveAttribute('data-testid', 'frame-full-graph')
    expect(explore).toHaveClass('bg-success')
    fireEvent.click(explore)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('R2 shows the aim and route counts in their section headings', () => {
    page(viewOf([mine, olumiAim, limit, route]))

    const aimsSection = screen.getByTestId('frame-aims').closest('section')!
    const aimsHeading = within(aimsSection).getByRole('heading', { level: 3, name: 'What success means 3' })
    expect(aimsHeading).toHaveTextContent(/^What success means 3$/)
    expect(within(aimsHeading).getByText('3', { selector: 'span' }).parentElement).toBe(aimsHeading)

    const routesSection = screen.getByTestId('frame-routes').closest('section')!
    const routesHeading = within(routesSection).getByRole('heading', { level: 3, name: 'Options 1' })
    // CHANGED BY DESIGN (one word: option, Paul 3 Dec)
    expect(routesHeading).toHaveTextContent(/^Options 1$/)
    expect(within(routesHeading).getByText('1', { selector: 'span' }).parentElement).toBe(routesHeading)
  })

  it('R3 uses coloured family markers for goals and routes without their registry icons', () => {
    page(viewOf([mine, limit, route]))

    const aims = screen.getByTestId('frame-aims')
    const routes = screen.getByTestId('frame-routes')
    const goalRow = within(aims).getByTestId(`frame-card-${mine.id}`)
    const routeRow = within(routes).getByTestId(`frame-route-${route.id}`)
    expect(goalRow.querySelector(`[data-view="${mine.id}.family"]`)).toHaveClass('bg-goal')
    expect(routeRow.querySelector(`[data-view="${route.id}.family"]`)).toHaveClass('bg-option')

    // OkIcon only sets a test ID when supplied. The goal and option registry glyphs render as Target and Split.
    const familyIcons = '[data-icon="goal"], [data-icon="option"], svg.lucide-target, svg.lucide-split'
    expect(aims.querySelector(familyIcons)).toBeNull()
    expect(routes.querySelector(familyIcons)).toBeNull()
  })

  it('R4 keeps the goal heading in a wrapping row with a 12rem flex basis', () => {
    page(viewOf([mine]))

    const row = screen.getByTestId(`frame-card-${mine.id}`)
    expect(row.tagName).toBe('LI')
    const heading = row.querySelector('[data-frame="heading"]')
    expect(heading?.parentElement).toHaveClass('flex-wrap', 'py-2')
    expect(heading).toHaveClass('grow', 'shrink', 'basis-48')
  })

  it('R5 lets the bound shrink from its natural width and preserves the heading flex basis', () => {
    page(viewOf([limit]))

    const row = screen.getByTestId(`frame-card-${limit.id}`)
    expect(row.querySelector('[data-frame="bound"]')).toHaveClass('flex-[0_1_auto]', 'min-w-0')
    const heading = row.querySelector('[data-frame="heading"]')
    expect(heading).toBeInTheDocument()
    expect(heading).not.toHaveClass('flex-1')
  })

  it('uses the scenario title when the question is blank and counts an empty model', () => {
    const v = { ...viewOf([], { question: { ...fx.model!.question, text: ' ' } }), title: 'Original scenario title' }
    page(v)
    expect(screen.getByTestId('frame-question')).toHaveTextContent(v.title)
    expect(screen.getByTestId('frame-question')).toHaveAttribute('data-view', 'title')
    expect(screen.getByTestId('frame-card-count')).toHaveTextContent(/^0 cards · your edits carry into the model$/)
    expect(screen.queryByTestId('frame-aims')).toBeNull()
    expect(screen.queryByTestId('frame-routes')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add an aim' })).toBeNull()
    // CHANGED BY DESIGN (one word: option, Paul 3 Dec)
    expect(screen.getByRole('button', { name: 'Add an option' })).not.toHaveAttribute('aria-disabled')
  })

  it('uses singular card in the footer when the View serves one card', () => {
    page(viewOf([mine]))
    expect(screen.getByTestId('frame-card-count')).toHaveTextContent(/^1 card · your edits carry into the model$/)
  })

  it('attributes an Olumi bound and the person’s card separately', () => {
    page(viewOf([limit]))
    const c = screen.getByTestId('frame-card-lim_cap')
    expect(c).not.toHaveAttribute('data-olumi-card')
    expect(c.querySelector('[data-frame="heading"] [data-olumi-mark], [data-frame="heading"] [data-person-mark]')).toBeNull()
    expect(c.querySelector('[data-frame="bound"] [data-olumi-mark]')).not.toBeNull()
    expect(c.querySelector('[data-view="lim_cap.author"] [data-person-mark]')).not.toBeNull()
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
    // An actionable row is one keyboard stop, so its marks are decorative and the row carries the authorship.
    expect(within(a).getByRole('button', { name: /^Details: / }).getAttribute('aria-description')).toContain('Your words')
  })
})

// DELETED BY DESIGN (PL 13:51, DL): 'the Frame goal’s offered deadline' rows D1 "shows exactly one confirmation chip after the bound",
// D2 "hides the chip when …" (3 cases) and D3 "requests the question by id when the chip is clicked", with the chip (FramePage.tsx). Core Strip
// C4a 93c93fc1e serves choices on a `value` question only (app/answers.ts choiceFigures), so a `due` question with a c1 choice, the chip's one
// condition, never reaches the View: these rows passed only on a fixture Core cannot emit.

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

  it('keeps the route available and shows disabled Frame actions on a held view', async () => {
    const forecast = 'About 51% chance'
    const lead = 'Chance of reaching the aim'
    const heldReason = 'Review the wording Olumi proposed before editing this model.'
    const finding = { text: 'The model finding', title: 'Current finding', figure: null, needs: null }
    const turn = answered({ lead: { opening: 'Opening reserved for the panel.', points: [] } })
    const v = viewOf([mine, { ...route, headline: { text: forecast, state: 'chance' } } as ViewCard], {
      edit_base: null, questions: [question], run: { ...fx.model!.run, lead, finding },
    })
    useFrameStage.getState().show()
    const onClose = vi.fn()
    const { container } = page({
      ...v, chat: [turn], model_words: { ...v.model_words, withdrawnHeld: heldReason },
      proposal: { id: 7, base: 6, heading: 'A held change', on: 'the model', removed: null, problem: null, marks: [], changes: [], groups: null, from: null },
    }, onClose)
    // CHANGED BY DESIGN (Frame actions, Paul 3 Dec + DL ruling): add controls and the decision pencil stay visible while held.
    for (const id of ['frame-read', 'frame-finding', 'frame-path', 'frame-more', 'view-model-question']) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    const frame = within(screen.getByTestId('frame-page'))
    for (const words of [
      turn.said, turn.answer!.lead!.opening, turn.answer!.next.label, 'Ask the team about timing.', question.text,
      lead, 'Olumi’s read', 'Next step', 'Copy to share', 'Ask Olumi', 'Your brief',
      'Model context', 'Full graph', 'Add aim', 'Add route', 'Use this wording',
    ]) expect(frame.queryByText(words)).toBeNull()
    expect(frame.queryByTestId('frame-edit-question')).toBeNull()
    expect(frame.queryByRole('button', { name: 'Add an aim' })).toBeNull()
    // CHANGED BY DESIGN (one word: option, Paul 3 Dec)
    const addRoute = frame.getByRole('button', { name: 'Add an option' })
    expect(addRoute).toHaveAttribute('aria-disabled', 'true')
    const user = userEvent.setup()
    await user.hover(addRoute)
    expect((await screen.findByRole('tooltip')).textContent).toBe(heldReason)
    await user.click(addRoute)
    expect(useLaneInspector.getState().current).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(within(frame.getByTestId('frame-route-opt_a')).getByText(forecast, { exact: true })).toBeVisible()
    // The route carries a chance, so the finding (which names chances) is not drawn on the Frame; the no-result Frame finding is findingSurface.spec P3.
    expect(frame.queryByText(finding.text, { exact: true })).toBeNull()
    expect(container.querySelectorAll('[data-finding]')).toHaveLength(0)
    expect(within(frame.getByTestId('frame-aims')).queryByRole('button', { name: /^(Edit|Details):/ })).toBeNull()
  })

  it('shows unavailable actions without a promise and takes no action on press', async () => {
    const request = vi.fn(async () => new Response(null, { status: 500 }))
    setTeamFetch(request)
    const onClose = vi.fn()
    page(viewOf([mine, limit, route]), onClose)
    const row = within(screen.getByTestId(`frame-card-${mine.id}`))
    expect(screen.queryByRole('button', { name: 'Edit the decision' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add an aim' })).toBeNull()
    expect(row.getByText('No target set')).not.toHaveClass('underline')
    expect(row.getByRole('button', { name: /^Details: / })).toBeInTheDocument()
    expect(row.queryByRole('button', { name: /^Edit: / })).toBeNull()
    expect(within(screen.getByTestId(`frame-card-${limit.id}`)).queryByText(/^(Set a target|No target set)$/)).toBeNull()
    expect(screen.queryByText('Not available yet: Olumi is adding this.', { exact: true })).toBeNull()
    expect(useLaneInspector.getState().current).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('opens the editable bar for a figure aim and details for a words aim only on an edit base', () => {
    const bar = card({ id: 'deadline_bar', family: 'quantity', bar_of: mine.id,
      figure: { text: '10 weeks', title: '10 weeks', edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    const held = viewOf([mine, bar, olumiAim, limit], { edit_base: null })
    const onClose = vi.fn()
    const { rerender } = page(held, onClose)
    expect(screen.getByText('10 weeks')).toHaveAttribute('data-view', 'deadline_bar.figure.text')
    expect(within(screen.getByTestId('frame-aims')).queryByRole('button', { name: /^(Edit|Details):/ })).toBeNull()
    expect(screen.queryByText('Set aside and edit')).toBeNull()
    const editable = viewOf([mine, bar, olumiAim, limit], { edit_base: 13 })
    act(() => setView(editable))
    rerender(<FramePage view={editable} onClose={onClose} />)
    expect(within(screen.getByTestId(`frame-card-${mine.id}`)).queryByText(/^(Set a target|No target set)$/)).toBeNull()
    const edit = screen.getByTestId(`frame-edit-${mine.id}`)
    expect(within(edit).getByText('10 weeks')).toHaveClass('underline')
    expect(within(edit).queryByText('Edit', { exact: true })).toBeNull()
    expect(edit).toHaveAttribute('data-view', `${bar.id}.figure.edit`)
    fireEvent.click(within(edit).getByText('10 weeks'))
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: bar.id }, edit: 'value' })
    expect(onClose).toHaveBeenCalledOnce()
    const details = screen.getByTestId(`frame-edit-${olumiAim.id}`)
    expect(within(details).getByText(olumiAim.heading)).toBeVisible()
    expect(within(details).queryByText('Details', { exact: true })).toBeNull()
    expect(details).not.toHaveAttribute('data-view')
    fireEvent.click(details)
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: olumiAim.id } })
    expect(useLaneInspector.getState().current).not.toHaveProperty('edit')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('exposes the full target explanation on the same keyboard stop that opens the editor', async () => {
    const explanation = 'The cash-flow estimate reaches payback in 10 weeks.'
    const bar = card({ id: 'deadline_bar', family: 'quantity', bar_of: mine.id,
      figure: { text: '10 weeks', title: explanation, edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    page(viewOf([mine, bar], { edit_base: 13 }))
    const edit = screen.getByTestId(`frame-edit-${mine.id}`)
    const user = userEvent.setup()
    await user.tab()
    expect(edit).toHaveFocus()
    expect(edit.querySelector('[tabindex="0"]')).toBeNull()
    expect(edit.querySelector('[data-person-mark]')).toHaveAttribute('aria-hidden', 'true')
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveAttribute('data-view', `${bar.id}.figure.title`)
    expect(tip).toHaveTextContent(explanation)
    expect(tip).toHaveTextContent('Your words')
    expect(screen.getAllByRole('tooltip')).toEqual([tip])
    expect(edit).toHaveAttribute('aria-describedby', tip.id)
    expect(edit).toHaveAccessibleDescription(`${explanation} Your words`)
    await user.keyboard('{Enter}')
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: bar.id }, edit: 'value' })
  })

  it('opens the aim editor after a refresh replaces the model with an equal object', () => {
    const bar = card({ id: 'deadline_bar', family: 'quantity', bar_of: mine.id,
      figure: { text: '10 weeks', title: '10 weeks', edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    const view = viewOf([mine, bar], { edit_base: 13 })
    const onClose = vi.fn()
    page(view, onClose)
    const edit = screen.getByTestId(`frame-edit-${mine.id}`)
    act(() => {
      setView({ ...view, model: structuredClone(view.model) })
      fireEvent.click(edit)
    })
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: bar.id }, edit: 'value' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('refuses a stale Edit press when Core withdraws the editor and holds a proposal', () => {
    const bar = card({ id: 'deadline_bar', family: 'quantity', bar_of: mine.id,
      figure: { text: '10 weeks', title: '10 weeks', edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    const onClose = vi.fn()
    page(viewOf([mine, bar], { edit_base: 13 }), onClose)
    const edit = screen.getByTestId(`frame-edit-${mine.id}`)
    const proposal = { id: 7, base: 13, heading: 'A held change', on: 'the model', removed: null, problem: null, marks: [], changes: [], groups: null, from: null }
    const held = { ...viewOf([mine], { edit_base: null }), proposal }
    const request = vi.fn(async () => new Response(null, { status: 500 }))
    setTeamFetch(request)
    act(() => {
      setView(held)
      fireEvent.click(edit)
    })
    expect(useLaneInspector.getState().current).toBeNull()
    expect(useViewStore.getState().view?.proposal).toBe(proposal)
    expect(onClose).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  const success = { id: 'success', text: 'What counts as success?', first: false }
  const rightQuestion = { id: 'right_question', text: 'Are we asking the right question?', first: true }
  const haveTrue = { id: 'have_true', text: 'What would have to be true?', first: false }
  const elseDo = { id: 'else_do', text: 'What else could we do?', first: false }
  const preMortem = { id: 'pre_mortem', text: 'Imagine it failed', first: false }
  const differ = { id: 'differ', text: "Does anyone's figure change the answer?", first: false }
  const withMethods = (view: View, ...methods: SessionMethod[]): View => ({
    ...view, session: { ...view.session, goal: null, set_by: null, goals: [], methods },
  })

  // CHANGED BY DESIGN (one word: option, Paul 3 Dec)
  it('shows one check under Options and keeps all Core tools available in a disclosure', () => {
    page(withMethods({ ...viewOf([mine, route]), chat: [] }, elseDo, differ, preMortem, haveTrue, rightQuestion, success))
    const explore = screen.getByTestId('frame-full-graph')
    const box = screen.getByTestId('frame-pass')
    const pass = within(box)
    // CHANGED BY DESIGN (Paul 4389 Frame/graph, FramingPass.tsx "What to check next" + "All coaching tools" <details>): the stepper (tabs,
    // "1 of 6", Skip, Next) goes; one served action shows, and every served method stays reachable, in order, inside a closed disclosure.
    expect(screen.getByTestId('frame-routes').closest('section')?.nextElementSibling).toBe(box)
    expect(box).not.toHaveClass('ok-float')
    expect(box).toHaveClass('border-emphasis')
    expect(explore.closest('footer')).not.toContainElement(box)
    expect(pass.getByRole('heading', { name: 'What to check next' })).toBeVisible()
    const tools = pass.getByText('All coaching tools').closest('details')!
    expect(tools).not.toHaveAttribute('open')
    const labels = [elseDo, differ, preMortem, haveTrue, rightQuestion, success].map((method) => method.text)
    const listed = within(tools).getAllByRole('button')
    expect(listed.map((button) => button.textContent)).toEqual(labels)
    expect(listed.map((button) => button.getAttribute('data-view'))).toEqual(labels.map((_, index) => `session.methods.${index}.text`))
    // The one visible action is Core's `first` method (was the data-first tab).
    const shown = pass.getAllByRole('button').filter((button) => !tools.contains(button))
    expect(shown).toHaveLength(1)
    expect(shown[0].textContent).toBe(rightQuestion.text)
    expect(shown[0]).toHaveAttribute('data-view', 'session.methods.4.text')
    expect(shown[0]).toBeEnabled()
  })

  it('sends the recommended method once through the existing method path', async () => {
    vi.mocked(writes.method).mockResolvedValue({ proposal: null })
    const view = withMethods({ ...viewOf([route]), chat: [] }, rightQuestion, success)
    page(view)
    const box = screen.getByTestId('frame-pass')
    const action = within(box).getAllByText(rightQuestion.text).find((item) => item.closest('details') === null)!
    expect(action).toHaveAttribute('data-view', 'session.methods.0.text')
    expect(action).toBeEnabled()
    await act(async () => { fireEvent.click(action) })
    expect(writes.method).toHaveBeenCalledTimes(1)
    expect(writes.method).toHaveBeenCalledWith(view.id, rightQuestion.id, expect.any(String), undefined, null)
    expect(writes.move).not.toHaveBeenCalled()
  })

  // CHANGED BY DESIGN (PL 08:57, ViewChat offeredMove): the move is the LAST turn's own, so this row has the answered turn last (was: a pending
  // turn after it, whose stale move the Frame then offered); the pending contrast is the next row.
  it('offers the last turn’s move as the Frame’s one action', async () => {
    vi.mocked(writes.move).mockResolvedValue({ proposal: null })
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    const turn = answered({ next })
    const view = withMethods({ ...viewOf([route]), chat: [turn] }, preMortem)
    page(view)
    // CHANGED BY DESIGN (Paul 4389, FramingPass.tsx move button `{move.next.label}`): Core's served label is now the Frame's action (was: label
    // hidden, a "Start" carrying data-view chat.0.answer.next.move); the button keeps a data-view to the exact View string it shows.
    const box = screen.getByTestId('frame-pass')
    const action = within(box).getByRole('button', { name: next.label })
    expect(action).toHaveAttribute('data-view', 'chat.0.answer.next.label')
    expect(action).toBeEnabled()
    const tools = within(box).getByText('All coaching tools').closest('details')!
    expect(within(tools).getByRole('button', { name: preMortem.text })).toHaveAttribute('data-view', 'session.methods.0.text')
    expect(within(box).getAllByRole('button').filter((button) => !tools.contains(button))).toEqual([action])
    await act(async () => { fireEvent.click(action) })
    expect(writes.move).toHaveBeenCalledTimes(1)
    expect(writes.move).toHaveBeenCalledWith(view.id, 'pre_mortem', next.at, expect.any(String))
    expect(writes.method).not.toHaveBeenCalled()
  })

  it('a pending or unanswered last turn offers no move: an older reply’s move never reaches the Frame (PL 08:57)', async () => {
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    const turn = answered({ next })
    page(withMethods({ ...viewOf([route]), chat: [turn, { ...turn, id: turn.id + 1, answer: null }] }, preMortem))
    const box = within(screen.getByTestId('frame-pass'))
    expect(box.queryByRole('button', { name: next.label })).toBeNull()
    expect(screen.queryByText(next.label)).toBeNull()
    const tools = box.getByText('All coaching tools').closest('details')!
    const shown = box.getAllByRole('button').filter((button) => !tools.contains(button))
    expect(shown).toHaveLength(1)
    expect(shown[0]).toHaveAttribute('data-view', 'session.methods.0.text')
    await act(async () => { fireEvent.click(shown[0]!) })
    expect(writes.move).not.toHaveBeenCalled()
  })

  it('disables every coaching action while busy and sends nothing', () => {
    page(withMethods({ ...viewOf([route]), chat: [] }, success, rightQuestion, haveTrue))
    const { busy } = useViewChat.getState()
    try {
      act(() => useViewChat.setState({ busy: true }))
      const buttons = within(screen.getByTestId('frame-pass')).getAllByRole('button')
      expect(buttons).toHaveLength(4)
      for (const button of buttons) {
        expect(button).toBeDisabled()
        fireEvent.click(button)
      }
      expect(writes.method).not.toHaveBeenCalled()
      expect(writes.move).not.toHaveBeenCalled()
    } finally {
      act(() => useViewChat.setState({ busy }))
    }
  })

  it('drops a move the chat refused as stale and falls back to Core’s first method', () => {
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    const turn = answered({ next })
    const view = withMethods({ ...viewOf([route]), chat: [turn] }, rightQuestion)
    const { gone } = useViewChat.getState()
    try {
      act(() => useViewChat.setState({ gone: moveKey(view.id, turn.id, 'pre_mortem') }))
      page(view)
      const box = within(screen.getByTestId('frame-pass'))
      expect(box.queryByRole('button', { name: next.label })).toBeNull()
      const tools = box.getByText('All coaching tools').closest('details')!
      const shown = box.getAllByRole('button').filter((button) => !tools.contains(button))
      expect(shown).toHaveLength(1)
      expect(shown[0]).toHaveAttribute('data-view', 'session.methods.0.text')
    } finally {
      act(() => useViewChat.setState({ gone }))
    }
  })

  it('shows Core’s served move without any framing methods, and no tools disclosure', () => {
    setWithheldRun()
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    page(withMethods({ ...viewOf([mine, route]), chat: [answered({ next })] }))
    // CHANGED BY DESIGN (Paul 4389, FramingPass.tsx `if (view.proposal !== null || (move === null && preferred === undefined)) return null`):
    // was "no box"; a served move alone is now the Frame's one coaching action, and the chat stops repeating it (ViewChat.tsx frameShowsMove).
    const box = screen.getByTestId('frame-pass')
    const buttons = within(box).getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveAccessibleName(next.label)
    expect(buttons[0]).toHaveAttribute('data-view', 'chat.0.answer.next.label')
    expect(within(box).queryByText('All coaching tools')).toBeNull()
    expect(box).not.toHaveTextContent(/pre-mortem/i)
  })

  it('hides the box without an option card even when Core serves a framing method', () => {
    page(withMethods({ ...viewOf([mine]), chat: [answered()] }, success))
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): served methods still require an option card.
    expect(screen.queryByTestId('frame-pass')).toBeNull()
  })

  it('uses the served have_true wording and keeps the route Sheet’s To check section', async () => {
    const option = card({ ...route, premises: [{ id: 'p1', text: 'Training takes time', olumi: OLUMI, title: 'Olumi’s estimate' }] })
    page(withMethods({ ...viewOf([mine, option]), chat: [] }, haveTrue))
    render(<ToastProvider><LaneInspector /></ToastProvider>)
    const frame = screen.getByTestId('frame-page')
    const user = userEvent.setup()
    expect(within(frame).getAllByText(haveTrue.text).find((item) => item.closest('details') === null)).toBeVisible()
    // CHANGED BY DESIGN (Frame To check = the route's Sheet, Paul 3 Dec)
    await user.click(within(frame).getByTestId('frame-route-opt_a'))
    const sheet = screen.getByTestId('lane-inspector')
    expect(sheet).toHaveAttribute('data-box-card', option.id)
    const checks = within(sheet).getByTestId('lane-inspector-to-check')
    const toggle = within(checks).getByRole('button', { name: 'To check' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(checks).getByText('Training takes time')).toBeVisible()
    await user.hover(toggle)
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent(/^What needs to be true$/)
    expect(toggle).toHaveAttribute('aria-describedby', tip.id)
    expect(sheet).not.toHaveTextContent(/\bPremise\b/i)
  })
})

describe('Core’s action in the Frame', () => {
  const olderFigureAction = {
    kind: 'figure', at_version: fx.version!.id, aim: mine.id, fact: mine.id,
    target: { card: mine.id }, text: 'Check when the investment pays back.',
  } as const
  const figureAction = {
    ...olderFigureAction,
    aim_line: 'This figure could change which option is more likely to pay back within 12 months.',
    tipping: { id: 'payback-crossing', line: 'Above £8,000, the pilot is more likely to pay back within 12 months.' },
  } satisfies NonNullable<View['action']>
  const cruxAction = {
    kind: 'crux', at_version: fx.version!.id, crux: mine.id, target: { card: mine.id },
    text: 'Check why the payback estimates differ.', difference: { record: mine.id, goal: mine.id },
  } satisfies NonNullable<View['action']>
  const aim = ['action.aim_line', figureAction.aim_line]
  const tipping = ['action.tipping.line', figureAction.tipping.line]

  it.each([
    ['W1 draws both served lines once and verbatim', figureAction, [aim, tipping]],
    ['W2 draws only the aim line when tipping is null', { ...figureAction, tipping: null }, [aim]],
    ['W3 draws neither line for a crux', cruxAction, []],
    ['W4 draws neither line for an older figure action', olderFigureAction as typeof figureAction, []],
  ] as const)('%s in the Frame step and card Sheet', (_name, action, expected) => {
    setView({ ...viewOf([mine]), proposal: null, chat: [], collab: { ...fx.collab, shared: [] }, action })
    render(<ToastProvider><div data-testid="view-canvas-root"><LaneInspector /><FrameStage /></div></ToastProvider>)
    const stage = screen.getByTestId('frame-stage')
    const pass = within(stage).getByTestId('frame-pass')
    const press = within(pass).getByRole('button', { name: mine.heading })
    const step = press.closest('[data-action-step]')!
    fireEvent.click(press)
    const sheet = within(stage).getByTestId('lane-inspector')
    expect(sheet).toHaveAttribute('data-box-card', mine.id)

    for (const [surface, group] of [
      [step, step.querySelector('[data-view="action.text"]')?.nextElementSibling],
      [sheet, sheet.querySelector('[data-details-scroll]')?.firstElementChild],
    ] as const) {
      const lines = Array.from(surface.querySelectorAll('[data-view="action.aim_line"], [data-view="action.tipping.line"]'))
      expect(lines.map((line) => [line.getAttribute('data-view'), line.textContent])).toEqual(expected)
      for (const line of lines) {
        expect(line).toHaveClass(lookType.meta)
        expect(line.parentElement).toBe(group)
      }
    }
  })

  it('P5 keeps the Frame open and returns focus to the press after closing its Sheet', async () => {
    const view: View = {
      ...viewOf([mine]), proposal: null, chat: [],
      session: { ...fx.session, goal: null, set_by: null, goals: [], methods: [{ id: 'find_first', text: 'What matters first?', first: true }] },
      action: figureAction,
    }
    setView(view)
    render(<ToastProvider><div data-testid="view-canvas-root"><LaneInspector /><FrameStage /></div></ToastProvider>)
    const stage = screen.getByTestId('frame-stage')
    const pass = within(stage).getByTestId('frame-pass')
    expect(within(pass).getByText('All coaching tools').closest('details')).not.toHaveAttribute('open')
    const press = within(pass).getByRole('button', { name: mine.heading })
    const user = userEvent.setup()
    press.focus()
    await user.keyboard('[Enter]')

    const sheet = within(stage).getByTestId('lane-inspector')
    expect(sheet).toHaveAttribute('data-box-card', mine.id)
    expect(sheet.closest('[inert]')).toBeNull()
    expect(sheet).toContainElement(document.activeElement as HTMLElement)
    await user.click(within(sheet).getByRole('button', { name: 'Close details' }))

    expect(screen.queryByTestId('lane-inspector')).toBeNull()
    expect(stage).toBeInTheDocument()
    expect(press).toHaveFocus()
  })
})

describe('Frame route cards', () => {
  it.each([
    ['chance', 'About 51% chance'],
    ['fixed', 'Meets the aim'],
    ['none', 'No chance yet'],
  ] as const)('preserves the Tip for a %s headline and opens the route Sheet', async (state, text) => {
    const title = 'Core’s full wording for this route'
    const option = card({
      ...route,
      headline: { state, text, title, rank: 1 },
      sets: [{ id: 's1', lever: 'factor', label: 'People on the team', figure: { text: '2 people', title: '2 people' }, whose: 'olumi', author: 'Olumi’s estimate' }],
      premises: [{ id: 'p1', text: 'Training takes time', olumi: OLUMI, title: 'Olumi’s estimate' }],
    })
    const emptyRoute = card({ id: 'opt_b', family: 'option', heading: 'Try a pilot' })
    const onClose = vi.fn()
    page(viewOf([option, emptyRoute, mine]), onClose)
    const drawn = screen.getByTestId('frame-route-opt_a')
    expect(drawn.tagName).toBe('BUTTON')
    expect(drawn).toHaveClass('flex', 'py-2')
    expect(Array.from(drawn.children).map((child) => child.getAttribute('data-view')))
      .toEqual(['opt_a.family', 'opt_a.heading', 'opt_a.headline.text', 'opt_a.olumi.title'])
    expect(drawn.firstElementChild).toHaveClass('size-2', 'bg-option')
    const heading = within(drawn).getByText(route.heading, { exact: true })
    const secondary = within(drawn).getByText(text, { exact: true })
    expect(heading).toBeVisible()
    expect(heading).toHaveClass('line-clamp-2')
    expect(secondary).toBeVisible()
    // CHANGED BY DESIGN (DL 5 Dec, 1128x680 fault; DESIGN_SYSTEM "wrap words instead of truncating"; FrameRoutes.tsx headline span):
    // Core's headline wraps in full beside the route name, never ellipsised.
    expect(secondary).toHaveClass('grow', 'basis-0', 'whitespace-normal', 'break-words')
    expect(secondary).not.toHaveClass('truncate')
    expect(secondary.textContent).toBe(text)
    expect(drawn.querySelector('[data-olumi-mark]')).not.toBeNull()
    expect(drawn).not.toHaveTextContent(/rank|best|To check|Premise|People on the team|2 people|Training takes time/i)
    const empty = screen.getByTestId('frame-route-opt_b')
    expect(empty).toHaveTextContent(/^Try a pilot$/)
    expect(empty.querySelector('[data-olumi-mark]')).toBeNull()
    const user = userEvent.setup()
    act(() => drawn.focus())
    // Focusing the button exposes the full Core wording through the light Tip.
    expect(drawn).toHaveFocus()
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent(title)
    expect(tip).toHaveTextContent(OLUMI.title)
    expect(tip).toHaveAttribute('data-view', 'opt_a.headline.title')
    if (state === 'chance') await user.keyboard('{Enter}')
    else await user.click(drawn)
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: option.id }, section: 'check' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('emphasises the border only for a route with a Core observation', () => {
    const observation = { code: 'narrow_range', title: 'Check the range', text: 'The range may be narrow.', rests_on: [], olumi: true }
    const needsAttention = card({
      ...route, id: 'opt_b', olumi: null,
      worth_checking: [observation],
    })
    const incomplete = card({ ...route, id: 'opt_c', worth_checking: [{ ...observation, text: '' }] })
    page(viewOf([route, needsAttention, incomplete]))
    expect(screen.getByTestId('frame-route-opt_a')).toHaveClass('border-panel-border')
    expect(screen.getByTestId('frame-route-opt_b')).toHaveClass('border-emphasis')
    expect(screen.getByTestId('frame-route-opt_c')).toHaveClass('border-panel-border')
  })

  it('draws Core’s shared blockers once above the routes', () => {
    const reason = 'The chance of reaching the aim cannot be worked out yet: the aim has no measure.'
    const head = { state: 'none', text: 'No chance yet', aim_id: mine.id, shared: true }
    page(viewOf([
      card({ ...route, headline: head }),
      card({ ...route, id: 'opt_b', headline: head }),
      card({ ...route, id: 'opt_c', headline: { ...head, shared: false } }),
    ], {
      run: { ...fx.model!.run!, shared_blockers: [
        { aim_id: mine.id, options: ['opt_a', 'opt_b'], text: reason },
        { aim_id: limit.id, options: ['opt_a', 'opt_b'], text: reason },
        { aim_id: 'elsewhere', options: ['unrelated'], text: 'A blocker for another set of routes' },
      ] },
    }))
    const cards = screen.getByTestId('frame-routes')
    // CHANGED BY DESIGN (Paul 4389 fix 3, UI): the View's exact sentence is a bound span inside the line above the routes, so a link clause can follow it outside the binding.
    expect(screen.getAllByText(reason, { exact: true }).map((el) => el.parentElement)).toEqual([cards.previousElementSibling])
    expect(screen.queryByText('A blocker for another set of routes')).toBeNull()
    expect(within(cards).getAllByText('No chance yet', { exact: true }))
      .toEqual([within(screen.getByTestId('frame-route-opt_c')).getByText('No chance yet', { exact: true })])
  })
})
