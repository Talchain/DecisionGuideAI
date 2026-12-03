import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetThisPerson } from '../../olumiCore/signout'
import { setPagePerson, setTeamFetch } from '../../olumiCore/team/api'
import type { View } from '../client'
import { DraftingBoard } from '../DraftingBoard'
import golden from '../golden/pricing.view.json'
import proposal from '../golden/proposal.view.json'
import { forgetReviewChecks, reviewCheckKey, useReviewCheck } from '../reviewCheck'
import { useViewStore } from '../store'
import { ViewChat, ViewComposer } from '../ViewChat'

const base = golden as unknown as View
const sid = base.id
const key = reviewCheckKey(base)
const at = '2026-11-29T18:00:00.000Z'
const copy = {
  heading: 'Your private check', question: 'What could change your mind here?', hint: 'Name something you could observe.',
  privacy: 'This is visible only to you.', save: 'Keep for review', saved: 'Kept for review', edit: 'Edit check',
  remove: 'Remove check', save_failed: 'The check could not be kept. Try again.', max_chars: 593,
}
const note = { id: 12, text: 'I would revisit this if fewer than half the customers renew.' }
const opPattern = /^[A-Za-z0-9-]{8,64}$/
const drafting = (stage: 'reading' | 'building' | 'analysing' = 'building'): View => ({
  ...base, version: null, proposal: null, model: null, chat: [],
  draft: { status: 'drafting', stage, at, started: at, job: 7, reason: null,
    words: { reading: 'Brief saved', building: 'Building the model', analysing: 'Running the analysis and guidance' }[stage] },
  review_check: stage === 'reading' ? undefined : { copy, note: null },
})
const landed = (saved: typeof note | null): View => ({ ...base, draft: null, review_check: { copy, note: saved } })
const withNote = (view: View): View => ({ ...view, review_check: { copy, note } })

function show(view: View): void {
  useViewStore.setState({ sid: view.id, view, status: 'ready' })
}

function surfaces(view: View = drafting()) {
  show(view)
  return render(<><DraftingBoard /><ViewChat /></>)
}

const field = () => screen.getByTestId('view-check-text')
const type = (value: string) => fireEvent.change(field(), { target: { value } })
const saveButton = () => screen.getByTestId('view-check-save')
const receipt = () => screen.queryByTestId('view-check-receipt')
const receiptStatus = () => within(screen.getByTestId('view-check')).getByRole('status')
const chip = () => screen.findByTestId('view-chat-foot-check')

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
let served: View | null
let post: () => Response | Promise<Response>
let writes: { url: string; body: unknown }[]
let reads: string[]

function holdWrite() {
  let answer!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => { answer = resolve })
  post = () => pending
  return async (body: unknown, status = 201) => { await act(async () => { answer(json(body, status)) }) }
}

beforeEach(() => {
  served = drafting()
  writes = []
  reads = []
  post = () => json({ error: 'Unexpected write' }, 500)
  setPagePerson(base.you_id)
  setTeamFetch((async (url: string, init?: RequestInit) => {
    if (url === '/api/me') return json({ me: { id: base.you_id } })
    if (init?.method === 'POST') {
      writes.push({ url, body: JSON.parse(String(init.body)) })
      return post()
    }
    reads.push(url)
    return served === null ? json({ error: 'View unavailable' }, 500) : json(served)
  }) as unknown as typeof fetch)
})

afterEach(() => {
  cleanup()
  setPagePerson(null)
  setTeamFetch(null)
  useViewStore.setState(useViewStore.getInitialState(), true)
  forgetReviewChecks()
})

