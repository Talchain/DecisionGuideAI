import { useContext } from 'react'
import { useStore, type Edge } from '@xyflow/react'
import type { ViewLinkData } from '../../../canvas/edges/ViewLinkEdge'
import { controls } from '../../../styles/controls'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { GROUP_LINK, ROOT_LINK, VIEW_LINK, useViewFocusCard, useViewFocusLink, useViewHover } from '../../canvas'
import { linkAtId, linkEndHeading } from '../../layout'
import { HoverButton } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { VIEW_FOLD, foldHeadingOf, type FoldCardData } from '../bands/BandNodes'
import { useFocusPath } from '../bands/focusPath'
import { linkRole, sizedLink } from '../contract'
import { useLaneInspector } from '../edit/inspectorStore'
import { useLevel } from '../simpleStore'
import { BoardRoutesContext, type BoardRoutes } from './BoardRoutesContext'
import { isConsiderationLink } from './consideration'
import type { Blocked } from './router'

function BlockedLinkEnd({ out, edge, reason }: { out: boolean; edge: Edge; reason: Blocked['reason'] }) {
  const { id, source, target, selected, type } = edge
  const link = type === VIEW_LINK ? (edge.data as ViewLinkData | undefined)?.link : undefined
  const model = useViewStore((s) => s.view?.model)
  const level = useLevel()
  const focused = useViewFocusLink((s) => s.id === id)
  const endFocused = useViewFocusCard((s) => s.id === source || s.id === target)
  const hovered = useViewHover((s) => s.id === source || s.id === target)
  const endSelected = useStore((s) => !!(s.nodeLookup.get(source)?.selected || s.nodeLookup.get(target)?.selected))
  const onPath = useFocusPath((s) => s.path !== null && s.path.has(source) && s.path.has(target))
  const other = out ? target : source
  const here = out ? source : target
  const otherFold = useStore((s) => {
    const node = s.nodeLookup.get(other)
    return node?.type === VIEW_FOLD ? node.data as FoldCardData : null
  })
  const hereFold = useStore((s) => {
    const node = s.nodeLookup.get(here)
    return node?.type === VIEW_FOLD ? node.data as FoldCardData : null
  })
  if (model == null) return null
  if (type === VIEW_LINK && !link) return null
  const sizes = link && sizedLink(link)
  const size = link && (linkRole(link) === 'size' || sizes)
  // A resolved wire ends on an effect, so its only card marker belongs to its figure.
  if (size && (!out || reason !== 'no-route' || !sizes)) return null
  if (!size && link && level === 'simple' && isConsiderationLink(model, link) && !selected && !focused && !endFocused && !hovered && !endSelected && !onPath) return null

  const group = hereFold ?? otherFold
  const title = link?.title ?? (type === ROOT_LINK ? model.question.text : group && foldHeadingOf(group).join(' '))
  const headings = sizes
    ? [linkEndHeading(model, sizes.from), linkEndHeading(model, sizes.to)]
    : [otherFold ? foldHeadingOf(otherFold).join(' ') : linkEndHeading(model, other)]
  const name = (link ? [title, ...headings] : [...new Set([title, ...headings])]).filter(Boolean).join(' · ')
  const details = linkAtId(model, id) === null ? { kind: 'card' as const, id: other } : { kind: 'link' as const, id }
  return (
    <HoverButton type="button" tabIndex={0} words={name} aria-label={name}
      className={`${controls.chipIcon} nodrag nopan nokey pointer-events-auto inline-grid cursor-pointer place-items-center border border-panel-border bg-panel text-text-header hover:bg-panel-hover focus-visible:ring-2 focus-visible:ring-text-header`}
      data-link-blocked-end={out ? 'out' : 'in'} data-link-id={id} data-link-for={id}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() }}
      onClick={(event) => { event.stopPropagation(); useLaneInspector.getState().open(details) }}>
      <OkIcon id={out ? 'model-link-to' : 'model-link-from'} size={12} decorative inherit />
    </HoverButton>
  )
}

export function BlockedLinkEnds({ card, inGroup = false }: { card: string; inGroup?: boolean }) {
  const routes = useContext(BoardRoutesContext)
  return routes && isOlumiCoreLane() ? <BlockedLinkFoot card={card} routes={routes} inGroup={inGroup} /> : null
}

function BlockedLinkFoot({ card, routes, inGroup }: { card: string; routes: BoardRoutes; inGroup: boolean }) {
  const edges = useStore((s) => s.edges)
  const ends = edges.flatMap((edge) => {
    if (edge.type !== VIEW_LINK && edge.type !== GROUP_LINK && edge.type !== ROOT_LINK) return []
    if (edge.source !== card && edge.target !== card) return []
    const route = routes.get(edge.id)
    if (route?.kind !== 'blocked') return []
    return [
      ...(edge.source === card ? [<BlockedLinkEnd key={`${edge.id}:out`} out edge={edge} reason={route.reason} />] : []),
      ...(edge.target === card ? [<BlockedLinkEnd key={`${edge.id}:in`} out={false} edge={edge} reason={route.reason} />] : []),
    ]
  })
  if (ends.length === 0) return null
  // The controls follow the face in DOM order and stay out of the measured box.
  return (
    <div className={`pointer-events-none absolute bottom-0 left-2 right-2 flex flex-wrap gap-1 empty:hidden${inGroup ? ' justify-center' : ' translate-y-1/2'}`}>
      {ends}
    </div>
  )
}
