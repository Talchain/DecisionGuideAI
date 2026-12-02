import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { isForThisPage, useMe } from '../../../olumiCore/me'
import { TeamApiError } from '../../../olumiCore/team/api'
import { runWrite, useWriteSending } from '../../../olumiCore/team/writes'
import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'
import { VIEW_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import { writes, type View, type ViewCard, type ViewModel } from '../../client'
import { SAVED_NOT_SHOWN } from '../../FigureEdit'
import { FindingLine } from '../../FindingLine'
import { useFindingSurface } from '../../findingSurface'
import { barCardOf } from '../../layout'
import { Hover } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { readAfterSave, useModelEdit } from '../../model/editing'
import { targetCardOf } from '../../model/targets'
import { noteEditSaved } from '../../notice'
import { shownModel, useViewStore } from '../../store'
import { OlumiMark, PersonMark } from '../cards/marks'
import { useLaneInspector } from '../edit/inspectorStore'
import { FramingPass } from './FramingPass'
import { FrameRoutes } from './FrameRoutes'

export const FRAME_WORDS = {
  question: 'Question',
  decision: 'Your decision',
  success: 'What success means',
  routes: 'Routes',
  edit: 'Edit',
  details: 'Details',
  explore: 'Explore the model',
} as const

function QuestionEdit({ sid }: { sid: string }) {
  const inputId = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const me = useMe((s) => s.me)
  const edit = useViewStore((s) => s.sid === sid && s.at === null && s.view !== null && isForThisPage(s.view, me)
    ? shownModel(s)?.question?.edit ?? null
    : null)
  const stale = useViewStore((s) => s.stale)
  const [draft, setDraft] = useState<{ base: number; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = `${sid}:question`
  const sending = useWriteSending(key)

  useLayoutEffect(() => {
    if (!restoreFocus.current || draft !== null || opener.current === null) return
    restoreFocus.current = false
    opener.current.focus({ preventScroll: true })
  }, [draft, edit])

  useEffect(() => {
    if (!stale) setError((current) => current === SAVED_NOT_SHOWN ? null : current)
  }, [stale])

  const close = () => {
    restoreFocus.current = true
    setDraft(null)
    setError(null)
  }
  const save = async () => {
    if (edit === null || draft === null || draft.text.trim() === '' || sending) return
    setError(null)
    try {
      const saved = await runWrite(key, { op: true }, draft, (op) => writes.question(sid, { ...draft, op: op! }))
      close()
      if (useViewStore.getState().sid !== sid) return
      noteEditSaved(saved)
      if (await readAfterSave(sid) === 'failed' && useViewStore.getState().stale) setError(SAVED_NOT_SHOWN)
    } catch (e) {
      setError(e instanceof TeamApiError ? e.message : 'That did not go through. Nothing was saved.')
    }
  }

  if (edit === null && error === null) return null
  return (
    <div className="grid justify-items-start gap-2">
      {edit !== null && draft === null && <button ref={opener} type="button" className={VIEW_CHIP_CLASS} data-testid="frame-edit-question"
        onClick={() => { setError(null); setDraft({ base: edit.base, text: '' }) }}>Edit question</button>}
      {edit !== null && draft !== null && (
        <form className="grid w-full min-w-0 gap-2" onSubmit={(e) => { e.preventDefault(); void save() }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (!sending) close()
          }}>
          <label htmlFor={inputId} className={typography.viewPanelHeading}>{FRAME_WORDS.question}</label>
          <input id={inputId} value={draft.text} autoFocus autoComplete="off" readOnly={sending}
            onChange={(e) => { setDraft({ ...draft, text: e.target.value }); setError(null) }}
            className={`${typography.viewPanelBody} w-full rounded-sm border border-field bg-panel px-2 py-1 text-text-body focus:outline-none focus-visible:ring-2 focus-visible:ring-text-header`} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={sending || draft.text.trim() === ''} className={VIEW_CHIP_CLASS}>Save question</button>
            <button type="button" disabled={sending} className={VIEW_CHIP_CLASS} onClick={close}>Cancel</button>
          </div>
        </form>
      )}
      {error === null ? null : <p role="alert" className={`${typography.viewPanelMeta} m-0 text-danger`}>{error}</p>}
    </div>
  )
}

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
  const openAim = () => {
    const inspector = useLaneInspector.getState()
    const opened = editTarget === null
      ? inspector.show({ kind: 'details', target: { kind: 'card', id: card.id } })
      : inspector.openFigure({ kind: 'card', id: editTarget.id })
    if (opened) onClose()
  }

  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2" data-testid={`frame-card-${card.id}`} data-olumi-card={card.olumi != null ? '' : undefined}>
      <span className="flex min-w-0 flex-1 flex-nowrap items-start gap-2">
        <span className="inline-flex shrink-0" data-view={`${card.id}.family`}>
          <OkIcon id={card.family === 'limit' ? 'limit-tag' : 'goal'} size={14} decorative />
        </span>
        <span className={`${typography.viewPanelHeadline} min-w-0 flex-1 break-words text-text-header`} data-frame="heading" data-view={`${card.id}.heading`}>{card.heading}</span>
      </span>
      {bound == null ? null : (
        <span className={`${typography.viewPanelBody} inline-flex min-w-0 items-center gap-1 text-text-light`} data-frame="bound">
          <Hover className="min-w-0 break-words" words={bound.title} wordsAt={`${boundAt}.title`} data-view={`${boundAt}.text`}>{bound.text}</Hover>
          {boundAuthor == null ? null : <span data-view={`${card.bound != null ? boundAt : bar?.id}.olumi.title`}><OlumiMark words={boundAuthor.title} /></span>}
        </span>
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
            <h2 className={`${typography.h5} m-0 break-words text-text-header`} tabIndex={-1} data-testid="frame-question" data-view={question === null ? 'title' : 'model.question.text'}>
              {question ?? view.title}
            </h2>
            {findingSurface === 'frame' && <FindingLine model={model} at="frame" />}
            <QuestionEdit key={view.id} sid={view.id} />
          </section>
          {aims.length === 0 ? null : (
            <section className="grid min-w-0 gap-2">
              <h3 className={`${typography.viewPanelHeading} m-0 text-text-header`}>{FRAME_WORDS.success}</h3>
              <ul className="m-0 list-none divide-y divide-panel-border rounded-lg border border-panel-border bg-panel p-0" data-testid="frame-aims" data-view="model.cards">
                {aims.map((card) => <AimRow key={card.id} card={card} model={model} canEdit={canEdit} onClose={onClose} />)}
              </ul>
            </section>
          )}
          <FrameRoutes model={model} routes={routes} heading={FRAME_WORDS.routes} />
        </div>
      </div>
      <footer className="shrink-0 border-t border-panel-border bg-canvas">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-6">
          <span className={`${typography.viewPanelMeta} whitespace-nowrap text-text-light`} data-testid="frame-card-count" data-view="model.cards">
            {model.cards.length} {model.cards.length === 1 ? 'card' : 'cards'}
          </span>
          {routes.length > 0 && <FramingPass key={view.id} view={view} />}
          <button type="button" className={`${typography.viewPanelHeadline} ${controls.actColours} ml-auto inline-flex shrink-0 items-center gap-2 rounded-md px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}
            data-testid="frame-full-graph" onClick={onClose}>
            {FRAME_WORDS.explore}<OkIcon id="model-link-to" size={14} decorative inherit />
          </button>
        </div>
      </footer>
    </div>
  )
}
