/**
 * Core owns the draft job and its status copy. Try again starts a new operation from the saved brief.
 *
 * BEFORE ANY MODEL, THE BOARD OFFERS TO BUILD ONE, IN CORE'S WORDS (UI lead finding and DL GO, 17 Nov 23:42:40Z; Codex's journey named it
 * too): a scenario started in words left the canvas completely empty while the panel held the whole answer, and core's offer to build a
 * model sat only inside the "more" menu. Where core sends that offer (`build_model`, ViewChat.buildOfferOf) and nothing is drafting, the
 * empty board draws it: core's label as its one press (the same write as the menu's row, ViewChat.buildModel) and core's own line for it
 * under the press. No sentence here is the page's. The press starts a draft, and the drafting state above takes the board.
 */
import { PanelSection } from './ds/panel'
import { chipTextChrome } from '../styles/controls'
import { HIT_44_TALL } from '../styles/hitArea'
import { HoverButton } from './look/Hover'
import { useLayoutEffect, useState, type CSSProperties } from 'react'
import { lookType } from '../styles/typography'
import { measureDockInset } from '../canvas/components/FloatingOlumiPanel'
import { ThinkingIndicator } from '../canvas/conversation/zones/ThinkingIndicator'
import { Button } from '../components/ui/Button'
import { useBesideZoom } from './BelowCue'
import { buildModel, buildOfferOf, stopDraft, tryAgain, useViewChat } from './ViewChat'
import { useViewStore } from './store'
import { retryFirstDraw, useFirstDraw } from './canvas'
import type { View } from './client'
import { EARLY_FAILED, earlyOf } from './early'
import { EarlyAnswer } from './EarlyAnswer'
import { ReviewCheck } from './ReviewCheckField'
import { placeOf, reviewCheckKey } from './reviewCheck'
import { boardDraftOf, type BoardDraft } from './boardDraft'
import { boardKindsOf } from './boardKindsOf'
import { OkIcon } from './look/icons'
import { FRAME_COLUMN_WIDTH } from './v12/frame/frameLayout'

/** Core's offer to build a model, where the board has nothing else to say: no model, no proposal and no draft, on the latest (never a past version). */
export const boardOfferOf = (view: View | null): { label: string; title: string } | null =>
  view === null || view.version !== null || view.proposal !== null || view.draft != null || (view.model?.cards.length ?? 0) > 0 ? null : buildOfferOf(view)

/** The board's width beside the dock: the dock's measured inset, kept current on resize. */
function useDockInset(): number {
  const [right, setRight] = useState(0)
  useLayoutEffect(() => { const measure = () => setRight(measureDockInset()); measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure) }, [])
  return right
}

/** `secondary`: kept ideas lead the central workspace (no model yet), so the board's card shrinks to a small control at the foot, never over the idea cards. */
export function DraftingBoard({ secondary = false }: { secondary?: boolean } = {}): JSX.Element | null {
  const draft = useViewStore((s) => (s.at === null ? boardDraftOf(s.view) : null))
  // Two plain strings, so the selector hands back the same value while core's offer is unchanged.
  const label = useViewStore((s) => (s.at === null ? boardOfferOf(s.view)?.label ?? null : null))
  const title = useViewStore((s) => (s.at === null ? boardOfferOf(s.view)?.title ?? null : null))
  return draft !== null ? <Drafting draft={draft} secondary={secondary} /> : label === null ? null : <BuildOffer offer={{ label, title: title ?? '' }} secondary={secondary} />
}

/** The canvas's own words while a model's first layout runs, or if it threw (chrome, never words about the model). */
export const LAYING_WORDS = { laying: 'Drawing the model…', failed: 'The model could not be drawn.', again: 'Try again' } as const

