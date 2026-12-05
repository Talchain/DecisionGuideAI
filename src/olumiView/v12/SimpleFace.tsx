import { CardValueRow } from './inspect/ValueRow'
import { Fragment, useMemo, type ReactNode, type CSSProperties } from 'react'
import { isOlumiCoreLane } from '../../olumiCore/lane'
import { useAnchoredTip } from '../look/Tip'
import { Hover } from '../look/Hover'
import { ICONS } from '../look/icons'
import type { ViewCard, ViewModel, ViewRow } from '../client'
import { badgeFace, useBadgeChanges } from '../Badge'
import { measureQuestionOf } from '../reasoning/answer'
import { typography, lookType } from '../../styles/typography'
import { chanceForDots } from '../resultRange'
import { ChanceDots } from './scale/ChanceDots'
import { RangeBar } from './scale/RangeBar'
import { FigureEdit } from '../FigureEdit'
import { aimEditOf } from '../model/targets'
import { figureRange, isBaseline, limitLeadOf, withheldValues } from './contract'
import { cardKindOf, type CardKind } from './cards/kind'
import { GoalMeasureLine, waitingMeasureQuestion } from './cards/GoalMeasureLine'
import { optionLetters } from './cards/letters'
import { AdoptedLine, CardAuthorMark, BaselinePill, CardMarks, ChangeGlyph, ConditionTag, KindTag, LetterChip, LimitTag, OlumiAsksMark, StateMark, assumptionWords, cardMarksOf, limitWords } from './cards/marks'
import { authorFactsOf } from './cards/authorFacts'
import { chanceParts, headlineChanceRow, headlineWithheldRowIndex, noChanceLineOf, sharedNoChanceOf, tipsLineOf, unsizedWords, withheldCardIds } from './cards/words'
import { useWithheldRing } from './detailed/marks'
import { cardKind, cardTitle, needsOf } from './fields/fields'
import { aimOf, axisOf, fmt, pctOf, unitOf, type Axis } from './scale/axis'

/**
 * ONE TYPE SCALE ON A SIMPLE CARD (Paul, 17 Nov: no big bold text on a card): the title (BaseNode's) and the card's one headline, an option's
 * chance or an aim's bound, are 14 / 500 (`typography.viewValue`; design findings section 4: "one headline per card"); every other word on the
 * card is 12 / 400 (`typography.viewLabel`, the card's small text), a figure's digits tabular.
 */
const FIGURE = `${typography.viewLabel} tabular-nums`
/** Olumi's blue, the person's ink and the goal's colour: the board's own tokens. */

export type BandRow = { readonly option: string; readonly letter: string; readonly heading: string; readonly lo: number; readonly mid: number | null; readonly hi: number; readonly text: string; readonly olumi: boolean }

/** The option letters (A, B, ...) in the model's order (cards/letters.ts): a short name for a row, its heading on hover. */
/** The quiet status's least width on its line (DL BUILD 3, 1232: "n" / "o" beside "4 figures, 3 calculations"): grows from 7rem, never below. */
export const QUIET_BASIS = 'flex-[1_1_7rem]'
export const optionLetterOf =(model: ViewModel | null, id: string): string => optionLetters(model).get(id) ?? '·'

/** The served bands of one card (not the withheld ones) and the axis they share: axisOf / pctOf / unitOf (scale/axis.ts). */
type Bands = { readonly values: ReadonlyArray<NonNullable<ViewCard['values']>[number]>; readonly axis: Axis; readonly unit: string | null; readonly goal: number | null }
function bandsOf(card: ViewCard, model: ViewModel | null): Bands | null {
  const held = new Set(withheldValues(card).map((w) => w.option))
  const values = (card.values ?? []).filter((v) => !held.has(v.option) && Number.isFinite(v.p10) && Number.isFinite(v.p90))
  if (values.length === 0) return null
  const aim = model === null ? null : aimOf(model), unit = unitOf(card, aim)
  // The aim's own value, a gold tick, only where this card is the aim's quantity and the units match.
  const goal = aim !== null && aim.quantity === card.id && (unit === null || aim.unit === unit) ? aim.value : null
  const p50s = values.flatMap((v) => (v.p50 !== null && Number.isFinite(v.p50) ? [v.p50] : []))
  const axis = axisOf(Math.min(...values.map((v) => v.p10), ...p50s, 0), Math.max(...values.map((v) => v.p90), ...p50s, goal ?? -Infinity, 0))
  return { values, axis, unit, goal }
}

