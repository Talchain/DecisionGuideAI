import { useMemo } from 'react'
import { ConnectionMode, useStore, type InternalNode, type ReactFlowState } from '@xyflow/react'
import { cardBoxesOf, type ViewLinkData } from '../../../canvas/edges/ViewLinkEdge'
import { GROUP_LINK, ROOT_LINK, VIEW_LINK } from '../../canvas'
import { useBandLabelBoxes } from '../bands/bandLabelBoxes'
import { linkRole, sizedLink } from '../contract'
import { routeBoard, type BoardInput, type Port } from './router'

/** React Flow connects to the outward edge of a handle's measured box. */
function portOf(node: InternalNode, type: 'source' | 'target', id: string | null | undefined, loose = false): Port | undefined {
  const bounds = node.internals.handleBounds
  const handlesOf = (kind: 'source' | 'target') => bounds
    ? bounds[kind] ?? []
    : node.handles?.filter((handle) => handle.type === kind) ?? []
  const handles = handlesOf(type)
  const candidates = loose ? [...handles, ...handlesOf('source')] : handles
  const handle = id ? candidates.find((candidate) => candidate.id === id) : candidates[0]
  if (!handle) return undefined
  const { position: side, width = 1, height = 1 } = handle
  const { x, y } = node.internals.positionAbsolute
  return {
    x: x + handle.x + (side === 'left' ? 0 : side === 'right' ? width : width / 2),
    y: y + handle.y + (side === 'top' ? 0 : side === 'bottom' ? height : height / 2),
    side,
  }
}

type Geometry = Omit<BoardInput, 'labels'>
type Snapshot = { geometry: Geometry; key: string } | null

function geometryOf(state: ReactFlowState): Snapshot {
  const { nodeLookup, connectionMode } = state
  for (const node of nodeLookup.values()) {
    if (!node.measured.width || !node.measured.height || node.dragging) return null
  }

  const cards = cardBoxesOf(state)
  const edges: Geometry['edges'] = []
  for (const edge of state.edges) {
    const { id, type, source: from, target: to } = edge
    if (type !== VIEW_LINK && type !== ROOT_LINK && type !== GROUP_LINK) continue
    const sourceNode = nodeLookup.get(from), targetNode = nodeLookup.get(to)
    if (!sourceNode || !targetNode) return null
    const source = portOf(sourceNode, 'source', edge.sourceHandle)
    const target = portOf(targetNode, 'target', edge.targetHandle, connectionMode === ConnectionMode.Loose)
    if (!source || !target) return null
    const data = type === VIEW_LINK ? edge.data as ViewLinkData : undefined
    const link = data?.link
    const role = link ? linkRole(link) : null
    edges.push({
      id, type, from, to, source, target, role,
      viewIndex: data?.i ?? -1,
      kind: link?.kind ?? null,
      effect: link?.causal != null || role === 'effect',
      sizes: link ? sizedLink(link) : null,
    })
  }
  const geometry = { cards, edges }
  // React Flow mutates nodeLookup in place. Compare the copied geometry, not its container.
  return { geometry, key: JSON.stringify(geometry) }
}

export function useBoardRoutes() {
  const snapshot = useStore(geometryOf, (a, b) => a?.key === b?.key)
  const labels = useBandLabelBoxes((s) => s.boxes)
  return useMemo(() => snapshot === null ? null : routeBoard({ ...snapshot.geometry, labels }), [snapshot, labels])
}
