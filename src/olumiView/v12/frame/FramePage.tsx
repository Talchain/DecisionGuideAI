import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'
import { VIEW_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import type { View, ViewCard, ViewModel } from '../../client'
import { FindingLine } from '../../FindingLine'
import { useFindingSurface } from '../../findingSurface'
import { barCardOf } from '../../layout'
import { Hover, HoverButton } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { KIND_SHAPE } from '../../look/kindShape'
import { useModelEdit } from '../../model/editing'
import { targetCardOf } from '../../model/targets'
import { questionsOf } from '../../reasoning/answer'
import { OlumiMark, PersonMark } from '../cards/marks'
import { askQuestion } from '../chat/proposalAsk'
import { useLaneInspector } from '../edit/inspectorStore'
import { FramingPass } from './FramingPass'
import { FrameRoutes } from './FrameRoutes'

export const FRAME_WORDS = {
  question: 'Question',
  decision: 'Your decision',
  success: 'What success means',
  routes: 'Options',
  edit: 'Edit',
  editDecision: 'Edit the decision',
  addAim: 'Add an aim',
  setTarget: 'Set a target',
  addRoute: 'Add an option',
  pendingEdit: 'Not available yet: Olumi is adding this.',
  details: 'Details',
  explore: 'Explore the model',
} as const

function AimRow({ card, model, canEdit, onClose }: {
  card: ViewCard; model: ViewModel; canEdit: boolean; onClose: () => void
}): JSX.Element {
  // Core drawing.ts builds the bound and figure, and view.ts attaches bar_of.
  const bar = barCardOf(model, card.id)
  const bound = card.bound ?? bar?.figure
  const boundAt = card.bound != null ? `${card.id}.bound` : `${bar?.id}.figure`
  const boundAuthor = card.bound != null ? card.bound.olumi : bar?.olumi
  const target = bar?.figure?.edit != null ? bar : targetCardOf(model, card)
  const editTarget = target?.figure?.edit != null ? target : null
  const label = editTarget === null ? FRAME_WORDS.details : FRAME_WORDS.edit
  const dueQuestion = questionsOf(model).find((q) =>
    q.about === card.id && q.role === 'due' && q.choices?.some((choice) => choice.id === 'c1'))
  const openAim = () => {
    const inspector = useLaneInspector.getState()
    const opened = editTarget === null
      ? inspector.show({ kind: 'details', target: { kind: 'card', id: card.id } })
      : inspector.openFigure({ kind: 'card', id: editTarget.id })
    if (opened) onClose()
  }

  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 min-h-9 px-3 py-2" data-testid={`frame-card-${card.id}`} data-olumi-card={card.olumi != null ? '' : undefined}>
      {card.family === 'limit' ? (
        <span className="inline-flex shrink-0" data-view={`${card.id}.family`}><OkIcon id="limit-tag" size={14} decorative /></span>
      ) : (
        <span aria-hidden="true" className={`size-[9px] shrink-0 ${KIND_SHAPE.aim}`} data-view={`${card.id}.family`} />
      )}
      <span className={`${typography.viewPanelHeadline} min-w-0 flex-[1_1_12rem] break-words text-text-header`} data-frame="heading" data-view={`${card.id}.heading`}>{card.heading}</span>
      {bound == null ? null : (
        <span className={`${typography.viewPanelBody} inline-flex min-w-0 flex-[0_1_auto] items-center gap-1 text-text-light`} data-frame="bound">
          <Hover className="min-w-0 break-words" words={bound.title} wordsAt={`${boundAt}.title`} data-view={`${boundAt}.text`}>{bound.text}</Hover>
          {boundAuthor == null ? null : <span data-view={`${card.bound != null ? boundAt : bar?.id}.olumi.title`}><OlumiMark words={boundAuthor.title} /></span>}
        </span>
      )}
      {dueQuestion === undefined ? null : (
        <button type="button" className={VIEW_CHIP_CLASS} data-testid={`frame-due-${card.id}`}
          onClick={() => askQuestion(`q:${dueQuestion.id}`)}>
          Not confirmed: confirm or correct
        </button>
      )}
      {bound == null && editTarget === null && (
        <HoverButton type="button" className={VIEW_CHIP_CLASS} disabled words={FRAME_WORDS.pendingEdit}
          aria-label={`${FRAME_WORDS.setTarget}: ${card.heading}`}>
          {FRAME_WORDS.setTarget}
        </HoverButton>
      )}
      {!canEdit ? null : (
        <button type="button" className={VIEW_CHIP_CLASS}
          data-testid={`frame-edit-${card.id}`} data-view={editTarget === null ? undefined : `${editTarget.id}.figure.edit`} aria-label={`${label}: ${card.heading}`}
          onClick={openAim}>
          {label}
        </button>
      )}
      {/* drawing.ts supplies card authorship and, separately, the bound's attribution. */}
      {card.olumi != null ? <span data-view={`${card.id}.olumi.title`}><OlumiMark words={card.olumi.title} /></span>
        : boundAuthor != null || card.author == null ? null
          : <span data-view={`${card.id}.author`}>
            {card.author.by !== 'person' && card.author.by !== 'brief' ? <OlumiMark words={card.author.text} /> : null}
            {card.author.by !== 'olumi' ? <PersonMark words={card.author.text} /> : null}
          </span>}
    </li>
  )
}