describe('the private review check', () => {
  it('draws no field while the first View is at reading and omits the check', () => {
    surfaces(drafting('reading'))
    expect(screen.getByTestId('view-drafting-words')).toHaveTextContent('Brief saved')
    expect(screen.queryByTestId('view-check')).toBeNull()
  })

  it('draws no field from a teammate’s building View without a check', () => {
    surfaces({ ...drafting(), brief_by: base.you_id, you_id: 'p_teammate', review_check: undefined })
    expect(screen.getByTestId('view-drafting-words')).toHaveTextContent('Building the model')
    expect(screen.queryByTestId('view-check')).toBeNull()
  })

  it('draws the field at building with Core’s label, description, privacy and save copy', () => {
    surfaces()
    expect(screen.getByLabelText(copy.question)).toBe(field())
    expect(field()).toHaveAccessibleDescription(copy.hint)
    expect(field()).toHaveAttribute('maxlength', String(copy.max_chars))
    expect(screen.getByText(copy.privacy)).toHaveAttribute('data-view', 'review_check.copy.privacy')
    expect(saveButton()).toHaveTextContent(copy.save)
    expect(saveButton()).toBeDisabled()
    type('   ')
    expect(saveButton()).toBeDisabled()
  })

  it('holds text and focus when a new View reaches analysing', () => {
    surfaces()
    const textarea = field()
    textarea.focus()
    type(note.text)
    act(() => show(drafting('analysing')))
    expect(screen.getByTestId('view-drafting-words')).toHaveTextContent('Running the analysis and guidance')
    expect(field()).toBe(textarea)
    expect(textarea).toHaveValue(note.text)
    expect(textarea).toHaveFocus()
  })

  it('writes text and its own op and shows the saved words only after the matching answer', async () => {
    surfaces()
    const status = receiptStatus()
    expect(status).toBeEmptyDOMElement()
    const answer = holdWrite()
    served = withNote(drafting())
    const typed = ` ${note.text} `
    type(typed)
    fireEvent.click(saveButton())
    await waitFor(() => expect(writes).toEqual([{ url: `/api/scenarios/${sid}/check`, body: { text: typed, op: expect.stringMatching(opPattern) } }]))
    expect(saveButton()).toHaveAttribute('aria-disabled', 'true')
    expect(receipt()).toBeNull()
    await answer({ review_check: note })
    expect(reads).toEqual([`/api/scenarios/${sid}/view?schema=3`])
    expect(receipt()).toHaveTextContent(copy.saved)
    expect(receiptStatus()).toBe(status)
    expect(status).toContainElement(receipt())
    expect(screen.getByTestId('view-check-note')).toHaveTextContent(note.text)
  })

  it('shows the acknowledged note when the View refresh fails and the receipt when the View confirms it', async () => {
    const older = { id: note.id - 1, text: 'I would revisit this after the next quarter.' }
    surfaces({ ...drafting(), review_check: { copy, note: older } })
    const answer = holdWrite()
    served = null
    fireEvent.click(screen.getByTestId('view-check-edit'))
    type(note.text)
    fireEvent.click(saveButton())
    await waitFor(() => expect(writes).toHaveLength(1))
    await answer({ review_check: note })
    expect(reads).toHaveLength(1)
    // CHANGED BY DESIGN (PL 3 Dec: the acknowledged note stays until the View carries it): draw Core's acknowledged text.
    expect(useReviewCheck.getState().drafts[key]).toMatchObject({ savedId: note.id, saving: false, acked: note })
    expect(screen.getByTestId('view-check-note').textContent).toBe(note.text)
    expect(receipt()).toBeNull()
    expect(writes).toHaveLength(1)

    served = withNote(drafting())
    await act(async () => { await useViewStore.getState().refresh() })
    expect(screen.getByTestId('view-check-note').textContent).toBe(note.text)
    expect(useReviewCheck.getState().drafts[key]?.acked).toBeNull()
    expect(receipt()).toHaveTextContent(copy.saved)
    expect(writes).toHaveLength(1)
  })

  it('hides the saved receipt when a poll brings a different note id with the same text', async () => {
    surfaces()
    const answer = holdWrite()
    served = withNote(drafting())
    type(note.text)
    fireEvent.click(saveButton())
    await waitFor(() => expect(writes).toHaveLength(1))
    await answer({ review_check: note })
    expect(receipt()).toHaveTextContent(copy.saved)

    served = { ...drafting(), review_check: { copy, note: { ...note, id: note.id + 1 } } }
    await act(async () => { await useViewStore.getState().refresh() })
    expect(screen.getByTestId('view-check-note')).toHaveTextContent(note.text)
    expect(receipt()).toBeNull()
  })

  it('shows Core’s failure words and keeps the typed text after a failed save', async () => {
    surfaces()
    const status = receiptStatus()
    const answer = holdWrite()
    type(note.text)
    fireEvent.click(saveButton())
    await answer({ error: 'Write failed' }, 500)
    const failure = await screen.findByTestId('view-check-failed')
    expect(failure).toHaveTextContent(copy.save_failed)
    expect(receiptStatus()).toBe(status)
    expect(status).toContainElement(failure)
    expect(field()).toHaveValue(note.text)
    expect(saveButton()).toBeEnabled()
    expect(receipt()).toBeNull()
  })

  it('keeps the typed text when a save answers with a different note', async () => {
    surfaces()
    const answer = holdWrite()
    type(note.text)
    fireEvent.click(saveButton())
    await answer({ review_check: { ...note, text: 'An older note.' } })
    expect(await screen.findByTestId('view-check-failed')).toHaveTextContent(copy.save_failed)
    expect(field()).toHaveValue(note.text)
    expect(receipt()).toBeNull()
  })

  it('keeps newer typing and suppresses the receipt when an earlier save answers', async () => {
    surfaces()
    const answer = holdWrite()
    served = withNote(drafting())
    type(note.text)
    fireEvent.click(saveButton())
    await waitFor(() => expect(writes).toHaveLength(1))
    type('I would also look at whether the fall lasts for two quarters.')
    await answer({ review_check: note })
    expect(field()).toHaveValue('I would also look at whether the fall lasts for two quarters.')
    expect(saveButton()).toBeEnabled()
    expect(receipt()).toBeNull()
  })

  it('keeps the draft and suppresses a late receipt after leaving and returning to a scenario', async () => {
    surfaces()
    const answer = holdWrite()
    served = withNote(drafting())
    type(note.text)
    fireEvent.click(saveButton())
    await waitFor(() => expect(writes).toHaveLength(1))
    act(() => show({ ...drafting(), id: 's_00000000000b' }))
    expect(field()).toHaveValue('')
    act(() => show(drafting()))
    await answer({ review_check: note })
    expect(field()).toHaveValue(note.text)
    expect(receipt()).toBeNull()
  })

  it('forgets private text on sign-out and ignores the pending save’s late answer', async () => {
    surfaces()
    const answer = holdWrite()
    served = withNote(drafting())
    type(note.text)
    fireEvent.click(saveButton())
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(useReviewCheck.getState().drafts[key]).toMatchObject({ text: note.text, saving: true })

    act(forgetThisPerson)
    expect(useReviewCheck.getState().drafts).toEqual({})
    expect(screen.queryByTestId('view-check')).toBeNull()
    await answer({ review_check: note })
    expect(useReviewCheck.getState().drafts).toEqual({})
    expect(reads).toEqual([])

    act(() => show(withNote(drafting())))
    expect(screen.getByTestId('view-check-note')).toHaveTextContent(note.text)
    expect(receipt()).toBeNull()
  })

  it('keeps the saved note readable on the stopped and failed boards', () => {
    const view = withNote(drafting())
    surfaces({ ...view, draft: { ...view.draft!, status: 'stopped', words: 'You stopped this draft.' } })
    expect(screen.getByTestId('view-check-note')).toHaveTextContent(note.text)
    act(() => show({ ...view, draft: { ...view.draft!, status: 'failed', words: 'The draft could not finish.' } }))
    expect(screen.getByTestId('view-check-note')).toBeVisible()
    expect(screen.queryByTestId('view-chat-foot-check')).toBeNull()
  })

  it('moves a saved note to the foot chip at landing and offers Edit and Remove', async () => {
    surfaces(withNote(drafting()))
    act(() => show(landed(note)))
    const button = await chip()
    expect(button).toHaveAccessibleName(copy.heading)
    expect(button).toHaveAttribute('data-view', 'review_check.copy.heading')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(screen.getByTestId('view-check-note')).toBeVisible()
    expect(screen.getByTestId('view-check-edit')).toHaveTextContent(copy.edit)
    expect(screen.getByTestId('view-check-remove')).toHaveTextContent(copy.remove)
    fireEvent.click(screen.getByTestId('view-check-edit'))
    expect(field()).toBeVisible()
    expect(field()).toHaveValue(note.text)
  })

  it('moves keyboard focus from Edit into the textarea', async () => {
    surfaces(landed(note))
    fireEvent.click(await chip())
    const editButton = screen.getByTestId('view-check-edit')
    editButton.focus()
    fireEvent.click(editButton)
    expect(document.activeElement).toBe(field())
  })

  it('sends a typed removal and focuses the composer when the foot chip disappears', async () => {
    show(landed(note))
    render(<><ViewChat /><ViewComposer /></>)
    const composer = screen.getByLabelText('Message Olumi')
    const answer = holdWrite()
    served = landed(null)
    fireEvent.click(await chip())
    const removeButton = screen.getByTestId('view-check-remove')
    removeButton.focus()
    fireEvent.click(removeButton)
    await waitFor(() => expect(writes).toEqual([{ url: `/api/scenarios/${sid}/check`, body: { remove: true, op: expect.stringMatching(opPattern) } }]))
    await answer({ review_check: null })
    expect(screen.queryByTestId('view-chat-foot-check')).toBeNull()
    await waitFor(() => expect(composer).toHaveFocus())
  })

  it('moves an unsaved draft to the foot at landing and opens the textarea there', async () => {
    surfaces()
    type(note.text)
    act(() => show(landed(null)))
    expect(screen.queryByTestId('view-drafting-board')).toBeNull()
    const button = await chip()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(field()).toBeVisible()
    expect(field()).toHaveValue(note.text)
  })

  it('opens the foot and restores the focused board draft at the end of its text on landing', async () => {
    surfaces()
    const boardEditor = screen.getByTestId<HTMLTextAreaElement>('view-check-text')
    boardEditor.focus()
    type(note.text)
    boardEditor.setSelectionRange(2, 2)
    act(() => show(landed(null)))

    const button = await chip()
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'true'))
    const footEditor = screen.getByTestId<HTMLTextAreaElement>('view-check-text')
    expect(footEditor).not.toBe(boardEditor)
    expect(footEditor).toHaveFocus()
    expect(footEditor).toHaveValue(note.text)
    expect([footEditor.selectionStart, footEditor.selectionEnd]).toEqual([note.text.length, note.text.length])
    expect(useReviewCheck.getState().handoff).toBeNull()
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('keeps the footer chip and editor open after clearing the unsaved text', async () => {
    surfaces()
    type(note.text)
    act(() => show(landed(null)))
    const button = await chip()
    fireEvent.click(button)
    const textarea = field()
    type('')
    expect(button).toBeVisible()
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(field()).toBe(textarea)
    expect(textarea).toBeVisible()
    expect(textarea).toHaveValue('')
    expect(saveButton()).toBeDisabled()
  })

  it('omits the foot chip and its source when no note or text is held', () => {
    const { container } = surfaces(landed(null))
    expect(screen.queryByTestId('view-chat-foot-check')).toBeNull()
    expect(container.querySelector('[data-foot-source="check"]')).toBeNull()
  })

  it('announces the early answer and draft failure in the live region above the field', () => {
    const view = drafting()
    const draft = { ...view.draft!, early: { text: 'An early answer from your brief.' } }
    surfaces({ ...view, draft })
    const status = screen.getByTestId('view-drafting-words').closest('[role="status"]')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status).toHaveTextContent('Building the model')
    expect(status).toContainElement(screen.getByTestId('view-drafting-early'))
    expect(status?.nextElementSibling).toBe(screen.getByTestId('view-check'))
    expect(field().closest('[role="status"]')).toBeNull()

    act(() => show({ ...view, draft: { ...draft, status: 'failed', words: 'The draft could not finish.' } }))
    expect(status).toContainElement(screen.getByTestId('view-drafting-early'))
    expect(status).toContainElement(screen.getByTestId('view-drafting-early-failed'))
    expect(field().closest('[role="status"]')).toBeNull()
  })

  it('starts folded under Core’s heading when kept ideas lead the board', () => {
    show(drafting())
    render(<DraftingBoard secondary />)
    const heading = screen.getByRole('button', { name: copy.heading })
    expect(heading).toHaveAttribute('aria-expanded', 'false')
    expect(field()).not.toBeVisible()
    fireEvent.click(heading)
    expect(field()).toBeVisible()
  })

  it('O1: keeps the landing focus request until the Olumi tab is shown', async () => {
    const user = userEvent.setup()
    const layout = (hidden: boolean) => <>
      <DraftingBoard />
      <button type="button" onClick={() => rerender(layout(false))}>Olumi tab</button>
      <div data-testid="olumi-tab-wrapper" className={hidden ? 'hidden' : ''} aria-hidden={hidden}>
        <ViewChat dockVisible={!hidden} />
      </div>
    </>
    show(drafting())
    const { rerender } = render(layout(true))
    field().focus()
    type(note.text)
    act(() => show(landed(null)))

    await waitFor(() => expect(screen.getByTestId('view-chat-foot-check')).toHaveAttribute('aria-expanded', 'false'))
    expect(field()).not.toHaveFocus()
    expect(useReviewCheck.getState().handoff).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Olumi tab' }))
    await waitFor(() => expect(field()).toHaveFocus())
    expect(field()).toHaveValue(note.text)
    expect(useReviewCheck.getState().handoff).toBeNull()
  })

  it('O2: preserves the focus moved by Tab while Remove is pending', async () => {
    const user = userEvent.setup()
    show(landed(note))
    render(<><ViewChat /><ViewComposer /></>)
    const answer = holdWrite()
    served = landed(null)
    fireEvent.click(await chip())
    const removeButton = screen.getByRole('button', { name: copy.remove })
    removeButton.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(writes).toHaveLength(1))
    const outside = screen.getByLabelText('Message Olumi')
    for (let step = 0; step < 12 && document.activeElement !== outside; step += 1) await user.tab()
    expect(outside).toHaveFocus()
    await user.tab()
    const elsewhere = document.activeElement
    expect(elsewhere).not.toBe(outside)
    expect(elsewhere).not.toBe(document.body)
    await answer({ review_check: null })
    expect(screen.queryByTestId('view-chat-foot-check')).toBeNull()
    expect(document.activeElement).toBe(elsewhere)
  })

  it.each([true, false])('O2: a poll removing an open proposal respects focus ownership (%s)', async (inside) => {
    const view = proposal as unknown as View
    show(view)
    render(<><ViewChat /><ViewComposer /><button type="button">Unrelated control</button></>)
    const composer = screen.getByLabelText('Message Olumi')
    fireEvent.click(await screen.findByTestId('view-chat-foot-proposal'))
    const approve = screen.getByTestId('view-approve')
    approve.focus()
    expect(approve).toHaveFocus()
    const elsewhere = screen.getByRole('button', { name: 'Unrelated control' })
    if (!inside) elsewhere.focus()
    served = { ...view, proposal: null }
    await act(async () => { await useViewStore.getState().refresh() })
    await waitFor(() => expect(screen.queryByTestId('view-chat-foot-proposal')).toBeNull())
    await waitFor(() => expect(inside ? composer : elsewhere).toHaveFocus())
  })

  it('O3: Enter on Save moves focus to Edit when the saved note replaces the editor', async () => {
    const user = userEvent.setup()
    surfaces()
    type(note.text)
    served = withNote(drafting())
    post = () => json({ review_check: note }, 201)
    saveButton().focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('button', { name: copy.edit })).toHaveFocus()
  })

  it('O4: Save, Edit and Remove use distinct Core ops and a failed write retries its own op', async () => {
    surfaces()
    type(note.text)
    post = () => json({ error: 'Write failed' }, 500)
    fireEvent.click(saveButton())
    await screen.findByTestId('view-check-failed')
    served = withNote(drafting())
    post = () => json({ review_check: note }, 201)
    fireEvent.click(saveButton())
    await screen.findByTestId('view-check-receipt')

    fireEvent.click(screen.getByRole('button', { name: copy.edit }))
    const edited = { id: note.id + 1, text: 'The next quarter would settle this for me.' }
    type(edited.text)
    served = { ...drafting(), review_check: { copy, note: edited } }
    post = () => json({ review_check: edited }, 201)
    fireEvent.click(saveButton())
    await screen.findByText(edited.text)

    served = drafting()
    post = () => json({ review_check: null }, 201)
    fireEvent.click(screen.getByRole('button', { name: copy.remove }))
    await waitFor(() => expect(screen.queryByTestId('view-check-note')).toBeNull())

    const bodies = writes.map(({ body }) => body)
    const [first, retry, editOp, removeOp] = bodies.map((body) => (body as { op: string }).op)
    expect(bodies).toEqual([{ text: note.text, op: first }, { text: note.text, op: retry },
      { text: edited.text, op: editOp }, { remove: true, op: removeOp }])
    expect(retry).toBe(first)
    expect(new Set([first, editOp, removeOp]).size).toBe(3)
    for (const op of [first, editOp, removeOp]) expect(op).toMatch(opPattern)
  })

  it('O5: changing served copy changes every label, message and the editor limit', async () => {
    const changed = {
      heading: 'Review prompt', question: 'Which result would matter?', hint: 'Describe a result.',
      privacy: 'Private to the writer.', save: 'Keep this check', saved: 'Check recorded',
      edit: 'Revise check', remove: 'Delete check', save_failed: 'Could not record the check.', max_chars: 77,
    }
    const view = { ...drafting(), review_check: { copy: changed, note: null } }
    show(drafting())
    render(<DraftingBoard secondary />)
    expect(screen.getByRole('button', { name: copy.heading })).toBeVisible()
    act(() => show(view))
    expect(screen.queryByRole('button', { name: copy.heading })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: changed.heading }))
    expect(screen.getByLabelText(changed.question)).toBe(field())
    expect(field()).toHaveAccessibleDescription(changed.hint)
    expect(field()).toHaveAttribute('maxlength', String(changed.max_chars))
    expect(screen.getByText(changed.privacy)).toBeVisible()
    type(note.text)
    fireEvent.click(screen.getByRole('button', { name: changed.save }))
    expect(await screen.findByText(changed.save_failed)).toBeVisible()
    served = { ...view, review_check: { copy: changed, note } }
    post = () => json({ review_check: note }, 201)
    fireEvent.click(screen.getByRole('button', { name: changed.save }))
    expect(await screen.findByText(changed.saved)).toBeVisible()
    expect(screen.getByRole('button', { name: changed.edit })).toBeVisible()
    expect(screen.getByRole('button', { name: changed.remove })).toBeVisible()
  })

  it('O6: a second viewer without a served check draws nothing while the first viewer’s draft remains keyed to them', async () => {
    surfaces()
    type(note.text)
    const teammate = { ...drafting(), you_id: 'p_teammate', review_check: undefined }
    act(() => show(teammate))
    expect(screen.queryByTestId('view-check')).toBeNull()
    act(() => show({ ...landed(null), you_id: teammate.you_id, review_check: undefined }))
    expect(screen.queryByTestId('view-chat-foot-check')).toBeNull()
    expect(Object.keys(useReviewCheck.getState().drafts)).toEqual([JSON.stringify([base.you_id, sid])])
    expect(useReviewCheck.getState().drafts[key]?.text).toBe(note.text)

    // Even if this viewer later receives their own check, the first draft is isolated.
    act(() => show({ ...drafting(), you_id: teammate.you_id }))
    expect(field()).toHaveValue('')
    type('A separate check')
    act(() => show(drafting()))
    expect(field()).toHaveValue(note.text)
  })
})
