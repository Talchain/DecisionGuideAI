/**
 * The Frame page (spec framing-20261119/mock/SPEC.md, build-now rows 1, 3, 4, 5, 8, 9 and "No model yet"). Cards are bound by id and exact label.
 * Fields are invented over the effects fixture's own cards.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { View, ViewCard, ViewLink, ViewTurn } from '../../../client'
import { requestAsk } from '../../../../canvas/ui/inspector-v2/askSemantic'
import { useViewStore } from '../../../store'
import { findingSurfaceOf, useDockFrontsOlumi } from '../../../findingSurface'
import { answerChoice } from '../../../reasoning/answer'
import { useLaneInspector } from '../../edit/inspectorStore'
import { FRAME_WORDS, FramePage, moreCardsWords } from '../FramePage'
import { FrameOpener, FrameStage } from '../FrameStage'
import { useFrameStage } from '../useFrameStage'

vi.mock('../../../../canvas/ui/inspector-v2/askSemantic', async (original) => ({
  ...await original<typeof import('../../../../canvas/ui/inspector-v2/askSemantic')>(),
  requestAsk: vi.fn(),
}))
vi.mock('../../../reasoning/answer', async (original) => ({
  ...await original<typeof import('../../../reasoning/answer')>(),
  answerChoice: vi.fn().mockResolvedValue(undefined),
}))

const fx: View = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/r5/effects.view3.json'), 'utf8'))
const base = fx.model!.cards.find((c) => c.family === 'goal')!
const card = (over: Record<string, unknown>): ViewCard => ({ ...base, olumi: null, bound: null, author: null, ...over } as unknown as ViewCard)
const OLUMI = { glyph: '◆', title: 'Proposed by Olumi' }
const bound = (text: string, olumi: typeof OLUMI | null, measured = true) => ({ text, title: text, olumi, measured })
const viewOf = (cards: ViewCard[], over: Record<string, unknown> = {}): View => ({ ...fx, model: { ...fx.model!, cards, ...over } } as unknown as View)
const mine = card({ id: 'aim_mine', family: 'goal', heading: 'Pay back within 12 months', bound: null, author: { by: 'person', text: 'Your words', title: '' } })
const olumiAim = card({ id: 'aim_olumi', family: 'goal', heading: 'Payback time within one year', olumi: OLUMI, bound: bound('at most 1 year', OLUMI) })
const limit = card({ id: 'lim_cap', family: 'limit', heading: 'Spend cap', bound: bound('at most £5,000', OLUMI), author: { by: 'person', text: 'Olumi’s wording of what you said', title: '' } })
const route = card({ id: 'opt_a', family: 'option', heading: 'Carry on as now', olumi: OLUMI })

beforeEach(() => {
  vi.stubEnv('VITE_OLUMI_CORE', '0')
  useFrameStage.setState({ open: false, armedFor: null })
  useLaneInspector.setState({ current: null })
})
afterEach(() => { cleanup(); useDockFrontsOlumi.getState().set(false); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks() })
// The page is drawn as FrameStage draws it: the View is the store's and the Frame is open (findingSurfaceOf names the Frame for the finding).
const page = (v: View) => { useViewStore.setState({ view: v } as never); useFrameStage.setState({ open: true }); return render(<FramePage view={v} onClose={() => undefined} />) }

describe('the Frame page', () => {
  it('the question is the headline, and Edit is the first control; finding, routes and the count follow', () => {
    const v = viewOf([mine, limit, route, card({ id: 'f1', family: 'quantity', heading: 'x' })])
    page(v)
    expect(screen.getByTestId('frame-question').textContent).toBe(v.model!.question.text)
    const controls = [...screen.getByTestId('frame-page').querySelectorAll('button')]
    expect(controls[0]).toBe(screen.getByTestId('frame-edit-question'))
    expect(screen.getByTestId('frame-route-opt_a').textContent).toContain('Carry on as now')
    expect(screen.getByTestId('frame-more').textContent).toBe(moreCardsWords(1))
    expect(screen.getByTestId('frame-full-graph')).toBeInTheDocument()
    expect(screen.getByTestId('frame-edit-question').textContent, 'says what it does: it asks, it does not edit in place').toBe(FRAME_WORDS.askChange)
    fireEvent.click(screen.getByTestId('frame-edit-aim_mine'))
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: 'aim_mine' } })
  })
  it('#2 each route says its chance at rest in core\'s headline words; a withheld chance says nothing on the route', () => {
    const chance = { state: 'chance', text: 'about 51% chance', title: 'Chance of the aim', why: null, add: null, aim_id: null }
    const withheld = { state: 'none', text: 'No chance yet', title: 'Every option waits on a figure.', why: 'It needs a size for one link.', add: null, aim_id: null }
    page(viewOf([card({ id: 'opt_x', family: 'option', heading: 'Hire one', headline: chance }), card({ id: 'opt_y', family: 'option', heading: 'Hire two', headline: withheld })]))
    expect(screen.getByTestId('frame-route-opt_x').querySelector('[data-view="opt_x.headline.text"]')?.textContent).toContain('about 51% chance')
    expect([screen.getByTestId('frame-route-opt_y').querySelector('[data-view$=".headline.text"]'), screen.getByTestId('frame-route-opt_y').textContent]).toEqual([null, 'Hire two'])
  })
  it('#2 scope (Codex): core\'s run lead says once what the chances are of; a route whose chance is another aim\'s names that aim by its heading; no chance shown, no lead', () => {
    const LEAD = 'Chance of ‘Handle 160 calls a day’, in this model on current information'
    const on = (aim: string | null) => ({ state: 'chance', text: 'about 51% chance', title: 't', why: null, add: null, aim_id: aim })
    const other = card({ id: 'aim_cost', family: 'goal', heading: 'Stay within £40,000' })
    const run = { ...fx.model!.run, aim: 'aim_calls', lead: LEAD }
    page(viewOf([other, card({ id: 'opt_x', family: 'option', heading: 'Hire one', headline: on('aim_calls') }), card({ id: 'opt_z', family: 'option', heading: 'Hire two', headline: on('aim_cost') })], { run }))
    expect(screen.getAllByText(LEAD)).toHaveLength(1)
    expect([screen.getByTestId('frame-route-opt_x').textContent, screen.getByTestId('frame-route-opt_z').textContent]).toEqual(['Hire one · about 51% chance', 'Hire two · about 51% chance (Stay within £40,000)'])
    cleanup()
    page(viewOf([card({ id: 'opt_y', family: 'option', heading: 'Hire two', headline: { ...on('aim_calls'), state: 'none', why: 'Needs a size.' } })], { run }))
    expect(screen.queryByText(LEAD)).toBeNull()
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
  it('the finding is core\'s own words: most_likely.text, else the waits_on head, label and text', () => {
    const run = fx.model!.run
    if (run === null) throw new Error('the fixture must carry a run')
    const ml = { ...run, most_likely: { ...run.most_likely, text: 'CORE SAYS THIS' } }
    page(viewOf([mine], { run: ml }))
    expect(screen.getByTestId('frame-finding').textContent).toBe('CORE SAYS THIS')
    cleanup()
    page(viewOf([mine], { run: { ...run, most_likely: null, waits_on: { head: 'H', label: 'L', text: 'T', items: [] } } }))
    expect(screen.getByTestId('frame-finding').textContent).toBe('H L T')
  })
  it('the Frame exposes the same typed finding as the panel when it exists, with the earlier model words as fallback', () => {
    const run = fx.model!.run
    if (run === null) throw new Error('the fixture must carry a run')
    const withResult = { ...route, headline: { state: 'chance' } } as unknown as ViewCard
    const finding = { text: 'PANEL SAYS THIS', title: 'PANEL SAYS THIS', figure: null, needs: null }
    page(viewOf([mine, withResult], { run: { ...run, finding } }))
    expect(document.querySelector('[data-finding="frame"] [data-view="run.finding"]')).toHaveTextContent(finding.text)
    expect(screen.queryByTestId('frame-finding')).toBeNull()
    cleanup()
    page(viewOf([mine, withResult], { run: { ...run, finding: null } }))
    expect(screen.getByTestId('frame-finding')).toBeInTheDocument()
    cleanup()
    page(viewOf([mine, route], { run: { ...run, finding } }))
    expect(document.querySelector('[data-finding="frame"] [data-view="run.finding"]')).toHaveTextContent(finding.text)
  })
  it('no model yet: the question and "Build a model from this" only: no Edit, no Full graph', () => {
    page(viewOf([]))
    expect(screen.getByTestId('frame-no-model').textContent).toContain('No model yet')
    expect(screen.getByTestId('frame-build').textContent).toBe('Build a model from this')
    expect(screen.queryByTestId('frame-edit-question')).toBeNull(); expect(screen.queryByTestId('frame-full-graph')).toBeNull()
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

/** The spec's own measure (SPEC.md "Result"): words, controls, objects, on every stored View with a model, drawn in jsdom. */
describe('the build-now page on the stored Views: the spec\'s budget', () => {
  const root = path.resolve('src/olumiView/fixtures')
  const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : []))
  const views = files(root).flatMap((f) => { try { const v = JSON.parse(readFileSync(f, 'utf8')) as View; return v?.model?.cards?.length ? [v] : [] } catch { return [] } })
  const words = (el: Element) => (el.textContent ?? '').split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length
  it('every stored View with a model fits 15 controls and 10 card objects; with a finding of 25 words or fewer it fits 150 words', () => {
    expect(views.length, 'the fixtures must hold Views with a model').toBeGreaterThan(10)
    const over: string[] = []
    for (const v of views) {
      page(v)
      const el = screen.getByTestId('frame-page')
      const f = screen.queryByTestId('frame-finding')
      const short = f === null || words(f) <= 25
      const controls = el.querySelectorAll('button').length, objects = el.querySelectorAll('li').length
      if (controls > 15 || objects > 10 || (short && words(el) > 150)) over.push(`${v.id}: controls ${controls}, objects ${objects}, words ${words(el)}`)
      cleanup()
    }
    expect(over).toEqual([])
  })
})

