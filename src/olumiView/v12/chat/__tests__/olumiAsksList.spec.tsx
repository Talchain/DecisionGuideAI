/**
 * W3 (24 Nov) buddy rows for OlumiAsks, mounted alone:
 *  - a folded row carries no display class, so the base [hidden] rule (Tailwind preflight) hides it in a real browser (jsdom applies no CSS,
 *    so the attribute alone proved nothing);
 *  - the chosen question follows its IDENTITY: after an answer, core serves the list without the answered question, and the card is on the next
 *    one, never one further on.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QuestionLine } from '../../../ViewChat'
import type { View } from '../../../client'
import fixture from '../../../golden/s_ce285b3617bb.view.json'
import { useViewStore } from '../../../store'
import { OlumiAsks, resetRemovedQuestions, type AskedQuestion } from '../OlumiAsks'
import { questionsOf } from '../../../reasoning/answer'

const ask = (k: string): AskedQuestion => ({ key: 'c:' + k, view: 'model.coaching_questions.' + k, text: `Question ${k}?`, id: null, edit: null, answers: null })
const A = ask('A'), B = ask('B'), C = ask('C')
const mount = (questions: readonly AskedQuestion[], onAnswer = async () => true) =>
  render(<OlumiAsks questions={questions} scope="s_test" held={false} body={(x) => <span>{x.text}</span>} onAnswer={onAnswer} />)
const rows = (c: HTMLElement) => [...c.querySelectorAll<HTMLLIElement>('[data-testid="view-question-list"] > li')]
const chosen = (c: HTMLElement) => rows(c).find((li) => li.getAttribute('aria-current') === 'step')?.querySelector('[data-view]')?.textContent ?? null

afterEach(() => { cleanup(); resetRemovedQuestions() })

describe('Answering the chosen question', () => {
  it('shows the full question at rest', () => {
    const question = { ...A, text: 'If the supplier changes its terms midway through the pilot, what would tell us whether the pilot can still meet the goal on time?' }
    const view = mount([question, B])
    const row = rows(view.container)[0]!
    expect(row).toBeVisible()
    expect(row.textContent).toBe(question.text)
    for (const element of [row, ...row.querySelectorAll('[class]')]) {
      expect(element.className).not.toMatch(/line-clamp-|\btruncate\b|overflow-hidden|whitespace-nowrap/)
    }
  })

  it('opens and focuses the answer box in one press on the row', () => {
    const view = mount([A, B])
    expect(view.queryByTestId('view-question-answer')).toBeNull()
    fireEvent.click(rows(view.container)[0]!)
    expect(view.getByTestId('view-question-answer')).toHaveFocus()
  })

  it.each(['{Enter}', ' '])('opens and focuses the answer box with keyboard input %j', async (key) => {
    const view = mount([A, B])
    view.getByRole('button', { name: A.text }).focus()
    await userEvent.setup().keyboard(key)
    expect(view.getByTestId('view-question-answer')).toHaveFocus()
  })

  it('keeps the chevron as an open and close toggle', () => {
    const view = mount([A])
    const toggle = view.getByTestId('view-question-toggle')
    toggle.focus()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveFocus()
    expect(view.getByTestId('view-question-open')).toBeVisible()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(view.queryByTestId('view-question-open')).toBeNull()
  })

  it('opens the chosen figure’s QuestionLine editor in one press', () => {
    const view = fixture as View
    const card = view.model!.cards.find((c) => c.id === 'horizon')!
    const edit = card.figure!.edit!
    const question = { ...A, id: card.id, edit }
    const { sid, view: previous } = useViewStore.getState()
    const onAnswer = vi.fn(async () => true)
    vi.stubEnv('VITE_OLUMI_CORE', '0') // Exercise the in-place QuestionLine editor.
    try {
      useViewStore.setState({ sid: view.id, view })
      const result = render(<OlumiAsks questions={[question]} scope={view.id} held={false} onAnswer={onAnswer}
        body={() => <QuestionLine text={question.text} id={question.id} edit={edit} />} />)
      fireEvent.click(rows(result.container)[0]!)
      expect(result.getByLabelText(edit.prompt)).toHaveFocus()
      expect(result.queryByTestId('view-question-answer')).toBeNull()
      expect(onAnswer).not.toHaveBeenCalled()
    } finally {
      cleanup()
      useViewStore.setState({ sid, view: previous })
      vi.unstubAllEnvs()
    }
  })

  it('keeps the trace ids and offered-choice group', () => {
    const question: AskedQuestion = { ...A, answers: 'typed-id', choices: [{ id: 'c1', label: 'Around 12 loaves' }] }
    const view = render(<OlumiAsks questions={[question]} scope="s_test" held={false} body={(q) => q.text}
      onAnswer={async () => true} onChoose={async () => true} />)
    const panel = within(view.getByTestId('view-model-question'))
    fireEvent.click(panel.getByTestId('view-question-toggle'))
    expect(panel.getByTestId('view-question-open')).toHaveAttribute('id', 'view-question-open')
    const group = panel.getByRole('group', { name: question.text })
    expect(within(group).getByRole('button', { name: 'Around 12 loaves' })).toHaveAttribute('data-choice', 'c1')
    fireEvent.change(panel.getByTestId('view-question-answer'), { target: { value: 'About 15 loaves' } })
    expect(panel.getByTestId('view-question-use')).toHaveTextContent('Use this')
  })
})

describe('W3 OlumiAsks list (buddy rows)', () => {
  it('a folded row has the hidden attribute and NO display class; the shown row and every row when opened are flex', () => {
    const { container: c } = mount([A, B, C])
    const folded = rows(c)
    expect(folded.map((li) => [li.hidden, li.className])).toEqual([[false, 'flex items-start gap-2'], [true, ''], [true, '']])
    fireEvent.click(c.querySelector('[data-testid="view-question-toggle"]')!)
    expect(rows(c).map((li) => [li.hidden, li.className])).toEqual([[false, 'flex items-start gap-2'], [false, 'flex items-start gap-2'], [false, 'flex items-start gap-2']])
  })
  it('after answering A, core serves [B, C] and the card is on B (by identity); CONTRAST: when core still serves A, the card is on B too', async () => {
    for (const after of [[B, C], [A, B, C]]) {
      const { container: c, rerender } = mount([A, B, C])
      fireEvent.click(c.querySelector('[data-testid="view-question-toggle"]')!)
      fireEvent.change(c.querySelector('[data-testid="view-question-answer"]')!, { target: { value: 'An answer' } })
      await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-question-use"]')!) })
      rerender(<OlumiAsks questions={after} scope="s_test" held={false} body={(x) => <span>{x.text}</span>} onAnswer={async () => true} />)
      expect([chosen(c), c.querySelector('[data-testid="view-question-count"]')!.textContent]).toEqual(['Question B?', `${after.length} left to check`])
      cleanup()
    }
  })
  it('a failed send keeps the question chosen and its words (a send failure earns nothing)', async () => {
    const { container: c } = mount([A, B, C], async () => false)
    fireEvent.click(c.querySelector('[data-testid="view-question-toggle"]')!)
    fireEvent.change(c.querySelector('[data-testid="view-question-answer"]')!, { target: { value: 'An answer' } })
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-question-use"]')!) })
    expect([chosen(c), (c.querySelector('[data-testid="view-question-answer"]') as HTMLTextAreaElement).value]).toEqual(['Question A?', 'An answer'])
  })
})

describe('Core’s offered answers', () => {
  const offered: AskedQuestion = { ...A, answers: 'typed-id', choices: [{ id: 'c1', label: 'Around 12 loaves' }, { id: 'c2', label: 'Around 20 loaves' }] }
  const panel = (props: Partial<Parameters<typeof OlumiAsks>[0]>) => (
    <OlumiAsks questions={[offered]} scope="s_test" held={false} body={(q) => q.text} onAnswer={async () => true} {...props} />
  )

  it("measure question: Core's two choices are buttons", () => {
    const [question] = questionsOf({ questions: [{
      id: 'q-measure', text: 'Is 12 loaves the level that meets your goal?', about: 'r_9', role: 'measure', unit: null,
      choices: [{ id: 'c1', label: 'Yes, 12 loaves', value: 12 }, { id: 'c2', label: 'Something else', value: null }],
    }] } as never)
    const { container, getByTestId } = render(panel({
      questions: [{ ...A, text: question!.text, answers: question!.id, choices: question!.choices }],
      onChoose: async () => true,
    }))
    fireEvent.click(getByTestId('view-question-toggle'))
    expect([...container.querySelectorAll('[role="group"] button[data-choice]')].map((button) => button.textContent))
      .toEqual(['Yes, 12 loaves', 'Something else'])
  })

  it('draws the two labels above the typed box and keeps both buttons disabled until the choice settles', async () => {
    let settle!: (sent: boolean) => void
    const onChoose = vi.fn(() => new Promise<boolean>((resolve) => { settle = resolve }))
    const view = render(panel({ onChoose }))
    fireEvent.click(view.getByTestId('view-question-toggle'))
    const group = view.getByRole('group', { name: offered.text })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['Around 12 loaves', 'Around 20 loaves'])
    expect(group.nextElementSibling).toBe(view.getByTestId('view-question-answer'))
    fireEvent.click(buttons[1]!)
    view.rerender(panel({ onChoose, held: true }))
    expect(group).toHaveAttribute('aria-busy', 'true')
    for (const button of buttons) { expect(button).toBeDisabled(); fireEvent.click(button) }
    expect(onChoose.mock.calls).toEqual([[offered, 'c2']])
    view.rerender(panel({ onChoose }))
    await act(async () => { settle(false) })
    expect(group).toHaveAttribute('aria-busy', 'false')
    for (const button of buttons) expect(button).toBeEnabled()
  })

  it.each(['no handler', 'held', 'no typed id'])('keeps the typed box alone with %s', (condition) => {
    const view = render(panel({
      held: condition === 'held',
      onChoose: condition === 'no handler' ? undefined : async () => true,
      questions: [condition === 'no typed id' ? { ...offered, answers: null } : offered],
    }))
    fireEvent.click(view.getByTestId('view-question-toggle'))
    expect(view.queryByRole('group', { name: offered.text })).toBeNull()
    expect(view.getByTestId('view-question-answer')).toBeVisible()
  })
})

describe('PL 0544.2: a deadline’s second meaning is revealed only by “Something else”', () => {
  const C1 = { id: 'c1' as const, label: 'Yes: “Wait of 10 days or less” happens 10 days from now at the latest', value: 10 }
  const C2 = { id: 'c2' as const, label: 'Something else', value: null }
  const C3 = { id: 'c3' as const, label: 'Use 10 days as the maximum for “Wait for a check-up at the end of March”: 10 days or less meets it', value: 10 }
  const due: AskedQuestion = { ...A, answers: 'typed-due', choices: [C1, C2, C3] }
  const shownChoices = (c: HTMLElement) => [...c.querySelectorAll<HTMLButtonElement>('[role="group"] button')].map((b) => b.dataset.choice)
  it('hidden until c2 is pressed, then shown beside c1/c2; selecting it sends c3 and moves on; a question without it never shows one', async () => {
    // c2 writes nothing (false); c3 sets it (true).
    const onChoose = vi.fn(async (_q: AskedQuestion, choice: string) => choice !== 'c2')
    const view = render(<OlumiAsks questions={[due, B]} scope="s_test" held={false} body={(q) => q.text} onAnswer={async () => true} onChoose={onChoose} />)
    fireEvent.click(view.getByTestId('view-question-toggle'))
    expect(shownChoices(view.container)).toEqual(['c1', 'c2'])
    await act(async () => { fireEvent.click(view.getByRole('button', { name: C2.label })) })
    expect(shownChoices(view.container)).toEqual(['c1', 'c2', 'c3'])
    expect(chosen(view.container)).toBe('Question A?')
    await act(async () => { fireEvent.click(view.getByRole('button', { name: C3.label })) })
    expect(onChoose.mock.calls.map(([, c]) => c)).toEqual(['c2', 'c3'])
    expect(chosen(view.container)).toBe('Question B?')
    cleanup()
    // CONTRAST: c1 pressed first never reveals it; and a question with only c1/c2 (an older offer) shows no third button after c2.
    const two: AskedQuestion = { ...A, answers: 'typed-two', choices: [C1, C2] }
    const v2 = render(<OlumiAsks questions={[two]} scope="s_test" held={false} body={(q) => q.text} onAnswer={async () => true} onChoose={async () => false} />)
    fireEvent.click(v2.getByTestId('view-question-toggle'))
    await act(async () => { fireEvent.click(v2.getByRole('button', { name: C2.label })) })
    expect(shownChoices(v2.container)).toEqual(['c1', 'c2'])
    cleanup()
    const v3 = render(<OlumiAsks questions={[due]} scope="s_test" held={false} body={(q) => q.text} onAnswer={async () => true} onChoose={async () => false} />)
    fireEvent.click(v3.getByTestId('view-question-toggle'))
    await act(async () => { fireEvent.click(v3.getByRole('button', { name: C1.label })) })
    expect(shownChoices(v3.container)).toEqual(['c1', 'c2'])
  })
})

describe('PL 0544.2: core’s `alternative` read as the third choice of a `due` question only', () => {
  const two = [{ id: 'c1', label: 'Yes: latest', value: 10 }, { id: 'c2', label: 'Something else', value: null }]
  const alt = { id: 'c3', label: 'Use 10 days as the maximum', value: 10 }
  const read = (q: Record<string, unknown>) => questionsOf({ questions: [{ id: 'q1', text: 'T?', about: 'r_9', unit: 'day', ...q }] } as never)[0]?.choices?.map((c) => c.id) ?? null
  it('kept after c1/c2 on a due offer; ignored when malformed, on a value question, or where the two choices are not served', () => {
    expect(read({ role: 'due', choices: two, alternative: alt })).toEqual(['c1', 'c2', 'c3'])
    expect(read({ role: 'due', choices: two })).toEqual(['c1', 'c2'])
    expect(read({ role: 'due', choices: two, alternative: { ...alt, value: null } })).toEqual(['c1', 'c2'])
    expect(read({ role: 'due', choices: two, alternative: { ...alt, id: 'c2' } })).toEqual(['c1', 'c2'])
    expect(read({ role: 'value', choices: [{ id: 'c1', label: '12', value: 12 }, { id: 'c2', label: '20', value: 20 }], alternative: alt })).toEqual(['c1', 'c2'])
    expect(read({ role: 'due', alternative: alt })).toBeNull()
  })
})
