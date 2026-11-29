import { create } from 'zustand'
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

const empty: Draft = { text: '', editing: false, saving: false, receipt: null, savedId: null, seq: 0 }
export const useReviewCheck = create<{ drafts: Partial<Record<string, Draft>> }>()(() => ({ drafts: {} }))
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
useViewStore.subscribe((now, before) => {
  if (now.sid !== before.sid || now.uuid !== before.uuid || now.at !== before.at) visit += 1
})

let reset = 0
export function forgetReviewChecks(): void {
  reset += 1
  useReviewCheck.setState(useReviewCheck.getInitialState(), true)
}

// Start at a different number in each tab, so reloads and other tabs get their own ops too.
let opNumber = Math.floor(Math.random() * 2 ** 52)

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
    const { review_check: note } = await writes.check(sid, body, `check:${sid}:${++opNumber}`)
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
