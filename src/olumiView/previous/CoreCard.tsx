/**
 * SPIKE (UI restore, 11 Nov 2026; Paul: "having the previous UI but plugged into the alpha data model"). A CORE CARD ON THE PREVIOUS
 * PRODUCT'S CARD FRAME. The frame is the previous product's own (`BaseNode`: its box, kind mark, title, level-of-detail line, corner marks,
 * selection and handles). The BODY is core's View card, core's words verbatim: the previous cards' own bodies (FactorNode, OptionNode,
 * GoalNode, DecisionNode) read the previous data model and say things about it ("Needs input · Value not set yet", "No changes specified")
 * that are not true of a core model, so they are not mounted on this lane.
 *
 * Rulings applied here (output/ui-restore-20261111/RULINGS.md): an empty slot is silent unless core sends its own words for the gap; an
 * option's headline is core's chance of meeting the goal, verbatim; an outcome shows each option's worked-out value once; an aim or limit
 * shows its bound; only Olumi's cards say who they are from, in Olumi's blue; dashes mean core doubts it or it is proposed.
 * Nothing here formats, rounds, orders or works out a value.
 */
import { CardValueRow } from '../v12/inspect/ValueRow'
import { chipTextChrome, controls } from '../../styles/controls'
import { earlierResultsOf } from '../v12/contract'
import { FindingLine } from '../FindingLine'
import { useFindingSurface } from '../findingSurface'
import { memo, useMemo, type CSSProperties } from 'react'
import { isForThisPage, useMe } from '../../olumiCore/me'
import { isOlumiCoreLane } from '../../olumiCore/lane'
import type { NodeProps } from '@xyflow/react'
import { BaseNode } from '../../canvas/nodes/BaseNode'
import { useCanvasStore } from '../../canvas/store'
import { useLaneInspector } from '../v12/edit/inspectorStore'
import { NODE_REGISTRY, type NodeType } from '../../canvas/domain/nodes'
import { typography, lookType } from '../../styles/typography'
import type { ViewCard, ViewModel } from '../client'
import { barCardOf, CARD_WIDTH, chatQuestionsOf, drawKindOf, QUESTION, readingOf } from '../layout'
import { useViewStore } from '../store'
import { useDriverOf, usePreMortemOf, useRestsOnItem, useTriedOn, useTryOn } from '../lens'
import { failedOf, failedReasonOf } from '../k5'
import { clearWhatIf } from '../whatif'
import { ChanceBand, RestsShareFill } from '../ResultBand'
import { WHAT_IF_COPY } from '../../canvas/artefacts/whatIfCopy'
import { ViewDriverBadge } from '../v10'
import { CardEvidenceMarks, CardViewChips, CardViewInitials, OptionMarkLine } from '../RevealMarks'
import { AimResults, AimRows, BadgeCount, DecideBy, hasSpread, RowBelow, SaidOnce, useWithheldRing, WithheldLead } from '../v12/detailed/marks'
import { Rail, Strips } from '../v12/detailed/charts'
import { saidOnceOf, saysNoChanceOnce, sharedRowStates } from '../v12/detailed/said'
import { StrategyChips } from '../strategy/StrategyChips'
import { FigureEdit, HeldEditOffer, canOfferFigureEdit, heldEditProposal, useOpenFigureEdits } from '../FigureEdit'
import { Badge } from '../Badge'
import { Hover } from '../look/Hover'
import { StatedFigure } from '../StatedFigure'
import { nodeColors } from '../../canvas/nodes/colors'
import { isWorkedOut, WorkedSteps } from '../look/WorkedSteps'
import { targetCardOf } from '../model/targets'
import { FaceMark, SimpleFace, noResultWords, sharedResultWords, waitingFigureWords } from '../v12/SimpleFace'
import { ActionStep } from '../v12/ActionStep'
import { actionTargetOf, shownActionOf } from '../v12/actions'
import { GoalMeasureLine, waitingMeasureQuestion } from '../v12/cards/GoalMeasureLine'
import { CardDisputeMark, CardSplit, useFigureDiffers, usePeopleOnCard } from '../../olumiCore/team/CardDispute'
import { CommittedMark } from '../v12/team/CommittedMark'
import { RestsOn } from '../v12/cards/RestsOn'
import { notesOpenOn } from '../v12/qualitativeNotes'
import { useLevel } from '../v12/simpleStore'
import { nextNoteOf } from '../note'
import { isBaseline, limitLeadOf } from '../v12/contract'
import { cardDsKindOf, cardKind, cardTitle, firstDraft as firstDraftOf } from '../v12/fields/fields'
import { cardKindOf, isAssumptionShape } from '../v12/cards/kind'
import { optionLetters } from '../v12/cards/letters'
import { ConditionalBar, RangeBar } from '../v12/scale'
import { NotSavedTag } from '../v12/inspect/NotSaved'
import { AdoptedLine, BaselinePill, CardAuthorMark, CardMarks, ConditionTag, KindTag, LimitTag, OlumiAsksMark, QuestionMark } from '../v12/cards/marks'
import { authorFactsOf } from '../v12/cards/authorFacts'
import { OkIcon } from '../look/icons'
import { bareReasonOfHeadline, chanceParts, headlineChanceRow, headlineWithheldRowIndex, noChanceLineOf, onceWords, sharedNoChanceOf, unsizedWords, withheldCardIds, withheldField, withheldWords } from '../v12/cards/words'
import { fixedParts } from '../v12/cards/words'

// Which of core's fields says why a chance is withheld, and its words: v12/cards/words.ts (one source for both faces); named here as before.
export { withheldField, withheldWords }

/** One of core's marks (its glyph), with core's words for it as its hover and its accessible name: never a bare glyph. */
const Glyph = ({ at, mark, className = '' }: { at: string; mark: { glyph: string; title: string } | null | undefined; className?: string }) => (
  mark == null ? null : <Hover focusable={false} words={mark.title} role="img" aria-label={mark.title} className={className} data-view={`${at}.glyph`}>{mark.glyph}</Hover>
)

/**
 * What the retired card said only when opened (its aside: a person's author, a route's own line, its reason, an option's status). The face is
 * the same at rest, hovered and opened (DL 9 Nov), so on this card they are the body's hover, after core's detail. Core's words, verbatim.
 */
export function openedWordsOf(card: ViewCard): string[] {
  const theirs = card.author != null && card.author.by !== 'olumi' ? card.author : null
  return [
    theirs === null ? null : theirs.title === '' ? theirs.text : `${theirs.text} · ${theirs.title}`,
    card.family === 'option' ? card.face?.line?.text ?? null : null,
    card.status ?? null,
    card.figure === null && card.rows.length === 0 ? null : card.reason ?? null,
  ].filter((x): x is string => x != null && x !== '')
}

/**
 * ORDER-UI-HOVER (DL, 13 Nov; Codex PL-851): the hover's Value line, in core's words only, in this order:
 *  1. core's figure words, with that figure's own attribution: Olumi's mark where core marks the figure Olumi's estimate on a card that is not
 *     Olumi's (as the face draws it, `estimate`), else the card's author line, which on a quantity says whose the figure is;
 *  2. else core's BOUND words (a goal's "at most 2 months") with that bound's own Olumi mark; with no bound-specific attribution the source is
 *     absent: never the goal's or card's author, which says whose the AIM is (a colleague can set a target on someone else's aim);
 *  3. else, for a quantity core sends with an empty figure, core's own state line for it ("Olumi's question, not yet sized");
 *  4. else null: no Value row (never "Not on record", which core never says).
 */
