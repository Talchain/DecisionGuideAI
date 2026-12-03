import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useCanvasStore, type ResultsState } from '../../../../canvas/store'
import { getPagePerson, setPagePerson, setTeamFetch } from '../../../../olumiCore/team/api'
import { resetWrites } from '../../../../olumiCore/team/writes'
import { useUIStore } from '../../../../stores/uiStore'
import type { View, ViewCard, ViewLink, ViewModel, ViewTurn } from '../../../client'
import { useDockFrontsOlumi } from '../../../findingSurface'
import { giveFigureLabel } from '../../../FigureEdit'
import { QUESTION, type SessionMethod } from '../../../layout'
import { useModelNotice } from '../../../notice'
import { useViewStore } from '../../../store'
import { writes } from '../../../client'
import { useViewChat } from '../../../ViewChat'
import { useQuestionAsk } from '../../chat/proposalAsk'
import { useLaneInspector } from '../../edit/inspectorStore'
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
  choices: [{ id: 'c1', label: '31 March', value: 90 }, { id: 'c2', label: 'Something else', value: null }],
}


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
  useFrameStage.setState({ open: false, armedFor: null })
  useDockFrontsOlumi.getState().set(false)
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('a Frame route’s waits-on figure', () => {
  // Core schema.ts:80 and :432-436 (15e9c8ecb): sets[].id and run.waits_on.items[].id identify the same figure record.
  const wait = {
    id: 'wait_training_hours', text: '‘Effect of X’', title: 'Not sized yet.',
    answer: false, unknown: null, edit: { prompt: 'How many hours?', ask: 'Type the number of hours.' },
  }
  const figure = { text: 'Not sized yet', title: 'Training input still needed' }
  const set = { id: wait.id, lever: 'factor', label: 'Effect of X', figure, whose: 'theirs', author: null } as const
  const option: ViewCard = { ...route, sets: [
    set,
    { id: 'wait_training_hours_extra', lever: 'factor', label: 'Preparation hours', figure, whose: 'theirs', author: null },
  ] }
  const view = viewOf([option], {
    run: { ...fx.model!.run!, waits_on: { head: 'The result is waiting', label: 'Still to size', text: 'Waiting for', items: [wait] } },
  })
  const editLabel = giveFigureLabel(set.label) // CHANGED BY DESIGN

  it('opens the matching wait’s editor beside the set hovers and offers no edit for an unmatched set', () => {
    page(view)
    const changes = screen.getByTestId(`frame-route-${option.id}`).querySelector<HTMLElement>('[data-frame="changes"]')!
    const label = within(changes).getByText(set.label)
    const row = label.parentElement!.parentElement! // CHANGED BY DESIGN: the label and control share the set wrapper.
    const button = within(row).getByRole('button', { name: editLabel })
    expect(within(changes).getAllByRole('button')).toEqual([button])
    expect(button).toHaveAttribute('aria-label', 'Give a figure for Effect of X')
    expect(within(button).getByTestId(`frame-glyph-${wait.id}`)).toBeInTheDocument()
    expect(button).toHaveTextContent(/^$/)
    for (const hover of [label, within(row).getByText(figure.text)]) {
      expect(hover).toHaveAttribute('tabindex', '0')
      expect(hover).not.toContainElement(button)
    }
    const unmatched = within(changes).getByText('Preparation hours').parentElement!
    expect(within(unmatched).queryByRole('button')).toBeNull()
    fireEvent.click(button)
    expect(within(row).getByRole('textbox', { name: wait.edit.prompt })).toHaveFocus()
  })

  it('E1 keeps the set row intact when the edit control gives way to the form beside it', () => {
    page(view)
    const label = screen.getByText(set.label)
    const row = label.parentElement!
    const wrapper = row.parentElement!
    const value = within(row).getByText(figure.text)
    const provenance = row.querySelector(`[data-view="${option.id}.sets.0.whose"]`)
    const button = within(wrapper).getByRole('button', { name: editLabel })
    const control = within(wrapper).getByTestId(`frame-give-${wait.id}`)
    expect(wrapper).toHaveAttribute('data-frame', 'set')
    expect(row).toHaveClass('flex-nowrap')
    expect(Array.from(row.children)).toEqual([label, value, provenance])
    expect(control).toContainElement(button)
    expect(row.nextElementSibling).toBe(control)

    fireEvent.click(button)

    const field = screen.getByTestId(`frame-typed-${wait.id}`)
    const form = field.closest('form')
    expect(row).not.toContainElement(field)
    expect(form).not.toBeNull()
    expect(form?.parentElement).toBe(wrapper)
    expect(row.nextElementSibling).toBe(form)
    expect(row.children).toHaveLength(3)
    expect(row.children[0]).toBe(label)
    expect(row.children[1]).toBe(value)
    expect(row.children[2]).toBe(provenance)
  })

  it('E3 keeps a set without a matching wait directly in the changes list', () => {
    page(view)
    const changes = screen.getByTestId(`frame-route-${option.id}`).querySelector<HTMLElement>('[data-frame="changes"]')!
    const row = within(changes).getByText('Preparation hours').parentElement!
    expect(row).toHaveClass('flex-nowrap')
    expect(row.parentElement).toBe(changes)
  })

  it('posts typed 10 to the record id from Core’s run.waits_on.items[].id', async () => {
    const previousPerson = getPagePerson()
    const { notice } = useModelNotice.getState()
    const posts = vi.fn()
    setPagePerson(view.you_id)
    setTeamFetch(async (url, init) => {
      if (String(url) === '/api/me') return Response.json({ me: { id: view.you_id } })
      if (init?.method !== 'POST') return Response.json(view)
      posts(String(url), JSON.parse(String(init.body)))
      return Response.json({ version: 7, n: 7, receipt: 'saved' }, { status: 201 })
    })
    try {
      page(view)
      fireEvent.click(screen.getByRole('button', { name: editLabel }))
      fireEvent.change(screen.getByRole('textbox', { name: wait.edit.prompt }), { target: { value: '10' } })
      fireEvent.click(screen.getByRole('button', { name: 'Set figure' }))
      await waitFor(() => expect(screen.getByRole('button', { name: editLabel })).toBeInTheDocument())
      expect(posts).toHaveBeenCalledTimes(1)
      expect(posts).toHaveBeenCalledWith(`/api/scenarios/${view.id}/edit`, {
        base: view.model!.edit_base, quantity: wait.id, typed: '10', op: expect.any(String),
      })
    } finally {
      setTeamFetch(null)
      setPagePerson(previousPerson)
      useModelNotice.setState({ notice })
      resetWrites()
    }
  })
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
    expect(screen.getByTestId('frame-routes')).toHaveClass('grid-cols-2', 'items-stretch')
    const explore = screen.getByRole('button', { name: 'Explore the model' })
    expect(explore).toHaveAttribute('data-testid', 'frame-full-graph')
    expect(explore).toHaveClass('bg-success')
    fireEvent.click(explore)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('R2 shows the aim and route counts in their section headings', () => {
    page(viewOf([mine, olumiAim, limit, route]))

    const aimsHeading = screen.getByTestId('frame-aims').closest('section')!.querySelector('h3')!
    expect(aimsHeading).toHaveTextContent(/^What success means 3$/)
    expect(aimsHeading.querySelector(':scope > span')).toHaveTextContent(/^3$/)

    const routesHeading = screen.getByTestId('frame-routes').closest('section')!.querySelector('h3')!
    expect(routesHeading.querySelector(':scope > span')).toHaveTextContent(/^1$/)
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

  it('R4 keeps the goal heading directly inside its wrapping list item with a 12rem flex basis', () => {
    page(viewOf([mine]))

    const row = screen.getByTestId(`frame-card-${mine.id}`)
    expect(row.tagName).toBe('LI')
    expect(row).toHaveClass('flex-wrap')
    const heading = row.querySelector('[data-frame="heading"]')
    expect(heading?.parentElement).toBe(row)
    expect(heading).toHaveClass('flex-[1_1_12rem]')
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

describe('the Frame goal’s offered deadline', () => {
  const dueQuestion = { ...question, about: olumiAim.id }
  const chipId = `frame-due-${olumiAim.id}`
  const goalRow = () => screen.getByTestId(`frame-card-${olumiAim.id}`)

  it('D1 shows exactly one confirmation chip after the bound', () => {
    page(viewOf([olumiAim], { questions: [dueQuestion] }))
    const row = goalRow()
    const chip = within(row).getByTestId(chipId)
    const boundLine = row.querySelector('[data-frame="bound"]')!
    expect(chip.textContent).toBe('Not confirmed: confirm or correct')
    expect(boundLine.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  const hiddenCases: { label: string; questions: ModelQuestions }[] = [
    { label: 'the question is absent', questions: [] },
    { label: 'the question is about another id', questions: [{ ...dueQuestion, about: mine.id }] },
    {
      label: 'the question has the value role',
      questions: [{
        ...dueQuestion, role: 'value',
        choices: [{ id: 'c1', label: '90 days', value: 90 }, { id: 'c2', label: '120 days', value: 120 }],
      }],
    },
  ]
  it.each(hiddenCases)('D2 hides the chip when $label', ({ questions }) => {
    page(viewOf([olumiAim], { questions }))
    expect(within(goalRow()).queryByTestId(chipId)).toBeNull()
  })

  it('D3 requests the question by id when the chip is clicked', () => {
    const ui = useUIStore.getState()
    const ask = useQuestionAsk.getState()
    try {
      useQuestionAsk.setState(useQuestionAsk.getInitialState())
      page(viewOf([olumiAim], { questions: [dueQuestion] }))
      fireEvent.click(within(goalRow()).getByTestId(chipId))
      expect(useQuestionAsk.getState().key).toBe(`q:${dueQuestion.id}`)
    } finally {
      useQuestionAsk.setState(ask)
      useUIStore.setState(ui)
    }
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

  it('the first Escape closes only To check and the second closes the Frame', async () => {
    setView(viewOf([card({ ...route, premises: [{ id: 'p1', text: 'Training takes time' }] })]))
    mountStage()
    const user = userEvent.setup()
    const chip = screen.getByRole('button', { name: 'To check 1' })

    await user.click(chip)
    expect(screen.getByRole('dialog', { name: 'To check' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'To check' })).not.toBeInTheDocument()
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(chip).toHaveFocus()
    expect(screen.getByTestId('frame-stage')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('frame-stage')).not.toBeInTheDocument()
    expect(screen.getByTestId('frame-opener')).toHaveFocus()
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
  it('omits the old read, forecast, path, next step, brief, context and editing shortcuts, and draws no finding while an option has a result (no chance on the Frame, S11 #4)', () => {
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
    // The route carries a chance, so the finding (which names chances) is not drawn on the Frame; the no-result Frame finding is findingSurface.spec P3.
    expect(frame.queryByText(finding.text, { exact: true })).toBeNull()
    expect(container.querySelectorAll('[data-finding]')).toHaveLength(0)
    expect(frame.queryByRole('button', { name: /edit|change/i })).toBeNull()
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

  it('shows route sets and outgoing effects with one To check chip for verbatim assumptions and the observation', async () => {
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
    expect(Array.from(drawn.children).slice(1).map((section) => section.getAttribute('data-frame'))).toEqual(['changes', 'checks'])
    const setLabel = within(drawn).getByText('People on the team')
    const setFigure = within(drawn).getByText('2 people')
    expect(setLabel).toHaveAttribute('data-view', 'opt_a.sets.0.label')
    expect(setFigure).toHaveAttribute('data-view', 'opt_a.sets.0.figure.text')
    expect(screen.getByTestId('frame-routes').querySelector('.truncate')).toBeNull()
    expect(setLabel).toHaveClass('min-w-0', 'break-words')
    expect(setFigure).toHaveClass('min-w-0', 'break-words')
    expect(drawn.querySelector('[data-view="opt_a.sets.0.whose"] [data-olumi-mark]')).toBeInTheDocument()
    expect(drawn.querySelectorAll('[data-view$=".role"]')).toHaveLength(1)
    expect(within(drawn).getByText(mine.heading)).toHaveAttribute('data-view', `${mine.id}.heading`)
    expect(drawn).not.toHaveTextContent(/More cover|Unrelated reason|Incoming effect/)
    const chip = within(drawn).getByRole('button', { name: 'To check 4' })
    expect(within(chip).getByTestId('method-have_true')).toBeInTheDocument()
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    for (const text of ['Training takes time', 'Shared training range', 'Existing capacity', testText]) {
      expect(within(drawn).queryByText(text)).not.toBeInTheDocument()
    }
    const user = userEvent.setup()
    await user.click(chip)
    expect(chip).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('dialog', { name: 'To check' })
    expect(panel).toHaveFocus()
    expect(panel).toHaveAttribute('tabindex', '-1')
    expect(panel).toHaveClass('ok-float')
    const checks = within(panel).getByRole('list')
    expect(within(checks).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Training takes time', 'Shared training range', 'Existing capacity', testText])
    const training = within(checks).getByText('Training takes time')
    expect(training).toHaveAttribute('data-view', 'opt_a.premises.1.text')
    expect(training.closest('li')?.querySelector('[data-olumi-mark]')).toBeInTheDocument()
    const mixed = within(checks).getByText('Shared training range')
    expect(mixed).toHaveAttribute('data-view', 'opt_a.rests_on.m.label')
    expect(mixed.closest('li')?.querySelectorAll('[data-olumi-mark], [data-person-mark]')).toHaveLength(2)
    const existing = within(checks).getByText('Existing capacity')
    expect(existing.closest('li')?.querySelector('[data-person-mark]')).toBeInTheDocument()
    const observation = within(checks).getByText(testText)
    expect(observation).toHaveAttribute('data-view', 'opt_a.rows.0.next_test')
    expect(observation.closest('li')?.querySelector('[data-olumi-mark], [data-person-mark]')).toBeNull()
    expect(screen.getByTestId('frame-route-opt_b').children).toHaveLength(1)
    await user.keyboard('{Escape}')
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(chip).toHaveFocus()
    expect(panel).not.toBeInTheDocument()
  })

  it('closes To check on an outside press and returns focus to its chip', async () => {
    page(viewOf([card({ ...route, rows: [nextRow(testText)] })]))
    const user = userEvent.setup()
    const chip = screen.getByRole('button', { name: 'To check 1' })
    await user.click(chip)
    const panel = screen.getByRole('dialog', { name: 'To check' })

    fireEvent.pointerDown(within(panel).getByText(testText))
    expect(panel).toBeInTheDocument()
    await user.pointer({ keys: '[MouseLeft>]', target: screen.getByTestId('frame-full-graph') })
    expect(panel).not.toBeInTheDocument()
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(chip).toHaveFocus()
  })

  it('closes To check when the Frame scrolls or the window resizes, so it never floats away from its chip', async () => {
    page(viewOf([card({ ...route, rows: [nextRow(testText)] })]))
    const user = userEvent.setup()
    const chip = screen.getByRole('button', { name: 'To check 1' })
    await user.click(chip)
    const scroller = chip.closest('.overflow-y-auto')!
    fireEvent.scroll(scroller)
    expect(screen.queryByRole('dialog', { name: 'To check' })).not.toBeInTheDocument()
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    await user.click(chip)
    expect(screen.getByRole('dialog', { name: 'To check' })).toBeInTheDocument()
    fireEvent(window, new Event('resize'))
    expect(screen.queryByRole('dialog', { name: 'To check' })).not.toBeInTheDocument()
  })

  const success = { id: 'success', text: 'What counts as success?', first: false }
  const rightQuestion = { id: 'right_question', text: 'Are we asking the right question?', first: true }
  const haveTrue = { id: 'have_true', text: 'What would have to be true?', first: false }
  const elseDo = { id: 'else_do', text: 'What else could we do?', first: false }
  const preMortem = { id: 'pre_mortem', text: 'Imagine it failed', first: false }
  const differ = { id: 'differ', text: "Does anyone's figure change the answer?", first: false }
  const withMethods = (view: View, ...methods: SessionMethod[]) => ({
    ...view, session: { goal: null, set_by: null, goals: [], methods },
  })

  it('places the Sharpen box directly under Routes and counts the served framing steps', () => {
    page(withMethods({ ...viewOf([mine, route]), chat: [answered()] }, elseDo, differ, preMortem, haveTrue, rightQuestion, success))
    const explore = screen.getByTestId('frame-full-graph')
    const pass = screen.getByTestId('frame-pass')
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): the box follows Routes in flow and Explore stays in the footer.
    expect(screen.getByTestId('frame-routes').closest('section')?.nextElementSibling).toBe(pass)
    expect(pass).not.toHaveClass('ok-float')
    expect(explore.closest('footer')).not.toContainElement(pass)
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): progress counts the served framing steps.
    expect(pass).toHaveTextContent('Sharpen the frame · 1 of 5')
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): each served framing step has an icon tab in the mock order.
    const tabs = within(pass).getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))
    const labels = ['What counts as success', 'Revisit the question', 'What needs to be true', 'Explore alternatives', 'Imagine it failed']
    expect(tabs).toEqual(labels.map((name) => within(pass).getByRole('button', { name })))
    expect(tabs.map((tab) => tab.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false'])
    expect(within(pass).queryByRole('button', { name: 'Different perspectives' })).toBeNull()
    expect(within(pass).getByText(success.text)).toHaveAttribute('data-view', 'session.methods.5.text')
    const questionTab = within(pass).getByRole('button', { name: 'Revisit the question' })
    fireEvent.click(questionTab)
    expect(questionTab).toHaveAttribute('aria-pressed', 'true')
    expect(pass).toHaveTextContent('2 of 5')
    expect(within(pass).getByText(rightQuestion.text)).toBeInTheDocument()
  })

  it('Start sends the selected method id once through writes.method', async () => {
    vi.mocked(writes.method).mockResolvedValue({ proposal: null })
    const view = withMethods({ ...viewOf([route]), chat: [answered()] }, rightQuestion, success)
    page(view)
    const pass = within(screen.getByTestId('frame-pass'))
    fireEvent.click(pass.getByRole('button', { name: 'Revisit the question' }))
    await act(async () => { fireEvent.click(pass.getByRole('button', { name: 'Start' })) })
    expect(writes.method).toHaveBeenCalledTimes(1)
    expect(writes.method).toHaveBeenCalledWith(view.id, rightQuestion.id, expect.any(String), undefined, null)
    expect(writes.move).not.toHaveBeenCalled()
  })

  it('disables Start while busy and keeps the tabs, Skip and Next working', () => {
    page(withMethods({ ...viewOf([route]), chat: [answered()] }, success, rightQuestion, haveTrue))
    const { busy } = useViewChat.getState()
    try {
      act(() => useViewChat.setState({ busy: true }))
      const pass = within(screen.getByTestId('frame-pass'))
      const startDisabled = pass.getByRole('button', { name: 'Start' }).matches(':disabled')
      const questionTab = pass.getByRole('button', { name: 'Revisit the question' })
      const assumptionsTab = pass.getByRole('button', { name: 'What needs to be true' })
      fireEvent.click(questionTab)
      const selectedAfterTab = questionTab.getAttribute('aria-pressed')
      fireEvent.click(pass.getByRole('button', { name: 'Skip' }))
      const selectedAfterSkip = assumptionsTab.getAttribute('aria-pressed')
      fireEvent.click(pass.getByRole('button', { name: 'Next' }))
      expect({ startDisabled, selectedAfterTab, selectedAfterSkip, boxAfterNext: screen.queryByTestId('frame-pass') })
        .toEqual({ startDisabled: true, selectedAfterTab: 'true', selectedAfterSkip: 'true', boxAfterNext: null })
    } finally {
      act(() => useViewChat.setState({ busy }))
    }
  })

  it.each(['Skip', 'Next'])('%s advances locally and closes on the last step without a write', (action) => {
    page(withMethods({ ...viewOf([route]), chat: [answered()] }, elseDo, success))
    const box = screen.getByTestId('frame-pass')
    const pass = within(box)
    expect(box).toHaveTextContent('1 of 2')
    expect(pass.getByRole('button', { name: 'Next: Explore alternatives' })).toBeEnabled()
    fireEvent.click(pass.getByRole('button', { name: action === 'Next' ? 'Next: Explore alternatives' : action }))
    expect(box).toHaveTextContent('2 of 2')
    expect(pass.getByText(elseDo.text)).toBeInTheDocument()
    fireEvent.click(pass.getByRole('button', { name: action }))
    expect(screen.queryByTestId('frame-pass')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Explore the model' })).toBeInTheDocument()
    expect(writes.method).not.toHaveBeenCalled()
    expect(writes.move).not.toHaveBeenCalled()
  })

  it('Start on pre-mortem sends the newest served move once through writes.move', async () => {
    vi.mocked(writes.move).mockResolvedValue({ proposal: null })
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true, label: 'Imagine the route fell short' }
    const turn = answered({ next })
    const view = withMethods({
      ...viewOf([route], { questions: [question] }), chat: [turn, { ...turn, id: turn.id + 1, answer: null }],
    }, preMortem)
    page(view)
    const pass = screen.getByTestId('frame-pass')
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): a single served step still has its tab, body, and all three actions.
    expect(pass).toHaveTextContent('1 of 1')
    expect(within(pass).getByRole('button', { pressed: true, name: 'Imagine it failed' })).toBeInTheDocument()
    expect(within(pass).getByText(preMortem.text)).toBeInTheDocument()
    expect(within(pass).getAllByRole('button').map((button) => button.textContent)).toEqual(['', 'Start', 'Skip', 'Next'])
    expect(screen.queryByText(next.label)).toBeNull()
    const start = within(pass).getByRole('button', { name: 'Start' })
    expect(start).toHaveAttribute('data-view', 'chat.0.answer.next.move')
    expect(start).toBeEnabled()
    await act(async () => { fireEvent.click(start) })
    expect(writes.move).toHaveBeenCalledTimes(1)
    expect(writes.move).toHaveBeenCalledWith(view.id, 'pre_mortem', next.at, expect.any(String))
    expect(writes.method).not.toHaveBeenCalled()
  })

  it('renders no box when Core serves a move without any framing methods', () => {
    setWithheldRun()
    const next = { ...first.answer!.next, move: 'pre_mortem', newest: true }
    page(withMethods({ ...viewOf([mine, route]), chat: [answered({ next })] }))
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): the move alone cannot make the box appear.
    expect(screen.queryByTestId('frame-pass')).toBeNull()
    expect(screen.getByTestId('frame-page')).not.toHaveTextContent(/pre-mortem/i)
  })

  it('hides the box without an option card even when Core serves a framing method', () => {
    page(withMethods({ ...viewOf([mine]), chat: [answered()] }, success))
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): served methods still require an option card.
    expect(screen.queryByTestId('frame-pass')).toBeNull()
  })

  it('uses the registry tip for have_true and never shows the word Premise in the Frame', async () => {
    const option = card({ ...route, premises: [{ id: 'p1', text: 'Training takes time', olumi: OLUMI, title: 'Olumi’s estimate' }] })
    page(withMethods(viewOf([mine, option]), haveTrue))
    const frame = screen.getByTestId('frame-page')
    // CHANGED BY DESIGN (Frame v3 Sharpen box, Paul 3 Dec): the have_true tab tips the registry words.
    const tab = within(frame).getByRole('button', { name: 'What needs to be true' })
    await userEvent.setup().hover(tab)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/^What needs to be true$/)
    fireEvent.click(within(frame).getByRole('button', { name: 'To check 1' }))
    expect(within(screen.getByRole('dialog', { name: 'To check' })).getByText('Training takes time')).toBeInTheDocument()
    expect(frame).not.toHaveTextContent(/\bPremise\b/i)
  })

  it('a served next_test stays in its route checks whatever any chat or floor text contains', () => {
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
    const firstChip = firstRoute.getByRole('button', { name: 'To check 2' })
    fireEvent.click(firstChip)
    const firstPanel = firstRoute.getByRole('dialog', { name: 'To check' })
    const firstChecks = within(firstPanel)
    expect(firstChecks.getByText(testText)).toHaveAttribute('data-view', 'opt_a.rows.0.next_test')
    expect(firstChecks.getByText(floorText)).toHaveAttribute('data-view', 'opt_a.rows.1.next_test')
    const otherRoute = within(screen.getByTestId('frame-route-opt_b'))
    fireEvent.click(otherRoute.getByRole('button', { name: 'To check 1' }))
    expect(firstPanel).not.toBeInTheDocument()
    expect(firstChip).toHaveAttribute('aria-expanded', 'false')
    expect(within(otherRoute.getByRole('dialog', { name: 'To check' })).getByText(testText)).toHaveAttribute('data-view', 'opt_b.rows.0.next_test')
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
    fireEvent.click(screen.getByRole('button', { name: 'To check 5' }))
    const assumptions = within(within(screen.getByRole('dialog', { name: 'To check' })).getByRole('list'))
    expect(assumptions.getAllByText(sameText).map((entry) => entry.getAttribute('data-view')))
      .toEqual(['opt_a.premises.1.text', 'opt_a.premises.2.text'])
    expect(assumptions.getAllByRole('listitem').map((item) => item.textContent))
      .toEqual([sameText, sameText, 'Training sessions are shared', 'A staff member is available', 'Training can start in May'])
  })

  it('uses grey direction glyphs and registry names, with Core effect words on hover and keyboard focus only', async () => {
    const causalText = 'More time spent on training reduces the hours available to handle incoming work in the first month.'
    const baseLink: ViewLink = { ...fx.model!.links[0]!, from: route.id, to: mine.id, role: 'effect', causal: null, effect: null }
    const links: ViewLink[] = [
      { ...baseLink, direction: 'raises', causal: {
        sign: 'decreases', of: 'choosing_from', target: mine.heading, disputed: false, author: null, text: causalText,
        strength: { state: 'in_words', figure: null, low: null, likely: null, high: null, unit: null, per: null, share: null, relative_to: null },
      }, effect: { text: 'Unused effect text', title: 'Unused fallback', figure: '2' } },
      { ...baseLink, direction: 'lowers', to: limit.id, label: 'More cover', effect: { text: 'Two extra shifts', title: 'Expected cover', figure: '2' } },
      { ...baseLink, direction: 'depends', to: QUESTION },
      { ...baseLink, direction: undefined, to: mine.id },
    ]
    page(viewOf([route, mine, limit], { links }))
    const drawn = screen.getByTestId('frame-route-opt_a')
    const lines = [...drawn.querySelectorAll<HTMLElement>('[data-view$=".role"]')]
    const ids = ['link-raises', 'link-lowers', 'model-link-to', 'model-link-to'] as const
    expect(lines).toHaveLength(ids.length)
    for (const [i, line] of lines.entries()) {
      expect(line).toHaveClass('flex', 'flex-nowrap')
      expect(line.children).toHaveLength(2)
      const [icon, text] = Array.from(line.children)
      expect(icon).toHaveAttribute('data-testid', ids[i])
      expect(icon).toHaveClass('shrink-0', 'text-text-light')
      expect(icon!.className).toBe(lines[0]!.firstElementChild!.className)
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(text).toHaveClass('min-w-0', 'flex-1', 'break-words')
    }
    expect(lines[0]).toHaveAccessibleName(`Increases ${mine.heading}`)
    expect(lines[1]).toHaveAccessibleName(`Decreases ${limit.heading}`)
    expect(lines[2]!.lastElementChild).toHaveTextContent(fx.model!.question.text)
    expect(drawn).not.toHaveTextContent(causalText)
    expect(drawn).not.toHaveTextContent(/Expected cover|Two extra shifts|More cover|Unused fallback|Unused effect text/)
    expect(screen.queryByText(causalText)).not.toBeInTheDocument()

    const user = userEvent.setup()
    await user.hover(lines[0]!)
    const hovered = await screen.findByRole('tooltip')
    expect(hovered).toHaveTextContent(causalText)
    expect(hovered).toHaveAttribute('data-view', 'model.links.0.causal.text')
    await user.unhover(lines[0]!)
    expect(screen.queryByText(causalText)).not.toBeInTheDocument()
    const routeMark = within(drawn).getByRole('img', { name: OLUMI.title })
    act(() => routeMark.focus())
    await user.tab()
    expect(lines[0]).toHaveFocus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(causalText)
    await user.tab()
    expect(lines[1]).toHaveFocus()
    const fallback = await screen.findByRole('tooltip')
    expect(fallback).toHaveTextContent('Expected cover')
    expect(fallback).toHaveAttribute('data-view', 'model.links.1.effect.title')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(lines[1]).toHaveFocus()
  })
})
