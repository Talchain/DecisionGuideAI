import { create } from 'zustand'
import { useViewStore } from '../../store'
import { useUIStore } from '../../../stores/uiStore'

export const useProposalAsk = create<{ id: number | null; n: number }>(() => ({ id: null, n: 0 }))

export function clearProposalAsk(): void {
  useProposalAsk.setState({ id: null })
}

export function askProposalReview(): boolean {
  const proposal = useViewStore.getState().view?.proposal
  if (proposal == null) return false
  useProposalAsk.setState(({ n }) => ({ id: proposal.id, n: n + 1 }))
  useUIStore.getState().forceActivateOutputTab('olumi')
  return true
}

/** Requests review when the live proposal matches id, otherwise returns false without changing either store. */
export function askProposalReviewOf(id: number): boolean {
  if (useViewStore.getState().view?.proposal?.id !== id) return false
  return askProposalReview()
}

import { versionReviewOf } from './versionReview'

export const useVersionAsk = create<{ id: number | null; n: number }>(() => ({ id: null, n: 0 }))

export function clearVersionAsk(): void {
  useVersionAsk.setState({ id: null })
}

export function askVersionReview(id: number): boolean {
  if (versionReviewOf(useViewStore.getState().view)?.version.id !== id) return false
  useVersionAsk.setState(({ n }) => ({ id, n: n + 1 }))
  useUIStore.getState().forceActivateOutputTab('olumi')
  return true
}

export const useQuestionAsk = create<{ key: string | null; n: number }>(() => ({ key: null, n: 0 }))

export function clearQuestionAsk(): void {
  useQuestionAsk.setState({ key: null })
}

export function askQuestion(key: string): boolean {
  useQuestionAsk.setState(({ n }) => ({ key, n: n + 1 }))
  useUIStore.getState().forceActivateOutputTab('olumi')
  return true
}
