/**
 * The previous graph's line from the question to one of its options, on the lane's own canvas (RULING 1, output/ui-restore-20261111).
 * Core states that the card is an option of this question; the line draws that and nothing else: no strength, no sign, no word, no hover.
 */
import { memo, useContext } from 'react'
import { BaseEdge, getBezierPath, type EdgeProps } from '@xyflow/react'
import '../look/olumiLook.css'
import { BoardRoutesContext } from '../v12/links/BoardRoutesContext'

function RootLinkEdgeImpl({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }: EdgeProps): JSX.Element | null {
  const route = useContext(BoardRoutesContext)?.get(id)
  if (route?.kind === 'blocked') return null
  const path = route?.path ?? getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })[0]
  return <BaseEdge path={path} className="ok-root-link" />
}
export const RootLinkEdge = memo(RootLinkEdgeImpl)