/**
 * The positions (0..100) of each option's modelled band on ONE true axis shared by the card's rows (v10 review item 5: the Detailed strips' own 0-based
 * axis, not min-to-max, so a small gap is a small gap), from the served p10 / p50 / p90. An option core withheld has no band: it is drawn as its own
 * row, with core's reason.
 */
export function bandRowsOf(card: ViewCard, model: ViewModel | null): readonly BandRow[] {
  const b = bandsOf(card, model)
  if (b === null) return []
  const at = (n: number): number => pctOf(b.axis, n)
  return b.values.map((v) => ({
    option: v.option, letter: optionLetterOf(model, v.option), heading: model?.cards.find((c) => c.id === v.option)?.heading ?? '',
    lo: at(Math.min(v.p10, v.p90)), mid: v.p50 === null ? null : at(v.p50), hi: at(Math.max(v.p10, v.p90)), text: v.text, olumi: v.olumi,
  }))
}

/** The axis ends (printed once, under the bars) and the gold goal tick's position, from the same axis as the bars; null where the card has no band. */
export function bandAxisOf(card: ViewCard, model: ViewModel | null): { readonly min: string; readonly max: string; readonly unit: string | null; readonly goalAt: number | null; readonly goal: number | null } | null {
  const b = bandsOf(card, model)
  return b === null ? null : { min: fmt(b.axis.min), max: fmt(b.axis.max), unit: b.unit, goalAt: b.goal === null ? null : pctOf(b.axis, b.goal), goal: b.goal }
}

/** The chance row's own value words for the headline's aim ("24%"), else null. Core's text, never formatted here. */
export function chanceWordsOf(card: ViewCard): string | null {
  const value = headlineChanceRow(card)?.value ?? ''
  return value !== '' ? value : null
}

export type SimpleFaceProps = {
  readonly card: ViewCard
  readonly model: ViewModel | null
  readonly olumiLook?: boolean
  /** Olumi's note sits beside this card (core's `next.at`): Olumi's mark in a ring here, the words in the panel. */
  readonly noted: boolean
  /** Core's own label for that step (`next.label`), the mark's name; the fixed name where core sends none. */
  readonly notedWords?: string | null
  readonly onOpenNote?: (opener: HTMLButtonElement) => void
  /** The card's kind, where the caller has worked it out with the whole View (cards/kind.ts); else read from the model here. */
  readonly kind?: CardKind
  /** The card's count and disagreement marks, plus the edit control in the older look. */
  readonly extra?: ReactNode
  readonly actionStep?: ReactNode
  /** The figure tried on a copy (What if), drawn in place of the saved figure with the saved one named beside it (CoreCard). */
  readonly trying?: ReactNode
  /** A full-width row under the foot (what the card rests on, v12/cards/RestsOn): its lines wrap within the card, never run out of it. */
  readonly below?: ReactNode
}

type FaceMarkKind = 'chance' | 'track' | 'bound'

export function FaceMark({ kind }: { kind: FaceMarkKind }): JSX.Element {
  return <span className={`ok-face-mark ok-face-mark-${kind}`} data-face-mark={kind} aria-hidden="true" />
}

const hoverLines = (...lines: (string | null | undefined)[]): string => lines.filter(Boolean).join('\n')

export function noResultWords(card: ViewCard): string {
  const { line, hover } = noChanceLineOf(card.headline!)
  const row = card.rows[headlineWithheldRowIndex(card)]
  return hoverLines(line, hover, row?.kind === 'none' ? row.tips : null)
}

export function waitingFigureWords(card: ViewCard): string {
  return hoverLines(card.figure?.text, card.figure?.title, ...needsOf(card).needs.map((need) => need.label))
}

export function sharedResultWords(headline: NonNullable<ViewCard['headline']>): string {
  return hoverLines(headline.text, noChanceLineOf(headline).hover)
}

type StateLine = { readonly text?: string; readonly title: string; readonly marks: Readonly<Record<string, string>>; readonly shape?: FaceMarkKind; readonly isValue?: true }

