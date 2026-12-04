import { Hover, HoverButton } from '../../olumiView/look/Hover'
import { TOOLBAR_FOCUS } from '../../olumiView/look/toolbar'
import { ArrowUp, HelpCircle, History, Info, Lightbulb, MessageCircleQuestion, RefreshCw, Scale, X, type LucideIcon } from 'lucide-react'
import { openAskOlumi } from '../../components/results/coaching/askOlumiStore'
import { WaitsOnList, type useCurrentGoalWaitsOn } from '../../components/results/analysisNew/ViewOnlyRunChances'
import { OkIcon, type IconId } from '../../olumiView/look/icons'
import { chipIconChrome, chipTextChrome } from '../../styles/controls'
import { typography, lookType } from '../../styles/typography'
import { LOOK_CHIP_CLASS } from '../../v5/blocks/chipClass'
import { askAi } from '../conversation/askAi'
import { revealOlumiSurface } from '../conversation/revealOlumi'
import type { goalTargetLine } from '../domain/goalTargetLine'
import { COACHING_ICON_GLYPH } from '../nodes/shared/NodeCoachingIcon'
import { openNodeInspector } from '../nodes/shared/openNodeInspector'
import { useCanvasStore } from '../store'
import { useAnsweredQuestionsStore } from '../stores/answeredQuestionsStore'
import { clearOlumiAttention, nodeLabel, type OlumiAttention } from '../utils/olumiAttention'

const OlumiMark = COACHING_ICON_GLYPH.Icon

/** The closed grammar. Every intervention is one of these four moves. */
const MOVE_LABEL: Record<string, string> = {
  expand: 'Consider',
  challenge: 'Challenge',
  calibrate: 'Check',
  reframe: 'Reframe',
}

/**
 * The note's header is the Olumi mark and the move's icon, never a word (vision spec §2c, 23 Oct): the move's word is the
 * icon's name and tooltip. `HelpCircle` is DS v5 §9.7's Challenge icon (the rail's Challenge wears it too).
 */
const MOVE_ICON: Record<string, LucideIcon> = {
  expand: Lightbulb,
  challenge: HelpCircle,
  calibrate: Scale,
  reframe: RefreshCw,
}
/** A note with no move that asks the person something: the Question chip (its answer box is right below). */
const QUESTION_LABEL = 'Question'

/**
 * The label a caveat-only card wears. Deliberately NOT one of the four moves:
 * this is the UI disclosing something about its own mark, not Olumi making a
 * reasoning intervention, and the two must not share a word.
 */
const CAVEAT_LABEL = 'About this highlight'

/** Short words the card keeps; the rest is said by the Olumi mark and icons, with the words on hover (Paul, 22 Oct). */
export const ATTENTION_CARD_COPY = {
  olumi: 'Olumi',
  note: 'Olumi’s note',
  dismissNote: 'Dismiss note',
  stale: 'The model has changed since Olumi said this.',
  answer: 'Your answer',
  send: 'Send your answer to Olumi',
  /** The disclosure's word, as the chat's ("Why", ViewChat.tsx). */
  why: 'Why',
} as const

/** A note that asks the person something is answered where it is asked. */
export const isQuestion = (text: string | undefined): boolean => typeof text === 'string' && text.trim().endsWith('?')

export const OLUMI_ATTENTION_CARD_TESTID = 'olumi-attention-card'

const SHEET_MOVE_ICON = {
  expand: 'idea-keep',
  challenge: 'method-challenge',
  calibrate: 'lens-tradeoffs',
  reframe: 'method-opposite',
} as const satisfies Record<string, IconId>