export function FramePage({ view, onClose }: { view: View; onClose: () => void }): JSX.Element | null {
  const { base } = useModelEdit()
  const findingSurface = useFindingSurface()
  const model = view.model
  if (model == null) return null

  // Core drawing.ts normally supplies its title fallback in model.question.text.
  const question = model.question?.text?.trim() ? model.question.text : null
  const aims = model.cards.filter((card) => card.family === 'goal' || card.family === 'limit')
  const routes = model.cards.filter((card) => card.family === 'option')
  const canEdit = base !== null && base === model.edit_base

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="frame-page">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 pb-4 pt-16 lg:px-6">
          <section className="grid min-w-0 gap-1" aria-label={FRAME_WORDS.decision}>
            <span className={`${typography.viewPanelHeading} text-text-light`}>{FRAME_WORDS.decision}</span>
            <div className="flex min-w-0 items-start gap-2">
              <h2 className={`${typography.h5} m-0 min-w-0 flex-1 break-words text-text-header`} tabIndex={-1} data-testid="frame-question" data-view={question === null ? 'title' : 'model.question.text'}>
                {question ?? view.title}
              </h2>
              <HoverButton type="button" className={`${VIEW_CHIP_CLASS} shrink-0`} disabled
                data-testid="frame-edit-question" aria-label={FRAME_WORDS.editDecision} words={FRAME_WORDS.pendingEdit}>
                <OkIcon id="edit" size={14} decorative inherit />
              </HoverButton>
            </div>
            {findingSurface === 'frame' && <FindingLine model={model} at="frame" />}
          </section>
          <section className="grid min-w-0 gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className={`${typography.viewPanelHeading} m-0 text-text-header`}>
                {FRAME_WORDS.success}{' '}<span className={`${typography.viewPanelMeta} font-normal text-text-light`}>{aims.length}</span>
              </h3>
              <HoverButton type="button" className={`${VIEW_CHIP_CLASS} shrink-0`} disabled words={FRAME_WORDS.pendingEdit}>
                <OkIcon id="add" size={14} decorative inherit />{FRAME_WORDS.addAim}
              </HoverButton>
            </div>
            {aims.length > 0 && (
              <ul className="m-0 list-none divide-y divide-panel-border rounded-lg border border-panel-border bg-panel p-0" data-testid="frame-aims" data-view="model.cards">
                {aims.map((card) => <AimRow key={card.id} card={card} model={model} canEdit={canEdit} onClose={onClose} />)}
              </ul>
            )}
          </section>
          <FrameRoutes model={model} routes={routes} heading={FRAME_WORDS.routes} addLabel={FRAME_WORDS.addRoute} onClose={onClose} />
          {routes.length > 0 && <FramingPass key={view.id} view={view} />}
        </div>
      </div>
      <footer className="shrink-0 border-t border-panel-border bg-canvas">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-6">
          <span className={`${typography.viewPanelMeta} whitespace-nowrap text-text-light`} data-testid="frame-card-count" data-view="model.cards">
            {model.cards.length} {model.cards.length === 1 ? 'card' : 'cards'}
          </span>
          <button type="button" className={`${typography.viewPanelHeadline} ${controls.actColours} ml-auto inline-flex shrink-0 items-center gap-2 rounded-md px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}
            data-testid="frame-full-graph" onClick={onClose}>
            {FRAME_WORDS.explore}<OkIcon id="model-link-to" size={14} decorative inherit />
          </button>
        </div>
      </footer>
    </div>
  )
}