export function SimpleFace({ card, model, noted, notedWords, onOpenNote, olumiLook = false, kind = cardKindOf(card, model), extra, actionStep, trying, below }: SimpleFaceProps): JSX.Element {
  const id = card.id
  const words = chanceWordsOf(card), h = card.family === 'option' ? card.headline ?? null : null
  const limit = card.family === 'option' ? limitLeadOf(card) : null
  const description = cardTitle(card).description
  const chance = h?.state === 'chance' ? chanceParts(words ?? h.text) : null
  const hasQualifier = chance?.qualifier != null
  const shared = card.family === 'option' ? null : sharedNoChanceOf(model, id, 'typed')
  const bands = card.family === 'option' ? [] : bandRowsOf(card, model)
  const axisInfo = card.family === 'option' ? null : bandAxisOf(card, model)
  const axisUnit = axisInfo?.unit ?? (olumiLook && axisInfo !== null ? figureRange(card)?.unit || null : null)
  const held = card.family === 'option' ? [] : withheldValues(card)
  const lane = isOlumiCoreLane()
  const onFace = (element: ReactNode, record = card) => lane ? <CardValueRow card={record} face={id}>{element}</CardValueRow> : element
  const hasFigure = card.figure != null && card.figure.text !== ''
  const adopted = olumiLook && card.family === 'quantity' && card.adopted != null && trying === undefined ? <AdoptedLine adopted={card.adopted} /> : null
  const tight = olumiLook ? 'ok-card-gap-tight' : 'gap-1'
  const stack = olumiLook ? 'ok-card-gap-stack' : 'gap-2'
  const nameOf = (aid: string | null | undefined, own?: string) => own ?? (aid == null ? '' : model?.cards.find((c) => c.id === aid)?.heading ?? '')
  let visual: ReactNode = null
  let foldedTargetCue: ReactNode = null
  let targetWords: string | null = null
  let state: StateLine | null = null
  let withheldRows: readonly (ViewRow | undefined)[] = []
  const bound = card.bound
  const unmeasuredAim = olumiLook && (kind.shape === 'aim' || card.family === 'goal' || card.family === 'limit') &&
    (bound == null || bound.measured === false || bound.text === '')
  if (card.family === 'option') {
    // P1 (Paul, 28 Nov): on the Olumi look the chance block shares its line with the foot (flex-1, not a full row), so a foot mark adds no line.
    if (h?.state === 'chance' && chance !== null) {
      const row = headlineChanceRow(card)
      const qualifier = chance.qualifier !== null && !h.title.includes(chance.qualifier) ? chance.qualifier : null
      visual = (
        <Hover as="div" focusable={hasQualifier} className={`flex flex-wrap items-center ${olumiLook ? 'min-w-min ok-card-gap-chance flex-1' : 'min-w-0 basis-full gap-x-2 gap-y-1'}`}
          data-simple-face="chance" data-simple-qual={hasQualifier ? id : undefined}
          words={hasQualifier ? hoverLines(chance.head, qualifier, h.title, description) : h.title || h.text}>
          <p className={`${olumiLook ? lookType.cardFigure : /* @look-type-older */ typography.viewValue} min-w-0 break-words text-text-header`} data-simple-chance={id}>
            {chance.head}
            {row?.olumi == null ? null : <span data-view={`${id}.row.olumi`} />}
          </p>
          <ChanceDots chance={chanceForDots(row)} />
        </Hover>
      )
    } else if (h?.state === 'fixed') {
      state = { text: h.text, title: h.title || h.text, marks: { 'data-simple-face': 'fixed' } }
    } else if (h?.state === 'none' && sharedNoChanceOf(model, h.aim_id, 'typed') === null) {
      withheldRows = [card.rows[headlineWithheldRowIndex(card)]]
      // On the lane, the Sheet carries the withheld headline and the card has no result row.
      if (!lane || limit !== null) {
        const tip = tipsLineOf(card, h)
        state = {
          ...(limit === null ? { shape: 'chance' } : { text: limit.value, isValue: true }),
          title: limit === null ? noResultWords(card) : hoverLines(nameOf(limit.aim_id), limit.value, limit.title, noResultWords(card)),
          marks: {
            'data-simple-face': 'no-chance',
            'data-simple-state': id,
            ...(limit === null ? {} : { 'data-simple-limit': id }),
            ...(tip === null ? {} : {
              'data-view': `${id}.rows.${tip.i}.tips_face`,
              ...(tip.label === null ? {} : { 'data-simple-tips-whatif': id }),
              ...(tip.conditional ? { 'data-simple-tips-conditional': id } : {}),
            }),
          },
        }
      }
    }
  } else if (bands.length > 0 || held.length > 0) {
    const letters = optionLetters(model), headingOf = (option: string) => model?.cards.find((c) => c.id === option)?.heading ?? ''
    visual = (
      // ONE visual: each option's band is a thin bar of its own, stacked (up to 4, 4 px each) on the one shared axis; the letters and words are the hover.
      // The options core could not calculate are named by their letters after the bars (R6: no dashed track), core's reason the state line.
      <Hover as="div" focusable={false} className={`grid min-w-0 basis-full ${stack}`} data-simple-face="range" words={bands.length === 0 ? undefined : bands.map((b) => `${b.letter} ${b.heading} · ${b.text}`).join('\n')}>
        {bands.length === 0 ? null : (
          <div className={`relative grid ${olumiLook ? 'ok-card-band-gap' : 'gap-px'}`} data-simple-axis={id}>
            {axisInfo?.goalAt == null ? null : <i className="pointer-events-none absolute -top-[2px] -bottom-[2px] block w-0 border-l-2 ok-simple-goal-tick" style={{ '--chart-x': `${axisInfo.goalAt}%` } as CSSProperties} data-testid="simple-goal-tick" data-at={axisInfo.goal ?? undefined} />}
        {bands.slice(0, 4).map((b) => (
          <Hover as="div" focusable={false} key={b.option} words={`${b.heading} · ${b.text}`} className="flex items-center" data-simple-band={b.option}>
            <span className="relative block h-[4px] flex-1 rounded-full ok-simple-track" role="img" aria-label={`${b.heading} · ${b.text}`}>
              {b.hi > b.lo ? <i className={`absolute top-0 block h-full rounded-full ok-simple-band${b.olumi ? ' ok-simple-band-olumi' : ''}`} style={{ '--chart-x': `${b.lo}%`, '--chart-width': `${b.hi - b.lo}%` } as CSSProperties} data-band-from={b.lo.toFixed(1)} data-band-to={b.hi.toFixed(1)} /> : null}
              {b.mid === null ? null : <i className="absolute -top-[1px] block h-[6px] w-[2px] rounded-sm bg-text-header ok-simple-mid" style={{ '--chart-x': `${b.mid}%` } as CSSProperties} />}
            </span>
          </Hover>
        ))}
          </div>
        )}
        {axisInfo === null || bands.length === 0 ? null : (
          <div className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} flex justify-between ${stack} ${olumiLook ? '' : 'whitespace-nowrap'} text-text-light`} data-testid="simple-axis-ends">
            <span data-testid="simple-axis-min">{axisInfo.min}</span>
            <span className={olumiLook ? 'min-w-0 break-words text-right' : undefined} data-testid="simple-axis-max">{axisInfo.max}{axisUnit === null ? '' : ` ${axisUnit}`}</span>
          </div>
        )}
        {held.length === 0 ? null : (
          <Hover as="div" focusable={false} className="ok-withheld-row" data-simple-withheld-group={id} data-simple-withheld-why={held[0]!.option} words={held.map((w) => [headingOf(w.option), w.text].filter((x) => x !== '').join(' · ')).join('\n')}>
            {held.map((w) => (
              <Hover focusable={false} key={w.option} words={[headingOf(w.option), w.text].filter((x) => x !== '').join(' · ')} data-simple-withheld={w.option}>
                {letters.has(w.option) ? <LetterChip letter={letters.get(w.option)!} words={headingOf(w.option)} /> : null}
              </Hover>
            ))}
          </Hover>
        )}
      </Hover>
    )
  } else if (unmeasuredAim || bound != null) {
    // The folded bar keeps its editor on the aim, and its authorship travels to the aim's foot.
    const { bar, editTarget } = aimEditOf(model, card)
    const target = model?.edit_base == null ? null : editTarget
    const editor = target === null ? null : <FigureEdit id={target.id} edit={target.figure!.edit ?? null} place="view-aim" glyph words={false} />
    const question = unmeasuredAim ? (model === null ? null : measureQuestionOf(model, id)) : waitingMeasureQuestion(card, model)
    if (unmeasuredAim) {
      if (question === null) {
        foldedTargetCue = editor
        if (shared === null) targetWords = hoverLines(bound?.text, bound?.title)
      } else {
        visual = (
          <div className={`flex min-w-0 basis-full items-center ${tight}`} data-simple-face="target" data-simple-bound-state={id}>
            <GoalMeasureLine question={question} className={`${olumiLook ? lookType.cardLabel : /* @look-type-older */ typography.viewLabel} ok-quiet min-w-0 flex-1 break-words`} full />
            {editor}
          </div>
        )
      }
    } else if (bound != null && (bound.measured === false || shared !== null)) {
      visual = (
        <div className={`flex min-w-0 basis-full items-center ${tight}`} data-simple-face="target" data-simple-bound-state={id}>
          {shared !== null ? null : <Hover words={hoverLines(bound.text, bound.title)} className="inline-flex items-center">
            <FaceMark kind="bound" />
          </Hover>}
          {question !== null && bar === null ? null : editor}
          {question === null ? null : <GoalMeasureLine question={question} className="ok-quiet min-w-0 flex-1 break-words" />}
        </div>
      )
    } else if (bound != null) {
      const boundText = <span className="min-w-0 break-words text-text-header">{bound.text}</span>
      const quietBound = <span className="min-w-0 break-words">{bound.text}</span>
      visual = (
        <Hover focusable={false} as="div" words={bound.title || bound.text}
          className={bound.measured ? `${olumiLook ? lookType.cardFigure : /* @look-type-older */ typography.viewValue} ok-tone-goal flex min-w-0 basis-full items-center ${tight}` : `ok-quiet flex min-w-0 basis-full items-center ${tight}`}
          data-simple-face="target" data-simple-bound-state={bound.measured ? undefined : id}>
          {bound.measured ? <div className="ok-pill ok-bound min-w-0">
            {target === null ? boundText : lane ? onFace(boundText, target) : <FigureEdit id={target.id} edit={target.figure!.edit ?? null} place="view-aim" opener={boundText} />}
          </div> : <>
            {target === null ? quietBound : <FigureEdit id={target.id} edit={target.figure!.edit ?? null} place="view-aim" opener={quietBound} />}
          </>}
        </Hover>
      )
    }
  } else if (card.figure?.state === 'waits') {
    // The lane Sheet carries the wait and gap words. A shared aim mark still uses its existing wording.
    if (!lane || shared !== null) {
      state = { shape: 'track', title: waitingFigureWords(card), marks: { 'data-simple-face': 'pending', 'data-simple-pending': id } }
    }
  } else if (figureRange(card) !== null) {
    // A figure with a range: core's own words for the figure first, at rest (UI reviewer #27, 17 Nov: testers read the axis end "50,000 GBP" as a £30,000
    // limit), coloured by whose it is as the plain figure line is; the range bar under it, its end labels the axis only. Nothing is worked out here.
    const byOlumi = card.author?.by === 'olumi' || card.olumi !== null
    const words = card.figure?.text ?? ''
    visual = (
      <Hover focusable={false} words={card.figure?.title || words || undefined} className={`flex min-w-0 basis-full flex-col ${lane ? stack : tight}`} data-simple-scale={id}>
        {words === '' ? null : <div className={`${olumiLook ? lookType.cardFigure : FIGURE} ${!lane && byOlumi ? 'ok-tone-info' : 'ok-tone-ink'} min-w-0 break-words`} data-simple-figure-text={id}>{onFace(words)}</div>}
        {words === '' ? null : adopted}
        <RangeBar card={card} view={{ model }} showFlat={olumiLook} byOlumi={olumiLook ? byOlumi : undefined} ends={olumiLook} />
      </Hover>
    )
  } else if (hasFigure) {
    const estimate = card.olumi !== null && card.author?.by !== 'olumi'
    visual = <><Hover focusable={false} as="div" words={card.figure!.title !== '' ? card.figure!.title : card.figure!.text} className={`${olumiLook ? lookType.cardFigure : FIGURE} ${!lane && (card.author?.by === 'olumi' || estimate) ? 'ok-tone-info' : 'ok-tone-ink'} min-w-0 basis-full break-words`} data-simple-face="figure">{onFace(card.figure!.text)}</Hover>{adopted}</>
  } else if (card.figure != null && (!lane || shared !== null)) {
    const gap = unsizedWords(card)
    if (gap !== null) state = { shape: 'track', title: gap, marks: { 'data-simple-face': 'no-figure', 'data-unsized': id, 'data-unsized-words': id } }
  }
  if (shared !== null) {
    withheldRows = model!.cards
      .filter((c) => c.family === 'option' && c.headline?.aim_id === id)
      .map((c) => c.rows[headlineWithheldRowIndex(c)])
    state = {
      shape: 'chance',
      title: hoverLines(sharedResultWords(shared), state?.text, state?.title, card.bound?.text, card.bound?.title),
      marks: { 'data-simple-face': 'no-chance', 'data-simple-no-chance-once': id },
    }
  }
  if (trying !== undefined && card.family !== 'option') visual = <div className="min-w-0 basis-full">{trying}</div>
  // An option's other aims' gauges and its limits, the card's hover (the visual shows the headline's aim only): each result's name and short value, then core's
  // whole sentence for it (`title`) where core sends one, so a condition the sentence carries (a result that uses an approximate figure as given, 17 Nov) is
  // reachable here and not only the short value.
  const more = card.family !== 'option' ? [] : card.rows.filter((r) => (r.aim_id == null ? h === null : h === null || r.aim_id !== h.aim_id))
    .map((r) => {
      const row = r as { kind: string; aim_id?: string | null; aim?: string; value?: string; text?: string; state_text?: string; title?: string }
      if (limit !== null && row.kind === 'limit' && row.aim_id === limit.aim_id) {
        return hoverLines(nameOf(row.aim_id), row.value, row.title)
      }
      const short = `${nameOf(row.aim_id, row.aim)} ${row.kind === 'none' ? row.state_text ?? row.text ?? '' : row.value ?? ''}`.trim()
      return [short, row.title != null && row.title !== '' && row.title !== short ? row.title : null].filter((x) => x != null && x !== '').join('\n')
    })
    .filter((t) => t !== '')
  const baseline = card.family === 'option' && isBaseline(card)
  const assumption = kind.shape === 'assumption'
  const condition = card.family === 'condition'
  const limitMark = kind.shape === 'aim' && cardKind(card, model).aim === 'limit'
  const changed = card.change != null && card.change.kind !== 'added'
  const kindMeta = [
    ...(baseline ? [{ key: 'baseline', node: <BaselinePill id={id} />, words: ICONS['baseline-tag'].hover }] : []),
    ...(assumption ? [{ key: 'assumption', node: <KindTag id={id} model={model} />, words: assumptionWords(model) }] : []),
    ...(condition ? [{ key: 'condition', node: <ConditionTag id={id} />, words: ICONS['condition-tag'].hover }] : []),
    ...(limitMark ? [{ key: 'limit', node: <LimitTag id={id} model={model} />, words: limitWords(model) }] : []),
  ]
  const changeMeta = changed ? <ChangeGlyph card={card} /> : null
  const meta = olumiLook ? [
    ...kindMeta,
    ...cardMarksOf(card).map((m) => ({ key: `${m.id}${m.code ?? ''}`, node: <StateMark m={m} card={card} />, words: m.words })),
    ...(changeMeta === null ? [] : [{ key: 'change', node: changeMeta, words: card.change?.title }]),
  ] : []
  const badge = extra == null ? null : card.badge
  const { lines: changeLines } = useBadgeChanges(badge)
  const badgeWords = badge == null || meta.length === 0 || badge.proposed || changeLines.length > 0 ? null : hoverLines(badgeFace(badge) === null ? null : badge.words, badge.title) || badge.text
  // The card Tip holds the other results and the metadata hidden at rest.
  const cardWords = hoverLines(state === null && !hasQualifier ? description : null, targetWords, ...more,
    ...(olumiLook ? [...meta.slice(1).map((m) => m.words), badgeWords] : []))
  const authorFacts = useMemo(() => authorFactsOf(card, model), [card, model])
  const moreTip = useAnchoredTip(cardWords || undefined)
  const blockerIds = lane ? withheldCardIds(model, withheldRows) : []
  const ring = useWithheldRing(blockerIds)
  const ringOnCard = state === null && blockerIds.length > 0
  const moreHandlers = {
    ...moreTip.handlers,
    ...(ringOnCard ? {
      onPointerEnter: (e: Parameters<typeof moreTip.handlers.onPointerEnter>[0]) => { moreTip.handlers.onPointerEnter(e); ring.pointer.onPointerEnter() },
      onPointerLeave: () => { moreTip.handlers.onPointerLeave(); ring.pointer.onPointerLeave() },
    } : {}),
    onFocus: (e: Parameters<typeof ring.focus.onFocus>[0]) => { if (e.target === e.currentTarget) moreTip.handlers.onFocus(e); ring.focus.onFocus(e) },
    onBlur: (e: Parameters<typeof ring.focus.onBlur>[0]) => { moreTip.handlers.onBlur(); ring.focus.onBlur(e) },
  }
  const hasFoot = !olumiLook || meta.length > 0 || noted || authorFacts.length > 0 || extra != null || foldedTargetCue !== null || actionStep != null
  const belowRow = below == null ? null : <div className="min-w-0 basis-full" data-simple-below={id}>{below}</div>

  // A card core no longer holds as live (`status`, e.g. "ruled out") is marked for the look: its name draws in the light ink (olumiLook.css).
  return (
    <>
    <div className={`flex flex-wrap items-center ${olumiLook ? stack : 'gap-x-2 gap-y-2'}`} data-simple-card={id} data-simple-set-aside={card.status != null && card.status !== '' ? '' : undefined} data-simple-more={more.length === 0 ? undefined : more.length}
      data-simple-description={state === null && !hasQualifier && description !== null ? id : undefined}
      onClick={ringOnCard ? (e) => { if (e.target === e.currentTarget) ring.pointer.onClick() } : undefined}
      {...(cardWords === '' && !ringOnCard ? {} : { tabIndex: 0, 'aria-describedby': moreTip.describedBy, ...moreHandlers })}>
      {visual}
      {state === null ? null : (
        <Hover as="p" focusable={state.text === undefined || state.isValue === true}
          className={state.isValue ? `${olumiLook ? lookType.cardFigure : /* @look-type-older */ typography.viewValue} min-w-0 break-words text-text-header` : state.shape === 'track' ? 'min-w-0 basis-full' : state.shape === undefined ? `ok-quiet ok-two-lines min-w-0 ${QUIET_BASIS}` : 'inline-flex min-w-0 items-center'}
          words={hoverLines(state.title, description)} {...state.marks}
          {...(blockerIds.length === 0 ? {} : { ...ring.pointer, ...ring.focus })}>
          {state.shape === undefined ? state.text : <FaceMark kind={state.shape} />}
        </Hover>
      )}
      {olumiLook ? belowRow : null}
      {/* State marks, counts and the pencil come before authorship. */}
      {hasFoot ? <div className={`ml-auto flex flex-none items-center ${stack}${olumiLook ? ' w-full max-w-full flex-wrap justify-end self-end' : ''}`} data-simple-foot={id}>
        {actionStep}
        {olumiLook ? meta.map(({ key, node }, index) => (
          <span key={key} className="contents" data-simple-meta={index === 0 ? 'first' : 'more'}>{node}</span>
        )) : <>
          {kindMeta.map(({ key, node }) => <Fragment key={key}>{node}</Fragment>)}
          <CardMarks card={card} taken={card.driver != null ? 1 : 0} />
          {changeMeta}
        </>}
        {noted ? <OlumiAsksMark id={id} words={notedWords} onOpen={onOpenNote} /> : null}
        {extra}
        {foldedTargetCue}
        <CardAuthorMark facts={authorFacts} />
      </div> : null}
      {olumiLook ? null : belowRow}
    </div>
    {moreTip.tip}
    </>
  )
}
