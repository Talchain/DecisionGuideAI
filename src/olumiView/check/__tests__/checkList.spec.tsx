import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const canvas = vi.hoisted(() => ({ ring: vi.fn(), focus: vi.fn(), reach: vi.fn(), show: vi.fn() }))
const chat = vi.hoisted(() => ({ method: vi.fn(), prefill: vi.fn() }))
vi.mock('../../reasoning/tabRing', async (original) => ({ ...await original<typeof import('../../reasoning/tabRing')>(), ringFrom: canvas.ring }))
vi.mock('../../../canvas/utils/focusHelpers', async (original) => ({ ...await original<typeof import('../../../canvas/utils/focusHelpers')>(), focusNodeById: canvas.focus }))
vi.mock('../../v12/showInWorkspace/show', async (original) => ({ ...await original<typeof import('../../v12/showInWorkspace/show')>(), recordReach: canvas.reach, showRecord: canvas.show }))
vi.mock('../../ViewChat', async (original) => {
  const real = await original<typeof import('../../ViewChat')>()
  return {
    ...real,
    runMethod: chat.method,
    prefillComposer: (text: string) => {
      chat.prefill(text)
      real.prefillComposer(text)
    },
  }
})

import { getOutputTabsForParity } from '../../../canvas/components/OutputsDock'
import { useCanvasStore } from '../../../canvas/store'
import { useUIStore } from '../../../stores/uiStore'
import type { View } from '../../client'
import { installCanvasFocus } from '../../focus/canvas'
import { setFocusSubject } from '../../focus/subject'
import { viewOf } from '../../port/__tests__/viewAt'
import { useReasoningFocus } from '../../reasoning/focusRequest'
import { useViewStore } from '../../store'
import { useViewChat } from '../../ViewChat'
import { CheckList, CHECK_FILL } from '../CheckList'
import { checkItemsOf, checkNeedsOf } from '../items'
import { CHECK_WORDS } from '../words'

const fixture = () => {
  const view = viewOf('golden/bakery')
  const model = view.model!
  const run = model.run!
  const aim = run.find_out![0]!
  const [first, second] = aim.figures
  aim.figures = [second!, first!]
  run.find_out_heading = 'Core heading'
  run.find_out!.push({ ...aim, aim: 'within_budget', line: 'Core line without figures', figures: [] })
  const ranked = model.cards.find((card) => card.id === first!.id)!
  const other = model.cards.find((card) => card.id === 'oven_price')!
  for (const card of [ranked, other]) {
    card.heading = first!.label
    card.figure = { ...card.figure!, text: '' }
    card.values = null
    card.status = null
  }
  other.worth_checking = [{ code: 'assumption_without_test', title: other.heading, text: 'Core observation', olumi: true, rests_on: [] }]
  run.shared_blockers = [
    { aim_id: other.id, options: [], text: 'Same words' },
    { aim_id: ranked.id, options: [], text: 'Same words' },
  ]
  const option = model.cards.find((card) => card.id === 'second_oven')!
  const none = option.rows.find((item) => item.kind === 'none')!
  const chance = option.rows.find((item) => item.kind === 'chance')!
  for (const card of model.cards.filter((item) => item.family === 'option')) card.rows = []
  option.rows = [none, { ...chance, chance: null, title: '', value: 'Core held chance' }]
  run.waits_on = { head: '', label: '', text: '', items: [
    { id: 'fitting', text: 'Same words', title: 'First wait', answer: false, unknown: null, edit: null },
    { id: 'fitting', text: 'Second wait', title: '', answer: false, unknown: null, edit: null },
  ] }
  model.cards[0]!.challenged = true
  model.coaching_questions = ['Core question Z', 'Core question A']
  model.sharpen = [
    { id: 'shared_mechanism', lead: '', emphasis: 'Core fallback', rationale: 'Core reason', move: null },
    { id: 'risk_count', lead: 'Core lead', emphasis: 'Core emphasis', rationale: 'Core rationale', move: 'pre_mortem' },
  ]
  view.session!.methods = [{ ...view.session!.methods[0]!, id: 'pre_mortem', text: 'Core method' }]
  return { view, model, ranked, other, aim, first: first!, second: second! }
}

const show = (view: View) => {
  useViewStore.setState({ view, sid: view.id, at: null, error: null, stale: false, status: 'ready' })
  return render(<CheckList model={view.model!} view={view} sid={view.id} />)
}
const row = (key: string) => document.querySelector<HTMLButtonElement>(`[data-check-item="${key}"]`)!
const details = (button: HTMLButtonElement) => document.getElementById(button.getAttribute('aria-controls')!)!
const toggle = (group: string) => document.querySelector<HTMLButtonElement>(`[data-check-more="${group}"]`)!
let unsubscribeCanvas: (() => void) | undefined