describe('the stage', () => {
  const setView = (v: View) => useViewStore.setState({ uuid: 'u', sid: v.id, view: v, status: 'ready', error: null, stale: false, at: null })
  it('opens once when the scenario loads with a model; Full graph hides it; the opener brings it back and is pressed', () => {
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

describe('the lane’s reasoning frame', () => {
  const factor = card({ id: 'capacity', family: 'quantity', heading: 'Team capacity' })
  const other = card({ id: 'timing', family: 'quantity', heading: 'Time to train' })
  const secondRoute = card({ id: 'opt_b', family: 'option', heading: 'Bring in help' })
  const nextLabel = 'Clarify scope'
  const nextParts = [{ text: 'Ask the team about capacity. ' }, { cite: 'Team brief' }, { text: '\nAsk about timing.' }]
  const nextPlain = 'Ask the team about capacity. \nAsk about timing.'
  const mockClipboard = (writeText: Clipboard['writeText']) => {
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }))
  }
  const first = fx.chat[0]!
  const reply = first.answer!
  const opening = '## Capacity depends on **training**. Check when the team can start.'
  const findingText = 'In this model, bringing in help has about a 51% chance of meeting the aim.'
  const laterParagraphs = ['Check whether training can happen in parallel.', 'Confirm the cost with the team.']
  const answer = { ...reply,
    answer: [{ text: [opening, findingText, ...laterParagraphs].join('\n\n') }],
    lead: { opening, points: ['A point reserved for the chat.'] },
    next: { ...reply.next, label: nextLabel, text: nextParts, about: [other.id, route.id, 'missing', factor.id] } }
  const make = ({ cards = [mine, olumiAim, route, secondRoute, factor, other, limit], links = [], latest = answer }: {
    cards?: ViewCard[]
    links?: ViewLink[]
    latest?: ViewTurn['answer']
  } = {}): View => ({
    ...viewOf(cards, { links }),
    chat: [first, { ...first, id: first.id + 1, said: 'A later contribution.', answer: latest },
      { ...first, id: first.id + 2, said: 'An unanswered contribution.', answer: null }],
  })

  beforeEach(() => { vi.stubEnv('VITE_OLUMI_CORE', '1') })

  type TypedQuestion = NonNullable<NonNullable<View['model']>['questions']>[number]
  const deadline = {
    id: 'offered-deadline', text: 'Is 31 March your deadline?', about: null, role: 'due', unit: 'day',
    choices: [{ id: 'c1', label: '31 March', value: 90 }, { id: 'c2', label: 'Something else', value: null }],
  } satisfies TypedQuestion
  const plainQuestion: TypedQuestion = { id: 'capacity', text: 'What is the available capacity?', about: null, role: 'value', unit: null }
  const withDeadline = () => {
    const v = make()
    return { ...v, model: { ...v.model!, edit_base: 13, questions: [plainQuestion, deadline] } }
  }

  it('shows only the offered question and both of Core’s choices on first render', () => {
    page(withDeadline())
    const offer = screen.getByTestId('view-model-question')
    expect(within(offer).getByTestId('view-model-question-text').textContent).toBe(deadline.text)
    expect(within(offer).getAllByRole('listitem')).toHaveLength(1)
    for (const choice of deadline.choices) {
      expect(within(offer).getByRole('button', { name: choice.label })).toBeVisible()
    }
  })

  it('sends the inline deadline choice through reasoning/answer', async () => {
    const v = withDeadline()
    const { sid, at, modelChanged } = useViewStore.getState()
    useViewStore.setState({ sid: v.id, at: null, modelChanged: vi.fn().mockResolvedValue(true) })
    try {
      page(v)
      const offer = within(screen.getByTestId('view-model-question'))
      const label = deadline.choices[0]!.label
      await act(async () => { fireEvent.click(offer.getByRole('button', { name: label })) })
      expect(answerChoice).toHaveBeenCalledTimes(1)
      expect(answerChoice).toHaveBeenCalledWith(v.id, 13, deadline.id, 'c1', expect.any(String))
    } finally {
      useViewStore.setState({ sid, at, modelChanged })
    }
  })

  it('opens route-time correction, sends only the selected item and confirms the re-offer', async () => {
    const v = make()
    const batch = {
      id: 'route-times', text: 'Contractor X: 6 weeks (“For support only, Contractor X quotes 6 weeks.”)', about: route.id,
      role: 'route_time', unit: null, choices: [{ id: 'c1', label: 'Yes, all of these', value: null }, { id: 'c2', label: 'Something else', value: null }],
    } satisfies TypedQuestion
    const first = { ...batch, id: 'first-time', correct_duration: true as const,
      choices: [{ id: 'c1' as const, label: 'Yes', value: null }, { id: 'c2' as const, label: 'Set aside', value: null }] }
    const reopened = { ...first, id: 'corrected-time', text: 'Contractor X: 7 weeks (“7 weeks”)' }
    const { sid, at, modelChanged } = useViewStore.getState()
    const refresh = vi.fn().mockResolvedValue(true)
    useViewStore.setState({ sid: v.id, at: null, modelChanged: refresh })
    try {
      const atVersion = (edit_base: number, questions: TypedQuestion[]) => ({ ...v, model: { ...v.model!, edit_base, questions } })
      const { rerender } = page(atVersion(13, [batch]))
      const offer = within(screen.getByTestId('view-model-question'))
      expect(offer.getByTestId('view-model-question-text')).toHaveTextContent(batch.text)
      expect(offer.queryByRole('textbox')).toBeNull()
      await act(async () => { fireEvent.click(offer.getByRole('button', { name: 'Something else' })) })
      expect(answerChoice).toHaveBeenNthCalledWith(1, v.id, 13, batch.id, 'c2', expect.any(String))
      expect(refresh).toHaveBeenCalledTimes(1)

      rerender(<FramePage view={atVersion(14, [first])} onClose={() => undefined} />)
      fireEvent.change(offer.getByRole('textbox', { name: 'Corrected duration' }), { target: { value: '7 weeks' } })
      await act(async () => { fireEvent.click(offer.getByRole('button', { name: 'Review correction' })) })
      expect(answerChoice).toHaveBeenNthCalledWith(2, v.id, 14, first.id, 'c2', expect.any(String), '7 weeks')

      rerender(<FramePage view={atVersion(15, [reopened])} onClose={() => undefined} />)
      expect(offer.getByTestId('view-model-question-text')).toHaveTextContent(reopened.text)
      await act(async () => { fireEvent.click(offer.getByRole('button', { name: 'Yes' })) })
      expect(answerChoice).toHaveBeenNthCalledWith(3, v.id, 15, reopened.id, 'c1', expect.any(String))
    } finally {
      useViewStore.setState({ sid, at, modelChanged })
    }
  })

  // L41 (PL 1105 witness rows, restore PL 0544.2): the offer is visible at first; "Something else" writes nothing and reveals the named maximum; only its explicit selection posts it.
  it('the inline offer: visible at first with c1/c2 only; "Something else" reveals Core’s named maximum; only selecting it sends c3', async () => {
    const ceiling = { id: 'c3' as const, label: 'Use 10 days as the maximum for “Wait for a check-up at the end of March”: 10 days or less meets it', value: 10 }
    const v0 = withDeadline(), v = { ...v0, model: { ...v0.model, questions: [plainQuestion, { ...deadline, alternative: ceiling }] } }
    const { sid, at, modelChanged } = useViewStore.getState()
    useViewStore.setState({ sid: v.id, at: null, modelChanged: vi.fn().mockResolvedValue(true) })
    try {
      page(v)
      const offer = within(screen.getByTestId('view-model-question'))
      const shown = () => offer.getAllByRole('button').filter((b) => b.dataset.choice !== undefined).map((b) => b.dataset.choice)
      expect(shown()).toEqual(['c1', 'c2'])
      expect(offer.queryByRole('button', { name: ceiling.label })).toBeNull()
      await act(async () => { fireEvent.click(offer.getByRole('button', { name: 'Something else' })) })
      expect(shown()).toEqual(['c1', 'c2', 'c3'])
      expect(answerChoice).toHaveBeenCalledTimes(1)
      expect(answerChoice).toHaveBeenLastCalledWith(v.id, 13, deadline.id, 'c2', expect.any(String))
      await act(async () => { fireEvent.click(offer.getByRole('button', { name: ceiling.label })) })
      expect(answerChoice).toHaveBeenCalledTimes(2)
      expect(answerChoice).toHaveBeenLastCalledWith(v.id, 13, deadline.id, 'c3', expect.any(String))
    } finally {
      useViewStore.setState({ sid, at, modelChanged })
    }
  })

  it('draws no offer for questions without choices', () => {
    const v = withDeadline()
    page({ ...v, model: { ...v.model, questions: [plainQuestion] } })
    expect(screen.queryByTestId('view-model-question')).toBeNull()
  })

  it('shows no offered choice buttons off the Core lane', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0')
    page(withDeadline())
    for (const choice of deadline.choices) {
      expect(screen.queryByRole('button', { name: choice.label })).toBeNull()
    }
  })

  it('renders only the latest answered turn’s opening with rich text and a three-line clamp', () => {
    page(make())
    const read = screen.getByTestId('frame-read')
    expect(read).toHaveTextContent(FRAME_WORDS.read)
    expect(read).toHaveTextContent(FRAME_WORDS.provisional)
    expect(read.querySelector('[data-olumi-mark]')).not.toBeNull()
    const lead = read.querySelector('[data-view="chat.1.answer.lead.opening"]')
    expect(lead?.textContent).toBe('Capacity depends on training. Check when the team can start.')
    expect(lead).toHaveClass('line-clamp-3')
    const frame = screen.getByTestId('frame-page')
    expect(frame).not.toHaveTextContent('##')
    expect(frame).not.toHaveTextContent('**')
    for (const paragraph of laterParagraphs) expect(frame).not.toHaveTextContent(paragraph)
    expect(frame).not.toHaveTextContent(answer.lead.points[0]!)
  })

  it.each([undefined, '', ' \n '])('shows the Frame finding without a read when the opening is %j', (opening) => {
    const v = make({ latest: { ...answer, lead: opening === undefined ? undefined : { opening, points: [] } } })
    const finding = { text: 'The model finding', title: 'Current finding', figure: null, needs: null }
    v.model!.run = { ...v.model!.run!, finding }
    page(v)
    expect(screen.queryByTestId('frame-read')).toBeNull()
    expect(document.querySelector('[data-finding="frame"] [data-view="run.finding"]')).toHaveTextContent(finding.text)
  })

  it('shows the finding exactly once alongside the read when the Frame owns it', () => {
    const v = make()
    const finding = { text: findingText, title: 'Current finding', figure: null, needs: null }
    v.model!.run = { ...v.model!.run!, finding }
    page(v)
    expect(screen.getByTestId('frame-read')).not.toHaveTextContent(findingText)
    const frame = screen.getByTestId('frame-page')
    expect(frame.querySelector('[data-finding="frame"]')).toHaveTextContent(findingText)
    expect(frame.textContent?.split(findingText)).toHaveLength(2)
  })

  it('leaves the no-lead finding to the visible Olumi panel when it owns the finding', () => {
    const withResult = { ...route, headline: { state: 'chance' } } as unknown as ViewCard
    const v = make({ cards: [mine, withResult], latest: { ...answer, lead: undefined } })
    v.model!.run = { ...v.model!.run!, finding: { text: 'The panel finding', title: 'Current finding', figure: null, needs: null } }
    expect(findingSurfaceOf(v, { olumiFronted: true, frameShown: true })).toBe('panel')
    useDockFrontsOlumi.getState().set(true)
    page(v)
    expect(screen.queryByTestId('frame-read')).toBeNull()
    expect(screen.getByTestId('frame-page').querySelector('[data-finding]')).toBeNull()
  })

  // PL 1142: the aim on the path is not repeated under Model context, so its own Edit (the action its row has) is drawn on its path card; it opens THAT aim, never another record.
  it('the aim on the path keeps its own Edit, on its path card, opening that aim; no other path card gets one', () => {
    page(make())
    const path = screen.getByTestId('frame-path'), aimCard = within(path).getAllByTestId('frame-path-card').find((el) => el.dataset.cardId === mine.id)!
    const edits = within(path).getAllByRole('button').filter((b) => b.dataset.testid?.startsWith('frame-edit-'))
    expect(edits.map((b) => b.dataset.testid)).toEqual([`frame-edit-${mine.id}`])
    expect(within(aimCard).getByTestId(`frame-edit-${mine.id}`).getAttribute('aria-label')).toBe(`${FRAME_WORDS.edit}: ${mine.heading}`)
    expect(screen.getAllByTestId(`frame-edit-${mine.id}`)).toHaveLength(1)
    fireEvent.click(within(aimCard).getByTestId(`frame-edit-${mine.id}`))
    expect(useLaneInspector.getState().current).toMatchObject({ target: { kind: 'card', id: mine.id } })
  })

  // A2-A3 (a), the E journey's route: an on-path aim whose bar is a figure Core lets them edit (a confirmed deadline) opens THAT bar's figure editor, never the aim's details or another record.
  it('the on-path aim with an editable bar: its Edit opens that bar’s figure editor', () => {
    const bar = card({ id: 'deadline_bar', family: 'quantity', heading: `Deadline: ${mine.heading}`, bar_of: mine.id,
      figure: { text: '10 weeks', title: '10 weeks', edit: { prompt: 'New figure', ask: 'Type a new figure.' } } })
    const v = make({ cards: [mine, bar, olumiAim, route, secondRoute, factor, other, limit] })
    page({ ...v, model: { ...v.model!, edit_base: 13 } })
    const path = screen.getByTestId('frame-path')
    fireEvent.click(within(path).getByTestId(`frame-edit-${mine.id}`))
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: bar.id }, edit: 'value' })
  })

  it('resolves about cards, puts options first and the first aim last, and draws only actual neighbour links in their direction', () => {
    const link = fx.model!.links[0]!
    page(make({ links: [
      { ...link, from: other.id, to: route.id },
      { ...link, from: factor.id, to: mine.id },
      { ...link, from: route.id, to: mine.id },
    ] }))
    const cards = screen.getAllByTestId('frame-path-card')
    expect(cards.map((el) => el.dataset.cardId)).toEqual([route.id, other.id, factor.id, mine.id])
    expect(cards[0]?.querySelector('[data-node-shape="option"]')).not.toBeNull()
    expect(cards[0]?.querySelector('[data-olumi-mark]')).not.toBeNull()
    expect(cards[3]?.querySelector('[data-node-shape="goal"]')).not.toBeNull()
    expect(cards[3]?.querySelector('[data-person-mark]')).not.toBeNull()
    const links = screen.getAllByTestId('frame-path-link')
    expect(links.map((el) => [el.dataset.from, el.dataset.to])).toEqual([[other.id, route.id], [factor.id, mine.id]])
    expect(links[0]?.previousElementSibling).toBe(cards[0])
    expect(links[1]?.previousElementSibling).toBe(cards[2])
  })

  it('draws no path when about is empty and no connectors when links are empty', () => {
    page(make({ latest: { ...answer, stories: [{ text: 'A pre-mortem story', rests_on: [factor.id], option: route.id, in_control: false }], next: { ...answer.next, about: [] } } }))
    expect(screen.queryByTestId('frame-path')).toBeNull()
    expect(screen.queryByText('A pre-mortem story')).toBeNull()
    cleanup()
    page(make())
    expect(screen.getByTestId('frame-path')).toBeInTheDocument()
    expect(screen.queryByTestId('frame-path-link')).toBeNull()
  })

  it('uses only the path option’s labelled premises and maps their provenance to the marks', async () => {
    page(make())
    expect(screen.queryByText(FRAME_WORDS.restsOn)).toBeNull()
    cleanup()
    const rests_on = [
      { id: 'o', whose: 'olumi', label: 'Training range', author: 'Olumi’s estimate' },
      { id: 'p', whose: 'theirs', label: 'Current capacity', author: 'Team’s figure' },
      { id: 'm', whose: 'mixed', label: 'Shared estimate', author: 'Team’s figure with Olumi’s range' },
    ] as const
    page(make({ cards: [mine, factor, { ...route, rests_on: [...rests_on] }] }))
    expect(screen.getByText(FRAME_WORDS.restsOn)).toBeInTheDocument()
    for (const item of rests_on) {
      const label = screen.getByText(item.label)
      expect(label).toHaveAttribute('data-view', `${route.id}.rests_on.${item.id}.label`)
      const row = label.closest('li')!
      expect(Boolean(row.querySelector('[data-olumi-mark]'))).toBe(item.whose !== 'theirs')
      expect(Boolean(row.querySelector('[data-person-mark]'))).toBe(item.whose !== 'olumi')
      if (item.whose !== 'theirs') expect(row).toHaveClass('border-info', 'border-solid')
    }
    fireEvent.pointerEnter(screen.getByText('Training range').parentElement!)
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent('Olumi’s estimate')
    expect(tip).toHaveAttribute('data-view', `${route.id}.rests_on.o.author`)
  })

  it('shows the next label and Words, copies only the plain text, and hands the same text to Ask Olumi', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    mockClipboard(writeText)
    page(make())
    expect(screen.getByText(nextLabel)).toHaveAttribute('data-view', 'chat.1.answer.next.label')
    expect(screen.getByText('Ask the team about capacity.')).toHaveAttribute('data-view', 'chat.1.answer.next.text.0.text')
    const copy = screen.getByRole('button', { name: FRAME_WORDS.copy })
    expect(copy).toHaveClass('bg-success')
    fireEvent.click(copy)
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(nextPlain)
    await screen.findByRole('button', { name: FRAME_WORDS.copied })
    expect(requestAsk).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: FRAME_WORDS.ask }))
    expect(requestAsk).toHaveBeenCalledTimes(1)
    expect(requestAsk).toHaveBeenCalledWith({ text: nextPlain, label: nextPlain, source: 'frame' })
  })

  it('selects the exact plain next text when clipboard permission is denied', async () => {
    mockClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    page(make())
    fireEvent.click(screen.getByRole('button', { name: FRAME_WORDS.copy }))
    const fallback = await screen.findByRole('textbox', { name: FRAME_WORDS.nextStep }) as HTMLTextAreaElement
    await waitFor(() => expect(fallback).toHaveFocus())
    expect(fallback.value.slice(fallback.selectionStart, fallback.selectionEnd)).toBe(nextPlain)
    expect(screen.queryByRole('button', { name: FRAME_WORDS.copied })).toBeNull()
  })

  it('keeps the first brief and remaining model context below the path, with traceable words and solid Olumi borders', () => {
    page(make())
    const brief = screen.getByText(first.said)
    expect(brief).toHaveAttribute('data-view', 'chat.0.said')
    expect(brief).toHaveClass('line-clamp-6')
    expect(brief.closest('details')).not.toHaveAttribute('open')
    const context = screen.getByRole('heading', { name: FRAME_WORDS.context }).parentElement!
    expect(within(context).getByTestId('frame-question')).toHaveAttribute('data-view', 'model.question.text')
    expect(within(context).queryByText(mine.heading)).toBeNull()
    expect(within(context).queryByText(route.heading)).toBeNull()
    expect(within(context).getByText(secondRoute.heading)).toHaveAttribute('data-view', `${secondRoute.id}.heading`)
    expect(within(context).getByTestId('frame-more')).toHaveTextContent(moreCardsWords(1))
    expect(within(context).getByRole('button', { name: FRAME_WORDS.fullGraph })).toBeInTheDocument()
    for (const item of [screen.getByTestId('frame-read'), screen.getAllByTestId('frame-path-card')[0], screen.getByTestId('frame-card-aim_olumi'),
      screen.getByText(FRAME_WORDS.nextStep, { selector: 'h3' }).parentElement]) {
      expect(item).toHaveClass('border-solid', 'border-info')
      expect(item).not.toHaveClass('border-dashed')
    }
    const walker = document.createTreeWalker(screen.getByTestId('frame-page'), NodeFilter.SHOW_TEXT)
    const untraced: string[] = []
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const value = node.textContent?.trim() ?? ''
      if (value && !Object.values<string>(FRAME_WORDS).includes(value) && !node.parentElement?.closest('[data-view], [data-view-cite]')) untraced.push(value)
    }
    expect(untraced).toEqual([])
  })

  it('keeps the older question-first look off the lane even with an answer present', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0')
    page(make())
    expect(screen.getByTestId('frame-page').firstElementChild).toContainElement(screen.getByTestId('frame-question'))
    expect(screen.getByTestId('frame-route-opt_a')).toHaveClass('border-dashed')
    expect(screen.queryByTestId('frame-read')).toBeNull()
    expect(screen.queryByTestId('frame-path')).toBeNull()
  })
})
