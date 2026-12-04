import { useMemo } from 'react'
import { controls } from '../../../styles/controls'
import { lookType } from '../../../styles/typography'
import { LOOK_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import type { View, ViewCard, ViewModel } from '../../client'
import { FindingLine } from '../../FindingLine'
import { useFindingSurface } from '../../findingSurface'
import { Hover } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { KIND_SHAPE } from '../../look/kindShape'
import { modelEditNow, useModelEdit } from '../../model/editing'
import { aimEditOf } from '../../model/targets'
import { questionsOf } from '../../reasoning/answer'
import { useViewStore } from '../../store'
import { OlumiMark, PersonMark, whoseOf } from '../cards/marks'
import { askQuestion } from '../chat/proposalAsk'
import { useLaneInspector } from '../edit/inspectorStore'
import { FramingPass } from './FramingPass'
import { FrameRoutes } from './FrameRoutes'
import { FRAME_COLUMN_WIDTH } from './frameLayout'

export const FRAME_WORDS = {
  question: 'Question',
  decision: 'Your decision',
  success: 'What success means',
  routes: 'Options',
  edit: 'Edit',
  editDecision: 'Edit the decision',
  addAim: 'Add an aim',
  addRoute: 'Add an option',
  noTarget: 'No target set',
  details: 'Details',
  explore: 'Explore the model',
} as const

const FRAME_LIMIT_MARKER = 'bg-text-light [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]'

function AimRow({ card, model, scenarioId, revision, canEdit, dueQuestionId, onClose }: {
  card: ViewCard; model: ViewModel; scenarioId: string; revision: number | undefined; canEdit: boolean; dueQuestionId?: string; onClose: () => void
}): JSX.Element {
  // Core supplies the bound and figure, and the View attaches bar_of to link a figure to its aim.
  const { bar, editTarget } = aimEditOf(model, card)
  const figureCard = bar?.figure != null ? bar : editTarget
  const bound = card.bound ?? figureCard?.figure
  const boundAt = card.bound != null ? `${card.id}.bound` : `${figureCard?.id}.figure`
  const boundOlumi = card.bound != null ? card.bound.olumi : figureCard?.olumi
  const boundAuthor = boundOlumi?.title ?? (card.bound == null ? figureCard?.author?.text : undefined)
  const boundWhose = boundOlumi != null ? 'olumi' : card.bound == null && figureCard != null ? whoseOf(figureCard) : null
  const boundAuthorAt = boundOlumi != null
    ? `${card.bound != null ? boundAt : figureCard?.id}.olumi.title`
    : `${figureCard?.id}.author.text`
  const actionable = canEdit && bound != null
  const author = card.author?.text ?? card.olumi?.title
  const whose = whoseOf(card)
  const authorship = [
    ...(author ? [{ text: author, at: card.author == null ? `${card.id}.olumi.title` : `${card.id}.author.text` }] : []),
    ...(boundAuthor && (boundAuthor !== author || boundWhose !== whose) ? [{ text: boundAuthor, at: boundAuthorAt }] : []),
  ]
  const provenance = authorship.map(({ text }) => text).join(' · ')
  // Nested Tips can replace the row's explanation, so actionable rows expose one Tip.
  const aimTip = actionable ? [
    ...(bound?.title ? [{ text: bound.title, at: `${boundAt}.title` }] : []),
    ...authorship,
  ] : undefined
  const label = editTarget === null ? FRAME_WORDS.details : FRAME_WORDS.edit
  const openAim = () => {
    // A View refresh can invalidate the action before React redraws the row.
    const { base } = modelEditNow()
    const liveView = useViewStore.getState().view
    const liveModel = liveView?.model
    if (base === null || base !== model.edit_base || liveView?.id !== scenarioId || liveView.version?.id !== revision || liveModel == null) return
    const liveCard = liveModel.cards.find((candidate) => candidate.id === card.id && candidate.family === card.family)
    if (liveCard === undefined) return
    const { bar: liveBar, editTarget: liveTarget } = aimEditOf(liveModel, liveCard)
    if (liveTarget?.id !== editTarget?.id || JSON.stringify(liveTarget?.figure?.edit) !== JSON.stringify(editTarget?.figure?.edit)) return
    if (liveTarget === null && liveCard.bound == null && liveBar?.figure == null) return
    const inspector = useLaneInspector.getState()
    const opened = editTarget === null
      ? inspector.show({ kind: 'details', target: { kind: 'card', id: card.id } })
      : inspector.openFigure({ kind: 'card', id: editTarget.id })
    if (opened) onClose()
  }

  return (
    <li className="flex flex-wrap items-center gap-x-2" data-testid={`frame-card-${card.id}`} data-olumi-card={card.olumi != null ? '' : undefined}>
      <Hover as={actionable ? 'button' : 'div'} type={actionable ? 'button' : undefined} onClick={actionable ? openAim : undefined}
        words={aimTip} wordsAt={aimTip?.[0]?.at}
        data-testid={actionable ? `frame-edit-${card.id}` : undefined}
        data-view={actionable && editTarget !== null ? `${editTarget.id}.figure.edit` : undefined}
        aria-label={actionable ? `${label}: ${card.heading} · ${bound.text}` : undefined}
        aria-description={actionable && provenance !== '' ? provenance : undefined}
        className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-left ${actionable ? 'rounded-lg hover:bg-panel-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-text-header' : ''}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 ${card.family === 'limit' ? FRAME_LIMIT_MARKER : KIND_SHAPE.aim}`} data-view={`${card.id}.family`} />
        <span className={`${lookType.heading} min-w-0 grow shrink basis-48 break-words text-text-header`} data-frame="heading" data-view={`${card.id}.heading`}>{card.heading}</span>
        {bound == null ? (
          <span className={`${lookType.meta} text-text-light`}>{FRAME_WORDS.noTarget}</span>
        ) : (
          <span className={`${lookType.meta} inline-flex min-w-0 flex-[0_1_auto] items-center gap-1 text-text-light`} data-frame="bound">
            <Hover className={`min-w-0 break-words ${actionable ? 'underline underline-offset-2' : ''}`}
              words={actionable ? undefined : bound.title} wordsAt={`${boundAt}.title`} data-view={`${boundAt}.text`}>{bound.text}</Hover>
            {boundWhose !== null && (
              <span data-view={boundAuthorAt}>
                {boundWhose !== 'person' && <OlumiMark words={actionable ? undefined : boundAuthor} />}
                {boundWhose !== 'olumi' && <PersonMark words={actionable ? undefined : boundAuthor} />}
              </span>
            )}
          </span>
        )}
        {whose !== null && (
          <span data-view={card.author == null ? `${card.id}.olumi.title` : `${card.id}.author`}>
            {whose !== 'person' && <OlumiMark words={actionable ? undefined : author} />}
            {whose !== 'olumi' && <PersonMark words={actionable ? undefined : author} />}
          </span>
        )}
      </Hover>
      {dueQuestionId === undefined ? null : (
        <button type="button" className={`${LOOK_CHIP_CLASS} mr-3`} data-testid={`frame-due-${card.id}`}
          onClick={() => askQuestion(`q:${dueQuestionId}`)}>
          Not confirmed: confirm or correct
        </button>
      )}
    </li>
  )
}

export function FramePage({ view, onClose }: { view: View; onClose: () => void }): JSX.Element | null {
  const { base } = useModelEdit()
  const findingSurface = useFindingSurface()
  const model = view.model
  const { aims, routes, dueQuestions } = useMemo(() => {
    const aims: ViewCard[] = [], routes: ViewCard[] = []
    const dueQuestions = new Map<string, string>()
    if (model != null) {
      for (const card of model.cards) {
        if (card.family === 'goal' || card.family === 'limit') aims.push(card)
        else if (card.family === 'option') routes.push(card)
      }
      for (const q of questionsOf(model)) {
        if (q.about !== null && q.role === 'due' && q.choices?.some((choice) => choice.id === 'c1') && !dueQuestions.has(q.about)) {
          dueQuestions.set(q.about, q.id)
        }
      }
    }
    return { aims, routes, dueQuestions }
  }, [model])
  if (model == null) return null

  // Core drawing.ts normally supplies its title fallback in model.question.text.
  const question = model.question?.text?.trim() ? model.question.text : null
  const canEdit = base !== null && base === model.edit_base

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="frame-page">
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--space-4)] lg:px-[var(--space-6)]">
        <div className={`${FRAME_COLUMN_WIDTH} mx-auto flex min-h-[min(100%,calc(10_*_var(--space-16)))] w-full flex-col gap-5 pb-8 pt-[calc(var(--space-16)_+_var(--space-2))]`}>
          <section className="grid min-w-0 gap-1" aria-label={FRAME_WORDS.decision}>
            <span className={`${lookType.meta} text-text-light`}>{FRAME_WORDS.decision}</span>
            <div className="flex min-w-0 items-start gap-2">
              <h2 className={`${lookType.heading} m-0 min-w-0 flex-1 break-words text-text-header`} tabIndex={-1} data-testid="frame-question" data-view={question === null ? 'title' : 'model.question.text'}>
                {question ?? view.title}
              </h2>
              {/* The negative margin keeps a one-line title compact while preserving the pencil's hit area. */}
              <button type="button" className={`${LOOK_CHIP_CLASS} -mb-1.5 shrink-0`} disabled
                data-testid="frame-edit-question" aria-label={FRAME_WORDS.editDecision}>
                <OkIcon id="edit" size={14} decorative inherit />
              </button>
            </div>
            {findingSurface === 'frame' && <FindingLine model={model} at="frame" />}
          </section>
          <section className="grid min-w-0 gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className={`${lookType.heading} m-0 text-text-header`}>
                {FRAME_WORDS.success}{' '}<span className={`${lookType.meta} text-text-light`}>{aims.length}</span>
              </h3>
              <button type="button" className={`${LOOK_CHIP_CLASS} shrink-0`} disabled>
                <OkIcon id="add" size={14} decorative inherit />{FRAME_WORDS.addAim}
              </button>
            </div>
            {aims.length > 0 && (
              <ul className="m-0 list-none divide-y divide-panel-border rounded-lg border border-panel-border bg-panel p-0" data-testid="frame-aims" data-view="model.cards">
                {aims.map((card) => <AimRow key={card.id} card={card} model={model} scenarioId={view.id} revision={view.version?.id} canEdit={canEdit} dueQuestionId={dueQuestions.get(card.id)} onClose={onClose} />)}
              </ul>
            )}
          </section>
          <FrameRoutes model={model} routes={routes} heading={FRAME_WORDS.routes} addLabel={FRAME_WORDS.addRoute} onClose={onClose} />
          {routes.length > 0 && <FramingPass key={view.id} view={view} />}
        </div>
      </div>
      <footer className="shrink-0 border-t border-panel-border bg-canvas px-[var(--space-4)] lg:px-[var(--space-6)]">
        <div className={`${FRAME_COLUMN_WIDTH} mx-auto flex w-full flex-wrap items-center justify-between gap-2 py-3`}>
          <span className={`${lookType.meta} text-text-light`} data-testid="frame-card-count" data-view="model.cards">
            {model.cards.length} {model.cards.length === 1 ? 'card' : 'cards'} · your edits carry into the model
          </span>
          <button type="button" className={`${lookType.action} ${controls.actColours} ml-auto inline-flex shrink-0 items-center gap-2 rounded-md px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}
            data-testid="frame-full-graph" onClick={onClose}>
            {FRAME_WORDS.explore}<OkIcon id="model-link-to" size={14} decorative inherit />
          </button>
        </div>
      </footer>
    </div>
  )
}