afterEach(() => {
  cleanup()
  unsubscribeCanvas?.()
  unsubscribeCanvas = undefined
  setFocusSubject(null)
  useCanvasStore.getState().clearSelection()
  useUIStore.setState({ activeOutputTab: 'results', activeOutputTabVersion: 0 })
  useViewChat.setState({ text: '', prefilled: null })
  vi.clearAllMocks()
  canvas.reach.mockReset()
  canvas.show.mockReset()
  vi.unstubAllEnvs()
  useViewStore.setState({ sid: null, view: null, at: null })
  useReasoningFocus.setState({ request: null })
})

describe('What to check', () => {
  it('uses the fixed groups and Core order, keeping identical words and listing blocked figures once in readiness', () => {
    const { model, view, ranked, other, first, second } = fixture()
    const groups = checkItemsOf(model, view)
    expect(groups.map((group) => group.kind)).toEqual(['needs', 'find', 'examine'])
    const [needs, find, examine] = groups.map((group) => group.blocks.flatMap((block) => block.items))
    expect(needs!.slice(0, 2).map(({ key, short }) => [key, short])).toEqual([['blocks:0', 'Same words'], ['blocks:1', 'Same words']])
    expect(needs!.filter(({ kind }) => kind === 'waits').map(({ key, short }) => [key, short])).toEqual([['waits:fitting', 'Same words']])
    expect(checkNeedsOf(model).map(({ key }) => key)).toEqual([
      'blocks:0', 'blocks:1', 'none:second_oven.0', 'held:second_oven.1', 'waits:fitting', `worth:${other.id}.0`,
    ])
    expect(needs!.map(({ key }) => key)).toEqual(checkNeedsOf(model).map(({ key }) => key))
    expect(needs!.at(-1)).toMatchObject({ key: `worth:${other.id}.0`, short: other.heading, at: `${other.id}.worth_checking.0.title`, long: [{ text: 'Core observation', at: `${other.id}.worth_checking.0.text` }] })
    expect(find!.map(({ key }) => key)).toEqual([`f:0:${second.id}`, `f:0:${first.id}`])
    const widen = ['askOption', 'askRisk'].filter((key) => view.model_words[key as keyof View['model_words']]).map((key) => `w:${key}`)
    expect(examine!.map(({ key }) => key)).toEqual([`c:${model.cards[0]!.id}`, 'q:0', 'q:1', ...widen, 's:risk_count', 's:shared_mechanism'])
    show(view)
    expect([...document.querySelectorAll<HTMLElement>('[data-check-group]')].map((el) => el.dataset.checkGroup)).toEqual(['needs', 'find', 'examine'])
    expect(screen.getByText('Core heading')).toHaveAttribute('data-view', 'run.find_out_heading')
    expect(document.querySelector('[data-view="within_budget.heading"]')).toHaveTextContent(model.cards.find((card) => card.id === 'within_budget')!.heading)
    expect(screen.queryByText('Core line without figures')).toBeNull()
    expect(toggle('find')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle('find'))
    expect(screen.getByText('Core line without figures')).toHaveAttribute('data-view', 'run.find_out.1.line')
    expect(document.querySelector('[data-view="run.find_out.0.line"]')).toHaveTextContent(model.run!.find_out![0]!.line)

    model.run!.shared_blockers = []
    expect(checkNeedsOf(model).filter(({ kind }) => kind === 'size').map(({ key }) => key)).toEqual([`size:${ranked.id}`, `size:${other.id}`])
    const unblocked = checkItemsOf(model, view).find(({ kind }) => kind === 'needs')!
    expect(unblocked.blocks.flatMap(({ items }) => items.filter(({ kind }) => kind === 'size').map(({ key }) => key))).toEqual([`size:${other.id}`])
  })

  it('shows four readiness tiles and the observation at rest, then the remaining tiles and card-less rows', async () => {
    const user = userEvent.setup()
    const { view, model, other } = fixture()
    model.run!.shared_blockers![0]!.aim_id = 'carry_on'
    model.run!.shared_blockers!.push({ aim_id: 'unshown-aim', options: [], text: 'Core card-less need' })
    show(view)
    const needs = document.querySelector('[data-check-group="needs"]')!
    const keys = () => [...needs.querySelectorAll<HTMLButtonElement>('[data-check-item]')].map((button) => button.dataset.checkItem)
    expect(keys()).toEqual(['blocks:0', 'blocks:1', 'none:second_oven.0', 'held:second_oven.1', `worth:${other.id}.0`])
    expect(toggle('needs')).toHaveTextContent(CHECK_WORDS.more(3))
    const held = row('held:second_oven.1')
    expect(checkNeedsOf(model).find(({ key }) => key === 'held:second_oven.1')?.options).toEqual([
      { id: 'second_oven', short: 'Core held chance', at: 'second_oven.rows.1.value', long: [] },
    ])
    expect(held.closest('ul')).toHaveClass('grid-cols-2')
    expect(held.querySelector('[data-node-shape="option"]')).toHaveAttribute('width', '14')
    expect(held.querySelector('[data-letter-chip]')).toHaveTextContent('A')
    expect(held.querySelector('[data-view="second_oven.heading"]')).toHaveClass('line-clamp-2')
    expect(held).toHaveAttribute('aria-expanded', 'false')
    expect(held).not.toHaveAttribute('aria-pressed')
    await user.hover(held)
    const tip = await screen.findByRole('tooltip')
    expect(tip.querySelector('[data-tip-title]')).toHaveAttribute('data-view', 'second_oven.rows.1.value')
    expect(tip).toHaveTextContent('Core held chance')
    await user.click(held)
    expect(held).toHaveAttribute('aria-expanded', 'true')
    expect(details(held)).toHaveClass('col-span-2')
    expect(held.nextElementSibling).toBe(details(held))
    expect(details(held).querySelector('[data-view="second_oven.rows.1.value"]')).toHaveTextContent('Core held chance')
    expect(within(details(held)).getAllByRole('button')).toEqual([within(details(held)).getByRole('button', { name: CHECK_WORDS.ask })])
    fireEvent.click(held)
    expect(details(held)).toHaveAttribute('hidden')
    fireEvent.click(toggle('needs'))
    expect(keys().slice(4)).toEqual(['waits:fitting', `size:${other.id}`, `worth:${other.id}.0`, 'blocks:2'])
    expect(row('waits:fitting').querySelector('svg.lucide-hourglass')).toBeInTheDocument()
    expect(row(`size:${other.id}`).querySelector('svg.lucide-sliders-horizontal')).toBeInTheDocument()
    expect(row('blocks:2')).not.toHaveAttribute('data-check-tile')
    expect(row('blocks:2')).toHaveTextContent('Core card-less need')
    const check = screen.getByTestId('check-list')
    expect(check.querySelector('.ok-face-mark-track')).toBeNull()
    for (const item of check.querySelectorAll('[data-check-item]')) {
      expect(item).toHaveAttribute('data-ds', item.hasAttribute('data-check-tile') ? 'panel-tile' : 'panel-row')
    }
  })

  it('retargets to the first matching row and unfolds its group without moving focus or the camera', () => {
    const { view, ranked } = fixture()
    unsubscribeCanvas = installCanvasFocus()
    show(view)
    act(() => row('blocks:0').focus())
    expect(row('waits:fitting')).toBeNull()
    act(() => useCanvasStore.getState().selectNodes(['fitting']))
    expect(row('waits:fitting')).toHaveAttribute('aria-expanded', 'true')
    expect(toggle('needs')).toHaveAttribute('aria-expanded', 'true')
    expect(row('blocks:0')).toHaveFocus()
    expect(canvas.focus).not.toHaveBeenCalled()
    expect(canvas.show).not.toHaveBeenCalled()

    act(() => useCanvasStore.getState().selectNodes([ranked.id]))
    expect(row('blocks:1')).toHaveAttribute('aria-expanded', 'true')
    expect(row(`f:0:${ranked.id}`)).toHaveAttribute('aria-expanded', 'false')
    act(() => useCanvasStore.getState().selectNodes(['carry_on']))
    expect(row('blocks:1')).toHaveAttribute('aria-expanded', 'true')
    expect(row('blocks:0')).toHaveFocus()

    canvas.ring.mockClear()
    fireEvent.click(row('blocks:1'))
    expect(row('blocks:1')).toHaveAttribute('aria-expanded', 'false')
    expect(canvas.ring).not.toHaveBeenCalled()
  })

  it('keeps a canvas row dismissed through a View refresh until a new canvas subject is set', () => {
    const { view, other } = fixture()
    const { rerender } = show(view)
    const subject = { kind: 'card', id: other.id, cards: [other.id], source: 'canvas' } as const
    act(() => setFocusSubject(subject))
    expect(row('blocks:0')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(row('blocks:0'))
    expect(row('blocks:0')).toHaveAttribute('aria-expanded', 'false')

    const refreshed = structuredClone(view)
    rerender(<CheckList model={refreshed.model!} view={refreshed} sid={refreshed.id} />)
    expect(row('blocks:0')).toHaveAttribute('aria-expanded', 'false')
    act(() => setFocusSubject(subject))
    expect(row('blocks:0')).toHaveAttribute('aria-expanded', 'true')
  })

  it('drops the selected gap when a same-scenario refresh reuses its key for another card', () => {
    const { view, other, ranked } = fixture()
    const { rerender } = show(view)
    fireEvent.click(row('blocks:0'))
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [other.id])

    const refreshed = structuredClone(view)
    refreshed.model!.run!.shared_blockers!.shift()
    rerender(<CheckList model={refreshed.model!} view={refreshed} sid={refreshed.id} />)
    expect(row('blocks:0')).toHaveAttribute('data-check-tile', ranked.id)
    expect(row('blocks:0')).toHaveAttribute('aria-expanded', 'false')
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [])
  })

  it('places Ask Olumi after the row action, prefills the exact words once and fronts Olumi', () => {
    const { view, first } = fixture()
    vi.stubEnv('VITE_FEATURE_AI_PANEL_V2', 'true')
    useUIStore.setState({ activeOutputTab: 'analysisNew' })
    useViewChat.setState({ text: 'Existing draft' })
    show(view)
    expect(screen.queryByRole('button', { name: CHECK_WORDS.ask })).toBeNull()
    const figure = row(`f:0:${first.id}`)
    fireEvent.click(figure)
    const ask = within(details(figure)).getByRole('button', { name: CHECK_WORDS.ask })
    expect(within(details(figure)).getAllByRole('button')).toEqual([screen.getByTestId(`check-edit-${first.id}`), ask])
    fireEvent.click(ask)
    expect(chat.prefill.mock.calls).toEqual([[first.label]])
    expect(useViewChat.getState().text).toBe(`Existing draft\n${first.label}`)
    expect(useUIStore.getState().activeOutputTab).toBe('olumi')

    fireEvent.click(toggle('examine'))
    const question = row('q:0')
    fireEvent.click(question)
    expect(within(details(question)).getAllByRole('button').map((button) => button.textContent)).toEqual([CHECK_FILL])
  })

  it('uses the find heading to disclose the scope when all its figures fit', () => {
    const { view, model, aim } = fixture()
    model.run!.find_out = [aim]
    show(view)
    const button = toggle('find')
    const aimHeading = () => document.querySelector('[data-check-aim-heading]')
    expect(within(screen.getByRole('heading', { name: /Core heading/ })).getByRole('button')).toBe(button)
    expect(aimHeading()).toBeNull()
    expect(document.querySelector('[data-check-aim-line]')).toBeNull()
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(aimHeading()).toHaveAttribute('data-view', `${aim.aim}.heading`)
    expect(document.querySelector('[data-view="run.find_out.0.line"]')).toHaveTextContent(aim.line)
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(document.querySelector('[data-check-aim-line]')).toBeNull()
  })

  it('shows the method lead at rest, emphasis on hover and each selected segment at its own path', async () => {
    const user = userEvent.setup()
    const { view } = fixture()
    show(view)
    fireEvent.click(toggle('examine'))
    const method = row('s:risk_count')
    expect(method).toHaveTextContent(/^Core lead$/)
    expect(method.querySelector('[data-view="sharpen.1.lead"]')).toHaveClass('line-clamp-2')
    expect(row('s:shared_mechanism')).toHaveTextContent(/^Core fallback$/)
    await user.hover(method)
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent(/^Core emphasis$/)
    expect(tip).toHaveAttribute('data-view', 'sharpen.1.emphasis')
    await user.click(method)
    expect([...details(method).querySelectorAll('[data-view]')].map((el) => [el.textContent, el.getAttribute('data-view')])).toEqual([
      ['Core emphasis', 'sharpen.1.emphasis'], ['Core rationale', 'sharpen.1.rationale'],
    ])
    expect(chat.method).not.toHaveBeenCalled()
    await user.click(within(details(method)).getByRole('button', { name: 'Core method' }))
    expect(chat.method.mock.calls).toEqual([['pre_mortem']])
  })

  it('selects one card, holds its shared ring apart from hover, and hides the actions when deselected', () => {
    const { view, first, second } = fixture()
    canvas.reach.mockReturnValue('card')
    const { unmount } = show(view)
    const mark = within(row(`f:0:${second.id}`)).getByRole('img', { name: second.mark!.title })
    expect(mark).toHaveAttribute('data-view', 'run.find_out.0.figures.0.mark.glyph')
    expect(mark.textContent).toBe(second.mark!.glyph)
    const button = row(`f:0:${first.id}`)
    expect(button.querySelector('[data-view$=".mark.glyph"]')).toBeNull()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('data-ds', 'panel-row')
    const value = button.querySelector('[data-view="run.find_out.0.figures.1.estimate_text"]')!
    expect(value.textContent).toBe(first.estimate_text)
    expect(value.closest('.tabular-nums')).not.toBeNull()
    fireEvent.pointerEnter(button)
    expect(canvas.ring).toHaveBeenLastCalledWith('check-tab-hover', [first.id])
    fireEvent.click(button)
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [first.id])
    expect(canvas.focus.mock.calls).toEqual([[first.id]])
    expect(button).toHaveAttribute('data-selected', 'true')
    expect(within(details(button)).getByTestId(`check-edit-${first.id}`)).toBeInTheDocument()
    const give = within(details(button)).getByTestId(`check-give-${first.id}`)
    expect(give.querySelector('[data-view="run.find_out.0.figures.1.give.text"]')?.textContent).toBe(first.give!.text)
    expect(details(button).querySelector('[data-view="run.find_out.0.figures.1.line"]')?.textContent).toBe(first.line)
    expect(details(button).querySelector('[data-view="run.find_out.0.figures.1.estimate_text"]')).toBeNull()
    fireEvent.pointerLeave(button)
    expect(canvas.ring).toHaveBeenLastCalledWith('check-tab-hover', [])
    fireEvent.click(button)
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [])
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId(`check-edit-${first.id}`)).toBeNull()
    expect(canvas.focus).toHaveBeenCalledTimes(1)
    fireEvent.click(button)
    unmount()
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [])
  })

  it('moves focus between row buttons and uses native Enter and Space activation', async () => {
    const user = userEvent.setup()
    const { view, other, second } = fixture()
    canvas.reach.mockReturnValue('show')
    show(view)
    await user.tab()
    expect(row('blocks:0')).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}')
    const observation = row(`worth:${other.id}.0`)
    expect(observation).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const ranked = row(`f:0:${second.id}`)
    expect(ranked).toHaveFocus()
    expect(ranked).toHaveAttribute('tabindex', '0')
    await user.keyboard('{Enter}')
    expect(ranked).toHaveAttribute('aria-expanded', 'true')
    expect(canvas.show.mock.calls).toEqual([[second.id]])
    expect(canvas.focus).not.toHaveBeenCalled()
    await user.keyboard(' ')
    expect(ranked).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{ArrowUp}')
    expect(observation).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(row('held:second_oven.1')).toHaveFocus()
  })

  it('focuses a folded card only after the show finishes and the card is reachable', async () => {
    const { view, first } = fixture()
    let finish!: () => void
    canvas.reach.mockReturnValueOnce('show').mockReturnValueOnce('card')
    canvas.show.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve }))
    show(view)
    fireEvent.click(row(`f:0:${first.id}`))
    expect(canvas.show.mock.calls).toEqual([[first.id]])
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [first.id])
    expect(canvas.focus).not.toHaveBeenCalled()
    await act(async () => finish())
    expect(canvas.reach.mock.calls).toEqual([[first.id], [first.id]])
    expect(canvas.focus.mock.calls).toEqual([[first.id]])
  })

  it('does not focus a revealed card after its row has been deselected', async () => {
    const { view, first } = fixture()
    let finish!: () => void
    canvas.reach.mockReturnValueOnce('show').mockReturnValue('card')
    canvas.show.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve }))
    show(view)
    const button = row(`f:0:${first.id}`)
    fireEvent.click(button)
    fireEvent.click(button)
    await act(async () => finish())
    expect(canvas.focus).not.toHaveBeenCalled()
  })

  it('does not reselect the first panel row when its unfold resolves after another panel press', async () => {
    const { view, first, second } = fixture()
    let finish!: () => void
    canvas.reach.mockReturnValueOnce('show').mockReturnValue('card')
    canvas.show.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve }))
    show(view)
    const a = row(`f:0:${first.id}`)
    const b = row(`f:0:${second.id}`)
    fireEvent.click(a)
    fireEvent.click(b)
    await act(async () => finish())
    expect(canvas.focus.mock.calls).toEqual([[second.id]])
    expect(a).toHaveAttribute('aria-expanded', 'false')
    expect(b).toHaveAttribute('aria-expanded', 'true')
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [second.id])
  })

  it('cancels pending panel focus when the canvas selects a card with no matching row', async () => {
    const { view, first } = fixture()
    let finish!: () => void
    canvas.reach.mockReturnValueOnce('show').mockReturnValue('card')
    canvas.show.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve }))
    show(view)
    const button = row(`f:0:${first.id}`)
    fireEvent.click(button)
    act(() => setFocusSubject({ kind: 'option', id: 'carry_on', cards: ['carry_on'], source: 'canvas' }))
    await act(async () => finish())
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(canvas.focus).not.toHaveBeenCalled()
  })

  it('keeps a typed question draft when its details are hidden and reopened', async () => {
    const user = userEvent.setup()
    const { view, model } = fixture()
    model.questions = [{ id: 'question', text: 'What would change your estimate?', about: null, role: null, unit: null }]
    show(view)
    fireEvent.click(toggle('examine'))
    const question = row('q:question')
    expect(screen.queryByTestId('reasoning-answer-input')).toBeNull()
    await user.click(question)
    const draft = screen.getByTestId('reasoning-answer-input')
    await user.type(draft, 'My unsent answer')
    await user.click(question)
    expect(question).toHaveAttribute('aria-expanded', 'false')
    expect(details(question)).toHaveAttribute('hidden')
    expect(draft).not.toBeVisible()
    await user.click(question)
    expect(screen.getByTestId('reasoning-answer-input')).toBe(draft)
    expect(draft).toBeVisible()
    expect(draft).toHaveValue('My unsent answer')
  })

  it('offers one Fill action and no Ask for a typed question on a historical View', () => {
    const { view, model } = fixture()
    model.questions = [{ id: 'question', text: 'What would change your estimate?', about: null, role: null, unit: null }]
    show(view)
    act(() => useViewStore.setState({ at: 1 }))
    fireEvent.click(toggle('examine'))
    const question = row('q:question')
    fireEvent.click(question)
    expect(within(details(question)).getAllByRole('button').map((button) => button.textContent)).toEqual([CHECK_FILL])
  })

  it('selects and focuses a requested folded item, and focuses the toggle when it folds again', () => {
    const { view } = fixture()
    show(view)
    expect(row('s:risk_count')).toBeNull()
    act(() => useReasoningFocus.setState({ request: { sid: view.id, key: 's:risk_count' } }))
    expect(row('s:risk_count')).toHaveFocus()
    expect(row('s:risk_count')).toHaveAttribute('aria-expanded', 'true')
    expect(useReasoningFocus.getState().request).toBeNull()
    fireEvent.click(toggle('examine'))
    expect(row('s:risk_count')).toBeNull()
    expect(toggle('examine')).toHaveFocus()
    expect(toggle('examine')).toHaveTextContent(CHECK_WORDS.more(6))
  })

  it('resets selection on a scenario change and rings without moving when the card is unreachable', () => {
    const { view, first } = fixture()
    const key = `f:0:${first.id}`
    canvas.reach.mockReturnValue(null)
    unsubscribeCanvas = installCanvasFocus()
    const { rerender } = show(view)
    fireEvent.click(row(key))
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [first.id])
    expect(canvas.focus).not.toHaveBeenCalled()
    expect(canvas.show).not.toHaveBeenCalled()
    act(() => useViewStore.setState({ sid: 'another-scenario' }))
    rerender(<CheckList model={view.model!} view={view} sid="another-scenario" />)
    expect(row(key)).toHaveAttribute('aria-expanded', 'false')
    expect(canvas.ring).toHaveBeenLastCalledWith('focus-subject', [])
  })

  it('labels analysisNew Check on the Core lane and Reasoning off the lane', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    expect(getOutputTabsForParity().find((tab) => tab.id === 'analysisNew')?.label).toBe('Check')
    vi.stubEnv('VITE_OLUMI_CORE', '0')
    expect(getOutputTabsForParity().find((tab) => tab.id === 'analysisNew')?.label).toBe('Reasoning')
  })
})

