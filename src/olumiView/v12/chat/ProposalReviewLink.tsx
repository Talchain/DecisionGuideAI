import { PanelRow } from '../../ds/panel'
import { useViewStore } from '../../store'
import { REVIEW_PROPOSAL_ROW } from '../edit/editGate'
import { askProposalReviewOf } from './proposalAsk'

export function ProposalReviewLink() {
  const id = useViewStore((s) => s.view?.proposal?.id)
  if (id === undefined) return null
  return <PanelRow label={REVIEW_PROPOSAL_ROW} data-testid="proposal-review-link" onPress={() => askProposalReviewOf(id)} />
}
