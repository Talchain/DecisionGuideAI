import type { View } from './client'

export type BoardDraft = NonNullable<View['draft']>

/** The board shows a first draft that is running, or one that failed, was lost or was stopped before any model or proposal exists. */
export const boardDraftOf = (view: View | null): BoardDraft | null => {
  const d = view?.draft ?? null
  if (d === null || view === null || view.version !== null || view.proposal !== null || typeof d.words !== 'string') return null
  return d.status === 'drafting' || d.status === 'failed' || d.status === 'lost' || d.status === 'stopped' ? d : null
}
