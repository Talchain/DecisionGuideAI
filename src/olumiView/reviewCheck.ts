import { useLayoutEffect } from 'react'
import { create } from 'zustand'
import { newOp } from '../olumiCore/team/api'
import { writes, type View } from './client'
import { boardDraftOf } from './boardDraft'
import { useViewStore } from './store'

type Body = Parameters<typeof writes.check>[1]
type CheckNote = NonNullable<View['review_check']>['note']
interface Attempt { body: Body; op: string }
interface Draft {
  text: string
  editing: boolean
  saving: boolean
  receipt: 'saved' | 'failed' | null
  savedId: number | null
  acked: CheckNote
  retry: Attempt | null
  revision: number
}
interface Handoff { key: string; n: number }

const empty: Draft = { text: '', editing: false, saving: false, receipt: null, savedId: null, acked: null, retry: null, revision: 0 }
export const useReviewCheck = create<{ drafts: Partial<Record<string, Draft>>; handoff: Handoff | null }>()(() => ({ drafts: {}, handoff: null }))
export const reviewCheckKey = (view: Pick<View, 'you_id' | 'id'>): string => JSON.stringify([view.you_id, view.id])
export const reviewDraftOf = (key: string): Draft => useReviewCheck.getState().drafts[key] ?? empty

export function placeOf(view: View | null): 'board' | 'foot' | null {
  if (view?.review_check == null || view.you_id == null) return null
  if (boardDraftOf(view) !== null) return 'board'
  const { acked, editing } = reviewDraftOf(reviewCheckKey(view))
  return view.review_check.note !== null || acked !== null || editing ? 'foot' : null
}

function update(key: string, patch: Partial<Draft>): void {
  useReviewCheck.setState(({ drafts }) => ({ drafts: { ...drafts, [key]: { ...(drafts[key] ?? empty), ...patch } } }))
}

export function edit(key: string, text: string): void {
  update(key, { text, editing: true, receipt: null, savedId: null, retry: null, revision: reviewDraftOf(key).revision + 1 })
}

let visit = 0
let handoffNumber = 0
type ViewState = ReturnType<typeof useViewStore.getState>

function trackViewChange(now: ViewState, before: ViewState): void {
  const view = now.view
  const note = view?.review_check?.note
  if (view !== null && view !== before.view && now.sid === view.id && now.at === null && note != null) {
    const key = reviewCheckKey(view)
    if (reviewDraftOf(key).acked?.id === note.id) update(key, { acked: null })
  }
  if (now.sid !== before.sid || now.uuid !== before.uuid || now.at !== before.at || now.view?.you_id !== before.view?.you_id) {
    visit += 1
    if (useReviewCheck.getState().handoff !== null) useReviewCheck.setState({ handoff: null })
    return
  }
  if (now.at !== null || view === null || view === before.view || view.id !== before.view?.id) return
  if (placeOf(view) !== 'foot') {
    if (useReviewCheck.getState().handoff !== null) useReviewCheck.setState({ handoff: null })
    return
  }
  if (placeOf(before.view) !== 'board') return
  const key = reviewCheckKey(view)
  // Read focus before React removes the board field.
  if (reviewDraftOf(key).editing && typeof document !== 'undefined'
    && document.activeElement?.getAttribute('data-review-check-board-editor') === key) {
    useReviewCheck.setState({ handoff: { key, n: ++handoffNumber } })
  }
}

let observers = 0
let unsubscribe: (() => void) | undefined

/** Keep one listener while the canvas or chat is mounted, including while the dock is closed. */
export function useReviewCheckSubscription(): void {
  useLayoutEffect(() => {
    observers += 1
    unsubscribe ??= useViewStore.subscribe(trackViewChange)
    return () => {
      observers -= 1
      if (observers !== 0) return
      unsubscribe?.()
      unsubscribe = undefined
      visit += 1
      if (useReviewCheck.getState().handoff !== null) useReviewCheck.setState({ handoff: null })
    }
  }, [])
}

export function consumeReviewCheckHandoff(handoff: Handoff): void {
  if (useReviewCheck.getState().handoff === handoff) useReviewCheck.setState({ handoff: null })
}

let reset = 0
export function forgetReviewChecks(): void {
  reset += 1
  useReviewCheck.setState(useReviewCheck.getInitialState(), true)
}

async function write(key: string, body: Body): Promise<void> {
  const page = useViewStore.getState()
  const view = page.view
  const draft = reviewDraftOf(key)
  if (view?.review_check == null || view.you_id == null || reviewCheckKey(view) !== key
    || page.sid !== view.id || page.at !== null || draft.saving) return

  const retry = draft.retry
  const sameBody = retry !== null && ('text' in body
    ? 'text' in retry.body && body.text === retry.body.text
    : 'remove' in retry.body)
  const attempt = sameBody ? retry : { body, op: newOp() }
  const pressVisit = visit
  const pressReset = reset
  const sameDraft = () => pressReset === reset && reviewDraftOf(key).revision === draft.revision
  const failed = () => {
    if (sameDraft()) update(key, { retry: attempt, receipt: pressVisit === visit ? 'failed' : null })
  }

  update(key, { saving: true, receipt: null, savedId: null, retry: null })
  try {
    const { review_check: note } = await writes.check(view.id, body, attempt.op)
    const latest = useViewStore.getState()
    if (pressReset === reset && latest.at === null && latest.view?.review_check != null
      && latest.sid === view.id && reviewCheckKey(latest.view) === key) await latest.refresh()
    if (!sameDraft()) return
    if ('text' in body && note?.text === body.text.trim()) {
      if (pressVisit === visit) {
        const confirmed = useViewStore.getState().view?.review_check?.note?.id === note.id
        update(key, { text: '', editing: false, receipt: 'saved', savedId: note.id, acked: confirmed ? null : note })
      }
    } else if ('text' in body || note !== null) {
      failed()
    } else if (reviewDraftOf(key).acked !== null) {
      update(key, { acked: null })
    }
  } catch {
    failed()
  } finally {
    if (pressReset === reset) update(key, { saving: false })
  }
}

export function save(key: string, text: string): Promise<void> {
  return text.trim() === '' ? Promise.resolve() : write(key, { text })
}

export function remove(key: string): Promise<void> {
  return write(key, { remove: true })
}
