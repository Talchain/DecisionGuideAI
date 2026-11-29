import { Fragment, useContext, useMemo } from 'react'
import { useStore, type Edge } from '@xyflow/react'
import type { ViewLinkData } from '../../../canvas/edges/ViewLinkEdge'
import { controls } from '../../../styles/controls'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { VIEW_LINK, useViewFocusCard, useViewFocusLink, useViewHover } from '../../canvas'
import { QUESTION } from '../../layout'
import { OkIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { useFocusPath } from '../bands/focusPath'
import { linkRole, sizedLink } from '../contract'
import { useLaneInspector } from '../edit/inspectorStore'
import { useLevel } from '../simpleStore'
import { BoardRoutesContext, type BoardRoutes } from './BoardRoutesContext'
import { isConsiderationLink } from './consideration'

function BlockedLinkEnd({ out, edge }: { out: boolean; edge: Edge<ViewLinkData> }) {
  const { id, source, target, selected, data } = edge
  const model = useViewStore((s) => s.view?.model)
  const level = useLevel()
  const focused = useViewFocusLink((s) => s.id === id)
  const endFocused = useViewFocusCard((s) => s.id === source || s.id === target)
  const hovered = useViewHover((s) => s.id === source || s.id === target)
  const endSelected = useStore((s) => !!(s.nodeLookup.get(source)?.selected || s.nodeLookup.get(target)?.selected))
  const onPath = useFocusPath((s) => s.path !== null && s.path.has(source) && s.path.has(target))
  const link = data?.link
  if (!link || model == null || linkRole(link) === 'size' || sizedLink(link) !== null) return null
  if (level === 'simple' && isConsiderationLink(model, link) && !selected && !focused && !endFocused && !hovered && !endSelected && !onPath) return null

  const other = out ? target : source
  const heading = other === QUESTION ? model.question.text : model.cards.find(({ id }) => id === other)?.heading
  const name = [link.title, heading].filter(Boolean).join(' · ')
  return (
    <button type="button" title={name} aria-label={name}
      className={`${controls.chipIcon} nodrag nopan nokey pointer-events-auto inline-grid cursor-pointer place-items-center border border-panel-border bg-panel text-text-header hover:bg-panel-hover focus-visible:ring-2 focus-visible:ring-text-header`}
      data-link-blocked-end={out ? 'out' : 'in'} data-link-id={id} data-link-for={id}
      onClick={(event) => { event.stopPropagation(); useLaneInspector.getState().open({ kind: 'link', id }) }}>
      <OkIcon id={out ? 'model-link-to' : 'model-link-from'} size={12} decorative inherit />
    </button>
  )
}

export function BlockedLinkEnds({ card }: { card: string }) {
  const routes = useContext(BoardRoutesContext)
  return routes && isOlumiCoreLane() ? <BlockedLinkFoot card={card} routes={routes} /> : null
}

function BlockedLinkFoot({ card, routes }: { card: string; routes: BoardRoutes }) {
  const edges = useStore((s) => s.edges)
  const blocked = useMemo(() => edges.filter((edge) => edge.type === VIEW_LINK
    && (edge.source === card || edge.target === card) && routes.get(edge.id)?.kind === 'blocked'), [card, edges, routes])
  if (blocked.length === 0) return null
  // Foot controls sit outside the measured box so revealing an endpoint cannot change its route.
  return (
    <div className="pointer-events-none absolute bottom-0 left-2 right-2 flex translate-y-1/2 flex-wrap gap-1 empty:hidden">
      {blocked.map((edge) => <Fragment key={edge.id}>
        {edge.source === card ? <BlockedLinkEnd out edge={edge as Edge<ViewLinkData>} /> : null}
        {edge.target === card ? <BlockedLinkEnd out={false} edge={edge as Edge<ViewLinkData>} /> : null}
      </Fragment>)}
    </div>
  )
}