export function coreHoverValueOf(card: ViewCard): { text: string; source: string | null } | null {
  const fig = card.figure?.text ?? ''
  if (fig !== '') {
    const olumisFigure = card.family === 'quantity' && card.olumi !== null && card.author?.by !== 'olumi'
    return { text: fig, source: olumisFigure ? card.olumi!.title : card.author?.text ?? null }
  }
  const bound = card.bound?.text ?? ''
  if (bound !== '') return { text: bound, source: card.bound?.olumi?.title ?? null }
  const state = card.figure != null ? card.author?.text ?? '' : ''
  return state === '' ? null : { text: state, source: null }
}

/** The body's lead line: core's own words for this card, the first it sends of these. */
export function leadLineOf(card: ViewCard): string | null {
  if (card.family === 'option') {
    // RULING 7: the chance of meeting the goal, core's words. Where core withholds it, core's own first line saying so, never a blank and
    // never a figure of the UI's.
    // Contract 3 (ONE-PLAN, 15 Nov: "a card with no result shows the outcome's blocker in plain words, never 'No chance yet'"): where core
    // withholds the chance (`headline.state` none), core's own sentence for why: its `why` (this option's own reason), else its `title` (the
    // reason every option shares, whole); the bare `text` only where core sends neither. Picked by field; no word is the UI's.
    if (card.headline != null) return withheldWords(card.headline) ?? card.headline.text
    const first = card.rows[0]
    return first !== undefined && first.kind === 'none' ? first.text : null
  }
  const perOption = (card.values?.length ?? 0) > 1
  if (card.figure !== null && card.figure.text !== '' && !perOption) return card.figure.text
  if (card.bound != null) return card.bound.text
  if (perOption) return null
  return card.face?.line?.text ?? null
}

/** The zoomed-out face keeps chance and worked-out limit values. */
export function farLineOf(card: ViewCard): string | null {
  if (card.family !== 'option') return null
  if (card.headline?.state === 'chance') return farChanceOf(card) ?? card.headline.text
  return limitLeadOf(card)?.value ?? null
}

function farFaceOf(card: ViewCard, model: ViewModel | null) {
  const headline = card.headline
  const shared = card.family === 'option' ? null : sharedNoChanceOf(model, card.id, 'typed')
  const description = cardTitle(card).description
  const limit = card.family === 'option' ? limitLeadOf(card) : null
  const previousLine = leadLineOf(card) ?? card.figure?.text
  let words: (string | null | undefined)[] = [previousLine]
  let mark: JSX.Element | null = null

  if (card.family === 'option' && headline?.state === 'chance') {
    const { head, qualifier } = chanceParts(headline.text)
    words = [head, qualifier, headline.title]
  } else if (card.family === 'option' && headline?.state === 'none') {
    if (sharedNoChanceOf(model, headline.aim_id, 'typed') === null) {
      if (limit === null) {
        mark = <FaceMark kind="chance" />
        words = [noResultWords(card)]
      } else {
        const aim = model?.cards.find((c) => c.id === limit.aim_id)
        words = [aim?.heading, limit.value, limit.title, noResultWords(card)]
      }
    } else {
      words = []
    }
  } else if (shared !== null) {
    mark = <FaceMark kind="chance" />
    words = [sharedResultWords(shared), previousLine, card.bound?.title]
  } else if (card.bound?.measured === false) {
    mark = <FaceMark kind="bound" />
    words = [card.bound.text, card.bound.title]
  } else if (card.figure?.state === 'waits') {
    mark = <FaceMark kind="track" />
    words = [waitingFigureWords(card)]
  } else {
    const gap = unsizedWords(card)
    if (gap !== null) {
      mark = <FaceMark kind="track" />
      words = [gap, previousLine]
    } else {
      words.push(headline?.title, card.bound?.title, card.figure?.title)
    }
  }
  return { mark, isLimit: limit !== null, words: [...words, description].filter(Boolean).join('\n') }
}

/**
 * DL-424 (13 Nov, 1128 whole board): on the one-line far face a chance is never cut mid-word ("about 3% chance, on Ol…"). Core makes the chance
 * line in one place (core src/view/run-lines.ts chanceFace: `${bare} chance` then its clauses, each after ", "): the far line is core's chance
 * words up to the first of those clauses, whole. Core’s full sentence is on the hover and the opened card. A line that is not in that shape
 * is drawn as Core sent it.
 */
export function farChanceOf(card: ViewCard): string | null {
  if (card.family !== 'option' || card.headline?.state !== 'chance') return null
  const parts = chanceParts(card.headline.text)
  return parts.qualifier === null ? null : parts.head
}

/** The hover that goes with `leadLineOf`: core's own title for the same thing (the goal, conditions and precision behind a chance; the bound's and
 *  the figure's own), verbatim. Null where core sends none. */
export function leadTitleOf(card: ViewCard): string | null {
  if (card.family === 'option') return card.headline != null && card.headline.title !== '' ? card.headline.title : null
  const perOption = (card.values?.length ?? 0) > 1
  if (card.figure !== null && card.figure.text !== '' && !perOption) return card.figure.title !== '' ? card.figure.title : null
  if (card.bound != null) return card.bound.title !== '' ? card.bound.title : null
  return null
}


/** The family the board's skin draws in the card's border and mark (olumiLook.css): an option, a figure, an aim or limit, or other. */
export function familyOf(card: ViewCard): 'option' | 'factor' | 'aim' | 'other' {
  if (card.family === 'option') return 'option'
  if (card.bound != null || card.family === 'goal' || card.family === 'limit') return 'aim'
  if (card.family === 'quantity') return 'factor'
  return 'other'
}

/**
 * UI-BRIEF-20261115 step 3 (Paul, 15 Nov: "visualising it as much as it can"), restored 20 Nov (C4, Codex BLOCK): the number of Olumi's question about THIS card in the
 * panel's numbered list of Olumi's questions (layout.ts chatQuestionsOf, the same list and order ViewChat draws; numbered only with two or more), with the question's
 * words. Bound by core's id (`trial_questions[].id`); a question core gives no id marks no card, and none is guessed from its words. It does not depend on the next
 * step's card (`answer.next.at`): that step wears the ring, this wears the number, and a card can wear both.
 */
export function questionRingOf(model: Parameters<typeof chatQuestionsOf>[0], id: string): { n: number; text: string } | null {
  const qs = chatQuestionsOf(model)
  if (qs.length < 2) return null
  const i = qs.findIndex((q) => q.id === id)
  return i < 0 ? null : { n: i + 1, text: qs[i]!.text }
}

