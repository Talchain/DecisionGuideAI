import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { View } from '../../../client'
import fixture from '../../../golden/s_ce285b3617bb.view.json'
import { useViewStore } from '../../../store'
import type { AskedQuestion, AskHandlers } from '../OlumiAsks'
import { OlumiAsksBlock } from '../OlumiAsksBlock'
import { questionsOf } from '../../../reasoning/answer'

const view = fixture as View
type Question = NonNullable<NonNullable<View['model']>['questions']>[number]
const A: Question = { id: 'q-a', text: 'If suppliers change their terms, what would tell us the pilot can still meet the goal?', about: null, role: null, unit: null }
const B = { ...A, id: 'q-b', text: 'What would change your view?' }
const serve = (questions: Question[]) => useViewStore.setState({ sid: view.id, view: { ...view, model: { ...view.model!, trial_questions: [], coaching_questions: [], questions } } })
const mount = (questions: Question[], handlers: Partial<AskHandlers> = {}) => {
  serve(questions)
  return render(<OlumiAsksBlock scope={view.id} held={false} visible onAnswer={async () => true} {...handlers} />)
}

afterEach(() => { cleanup(); useViewStore.setState(useViewStore.getInitialState()) })

describe('Olumi asks', () => {
  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Main.dc.html: 149)
  it('shows one full Core question and an empty answer box at rest', () => {
    mount([A, B])
    const block = screen.getByRole('region', { name: 'Olumi asks' })
    const question = within(block).getByTestId('view-model-question-text')
    expect(question).toHaveTextContent(A.text)
    expect(question).not.toHaveClass('truncate')
    expect(screen.getAllByText(A.text, { exact: true })).toHaveLength(1)
    expect(screen.queryByText(B.text, { exact: true })).toBeNull()
    const answer = within(block).getByRole('textbox', { name: A.text })
    expect(answer).toBeVisible()
    expect(answer).not.toHaveAttribute('placeholder')
    expect(within(block).getByRole('button', { name: 'Answer' })).toBeDisabled()
  })

  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Main.dc.html: 152)
  it('keeps the draft through a new View and lets the keyboard submit it once', async () => {
    const onAnswer = vi.fn(async () => true)
    const result = mount([A, B], { onAnswer })
    const user = userEvent.setup()
    const input = screen.getByRole('textbox', { name: A.text })
    await user.tab()
    expect(input).toHaveFocus()
    await user.type(input, 'A signed renewal')
    act(() => serve([{ ...A }, { ...B }]))
    result.rerender(<OlumiAsksBlock scope={view.id} held={false} visible onAnswer={onAnswer} />)
    expect(input).toHaveValue('A signed renewal')
    await user.tab()
    expect(screen.getByRole('button', { name: 'Answer' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ answers: A.id }), 'A signed renewal')
    act(() => serve([B]))
    expect(screen.getByRole('textbox', { name: B.text })).toHaveValue('')
    act(() => serve([]))
    expect(screen.queryByRole('region', { name: 'Olumi asks' })).toBeNull()
  })

  it('returns keyboard focus to the composer once Core withdraws the final question', async () => {
    serve([A])
    render(<>
      <OlumiAsksBlock scope={view.id} held={false} visible onAnswer={async () => { serve([]); return true }} />
      <textarea id="view-chat-text" aria-label="Message Olumi" />
    </>)
    const user = userEvent.setup()
    await user.tab()
    await user.keyboard('A signed renewal')
    await user.tab()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message Olumi' })).toHaveFocus())
  })

  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Main.dc.html: 152)
  it('keeps the draft and the displayed question if the answer fails', async () => {
    mount([A, B], { onAnswer: async () => false })
    const input = screen.getByRole('textbox', { name: A.text })
    fireEvent.change(input, { target: { value: 'A signed renewal' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Answer' })) })
    expect(input).toHaveValue('A signed renewal')
  })

  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Panel-7-olumi-asks-sheet.dc.html: 25)
  it('uses Core’s offered labels as the actions at rest and holds them until the choice settles', async () => {
    const offered: Question = { ...A, role: 'route_time', choices: [{ id: 'c1', label: 'Yes', value: null }, { id: 'c2', label: 'Set aside', value: null }] }
    let settle!: (sent: boolean) => void
    const onChoose = vi.fn(() => new Promise<boolean>((resolve) => { settle = resolve }))
    mount([offered], { onChoose })
    const group = screen.getByRole('group', { name: offered.text })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['Yes', 'Set aside'])
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(buttons[1]!)
    for (const button of buttons) expect(button).toBeDisabled()
    expect(onChoose).toHaveBeenCalledTimes(1)
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ answers: offered.id }), 'c2')
    await act(async () => { settle(true); serve([B]) })
    expect(screen.getByRole('textbox', { name: B.text })).toBeVisible()
  })

  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Panel-7-olumi-asks-sheet.dc.html: 25)
  it('keeps Core’s third deadline meaning and the typed path behind its Something else choice', async () => {
    const due: Question = { ...A, role: 'due', choices: [{ id: 'c1', label: 'Yes, in 10 days', value: 10 }, { id: 'c2', label: 'Something else', value: null }],
      alternative: { id: 'c3', label: 'Use 10 days as the maximum', value: 10 } }
    const onChoose = vi.fn(async (_q: AskedQuestion, choice: string) => choice !== 'c2')
    mount([due, B], { onChoose })
    expect(screen.queryByRole('button', { name: due.alternative!.label })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Something else' })) })
    expect(screen.getByRole('textbox', { name: due.text })).toBeVisible()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: due.alternative!.label })) })
    expect(onChoose.mock.calls.map(([, choice]) => choice)).toEqual(['c2', 'c3'])
    act(() => serve([B]))
    expect(screen.getByText(B.text)).toBeVisible()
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
