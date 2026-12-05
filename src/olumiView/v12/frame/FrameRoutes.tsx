import { lookType } from '../../../styles/typography'
import { LOOK_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import type { ViewCard, ViewModel } from '../../client'
import { FindingLine } from '../../FindingLine'
import { useFindingSurface } from '../../findingSurface'
import { sharedLinksClause } from '../../layout'
import { Hover, HoverButton } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { OlumiMark, worthCheckingOf } from '../cards/marks'
import { findingOf } from '../contract'
import { editGateNow } from '../edit/editGate'
import { useLaneInspector } from '../edit/inspectorStore'
import { openLaneForm } from '../edit/structuralEdits'

function RouteCard({ card, onClose }: { card: ViewCard; onClose: () => void }): JSX.Element {
  const headline = card.headline?.shared === true ? null : card.headline
  const needsAttention = worthCheckingOf(card).length > 0
  const tip = [
    ...(headline?.title ? [{ text: headline.title, at: `${card.id}.headline.title` }] : []),
    ...(card.olumi?.title ? [{ text: card.olumi.title, at: `${card.id}.olumi.title` }] : []),
  ]
  const openRoute = () => {
    const opened = useLaneInspector.getState().show({ kind: 'details', target: { kind: 'card', id: card.id }, section: 'check' })
    if (opened) onClose()
  }

  return (
    <li className="flex min-w-0">
      <Hover as="button" type="button" words={tip} wordsAt={tip[0]?.at}
        data-testid={`frame-route-${card.id}`} onClick={openRoute}
        className={`${lookType.body} flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border ${needsAttention ? 'border-emphasis' : 'border-panel-border'} bg-panel px-3 py-2 text-left text-text-header hover:bg-panel-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}>
        <span aria-hidden="true" className="size-2 shrink-0 bg-option" data-view={`${card.id}.family`} />
        <span className="line-clamp-2 min-w-0 break-words" data-view={`${card.id}.heading`}>{card.heading}</span>
        {headline?.text ? <span className={`${lookType.meta} ml-auto min-w-0 max-w-[55%] grow basis-0 whitespace-normal break-words text-right text-text-light`} data-view={`${card.id}.headline.text`}>{headline.text}</span> : null}
        {card.olumi == null ? null : <span className="shrink-0" data-view={`${card.id}.olumi.title`}><OlumiMark /></span>}
      </Hover>
    </li>
  )
}

export function FrameRoutes({ model, routes, heading, addLabel, onClose }: {
  model: ViewModel; routes: ViewCard[]; heading: string; addLabel: string; onClose: () => void
}): JSX.Element {
  const findingSurface = useFindingSurface()
  const gate = editGateNow()
  const addRoute = () => {
    const current = editGateNow()
    if (!current.ok) return
    const opened = openLaneForm({ kind: 'item', sid: current.sid, base: current.base, item: 'choice', concerns: [], about: null, pickFigure: null })
    if (opened) onClose()
  }
  const routeIds = new Set<string>()
  let findingAimId: string | null = null
  for (const route of routes) {
    routeIds.add(route.id)
    // Core builds the finding and the option headlines for the same selected aim.
    findingAimId ??= route.headline?.aim_id ?? null
  }
  let findingAimBlocked = false
  const shared = new Set<string>()
  const blockers = (model.run?.shared_blockers ?? []).flatMap((blocker, i) => {
    if (!blocker.text || !blocker.options.some((id) => routeIds.has(id))) return []
    const text = blocker.text
    if (shared.has(text)) return []
    shared.add(text)
    findingAimBlocked ||= blocker.aim_id === findingAimId
    return [{ text, clause: sharedLinksClause(model, blocker), at: `run.shared_blockers.${i}.text` }]
  })
  const finding = findingSurface === 'frame' ? findingOf(model) : null
  return (
    <section className="grid min-w-0 gap-2" aria-label={heading}>
      <div className="flex items-center justify-between gap-2">
        <h3 className={`${lookType.heading} m-0 text-text-header`}>
          {heading}{' '}<span className={`${lookType.meta} text-text-light`}>{routes.length}</span>
        </h3>
        <HoverButton type="button" className={`${LOOK_CHIP_CLASS} shrink-0`} disabled={!gate.ok}
          words={gate.ok ? undefined : gate.why} onClick={addRoute}>
          <OkIcon id="add" size={14} decorative inherit />{addLabel}
        </HoverButton>
      </div>
      {blockers.map(({ text, clause, at }) => (
        <p key={at} className={`${lookType.meta} m-0 text-text-light`}><span data-view={at}>{text}</span>{clause}</p>
      ))}
      {finding !== null && <FindingLine model={model} at="frame" hideSentence={findingAimBlocked} />}
      {routes.length > 0 && (
        <ul className="m-0 grid list-none grid-cols-2 items-stretch gap-2 p-0" data-testid="frame-routes" data-view="model.cards">
          {routes.map((card) => <RouteCard key={card.id} card={card} onClose={onClose} />)}
        </ul>
      )}
    </section>
  )
}
