import { create } from 'zustand'
import { newOp } from '../olumiCore/team/api'
import { writes, type View } from './client'
import { boardDraftOf } from './DraftingBoard'
import { useViewStore } from './store'

interface Draft {
  text: string
  editing: boolean
  saving: boolean
  receipt: 'saved' | 'failed' | null
  savedId: number | null
  seq: number
}

interface Handoff { sid: string; n: number }

const empty: Draft = { text: '', editing: false, saving: false, receipt: null, savedId: null, seq: 0 }
export const useReviewCheck = create<{ drafts: Partial<Record<string, Draft>>; handoff: Handoff | null }>()(() => ({ drafts: {}, handoff: null }))
export const reviewDraftOf = (sid: string): Draft => useReviewCheck.getState().drafts[sid] ?? empty

export function placeOf(view: View | null): 'board' | 'foot' | null {
  if (view?.review_check == null) return null
  if (boardDraftOf(view) !== null) return 'board'
  return view.review_check.note !== null || reviewDraftOf(view.id).editing ? 'foot' : null
}

function update(sid: string, patch: Partial<Draft>): void {
  useReviewCheck.setState(({ drafts }) => ({ drafts: { ...drafts, [sid]: { ...(drafts[sid] ?? empty), ...patch } } }))
}

export function edit(sid: string, text: string): void {
  update(sid, { text, editing: true, receipt: null, savedId: null, seq: reviewDraftOf(sid).seq + 1 })
}

// A return to the same scenario is a new visit for feedback from in-flight writes.
let visit = 0
let handoffNumber = 0
useViewStore.subscribe((now, before) => {
  if (now.sid !== before.sid || now.uuid !== before.uuid || now.at !== before.at) {
    visit += 1
    if (useReviewCheck.getState().handoff !== null) useReviewCheck.setState({ handoff: null })
    return
  }
  const view = now.view
  if (now.at !== null || view === null || view === before.view || view.id !== before.view?.id) return
  if (placeOf(view) !== 'foot') {
    if (useReviewCheck.getState().handoff !== null) useReviewCheck.setState({ handoff: null })
    return
  }
  if (placeOf(before.view) !== 'board') return
  const { editing, text } = reviewDraftOf(view.id)
  // This runs before React removes the board field, while the old focus is still observable.
  if (editing && text !== '' && typeof document !== 'undefined' && document.activeElement?.getAttribute('data-review-check-board-editor') === view.id) {
    useReviewCheck.setState({ handoff: { sid: view.id, n: ++handoffNumber } })
  }
})

export function consumeReviewCheckHandoff(handoff: Handoff): boolean {
  if (useReviewCheck.getState().handoff !== handoff) return false
  useReviewCheck.setState({ handoff: null })
  return true
}

let reset = 0
export function forgetReviewChecks(): void {
  reset += 1
  useReviewCheck.setState(useReviewCheck.getInitialState(), true)
}

async function write(sid: string, body: Parameters<typeof writes.check>[1]): Promise<void> {
  const page = useViewStore.getState()
  const draft = reviewDraftOf(sid)
  if (page.sid !== sid || page.at !== null || draft.saving) return

  const seq = draft.seq + 1
  const pressVisit = visit
  const pressReset = reset
  const current = () => pressVisit === visit && pressReset === reset && reviewDraftOf(sid).seq === seq
  update(sid, { saving: true, receipt: null, savedId: null, seq })
  try {
    const { review_check: note } = await writes.check(sid, body, newOp())
    const views = useViewStore.getState()
    if (views.sid === sid && views.at === null && pressReset === reset) await views.refresh()
    if (!current()) return
    if ('text' in body && note?.text === body.text.trim()) {
      update(sid, { text: '', editing: false, receipt: 'saved', savedId: note.id })
    } else if ('text' in body || note !== null) {
      update(sid, { receipt: 'failed' })
    }
  } catch {
    if (current()) update(sid, { receipt: 'failed' })
  } finally {
    if (pressReset === reset) update(sid, { saving: false })
  }
}

export function save(sid: string, text: string): Promise<void> {
  return text.trim() === '' ? Promise.resolve() : write(sid, { text })
}

export function remove(sid: string): Promise<void> {
  return write(sid, { remove: true })
}
