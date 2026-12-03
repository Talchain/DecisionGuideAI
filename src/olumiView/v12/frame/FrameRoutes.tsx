import { typography } from '../../../styles/typography'
import { VIEW_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import type { ViewCard, ViewModel } from '../../client'
import { Hover, HoverButton } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { KIND_SHAPE } from '../../look/kindShape'
import { OlumiMark } from '../cards/marks'
import { editGateNow } from '../edit/editGate'
import { useLaneInspector } from '../edit/inspectorStore'
import { openLaneForm } from '../edit/structuralEdits'

function RouteCard({ card, onClose }: { card: ViewCard; onClose: () => void }): JSX.Element {
  const headline = card.headline?.shared === true ? null : card.headline
  const openRoute = () => {
    const opened = useLaneInspector.getState().show({ kind: 'details', target: { kind: 'card', id: card.id }, section: 'check' })
    if (opened) onClose()
  }

  return (
    <li className="min-w-0">
      <Hover as="button" type="button" words={headline?.title} wordsAt={`${card.id}.headline.title`}
        data-testid={`frame-route-${card.id}`} onClick={openRoute}
        className={`${typography.viewPanelHeadline} flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-panel-border bg-panel px-3 py-2 text-left text-text-header hover:bg-panel-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}>
        <span aria-hidden="true" className={`size-[9px] shrink-0 ${KIND_SHAPE.option}`} data-view={`${card.id}.family`} />
        <span className="line-clamp-2 min-w-0 break-words" data-view={`${card.id}.heading`}>{card.heading}</span>
        {headline?.text ? <span className={`${typography.viewPanelMeta} ml-auto min-w-0 max-w-[55%] grow basis-0 truncate text-right text-text-light`} data-view={`${card.id}.headline.text`}>{headline.text}</span> : null}
        {card.olumi == null ? null : (
          <span className="shrink-0" data-view={`${card.id}.olumi.title`}>
            {headline?.title ? (
              <Hover words={card.olumi.title} focusable={false} role="img" aria-label={card.olumi.title}><OlumiMark /></Hover>
            ) : <OlumiMark words={card.olumi.title} focusable={false} />}
          </span>
        )}
      </Hover>
    </li>
  )
}

export function FrameRoutes({ model, routes, heading, addLabel, onClose }: {
  model: ViewModel; routes: ViewCard[]; heading: string; addLabel: string; onClose: () => void
}): JSX.Element {
  const gate = editGateNow()
  const addRoute = () => {
    const current = editGateNow()
    if (!current.ok) return
    const opened = openLaneForm({ kind: 'item', sid: current.sid, base: current.base, item: 'choice', concerns: [], about: null, pickFigure: null })
    if (opened) onClose()
  }
  const routeIds = new Set(routes.map((card) => card.id))
  const shared = new Set<string>()
  const blockers = (model.run?.shared_blockers ?? []).flatMap((blocker, i) => {
    if (!blocker.text || !blocker.options.some((id) => routeIds.has(id)) || shared.has(blocker.text)) return []
    shared.add(blocker.text)
    return [{ text: blocker.text, at: `run.shared_blockers.${i}.text` }]
  })
  return (
    <section className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className={`${typography.viewPanelHeading} m-0 text-text-header`}>
          {heading}{' '}<span className={`${typography.viewPanelMeta} font-normal text-text-light`}>{routes.length}</span>
        </h3>
        <HoverButton type="button" className={`${VIEW_CHIP_CLASS} shrink-0`} disabled={!gate.ok}
          words={gate.ok ? undefined : gate.why} onClick={addRoute}>
          <OkIcon id="add" size={14} decorative inherit />{addLabel}
        </HoverButton>
      </div>
      {blockers.map(({ text, at }) => <p key={at} className={`${typography.viewPanelMeta} m-0 text-text-light`} data-view={at}>{text}</p>)}
      {routes.length > 0 && (
        <ul className="m-0 grid list-none grid-cols-2 items-stretch gap-2 p-0" data-testid="frame-routes" data-view="model.cards">
          {routes.map((card) => <RouteCard key={card.id} card={card} onClose={onClose} />)}
        </ul>
      )}
    </section>
  )
}