function DetailedWithheldHeadline({ id, h, line, why, reason, blockers }: {
  id: string; h: NonNullable<ViewCard['headline']>; line: string; why: string; reason?: string; blockers: readonly string[]
}): JSX.Element {
  const ring = useWithheldRing(blockers)
  const pointer = blockers.length === 0 ? undefined : ring.pointer
  return reason === undefined
    ? <Hover as="p" focusable={false} className="ok-quiet" words={why} {...pointer} data-view={`${id}.headline.${h.add != null && h.add !== '' ? 'add' : 'text'}`}>{line}</Hover>
    : <Hover as="p" focusable={false} className={`ok-quiet ${isOlumiCoreLane() ? lookType.cardLabel : /* @look-type-older */ typography.viewPanelMeta} text-text-light`} words={why} {...pointer} data-view={`${id}.headline.title`}>{reason}</Hover>
}

function CoreCardImpl(props: NodeProps): JSX.Element {
  const id = props.id
  const model = useViewStore((s) => s.view?.model ?? null)
  const findingSurface = useFindingSurface()
  // After a reveal, each person's revealed figure for this card where the team's figures differ on it (the split, drawn under the face).
  const people = usePeopleOnCard(id)
  const hasDispute = useFigureDiffers(id).length > 0
  // V12: Simple draws the card as visuals (v12/SimpleFace.tsx); Detailed draws today's full face. The note's card wears Olumi's badge.
  const simple = useLevel() === 'simple'
  const me = useMe((s) => s.me)
  // Core's own label for the step that sits beside this card (`next.label`), the name of Olumi's question mark; null where the step is not here. Both faces (C4).
  const notedLabel = useViewStore((s) => {
    if (s.view === null || !isForThisPage(s.view, me)) return null
    const next = nextNoteOf(s.view)
    return next !== null && next.at === id ? next.note.title ?? '' : null
  })
  const liveNote = useCanvasStore((s) => {
    const hold = s.olumiAttention
    return simple && isOlumiCoreLane() && hold?.nodeIds[0] === id && (hold.note || hold.caveat)
      && s.nodes.some((node) => node.id === id) ? hold : null
  })
  const openNote = liveNote !== null && model?.cards.some((c) => c.id === id)
    ? (opener: HTMLButtonElement) => useLaneInspector.getState().show({ kind: 'details', target: { kind: 'card', id }, section: 'note', opener })
    : undefined
  // The card is the one the node carries (canvas.ts drawViewCanvas: core's own card, never a copy), else the View's: one snapshot with the node.
  const carried = (props.data as { card?: ViewCard }).card
  const card = id === QUESTION ? null : carried ?? model?.cards.find((c) => c.id === id) ?? null
  const authorFacts = useMemo(() => card === null ? [] : authorFactsOf(card, model), [card, model])
  // Hosted nodes carry Core's record, so the layout can supply the same kind to every face.
  const hosted = (props.data as { kind?: string }).kind === undefined
  const viewNow = useViewStore((s) => s.view)
  const showsAction = useViewStore((s) => {
    const action = shownActionOf(s)
    if (s.view === null || action === null) return false
    const target = actionTargetOf(s.view, action)
    return target?.kind === 'card' && target.id === id
  })
  const actionStep = viewNow !== null && card !== null && showsAction ? <ActionStep view={viewNow} at="card" /> : null
  // The face uses the card's kind and calculation state to decide which details to show.
  const shape = useMemo(() => (card === null ? null : cardKindOf(card, model, viewNow)), [card, model, viewNow])
  // The lane uses its layout kind for BaseNode's behaviour, the connector glyph at every zoom and the frame hue.
  const drawKind = id === QUESTION ? 'decision' : card !== null ? drawKindOf(card, model) : 'factor'
  const kind = ((props.data as { kind?: string }).kind ?? drawKind) as NodeType
  const dsKind = isOlumiCoreLane() || card === null ? drawKind : cardDsKindOf(cardKind(card, model, viewNow))
  const width = (props.data as { width?: number }).width
  const olumiLook = hosted && isOlumiCoreLane()
  const tight = olumiLook ? 'ok-card-gap-tight' : 'gap-1'
  const stack = olumiLook ? 'ok-card-gap-stack' : 'gap-2'
  const label = id === QUESTION ? model?.question.text ?? '' : card?.heading ?? ''
  // Core's face title (FL1: the person's words, Olumi's caption, or the name), as the retired card drew it; the heading stays the card's
  // accessible name and its quick actions' label (`label`). Where core sends none, or the same words, the heading.
  const faceTitle = card?.face?.title?.text ?? ''
  // D2 (the lead, 17 Nov): on Simple the title is core's short title where it sends one, else the heading (fields.ts cardTitle), two lines at most
  // (olumiLook.css), the whole heading the hover; Detailed keeps the face title.
  const shortTitle = simple && card !== null ? cardTitle(card).title : null
  const titleOverride = shortTitle !== null ? (shortTitle !== label ? shortTitle : undefined) : faceTitle !== '' && faceTitle !== label ? faceTitle : undefined
  const question = id === QUESTION ? model?.question ?? null : null
  const coreValue = card === null ? null : coreHoverValueOf(card)
  // Surfaces step 1 (18 Nov; Paul's screenshot: a grey browser box over the card): what the whole face's browser tip said (core's detail, a
  // driver's title, the author, an option's line, status, reason: core's words, verbatim) is said in the card's one hover pop-up instead.
  const driverOfNow = useDriverOf(id)
  const coreAbout = card === null ? null : (driverOfNow !== null ? driverOfNow.map((o) => o.driver!.title)
    : [card.figure !== null && card.figure.text === '' && card.figure.title !== '' ? `${card.figure.title} · ${card.detail}` : card.detail, ...openedWordsOf({ ...card, status: simple ? card.status : null, author: coreValue !== null ? null : card.author })]).filter((x) => x !== '')
  // (The author line is left out where the Value row speaks: that row carries the value's OWN attribution, Codex PL-851.)
  // Simple uses the compact frame. The board question keeps its quick actions beside its body.
  const data = useMemo(() => (hosted ? { ...props.data, label, kind, type: kind, core: true, coreValue, coreAbout, glyphKind: dsKind, glyphDashed: isAssumptionShape(shape?.shape), ...(simple ? { compact: true } : {}), ...(id === QUESTION ? { railInset: true } : {}) } : props.data), [hosted, props.data, label, kind, coreValue?.text, coreValue?.source, coreAbout?.join('\n'), simple, id, dsKind, shape?.shape, card === null])
  const lead = card === null ? null : leadLineOf(card)
  const farFace = card !== null && olumiLook ? farFaceOf(card, model) : null
  const olumi = card?.author?.by === 'olumi'
  // The frame says three things, each on its own channel, as the retired cards did: dashes only where core doubts it; Olumi's blue where
  // Olumi proposes it (the card, or the question); core's orange where it is challenged (RULING 6's link rule, on the card).
  // R3 (Paul, 16 Nov): on a FIRST DRAFT (a proposal and no approved version) everything is proposed, so a card is not marked for being new: its
  // frame is its kind's own and solid, and the panel's approval card says "proposed" once. Inside an approved model a card Olumi proposes keeps
  // its dashed blue frame, and a doubted card stays dashed.
  const firstDraft = viewNow !== null && firstDraftOf(viewNow).firstDraft === true
  const proposed = !firstDraft && (card?.change != null || question?.proposed === true)
  // DL ruling (12 Nov, A13d): one meaning everywhere: dashed = provisional (core doubts it, or Olumi proposes it and it is not yet the
  // person's), solid = settled or the person's own. The card's words already say which ("Proposed by Olumi", "not yet sized").
  // On a first draft core sets `doubt` on every card Olumi proposed (it is unapproved): that is the proposal itself, not a doubt of its own, so it is no
  // dash (R3: a first draft is not drawn all dashed). A figure that waits on an input is provisional in its own right and stays dashed, as does a doubt
  // on a card nobody proposed. Read from structure (`change`, `author`, `figure.state`), never from words. UNVERIFIED by the engine: it should say which
  // (needs_from_engine).
  const proposedByOlumi = card?.change != null && card.author?.by === 'olumi'
  const doubt = card?.doubt === true ? !(firstDraft && proposedByOlumi && card.figure?.state !== 'waits') : !firstDraft && proposedByOlumi
  const challenged = card?.challenged === true
  const frame = doubt || proposed || challenged
    ? `${challenged ? 'border-[var(--olumi-mark-orange)]' : proposed ? 'border-info' : (nodeColors[kind as keyof typeof nodeColors] ?? nodeColors.factor).frame} ${doubt ? 'border-dashed' : ''}`
    : undefined
  // The lenses mark the cards they are about (RULING 5): the Rests on number, in Olumi's blue where core marks the figure Olumi's; the
  // ring of What would change. Both are core's (lens.ts); null off those lenses.
  const restsOn = useRestsOnItem(id), driverOf = driverOfNow
  // Experience review job 3: each lens mark says what it marks in core's lens words (`lens_words`, N3), never a UI sentence about the model. Rests on's
  // number reads core's label with it, core's hint on hover (Olumi's keeps core's mark); What would change's ring carries core's label in the corner.
  // A View without lens words keeps the bare marks. (Core asks banked with the DL: per-item words, `rests_on_items`; a mark-sized `driver.mark`.)
  const lensWords = useViewStore((s) => s.view?.lens_words ?? null)
  // If it failed (K5): the cards Olumi's stories rest on stand in front, the rest recede; What if (TM-27): the figure tried, on its card.
  const preMortem = usePreMortemOf(id), tried = useTriedOn(id)
  const tryOn = useTryOn(card)
  const versionN = useViewStore((s) => s.view?.version?.n ?? null)
  const letters = useMemo(() => optionLetters(model), [model]), letter = card?.family === 'option' ? letters.get(id) ?? null : null
  // The figure's own edit (R25, as the lane's card): wherever core offers one, the ✎ is on the figure's line, and core takes the figure
  // through its own route as the person's. While a proposal is held core offers none; the ✎ then offers to set the proposal aside first.
  const keptEdit = useOpenFigureEdits((o) => o.open.get(id) ?? null)
  const estimate = card?.family === 'quantity' && card.olumi !== null && card.figure !== null
  // The reading of this aim over its window (R19, DL P1 10 Nov: said once, on the aim's own card), and the core marks on the face.
  const reading = card === null || model === null ? null : readingOf(model, id)
  const edit = card === null || card.figure === null ? null : card.figure.edit ?? keptEdit
  const canEditHere = useViewStore(({ view, sid, at }) => simple && olumiLook && (edit !== null
    ? canOfferFigureEdit(view, sid, me, edit)
    : heldEditProposal(view, sid, at, me) !== null))
  const restsInk = restsOn === null ? '' : restsOn.olumi ? 'border-info text-info' : 'border-text-light text-text-body'
  // G3 (Paul's "do now", 11 Nov): zoomed out the body is blanked and only the far line shows, so the Rests on number is also drawn beside the
  // far line (BaseNode `lodMark`), at the line's own counter-scaled size; the lens then marks its cards on the whole-board first open too.
  // Core's badge: the records it folded behind this card or the question ("Show 6 notes behind this"), its face words verbatim; pressing
  // it opens them (Badge.tsx). The retired ViewCardNode and ViewQuestionNode drew it; this card did not, so on the lane every fold was
  // unseen (Paul's A11 board, 12 Nov: the question held his "1.3 million", the 12-month runway and two challenges, none on the board).
  const badge = id === QUESTION ? model?.question.badge ?? null : card?.badge ?? null
  // Core's change mark (+ added, ↻ changed), its words for the change on hover: at the end of a line the card already draws (Olumi's
  // author line, else the lead line, else the badge's), never a row of its own (DL, A13d: on a pending first model every card is an
  // addition, and its "+" took a row on all of them).
  // Detailed (17 Nov): an added card's "+" repeats its proposed frame, so only a change the frame does not say is marked, at the card's foot.
  const changeMark = card?.change == null || (!simple && card.change.kind === 'added') ? null : <>{' '}<Glyph at={`${id}.change`} mark={card.change} className="text-info" /></>
  const changeOn = changeMark === null ? null : !simple ? 'foot' : olumi ? 'author' : lead !== null ? 'lead' : badge !== null ? 'badge' : 'band'
  // Results saved by an earlier engine (core's `model.run.earlier`): said once, on the question card above the results, at both levels, in the quiet status
  // tone; the numbers are left as they are (DL and Codex, 17 Nov).
  const earlier = id === QUESTION ? earlierResultsOf(model) : null
  // v10 review item 2: a small "Saved results" pill (the same on every board), core's sentence its hover (title); Detailed too since 17 Nov (Paul: a
  // sentence that can be a mark is a mark).
  const earlierLine = earlier === null ? null
    : <Hover focusable={false} as="p" words={simple ? earlier.title : `${earlier.text}\n${earlier.title}`} className="ok-pill ok-saved" data-view="run.earlier" data-saved-results={id} tabIndex={0} aria-label={`Saved results: ${earlier.text}`}><OkIcon id="held-past-version" size={14} decorative inherit className={olumiLook ? 'ok-card-saved-icon' : 'mr-1.5'} />Saved results</Hover>
  // The one finding line (core's `run.finding`), under the question text: nothing where core sends none (FindingLine).
  const findingLine = id === QUESTION && findingSurface === 'question' ? <FindingLine model={model} at="question" /> : null
  const badgeLine = badge === null ? null
    // Content, not an action: what core folded behind this card is always shown (my 16:02 rule hid it until hover, so a qualitative brief's
    // purposes and tensions read as an empty board: Codex H07, 17:12Z).
    : <div className="ok-count" data-core-badge={id}><Badge cardId={id} badge={badge} at={id === QUESTION ? 'question' : id} />{changeOn === 'badge' ? changeMark : null}</div>
  // Detailed places the pencil with the figure or Olumi's author line when available.
  const editCue = card === null || card.figure === null ? null : edit !== null
    ? <span className="nodrag inline-flex align-middle" data-figure-edit-wrap="" data-card-action="" data-card-edit-cue=""><FigureEdit id={id} edit={edit} glyph label={estimate ? 'Give yours' : 'Change figure'} words={false} /></span>
    : card.change?.kind !== 'added' && kind !== 'outcome'
      ? <span className="nodrag inline-flex align-middle" data-figure-edit-wrap="" data-card-action="" data-card-edit-cue={simple ? '' : undefined}><HeldEditOffer id={id} label={estimate ? 'Give yours' : 'Change figure'} guarded={olumiLook} /></span> : null
  const cueOnLead = editCue !== null && card !== null && lead !== null && lead === card.figure?.text
  const cueOnAuthor = editCue !== null && !cueOnLead && olumi
  // P1 (Paul, 28 Nov): the Olumi look's pencil is in the foot, offered only where the person may edit; the older look keeps its foot cue unchanged.
  const simpleFootExtra = !olumiLook ? <><CardDisputeMark card={id} />{badgeLine}{editCue}</>
    : hasDispute || badgeLine !== null || canEditHere
      ? <>{hasDispute ? <CardDisputeMark card={id} /> : null}{badgeLine}{canEditHere ? editCue : null}</> : null
  // TWO MARKS, TOLD APART (C4, 20 Nov; Codex BLOCK): the RING is Olumi's alone and means "Olumi asks about this card": the step core puts beside it (`answer.next.at`),
  // named by core's label (`notedLabel`). The NUMBER is the question core ties to this card (`trial_questions[].id`), by its place in the panel's list. Different marks on
  // purpose, so a card where both apply wears both. Focus, selection and commitment keep their own marks.
  // Detailed: the ring sits on the card's corner where nothing else holds it; Simple draws the same ring in its foot (SimpleFace, `noted`); the number is on the corner at both levels.
  const questionAbout = card === null ? null : questionRingOf(model, id)
  const ringMark = notedLabel === null || simple ? null : <OlumiAsksMark id={id} words={notedLabel} />
  const cornerMarks = questionAbout === null && ringMark === null ? null
    : <span className={`inline-flex items-center ${tight}`}>{questionAbout === null ? null : <QuestionMark id={id} n={questionAbout.n} words={questionAbout.text} />}{ringMark}</span>
  // The figure tried on a copy, as the person typed it, on the card's corner (out of flow, no card moves), where it is not drawn in place.
  const driverMark = driverOf === null || lensWords === null ? null
    : <Hover focusable={false} words={driverOf.map((o) => o.driver!.title).join('\n')} className={`inline-flex ${olumiLook ? '' : 'h-[18px] '}items-center self-start whitespace-nowrap rounded-sm border border-text-header bg-panel ${olumiLook ? 'ok-card-driver-inset ok-card-text-badge' : 'px-1.5'} text-text-header ${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel}`} data-driver-mark={id} data-view-words="lens_words.label.what_changes">{lensWords.label.what_changes}</Hover>
  const triedMark = tried === null || tryOn?.kind === 'tried' ? null
    : <Hover focusable={false} words={tried} className={`max-w-[180px] break-words rounded-sm border border-panel-border bg-panel ${olumiLook ? 'ok-card-whatif-inset' : 'px-2 py-0.5'} text-text-header ${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel}`} data-whatif-mark={id}>{WHAT_IF_COPY.whatIf}: {tried}</Hover>
  const restsFar = restsOn === null ? null
    : <Hover focusable={false} words={restsOn.olumi && card?.olumi ? card.olumi.title : undefined} className={`inline-flex flex-none items-center justify-center rounded-full border bg-panel ${olumiLook ? 'ok-card-badge-inset ok-look-far-mark' : 'px-1'} ok-card-far-mark tabular-nums ${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} ${restsInk}`} data-rests-on={restsOn.n} data-rests-on-far="">{restsOn.n}</Hover>
  // THE DETAILED FACE (DL-529's nine faces, redrawn 17 Nov for Paul's "not overwhelming but truly valuable with rich data"), core's words
  // verbatim; nothing formatted, rounded or worked out here. Each fact is said once on the board (v12/detailed/said.ts), whose it is is a
  // mark, and what a sentence used to say is a visual where the View gives one:
  //  - an option: its headline as the View serves it: a chance (core's words up to its first clause, 18 px, over its gauge; the clause under
  //    it unless every option says the same one, which the question's rail says once), a fixed result said as fixed, or no chance yet (core's line only, no empty track: R6's line, said once where every option says it);
  //    its other aims are compact marker rows (v12/detailed/marks.tsx AimRows);
  //  - a figure: Olumi's estimate underlined in Olumi's blue with Olumi's mark, the person's solid, ✎ on its line; the options' values as
  //    letter strips (v12/detailed/charts.tsx Strips);
  //  - an aim or limit: its target with Olumi's mark where Olumi proposed it;
  //  - anything else: core's line, whole.
  const said = useMemo(() => saidOnceOf(model), [model])
  // Core's status word for a card it no longer holds as live ("ruled out"): on Detailed it is said in ONE place, the line bound to `<id>.status`,
  // drawn whether or not the card has any other face; it is not repeated in the card's hover.
  const setAside = card !== null && card.status != null && card.status !== ''
  const setAsideChance = card !== null && setAside && card.family === 'option' && card.headline?.state === 'chance' ? card.headline : null
  const sharedRows = useMemo(() => sharedRowStates(model), [model])
  const measureQuestion = card === null || simple ? null : waitingMeasureQuestion(card, model)
  const showsBound = card?.bound != null && lead === card.bound.text && lead !== card.figure?.text
  const faceOf = (): JSX.Element | null => {
    if (card === null || lead === null) return null
    // An option core sends no headline for (its rows only): each aim's card says its rows by letter (AimResults). Only where nothing can be worked
    // out on any aim and the first row is about no aim is the option's own face core's words, with no empty track; a row with a result is never drawn as "no chance".
    // A row about no aim (core's own line for the option, such as its setting question) is the option's own: drawn whole, or one press away when long.
    if (card.family === 'option' && card.headline == null) {
      const row = card.rows[0]
      if (row?.kind !== 'none' || row.aim_id != null || !card.rows.every((r) => r.kind === 'none')) return null
      return (
        <Hover as="div" focusable={false} data-core-lead={id} data-ok-face="none" words={lead}>
          <WithheldLead text={lead} row={`${id}.rows.0`} blockers={isOlumiCoreLane() ? withheldCardIds(model, [row]) : []} />
        </Hover>
      )
    }
    const hover = [lead, leadTitleOf(card), estimate && lead === card.figure?.text ? card.olumi!.title : null].filter((x) => x != null && x !== '').join(' · ') || undefined
    const trail = cueOnLead ? <>{' '}{editCue}</> : null
    const h = card.family === 'option' ? card.headline ?? null : null
    // An option core no longer holds as live (`status`, e.g. "ruled out") draws no chance headline: its state is the status line's to say, once,
    // and a live number and gauge beside "ruled out" would read as still compared. Core's chance words stay one hover away, on that line.
    if (h !== null && h.state === 'chance' && setAside) return null
    if (h !== null && h.state === 'chance') {
      const head = farChanceOf(card), qual = head === null ? null : h.text.slice(head.length + 2)
      const row = headlineChanceRow(card)
      const qualified = qual !== null && qual !== '' && said.qualifier === null
      return (
        <Hover as="div" focusable={false} className={`flex flex-col ${stack}`} data-core-lead={id} data-ok-face="chance" words={hover}>
          <p className="ok-chance"><span data-core-lead-clamp={id}>{head ?? h.text}</span>
            {row?.likely == null ? null : <Glyph at={`${id}.likely`} mark={row.likely} className="ok-mark" />}
            {row?.olumi == null ? null : <span data-view={`${id}.row.olumi`} />}{trail}</p>
          <ChanceBand card={card} />
          {qualified ? <Hover as="p" focusable={false} className="ok-qual" words={qual!} data-view={`${id}.headline.qualifier`}>{qual}</Hover> : null}
          <RestsShareFill card={card} />
        </Hover>
      )
    }
    if (h !== null && h.state === 'fixed') {
      // The result leads at its own size; the condition it holds on (core's words after it, whole) is its own quiet line, as a chance's qualifier is.
      const fx = fixedParts(h.text)
      return (
        <Hover as="div" focusable={false} className={`flex flex-col ${stack}`} data-core-lead={id} data-ok-face="fixed" words={hover}>
          <p className="ok-fixed"><span data-core-lead-clamp={id}>{fx.head}</span>{trail}</p>
          {/* Two lines at rest: the question's rail says the condition whole (charts.tsx), and it is this line's hover. */}
          {fx.condition === null ? null : <Hover as="p" focusable={false} className="ok-qual ok-two-lines" words={fx.condition} data-view={`${id}.headline.condition`}>{fx.condition}</Hover>}
        </Hover>
      )
    }
    // DL 16 Nov: an option with a result on a limit and no goal-type aim leads with that limit (AimRows draws it); no "No chance…" line too.
    if (h !== null && h.state === 'none' && limitLeadOf(card) !== null) return null
    if (h !== null && h.state === 'none') {
      const { line, hover: why } = noChanceLineOf(h)
      // Said once on the aim (said.ts) only where that line says exactly this option's own line and hover; an option whose reason differs keeps its own.
      const once = saysNoChanceOnce(said.none, h)
      const lane = isOlumiCoreLane()
      const hi = h.aim_id == null ? -1 : card.rows.findIndex((r) => r.kind === 'none' && r.aim_id === h.aim_id)
      const headRow = hi === -1 ? null : { r: card.rows[hi] as Parameters<typeof RowBelow>[0]['r'], i: hi }
      const reason = lane ? bareReasonOfHeadline(h) ?? undefined : undefined
      return (
        <Hover as="div" focusable={false} className={`flex flex-col ${stack}`} data-core-lead={id} data-ok-face="none" data-said-once={once || undefined} words={[why, hover].filter((x) => x != null && x !== '').join('\n')}>
          {once ? null : <DetailedWithheldHeadline id={id} h={h} line={line} why={why} reason={reason}
            blockers={lane ? withheldCardIds(model, [card.rows[headlineWithheldRowIndex(card)]]) : []} />}
          {/* A7(a), Codex 12:08Z: the headline's own aim is drawn here, not in AimRows (otherRows leaves it out), so its typed withheld row's switch
              sentence and input to check are read here, once, at rest under the line. By field (the row whose aim_id is the headline's). */}
          {headRow === null ? null : <RowBelow r={headRow.r} at={`${id}.rows.${headRow.i}`} shown={once ? '' : reason ?? line} />}
          {trail === null ? null : <div className="ok-row">{trail}</div>}
        </Hover>
      )
    }
    // A figure worked out from others (a relation link into it) is a result or a wait, never the card's own headline figure: a quiet status
    // line, core's words; one that waits on an input (`figure.state` waits) is pending: core's "waits on …" words alone, as the Simple face
    // says them (Paul's standing default, 16 Nov, figures too: no empty track at rest).
    const pending = card.figure?.state === 'waits'
    if (card.figure !== null && lead === card.figure.text && (pending || (viewNow !== null && isWorkedOut(viewNow, id)))) return (
      <Hover as="div" focusable={false} data-core-lead={id} data-ok-face="worked" data-ok-pending={pending ? '' : undefined} words={hover}>
        <p className="ok-status"><span data-core-lead-clamp={id}>{lead}</span>{trail}</p>
      </Hover>
    )
    if (card.figure !== null && lead === card.figure.text) return (
      <Hover as="div" focusable={false} data-core-lead={id} data-ok-face="figure" words={hover}>
        <div className={`ok-fig ${estimate || olumi ? 'ok-fig-olumi' : ''}`} data-core-lead-clamp={id}>
          {isOlumiCoreLane() && (card.values?.length ?? 0) <= 1 ? <CardValueRow card={card} face={id}>{lead}</CardValueRow> : lead}
          {estimate && !olumi && card.olumi != null ? <span data-view={`${id}.olumi`} /> : null}{trail}
        </div>
        {olumiLook && card.family === 'quantity' && card.adopted != null ? <AdoptedLine adopted={card.adopted} /> : null}
      </Hover>
    )
    if (card.bound != null && showsBound) {
      const boundAttributionPath = card.bound.olumi == null ? undefined : `${id}.bound.olumi`
      if (measureQuestion !== null) {
        const bar = model === null ? null : barCardOf(model, id)
        if (bar !== null && model !== null) {
          const editor = model.edit_base !== null && bar.figure?.edit != null ? bar : null
          const words = <span data-core-lead-clamp={id}>{lead}</span>
          return (
            <div className={`flex min-w-0 items-center ${tight}`} data-core-lead={id} data-ok-face="target">
              <div className="ok-target" data-view={boundAttributionPath}>{editor === null ? words : <FigureEdit id={bar.id} edit={bar.figure!.edit ?? null} place="view-aim" opener={words} />}</div>
              <GoalMeasureLine question={measureQuestion} className="ok-quiet min-w-0 flex-1 break-words" />
            </div>
          )
        }
        return (
          <div className={`flex min-w-0 items-center ${tight}`} data-core-lead={id} data-ok-face="target">
            <GoalMeasureLine question={measureQuestion} className="ok-quiet min-w-0 flex-1 break-words" />
            {boundAttributionPath === undefined ? null : <span data-view={boundAttributionPath} />}
          </div>
        )
      }
      // DL 06:57Z (1): the aim's question opens its target figure's own editor, found by core's `target` line (targets.ts); nothing where core
      // offers no edit.
      const target = model === null || model.edit_base === null ? null : targetCardOf(model, card)
      const words = <span data-core-lead-clamp={id}>{lead}</span>
      return (
        <Hover as="div" focusable={false} data-core-lead={id} data-ok-face="target" words={hover} className={target === null ? undefined : 'relative'}>
          {target === null
            ? <p className="ok-target" data-view={boundAttributionPath}>{words}{trail}</p>
            : <div className="ok-target" data-view={boundAttributionPath}>{isOlumiCoreLane() && card.bound.measured ? <CardValueRow card={target} face={id}>{words}</CardValueRow> : <FigureEdit id={target.id} edit={target.figure!.edit ?? null} place="view-aim" opener={words} />}{trail}</div>}
        </Hover>
      )
    }
    return (
      <Hover as="div" focusable={false} data-core-lead={id} data-ok-face="line" words={hover} className="ok-by">
        <span data-core-lead-clamp={id}>{lead}</span>{trail}
      </Hover>
    )
  }
  return (
    // The wrapper takes no box (`contents`) unless the If it failed lens recedes this card: no card moves, its handles and ring unchanged.
    // V12: an option's letter is drawn before its title by the look (olumiLook.css reads `--ok-letter`; the title is the frame's own element).
    <div className={preMortem === 'other' ? 'opacity-40 transition-opacity' : 'contents'} data-premortem={preMortem ?? undefined}
      // `--ok-slot`: the width the lane's layout placed this card at, so the Detailed face's floor (olumiLook.css) never draws it wider than its
      // slot and over its neighbour (1232 and 1128: the floor beat a narrower slot by 6 to 26 px).
      style={{
        '--ok-letter': letter === null ? undefined : `"${letter}"`,
        '--ok-slot': hosted && width !== undefined ? `${width}px` : undefined,
      } as CSSProperties}>
    <BaseNode {...props} data={data} olumiLook={olumiLook} maxWidth={hosted ? (id === QUESTION ? width : width ?? CARD_WIDTH) : undefined} nodeType={kind} icon={NODE_REGISTRY[kind].icon} incompleteStatedOnCard lodMetric={card === null ? null : farFace === null ? farChanceOf(card) ?? lead ?? (card.figure?.text || null) : farLineOf(card)} lodWords={farFace?.words} lodMetricIsValue={farFace?.isLimit} cornerSlot={(() => { const first = card !== null && card.driver != null ? <ViewDriverBadge card={card} /> : triedMark; return first === null && cornerMarks === null ? undefined : <>{first}{cornerMarks}</> })()}
      lodMark={farFace?.mark == null ? restsFar : <>{restsFar}{farFace.mark}</>} keepBodyVisible={actionStep !== null}
      titleOverride={titleOverride} laneCard={isOlumiCoreLane() ? card ?? undefined : undefined} borderClassOverride={frame}>
      {card === null ? (simple
        // V12 Simple: the question as a slim pill with what core folded behind it (its notes, one line, pressed to open them on the canvas); its
        // date and the chance sentence are the panel's, the date also its hover.
        ? <Hover as="div" focusable={false} className="ok-face" data-ok-kind="decision" data-ok-family="question" words={question?.decide_by?.text}>{findingLine}{badgeLine}{earlierLine}</Hover>
        // Detailed (17 Nov): the options' chances on one rail by letter (each option's name is said on its own card), what every option says alike
        // said once, and the date, the folded notes and the saved results as marks on one row.
        : <div className="ok-face" data-ok-kind="decision" data-ok-family="question" data-ok-detailed="">
            {findingLine}
            <Rail qualifier={said.qualifier} />
            <SaidOnce lines={said.question} at="question" />
            <div className="ok-dt-foot">{question?.decide_by == null ? null : <DecideBy d={question.decide_by} />}{badge === null ? null : <BadgeCount cardId={id} badge={badge} at="question" />}{earlierLine}</div>
          </div>) : (
        <div className={`ok-face ${driverOf !== null ? 'rounded-sm ring-2 ring-text-header ring-offset-4' : ''}`} data-core-card={id} data-ok-family={familyOf(card)} data-ok-detailed={simple ? undefined : ''} data-detailed-set-aside={!simple && setAside ? '' : undefined}
          data-ok-shape={shape?.shape} data-ok-kind={dsKind} data-ok-assumption={isAssumptionShape(shape?.shape) ? '' : undefined} data-ok-condition={card.family === 'condition' ? '' : undefined} data-ok-state={shape?.state ?? undefined} data-option-letter={letter ?? undefined} data-driver-of={driverOf === null ? undefined : ''}>
          {restsOn === null ? null : <Hover focusable={false} words={restsOn.olumi && card.olumi ? card.olumi.title : lensWords?.hint.rests_on || undefined} className={`inline-flex ${olumiLook ? '' : 'h-[18px] min-w-[18px] '}items-center justify-center self-start whitespace-nowrap rounded-full border bg-panel ${olumiLook ? 'ok-card-badge-inset ok-card-text-badge' : 'px-1'} tabular-nums ${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} ${restsInk}`} data-rests-on={restsOn.n} data-view-words={lensWords === null ? undefined : 'lens_words.label.rests_on'}>{lensWords === null ? restsOn.n : `${lensWords.label.rests_on} ${restsOn.n}`}</Hover>}
          {/* What would change's label: the face's first line, as Rests on's number is (the lenses are exclusive), read whole (lead's 1232 look at 38ebeed7). */}
          {driverMark}
          {simple ? <SimpleFace card={card} model={model} olumiLook={olumiLook} noted={openNote !== undefined || notedLabel !== null} notedWords={openNote ? liveNote?.note?.title : notedLabel} onOpenNote={openNote} kind={shape ?? undefined} extra={simpleFootExtra} actionStep={actionStep} below={notesOpenOn(model) || people.length > 1 ? <>{notesOpenOn(model) ? <RestsOn card={card} open /> : null}<CardSplit card={card} people={people} /></> : null}
            trying={tryOn?.kind !== 'tried' ? undefined : (
              // What if, in Simple: the figure tried, as typed, and the saved figure named beside it (Codex 006); nothing is saved.
              <div className={`nodrag grid min-w-0 flex-1 ${stack}`} data-card-try={id} data-simple-try={id}>
                <Hover as="p" focusable={false} className={`${olumiLook ? lookType.cardFigure : /* @look-type-older */ typography.viewValue} break-words text-text-header`} words={tryOn.words}>{WHAT_IF_COPY.trying(tryOn.typed)}</Hover>
                {card.figure == null || card.figure.text === '' ? null
                  : <Hover as="p" focusable={false} className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} break-words text-text-light`} words={card.figure.title !== '' ? card.figure.title : card.figure.text} data-simple-saved={id}>{WHAT_IF_COPY.saved}: {card.figure.text}<NotSavedTag id={id} newLook={olumiLook} /></Hover>}
                {tryOn.said === null ? null : <p className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} break-words text-text-body`} data-card-try-said={id}>{tryOn.said}</p>}
              </div>
            )} /> : <>
          {/* A card core no longer holds as live (`status`, e.g. "ruled out"): core's word, once, where the card's state is said; its name goes light (olumiLook.css).
              Where that withholds a chance headline from the face, core's own chance words and their title are this line's hover. */}
          {setAside ? <Hover as="p" focusable={false} className="ok-quiet" data-view={`${id}.status`} words={setAsideChance === null ? undefined : [setAsideChance.text, setAsideChance.title].filter((x) => x !== '').join('\n')}>{card.status}</Hover> : null}
          {measureQuestion === null || showsBound ? null : <GoalMeasureLine question={measureQuestion} className="ok-quiet min-w-0 self-start" />}
          {faceOf()}
          {/* An input not sized yet: core's own words for the gap ("not sized yet · …"), once (words.ts onceWords), whole on hover, as the Simple face
              says them; no empty bar at rest (Paul, 16 Nov), and nothing at all where core sends no words for the gap. */}
          {(() => { const gap = unsizedWords(card); return gap === null ? null : <Hover as="p" focusable={false} className="ok-quiet" data-unsized={id} data-unsized-words={id} words={gap}>{onceWords(gap)}</Hover> })()}
          {/* A range bar only where the range has a spread (Paul's 17 Nov capture: a 0 to 2 months bar for a fixed deadline encoded nothing). */}
          {card.family === 'option' || !hasSpread(card) || (card.values?.length ?? 0) > 0 ? null : <RangeBar card={card} view={{ model }} />}
          <CardSplit card={card} people={people} />
          {card.family === 'option' ? <AimRows card={card} model={model} shared={sharedRows} /> : <AimResults aim={card} model={model} shared={sharedRows} />}
          <SaidOnce lines={said.aims.get(id) ?? []} at={id} />
          {reading === null ? null : <Hover as="p" focusable={false} className={`ok-qual ${reading.source === 'proposal' ? 'ok-by-olumi' : ''}`} words={reading.text} data-reading={reading.source} data-view={`${id}.reading`}>{reading.text}</Hover>}
          {(card.values?.length ?? 0) > 1 ? <StatedFigure id={id} card={card} /> : null}
          {/* Each option's worked-out value, by its letter on one shared axis (v12/detailed/charts.tsx); an option core could not calculate is its
              letter, an outlined lane and core's real reason. Not while the figure waits: its face says so once. */}
          {card.family === 'option' || card.figure?.state === 'waits' ? null : <Strips card={card} model={model} />}
          {tryOn?.kind !== 'tried' ? null : (
            // TM-27: the figure tried, as the person typed it, in place on its card (core's words for the edit on hover); core's own sentence
            // when the copy could not run; and the way back, which drops the try (nothing was saved). The person's act: ink, never Olumi's blue.
            <div className={`nodrag grid ${stack} rounded-md border border-panel-border bg-panel ${olumiLook ? 'ok-card-inset' : 'p-3'}`} data-card-try={id}>
              <Hover as="p" focusable={false} className={`${olumiLook ? lookType.cardFigure : /* @look-type-older */ typography.viewValue} text-text-header`} words={tryOn.words}>{WHAT_IF_COPY.trying(tryOn.typed)}<NotSavedTag id={id} newLook={olumiLook} /></Hover>
              {tryOn.said === null ? null : <p className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} text-text-body`} data-card-try-said={id}>{tryOn.said}</p>}
              <button type="button" onClick={clearWhatIf} data-testid={`card-try-back-${id}`}
                className={`${olumiLook ? `${chipTextChrome} ${lookType.controlCompact}` : /* @look-type-older */ controls.chipText} inline-flex w-fit cursor-pointer items-center text-text-body underline underline-offset-2 hover:text-text-header`}>{WHAT_IF_COPY.back(versionN)}</button>
            </div>
          )}
          {tryOn?.kind !== 'option' ? null : (
            // TM-27: the try's chance for this option under its saved one, in core's row words; core's words for the edit and the row on hover.
            <Hover as="p" focusable={false} className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} text-text-body`} words={`${tryOn.words}\n${tryOn.row.title}`} data-option-try={id}>
              {WHAT_IF_COPY.whatIf}: <span className={`${olumiLook ? lookType.cardFigure : /* @look-type-older */ 'font-medium'} text-text-header`} data-view={`whatif.${id}.chance`}>{tryOn.row.value}</span>
            </Hover>
          )}
          {card.family === 'option' ? <><OptionMarkLine card={id} />{setAside ? null : <ConditionalBar card={card} />}</> : null}
          {/* The team's revealed views, its evidence and core's strategy mark on the card they are about (./RevealMarks, ./strategy). */}
          <span className={`flex flex-wrap items-center ${stack} empty:hidden`}>
            {card.committed == null ? null : <Hover focusable={false} className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} text-text-light`} words={`Committed by: ${card.committed.by} · ${card.committed.at}`} data-committed={id}>Committed by: <span data-view={`${id}.committed.by`}>{card.committed.by}</span></Hover>}
            {/* K5 If it failed: one mark per Olumi failure story resting on this card, core's number with Olumi's glyph, the story on hover; on an
                option, the story most within the team's control, in core's words. All Olumi's (../k5.ts). */}
            {failedOf(card).map((f, j) => (
              <Hover focusable={false} key={`f${f.n}`} className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} text-info`} words={`${f.olumi.title} · ${f.title}`} aria-label={`${f.olumi.title} · ${f.title}`} data-failed={`${id}.${f.n}`}>
                <span data-view={`${id}.failed.${j}.olumi.glyph`}>{f.olumi.glyph}</span>{f.n}
              </Hover>
            ))}
            {(() => { const r = failedReasonOf(card); return r === null ? null : (
              <Hover focusable={false} className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} text-info`} words={`${r.olumi.title} · ${r.title}`} aria-label={`${r.olumi.title} · ${r.text} · ${r.title}`} data-failed-reason={id}>
                <span data-view={`${id}.failed_reason.olumi.glyph`}>{r.olumi.glyph}</span> <span data-view={`${id}.failed_reason.text`}>{r.text}</span>
              </Hover>
            ) })()}
            <CardViewInitials card={id} /><CardEvidenceMarks card={id} /><CardDisputeMark card={id} /><CommittedMark card={id} /><CardViewChips card={id} /><StrategyChips card={id} /></span>
          {/* The figure's ✎ takes a row of its own only where no line can carry it (DL-183). */}
          {editCue === null || cueOnLead || cueOnAuthor ? null : <span className="self-start">{editCue}</span>}
          {/* THE FOOT, ONE ROW OF MARKS (Detailed, 17 Nov; Paul: provenance as marks and colour, not sentences; text as icons with a hover). One order on
              both faces (C1, 20 Nov): the state marks (the kind's own icon: baseline, assumption, condition, limit; core's honesty marks; a change the frame
              does not say; the working), then the count badges (what core folded behind the card) and the pencil, then whose it is LAST at the right
              (Olumi's mark or a person's, both where mixed), core's author words its hover and name. */}
          <div className="ok-dt-foot">
            {actionStep}
            {card.family === 'option' && isBaseline(card) ? <BaselinePill id={id} /> : null}
            {shape?.shape === 'assumption' ? <KindTag id={id} model={model} /> : null}
            {card.family === 'condition' ? <ConditionTag id={id} /> : null}
            {dsKind === 'constraint' ? <LimitTag id={id} model={model} /> : null}
            {/* The state marks through the one list and the one "+N" overflow the Simple foot uses (marks.tsx CardMarks); "set aside" is said once, by its status line. */}
            <CardMarks card={card} taken={card.driver != null ? 1 : 0} omit={['set-aside']} />
            {changeOn === 'foot' ? changeMark : null}
            {viewNow === null ? null : <WorkedSteps view={viewNow} id={id} floating={olumiLook} />}
            {badge === null ? null : <BadgeCount cardId={id} badge={badge} at={id} />}
            {cueOnAuthor ? editCue : null}
            <span className="ok-dt-whose" data-core-author={id}><CardAuthorMark facts={authorFacts} /></span>
          </div>
          </>}
        </div>
      )}
    </BaseNode>
    </div>
  )
}
export const CoreCard = memo(CoreCardImpl)