type AttentionBodyProps = {
  attention: OlumiAttention
  anchorId: string
  nodes: ReturnType<typeof useCanvasStore.getState>['nodes']
  savedModel: ReturnType<typeof useCanvasStore.getState>['lastServerGraphHash']
  lane: boolean
  link?: boolean
  sheet?: boolean
  live: boolean
  viewer: boolean
  waitsOn?: ReturnType<typeof useCurrentGoalWaitsOn>
  goalTarget?: ReturnType<typeof goalTargetLine>
  answer: string
  setAnswer: (answer: string) => void
  whyOpen: boolean
  setWhyOpen: (open: boolean) => void
  dismiss: () => void
  onPress?: (id: string) => void
  onDetails?: () => void
}

/** The canvas's live and measuring copies share state, as does the note's Sheet presentation. */
export function AttentionNoteBody({
  attention, anchorId, nodes, savedModel, lane, link, sheet, live, viewer, waitsOn, goalTarget,
  answer, setAnswer, whyOpen, setWhyOpen, dismiss, onPress, onDetails,
}: AttentionBodyProps) {
  const { note, caveat } = attention
  // Stale only when the SAVED model has moved since (a new server hash: a value set, an accepted change, a structural
  // edit) or an item the note is about was renamed (the hash leaves labels out), never when the canvas merely laid
  // itself out again.
  const renamed = attention.nodeIds.some((id) => {
    const then = attention.labels?.[id]
    return then !== undefined && then !== nodeLabel(nodes.find((n) => n.id === id))
  })
  const isStale = renamed || (
    attention.modelVersion !== null &&
    savedModel !== null &&
    savedModel !== attention.modelVersion)
  const HeaderTip = lane ? Hover : 'span'
  const SendButton = lane ? HoverButton : 'button'
  const canSend = answer.trim() !== ''
  const metaType = lane ? lookType.meta : /* @look-type-older */ typography.panelMeta
  // The header's chip: the producer's move, a caveat's disclosure, or a move-less question; else the mark alone.
  const chip: { Icon: LucideIcon; label: string; registry: IconId } | null = !note
    ? { Icon: Info, label: CAVEAT_LABEL, registry: 'info-more' }
    : note.move
      ? { Icon: MOVE_ICON[note.move] ?? Info, label: MOVE_LABEL[note.move] ?? note.move, registry: SHEET_MOVE_ICON[note.move] ?? 'info-more' }
      : !viewer && !link && isQuestion(note.body ?? note.title)
        ? { Icon: MessageCircleQuestion, label: QUESTION_LABEL, registry: 'ask-about-this' }
        : null

  // The note's words, `live` for the note a person meets; the copy only measured (in the panel case) carries no test id and nothing a
  // person or a screen reader can reach (DL 4 Nov, R2: two "Why" on a dense board).
  const status = isStale ? (
    <HeaderTip
      data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-stale` : undefined}
      words={lane && live ? ATTENTION_CARD_COPY.stale : undefined}
      title={lane ? undefined : ATTENTION_CARD_COPY.stale}
      className={lane ? 'inline-flex h-5 w-5 flex-none items-center justify-center text-text-light' : 'mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-panel-hover text-warning'}
    >
      {lane ? <OkIcon id="held-past-version" size={14} decorative inherit /> : <History className="h-3.5 w-3.5" aria-hidden="true" />}
      <span className="sr-only">{ATTENTION_CARD_COPY.stale}</span>
    </HeaderTip>
  ) : chip ? (
    <HeaderTip
      data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-move` : undefined}
      words={lane && live ? chip.label : undefined}
      title={lane ? undefined : chip.label}
      role="img"
      aria-label={chip.label}
      className={lane ? 'inline-flex h-5 w-5 flex-none items-center justify-center text-text-light' : 'mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-info/10 text-info'}
    >
      {lane ? <OkIcon id={chip.registry} size={14} decorative inherit /> : <chip.Icon className="h-3.5 w-3.5" aria-hidden="true" />}
    </HeaderTip>
  ) : null

  return (
    <>
      {sheet ? status : (
        <div className="flex items-start gap-2">
          <HeaderTip words={lane && live ? ATTENTION_CARD_COPY.olumi : undefined} title={lane ? undefined : ATTENTION_CARD_COPY.olumi}
            className={lane ? 'flex h-5 flex-none items-center' : 'mt-0.5 flex-none'}>
            <OlumiMark size={lane ? 14 : 16} aria-hidden="true" />
            <span className="sr-only">{ATTENTION_CARD_COPY.olumi}</span>
          </HeaderTip>
          {status}
          <span className="min-w-0 flex-1">
            {note?.title ? (
              <span className={`${lane ? lookType.heading : /* @look-type-older */ typography.panelHeader} ${isStale ? 'text-text-light' : 'text-text-header'} block ${lane ? '' : 'mt-0.5'}`}>
                {note.title}
              </span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss"
            className={`${lane ? `${chipIconChrome} ${lookType.controlCompact}` : 'rounded p-0.5'} shrink-0 text-text-light hover:bg-panel-hover ${lane ? TOOLBAR_FOCUS : 'focus:outline-none focus-visible:ring-2 focus-visible:ring-info'}`}
          >
            {lane ? <OkIcon id="cancel-close" size={14} decorative inherit /> : <X className="w-3.5 h-3.5" aria-hidden="true" />}
          </button>
        </div>
      )}

      {waitsOn ? (
        <div data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-waits` : undefined} className={lane ? 'space-y-2' : 'mt-1.5 space-y-0.5'}>
          {goalTarget ? <p className={`${lane ? lookType.body : /* @look-type-older */ typography.panelBody} text-text-body mb-0`}>{goalTarget}</p> : null}
          <p className={`${lane ? lookType.body : /* @look-type-older */ typography.panelBody} text-text-body mb-0`}>{'Waits on: '}<WaitsOnList items={waitsOn} testIdPrefix={live ? `${OLUMI_ATTENTION_CARD_TESTID}-waits-on` : ''} /></p>
        </div>
      ) : null}

      {note?.body ? (
        <p className={`${lane ? lookType.body : /* @look-type-older */ typography.panelBody} ${isStale ? 'text-text-light' : 'text-text-body'} mt-1.5 mb-0`}>{note.body}</p>
      ) : null}

      {note && !viewer && !link && isQuestion(note.body ?? note.title) ? (
        <form
          data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-answer` : undefined}
          className={`mt-2 flex items-center rounded-full border border-panel-border bg-panel px-3 py-1 focus-within:ring-2 ${lane ? 'gap-2 focus-within:ring-text-header' : 'gap-1.5 focus-within:ring-primary'}`}
          onSubmit={(e) => {
            e.preventDefault()
            if (lane && !canSend) return
            // The person's own words, about this item: CEE reads them as theirs and answers in the conversation.
            if (askAi({ userWords: answer, nodeIds: [anchorId] }) !== 'sent') return
            // The item keeps a tick with this question and answer (`AnsweredMark`).
            const scenarioId = useCanvasStore.getState().currentScenarioId
            const question = note.body ?? note.title ?? ''
            if (scenarioId) useAnsweredQuestionsStore.getState().record(scenarioId, anchorId, { question, answer: answer.trim(), at: new Date().toISOString() })
            setAnswer('')
            clearOlumiAttention()
            revealOlumiSurface()
          }}
        >
          <input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation() }}
            placeholder={ATTENTION_CARD_COPY.answer}
            aria-label={ATTENTION_CARD_COPY.answer}
            className={`${lane ? lookType.body : /* @look-type-older */ typography.panelBody} min-w-0 flex-1 bg-transparent text-text-body placeholder:text-text-light focus:outline-none`}
          />
          <SendButton
            type="submit"
            disabled={!canSend}
            aria-label={ATTENTION_CARD_COPY.send}
            words={lane && live ? ATTENTION_CARD_COPY.send : undefined}
            title={lane ? undefined : ATTENTION_CARD_COPY.send}
            className={`inline-flex flex-none items-center justify-center ${lane ? `${chipIconChrome} ${lookType.controlCompact}` : 'h-6 w-6 rounded-full'} bg-primary text-text-on-color hover:bg-primary-hover ${lane ? `aria-disabled:bg-panel-hover aria-disabled:text-text-light ${TOOLBAR_FOCUS}` : 'disabled:bg-panel-hover disabled:text-text-light'}`}
          >
            {lane ? <OkIcon id="send" size={14} decorative inherit /> : <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />}
          </SendButton>
        </form>
      ) : null}

      {caveat ? (
        <>
          <p
            className={`${lane ? lookType.body : /* @look-type-older */ typography.panelBody} text-warning mt-1.5 mb-0`}
            data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-caveat` : undefined}
          >
            {caveat.text}
          </p>
          {caveat.sourceLine ? (
            <p
              className={`${metaType} text-text-light mt-1 mb-0`}
              data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-caveat-reason` : undefined}
            >
              {caveat.sourceLine}
            </p>
          ) : null}
        </>
      ) : null}

      {note && note.actions && note.actions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {note.actions.map((a) => (
            <button
              key={a.id}
              type="button"
              data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-action` : undefined}
              data-action-id={a.id}
              onClick={() => {
                // A held note's own press and dismissal (the canvas's suggested move: its press, its "Not now").
                if (a.kind === 'press') { onPress?.(a.id); return }
                if (a.kind === 'dismiss') { dismiss(); return }
                // "Open details": the inspector, where the item is edited. The note steps aside for it.
                if (a.kind === 'details') {
                  clearOlumiAttention()
                  if (onDetails) onDetails()
                  else openNodeInspector(anchorId)
                  return
                }
                /*
                 * ⭐ THE CARD IS A DOOR, NOT A NOTICE (30 Aug 2026, per the
                 * alignment principle: Olumi should point into the model,
                 * explain why something deserves thought, and then let the user
                 * EXPLORE it conversationally — one reasoning partner rather
                 * than a graph plus a chatbot).
                 *
                 * The ask carries the element it is about, so the conversation
                 * opens already knowing what is being discussed instead of
                 * asking the user to re-describe it. The draft is a QUESTION,
                 * because the product test is whether this improves the user's
                 * reasoning — a prefilled answer would fail it.
                 */
                openAskOlumi({
                  context: note.body,
                  draft: a.prompt ?? '',
                  label: a.label,
                  targetId: anchorId,
                  source: 'canvas_attention',
                })
              }}
              className={sheet ? LOOK_CHIP_CLASS : `${lane ? `${chipTextChrome} ${lookType.controlCompact}` : /* @look-type-older */ `${typography.panelBody} rounded-md px-2 py-1`} bg-info/10 text-info hover:bg-info/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-info`}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}

      {note && note.sourceLine ? (
        <p className={`${metaType} text-text-light mt-1.5 mb-0`}>{note.sourceLine}</p>
      ) : null}
      {note && note.why && note.why.length > 0 ? (
        // The producer's reasons, one press away, verbatim (W1 "Why ▸" on a finding): the chat's own disclosure, on the note.
        <details className={`${metaType} mt-1.5 text-text-body`} data-testid={live ? `${OLUMI_ATTENTION_CARD_TESTID}-why` : undefined}
          open={whyOpen}
          onToggle={(e) => { const o = e.currentTarget.open; if (live && o !== whyOpen) setWhyOpen(o) }}>
          <summary className="cursor-pointer text-text-light">{ATTENTION_CARD_COPY.why}</summary>
          <ul className="mt-1 list-disc space-y-1 pl-4">{note.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </details>
      ) : null}
      {sheet ? (
        <div>
          <button type="button" onClick={dismiss} className={LOOK_CHIP_CLASS}>{ATTENTION_CARD_COPY.dismissNote}</button>
        </div>
      ) : null}
    </>
  )
}