/** A model whose cards are not on the canvas yet: the board says it is drawing them (021: never a blank canvas under the lens bar). */
export function LayingBoard(): JSX.Element | null {
  const state = useFirstDraw((s) => s.state), right = useDockInset()
  if (state === 'idle') return null
  return (
    <div className={WRAP} style={{ '--board-dock-inset': `${right}px` } as CSSProperties} data-testid="view-laying-board" data-state={state}>
      <div role="status" aria-live="polite" className="pointer-events-auto grid justify-items-center gap-2 rounded-lg border border-panel-border bg-panel px-6 py-5 text-center shadow-sm">
        <p className={`${lookType.body} flex items-center justify-center gap-2 text-text-header`}>
          {state === 'laying' ? <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-info motion-safe:animate-pulse" /> : null}
          {state === 'laying' ? LAYING_WORDS.laying : LAYING_WORDS.failed}
        </p>
        {state === 'failed' ? <button type="button" data-testid="view-laying-again" onClick={retryFirstDraw}
          className={`${chipTextChrome} ${lookType.controlCompact} ${HIT_44_TALL} border border-panel-border text-text-header hover:bg-panel-hover`}>{LAYING_WORDS.again}</button> : null}
      </div>
    </div>
  )
}

const WRAP = 'pointer-events-none fixed inset-y-0 left-0 right-[var(--board-dock-inset)] z-[5] flex items-center justify-center px-6'
/** Secondary: beside the viewport controls and above the foot notices. */
const WRAP_SECONDARY = 'pointer-events-none fixed bottom-[88px] left-[var(--board-prompt-left)] right-[var(--board-dock-inset)] z-[5] flex items-end justify-start'
const DRAFT_ACTION_CLASS = `${chipTextChrome} ${lookType.action} ${HIT_44_TALL} justify-self-start border border-panel-border bg-transparent text-text-header hover:bg-panel-hover aria-disabled:hover:bg-transparent aria-disabled:text-text-light aria-disabled:cursor-not-allowed disabled:text-text-light disabled:cursor-not-allowed disabled:hover:bg-transparent`
const DRAFT_STAGES = ['reading', 'building', 'analysing'] as const

function BuildOffer({ offer, secondary }: { offer: { label: string; title: string }; secondary: boolean }): JSX.Element {
  const busy = useViewChat((s) => s.busy), right = useDockInset(), left = useBesideZoom()
  return (
    <div className={secondary ? WRAP_SECONDARY : WRAP} style={{ '--board-prompt-left': secondary ? `${left}px` : undefined, '--board-dock-inset': `${right}px` } as CSSProperties} data-testid="view-build-board" data-secondary={secondary ? '' : undefined}>
      <div className={secondary ? 'pointer-events-auto grid max-w-[320px] justify-items-start gap-1 rounded-lg border border-panel-border bg-panel px-3 py-2 text-left' : 'pointer-events-auto grid max-w-[420px] justify-items-center gap-2 rounded-lg border border-panel-border bg-panel px-6 py-5 text-center shadow-sm'}>
        <Button size="chip" typeless className={lookType.action} disabled={busy} data-view="build_model.label" data-testid="view-build-board-go" onClick={() => void buildModel()}>{offer.label}</Button>
        {offer.title === '' ? null : <p className={`${lookType.meta} text-text-light`} data-view="build_model.title" data-testid="view-build-board-title">{offer.title}</p>}
      </div>
    </div>
  )
}

function Drafting({ draft, secondary }: { draft: BoardDraft; secondary: boolean }): JSX.Element {
  const view = useViewStore((s) => s.view)
  const brief = view?.brief ?? null
  const check = placeOf(view) === 'board' ? view?.review_check : undefined
  const checkKey = check != null && view !== null ? reviewCheckKey(view) : null
  const review = check != null && checkKey !== null ? <ReviewCheck key={checkKey} draftKey={checkKey} check={check} /> : null
  const running = draft.status === 'drafting'
  const stage = running ? DRAFT_STAGES.findIndex((step) => step === draft.stage) : -1
  const busy = useViewChat((s) => s.busy)
  const right = useDockInset(), left = useBesideZoom()
  const early = earlyOf(draft)
  const primaryWidth = stage >= 0 ? FRAME_COLUMN_WIDTH : early === null
    ? 'max-w-[calc(theme(maxWidth.sm)_+_var(--space-8)_+_var(--space-1))]'
    : 'max-w-[calc(theme(maxWidth.xl)_-_var(--space-4))]'
  const words = <span data-view="draft.words" data-testid="view-drafting-words">{draft.words}</span>
  return (
    <div className={secondary ? WRAP_SECONDARY : WRAP} style={{ '--board-prompt-left': secondary ? `${left}px` : undefined, '--board-dock-inset': `${right}px` } as CSSProperties} data-testid="view-drafting-board" data-draft={draft.status} data-secondary={secondary ? '' : undefined}>
      <div className={`pointer-events-auto grid w-full min-w-0 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-panel-border bg-panel px-6 py-4 text-left shadow-sm [&_[data-draft-brief-toggle]:not(:focus-visible)]:[outline-style:none] ${secondary ? 'max-h-[40vh] max-w-[calc(theme(maxWidth.sm)_-_var(--space-6))]' : `max-h-[80vh] ${primaryWidth}`}`}>
        <div role="status" aria-live="polite" className="space-y-2">
          {stage < 0 ? (
            <p className={`${lookType.body} flex items-center justify-start gap-2 text-text-header`}>
              {running ? <span aria-hidden="true" data-testid="view-drafting-mark" className="inline-block h-2 w-2 rounded-full bg-info" /> : null}
              {words}
            </p>
          ) : (
            <ol className={`${lookType.body} m-0 flex list-none items-center justify-start gap-2 p-0 text-text-header`} data-testid="view-drafting-steps">
              {DRAFT_STAGES.map((step, index) => index === stage ? (
                <li key={step} aria-current="step" className="flex min-w-0 items-center gap-2" data-draft-step="current">
                  <span aria-hidden="true" className="shrink-0"><ThinkingIndicator kinds={boardKindsOf(view)} /></span>
                  {words}
                </li>
              ) : (
                <li key={step} aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-text-light" data-draft-step={index < stage ? 'done' : 'upcoming'}>
                  {index < stage ? <OkIcon id="approve" decorative inherit /> : <span className="size-2 rounded-full border border-current" />}
                </li>
              ))}
            </ol>
          )}
          {early === null ? null : <EarlyAnswer text={early} testid="view-drafting-early" />}
          {early === null || running ? null : <p className={`${lookType.body} text-text-body`} data-testid="view-drafting-early-failed">{EARLY_FAILED}</p>}
        </div>
        {secondary && check != null ? (
          <PanelSection key={checkKey} variant="quiet" fold="closed" fitToggle heading={check.copy.heading} toggle={{ 'data-view': 'review_check.copy.heading' }}>
            {review}
          </PanelSection>
        ) : review}
        {running
          ? (draft.stop == null ? null : (
              <HoverButton type="button" disabled={busy} words={draft.stop.title} aria-label={draft.stop.label} data-view="draft.stop.label" data-testid="view-drafting-stop" onClick={() => void stopDraft()}
                className={DRAFT_ACTION_CLASS}>
                {draft.stop.label}
              </HoverButton>
          ))
          : <button type="button" disabled={busy} data-testid="view-drafting-again" onClick={() => void tryAgain()}
              className={DRAFT_ACTION_CLASS}>Try again</button>}
        {typeof brief !== 'string' || brief.trim() === '' ? null : (
          <PanelSection variant="quiet" fold="closed" fitToggle heading="Your brief" data-testid="view-draft-brief"
            toggle={{ 'data-draft-brief-toggle': '' }}>
            <p className={`${lookType.body} max-h-[28vh] overflow-y-auto whitespace-pre-wrap text-left`}>{brief}</p>
          </PanelSection>
        )}
      </div>
    </div>
  )
}