describe('readiness in Check', () => {
  it('keeps shared blockers first and waits in Core order, with exact words at their paths', () => {
    const view = viewOf('golden/app-launch'), run = view.model!.run!
    const items = checkNeedsOf(view.model!)
    const blockers = run.shared_blockers!.map((b, i) => [`blocks:${i}`, b.text, `run.shared_blockers.${i}.text`])
    const blockedIds = new Set(run.shared_blockers!.map((b) => b.aim_id))
    const waits = run.waits_on!.items.flatMap((item, i) =>
      item.text === '' || blockedIds.has(item.id) ? [] : [[`waits:${item.id}`, item.text, `run.waits_on.items.${i}.text`]])
    expect(items.slice(0, blockers.length).map((item) => [item.key, item.short, item.at])).toEqual(blockers)
    expect(items.filter((item) => item.kind === 'waits').map((item) => [item.key, item.short, item.at])).toEqual(waits)
    show(view)
    if (toggle('needs') !== null) fireEvent.click(toggle('needs'))
    const needs = document.querySelector('[data-check-group="needs"]')!
    for (const id of ['protect_user_trust', 'boss_discussion']) {
      expect(run.waits_on!.items.some((item) => item.id === id)).toBe(true)
      expect(items.filter((item) => item.cards.includes(id))).toHaveLength(1)
      expect(needs.querySelectorAll(`[data-check-tile="${id}"]`)).toHaveLength(1)
    }
    expect(row('waits:schedule_assumptions')).toBeInTheDocument()
    for (const [key, words, at] of [...blockers, ...waits]) {
      fireEvent.click(row(key!))
      const bound = row(key!).closest('li')!.querySelector(`[data-view="${at}"]`)
      expect(bound?.textContent).toBe(words)
    }
  })

  it('suppresses wait and size rows only for the blocker a displayed missing result stands for (PL 1514)', () => {
    const { model, other } = fixture()
    const run = model.run!
    run.shared_blockers = []
    const option = model.cards.find((card) => card.id === 'second_oven')!
    const none = option.rows.find((row) => row.kind === 'none')!
    const keysForTarget = () => checkNeedsOf(model).filter((item) => item.cards.includes(other.id) && item.kind !== 'worth').map(({ key }) => key)
    expect(keysForTarget()).toEqual([`size:${other.id}`])
    option.rows[0] = { ...none, blocked_by: [{ role: 'figure', ref: other.id }, { role: 'figure', ref: 'fitting' }] }
    expect(keysForTarget()).toEqual(['none:second_oven.0'])
    // The row stands for its first blocker only; a further ref (here the 'fitting' wait) stays listed.
    expect(checkNeedsOf(model).some(({ key }) => key === 'waits:fitting')).toBe(true)
    run.waits_on!.items.push({ ...run.waits_on!.items[0]!, id: other.id })
    expect(keysForTarget()).toEqual(['none:second_oven.0'])
    option.rows[0] = none
    expect(keysForTarget()).toEqual([`waits:${other.id}`])
  })

  it('keeps an independent wait on the aim when a missing result names a different blocker', () => {
    const model = viewOf('golden/bakery').model!
    const waits = model.run!.waits_on!.items
    const aim = model.cards.find((card) => card.id === 'within_budget')!
    const option = model.cards.find((card) => card.id === 'second_oven')!
    const none = option.rows.find((row) => row.kind === 'none')!
    option.rows[0] = { ...none, blocked_by: [{ role: 'figure', ref: 'oven_price' }] }
    waits.push({ ...waits[0]!, id: aim.id, text: aim.heading, title: '', edit: null, answer: false })

    const items = checkNeedsOf(model)
    expect(items.find(({ key }) => key === 'none:second_oven.0')?.cards).toEqual(['oven_price'])
    expect(items.find(({ key }) => key === 'none:longer_hours.0')?.cards).toEqual([aim.id])
    expect(items.find(({ key }) => key === `waits:${aim.id}`)).toMatchObject({ cards: [aim.id], short: aim.heading })
  })

  it('covers only the options Core names in a shared blocker and skips reference rows', () => {
    const view = viewOf('golden/app-launch'), model = view.model!, blocker = model.run!.shared_blockers![0]!
    const card = model.cards.find((c) => blocker.options.includes(c.id) && c.rows.some((r) => r.kind === 'none' && r.aim_id === blocker.aim_id))!
    const i = card.rows.findIndex((r) => r.kind === 'none' && r.aim_id === blocker.aim_id)
    const key = `none:${card.id}.${i}`, optionRow = card.rows[i]!
    expect(checkNeedsOf(model).some((item) => item.key === key)).toBe(false)
    blocker.options = blocker.options.filter((id) => id !== card.id)
    expect(checkNeedsOf(model).find((item) => item.key === key)).toMatchObject({ at: `${card.id}.rows.${i}.text` })
    Object.assign(optionRow, { aim_role: 'reference' })
    expect(checkNeedsOf(model).some((item) => item.key === key)).toBe(false)
    Object.assign(optionRow, { aim_role: 'contender' })
    expect(checkNeedsOf(model).some((item) => item.key === key)).toBe(true)
  })

  it('groups three options on the same blocked figure and shows each option’s words on hover and in the details', async () => {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    const view = viewOf('golden/bakery'), model = view.model!
    const options = model.cards.filter((card) => card.family === 'option')
    const blocker = 'oven_price'
    const entries = options.map((card) => {
      const none = card.rows.find((row) => row.kind === 'none')!
      const short = `Core blocker for ${card.id}`
      const title = `Core detail for ${card.id}`
      card.rows = [{ ...none, text: short, title, blocked_by: [{ role: 'figure', ref: blocker }] }]
      return { id: card.id, short, at: `${card.id}.rows.0.text`, long: [{ text: title, at: `${card.id}.rows.0.title` }] }
    })
    const items = checkNeedsOf(model)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ key: 'none:second_oven.0', cards: [blocker] })
    expect(items[0]!.options).toHaveLength(3)
    expect(items[0]!.options).toEqual(entries)

    show(view)
    const needs = document.querySelector('[data-check-group="needs"]')!
    const button = row('none:second_oven.0')
    expect([...needs.querySelectorAll('[data-check-tile]')]).toEqual([button])
    expect(button).toHaveAttribute('data-check-tile', blocker)
    const letters = ['A', 'B', 'C']
    const chips = button.querySelectorAll('[data-letter-chip]')
    expect(chips).toHaveLength(options.length)
    expect([...chips].map((chip) => chip.textContent)).toEqual(letters)
    await userEvent.setup().hover(button)
    expect(canvas.ring).toHaveBeenLastCalledWith('check-tab-hover', [blocker, ...options.map((option) => option.id)])
    const tip = await screen.findByRole('tooltip')
    expect([...tip.querySelectorAll('[data-view]')].map((line) => [line.getAttribute('data-view'), line.textContent])).toEqual(
      entries.map(({ at, short }, i) => [at, `${letters[i]}: ${short}`]),
    )
    fireEvent.click(button)
    const lines = [...details(button).querySelectorAll('p')]
    expect(lines).toHaveLength(6)
    entries.forEach(({ at, short, long }, i) => {
      expect(lines[2 * i]!.querySelector('[data-letter-chip]')).toHaveTextContent(letters[i]!)
      expect(lines[2 * i]!.querySelector(`[data-view="${at}"]`)?.textContent).toBe(short)
      expect(lines[2 * i + 1]).toHaveAttribute('data-view', long[0]!.at)
      expect(lines[2 * i + 1]!.textContent).toBe(long[0]!.text)
    })
  })

  it('keeps two blocked figures separate even when the Core words and aim match', () => {
    const model = viewOf('golden/bakery').model!
    const options = model.cards.filter((card) => card.family === 'option')
    options.forEach((card, i) => {
      const none = card.rows.find((row) => row.kind === 'none')!
      card.rows = [{ ...none, blocked_by: [{ role: 'figure', ref: i === 1 ? 'fitting' : 'oven_price' }] }]
    })
    const items = checkNeedsOf(model)
    expect(items.map(({ key, cards, options }) => [key, cards, options?.map(({ id }) => id)])).toEqual([
      ['none:second_oven.0', ['oven_price'], ['second_oven', 'carry_on']],
      ['none:longer_hours.0', ['fitting'], ['longer_hours']],
    ])
  })

  it('keeps the missing-result rows separate when there is no card to tile', () => {
    const model = viewOf('golden/bakery').model!
    const options = model.cards.filter((card) => card.family === 'option')
    for (const card of options) {
      const none = card.rows.find((row) => row.kind === 'none')!
      card.rows = [{ ...none, aim_id: null }]
    }
    const items = checkNeedsOf(model).filter(({ kind }) => kind === 'blocks')
    expect(items.map(({ key, cards }) => [key, cards])).toEqual(options.map(({ id }) => [`none:${id}.0`, []]))
  })

  it('keeps a single shared bakery blocker for the unchecked limit even when every option names it', () => {
    const view = viewOf('golden/bakery'), model = view.model!
    const options = model.cards.filter((c) => c.family === 'option')
    const none = options.flatMap((c) => c.rows.filter((row) => row.kind === 'none'))
    expect(none.length).toBeGreaterThan(1)
    const aim = none[0]!.aim_id!
    expect(none.every((row) => row.aim_id === aim)).toBe(true)
    const missing = checkNeedsOf(model).filter((item) => item.key.startsWith('none:'))
    expect(missing).toHaveLength(1)
    expect(missing[0]!.options).toHaveLength(none.length)
    model.run!.shared_blockers = [{ aim_id: aim, options: options.map((c) => c.id), text: none[0]!.text }]
    const items = checkNeedsOf(model)
    expect(items.filter((item) => item.key.startsWith('blocks:') && item.cards.includes(aim))).toHaveLength(1)
    expect(items.filter((item) => item.key.startsWith('none:') && item.short === none[0]!.text)).toHaveLength(0)
  })

  it('keeps Olumi’s observation visible at rest when blockers overflow', () => {
    const view = viewOf('golden/app-launch'), model = view.model!, card = model.cards.find((c) => c.family !== 'option')!
    card.worth_checking = [{ code: 'assumption_without_test', olumi: true, title: 'Core observation title', text: 'Core actionable detail', rests_on: [] }]
    model.run!.shared_blockers = Array.from({ length: 6 }, (_, i) => ({ text: `Blocker ${i}`, aim_id: card.id, options: [] }))
    const items = checkNeedsOf(model)
    show(view)
    const group = document.querySelector('[data-check-group="needs"]')!
    expect(group.querySelectorAll('[data-check-item]')).toHaveLength(5)
    expect(row('blocks:5')).toBeNull()
    const more = toggle('needs')
    expect(more).toHaveTextContent(CHECK_WORDS.more(items.length - 5))
    expect(more).toHaveAttribute('aria-expanded', 'false')
    const observation = row(`worth:${card.id}.0`)
    expect(observation).toBeVisible()
    expect(observation).toHaveAttribute('data-check-tile', card.id)
    expect(observation).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(observation)
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(details(observation).querySelector(`[data-view="${card.id}.worth_checking.0.title"]`)).toHaveTextContent('Core observation title')
    expect(details(observation).querySelector(`[data-view="${card.id}.worth_checking.0.text"]`)).toHaveTextContent('Core actionable detail')
  })

  it('omits the needs disclosure when all card tiles fit', () => {
    const view = viewOf('golden/app-launch'), model = view.model!
    model.run!.shared_blockers = model.run!.shared_blockers!.slice(0, 2)
    model.run!.waits_on = null
    for (const card of model.cards) {
      card.rows = []
      card.worth_checking = []
      if (card.figure != null) card.figure = { ...card.figure, edit: null }
    }
    show(view)
    expect(document.querySelectorAll('[data-check-group="needs"] [data-check-item]')).toHaveLength(2)
    expect(toggle('needs')).toBeNull()
  })

  it('offers Core’s figure edit for an unsized input and removes it for a calculated or sized figure', () => {
    const view = viewOf('golden/app-launch'), model = view.model!
    const card = model.cards.find((c) => c.figure?.edit != null && c.status === null)!
    model.run!.waits_on = null
    model.run!.find_out = []
    const figure = { ...card.figure!, text: '' }
    card.figure = figure
    Object.assign(card, { kind: 'result', values: [{ option: 'x', text: 'v', p10: 1, p50: 2, p90: 3 }] })
    const key = `size:${card.id}`
    expect(checkNeedsOf(model).some((item) => item.key === key)).toBe(false)
    Object.assign(card, { kind: 'driver', values: null })
    expect(checkNeedsOf(model).find((item) => item.key === key)?.action).toMatchObject({ kind: 'edit', edit: figure.edit })
    canvas.reach.mockReturnValue('card')
    show(view)
    if (row(key) === null) fireEvent.click(toggle('needs'))
    const button = row(key)
    expect(button.querySelector(`[data-view="${card.id}.heading"]`)).toHaveTextContent(card.heading)
    fireEvent.click(button)
    expect(canvas.focus).toHaveBeenCalledWith(card.id)
    expect(within(details(button)).getByTestId(`check-edit-${card.id}`)).toBeInTheDocument()
    cleanup()
    card.figure = { ...figure, text: 'Core supplied a figure' }
    show(view)
    if (toggle('needs') !== null) fireEvent.click(toggle('needs'))
    expect(row(key)).toBeNull()
  })
})
