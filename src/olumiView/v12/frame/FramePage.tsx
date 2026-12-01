import { Fragment, useRef, useState } from 'react'
import { barCardOf, chatQuestionsAllOf, drawKindOf } from '../../layout'
import { BODY, H, LABEL } from '../../../olumiCore/team/ui'
import { typography } from '../../../styles/typography'
import { requestAsk } from '../../../canvas/ui/inspector-v2/askSemantic'
import { OkIcon } from '../../look/icons'
import { Hover, HoverButton } from '../../look/Hover'
import type { View, ViewCard, ViewModel, ViewTurn } from '../../client'
import { askHandlersOf, QuestionLine, Words } from '../../ViewChat'
import { OlumiAsks } from '../chat/OlumiAsks'
import { richText } from '../chat/richText'
import { NodeShapeIndicator } from '../../../canvas/nodes/NodeShapeIndicator'
import { authorWordsOf, OlumiMark, PersonMark, whoseOf } from '../cards/marks'
import { VIEW_CHIP_CLASS, VIEW_CHIP_OUTLINE_CLASS, VIEW_CHIP_PRIMARY_CLASS } from '../../../v5/blocks/chipClass'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { targetCardOf } from '../../model/targets'
import { useModelEdit } from '../../model/editing'
import { useLaneInspector } from '../edit/inspectorStore'
import { findingOf as modelFindingOf } from '../contract'
import { FindingLine } from '../../FindingLine'
import { useFindingSurface } from '../../findingSurface'
import { withheldWords } from '../cards/words'
import { copyText } from './copyText'

/**
 * The Frame page (Paul, 19 Nov: "open on the question, with the aims beneath"; spec framing-20261119/mock/SPEC.md rows 1, 3, 4, 5, 8, 9 and "No model yet").
 * It reads the View's own fields and composes no sentence about the model: the question, each aim's and limit's own words, core's finding line and
 * the option names. Edit uses what the canvas uses (the details panel for a card; the composer, then the proposal path, for the question).
 * Attribution is per field: the card's `olumi` marks the card Olumi's; `bound.olumi` marks the bound alone; "yours" only where
 * neither is Olumi's, with core's `author.text` on hover. Two aims are two cards: they are never merged.
 */
/** Investor audit #2 (20 Nov: the chances sat behind the Results tab): a route says its chance at rest, core's headline words as its option card says them
 *  ("about 51% chance"), quiet beside its name. A withheld chance says nothing here: its reason is long and lives on the card. */
const shownChance = (c: ViewCard): NonNullable<ViewCard['headline']> | null => {
  const h = c.headline
  return h == null || h.text === '' || withheldWords(h) !== null ? null : h
}
/** What each chance is OF (Codex, 7923dd8c): core's run lead ("Chance of ‘…’, in this model on current information") once over the routes whose chance is the
 *  run's aim; a route whose chance is another aim's names that aim, by its card's own heading, on the route. Bound by id (`headline.aim_id`, `run.aim`). */
function routeChance(c: ViewCard, model: NonNullable<View['model']>): JSX.Element | null {
  const h = shownChance(c)
  if (h === null) return null
  const other = h.aim_id != null && h.aim_id !== (model.run?.aim ?? null) ? model.cards.find((x) => x.id === h.aim_id) ?? null : null
  return <span className="text-text-light" data-view={`${c.id}.headline.text`}> · {h.text}{other === null ? null : <> (<span data-view={`${other.id}.heading`}>{other.heading}</span>)</>}</span>
}
const runScoped = (c: ViewCard, model: NonNullable<View['model']>): boolean => { const h = shownChance(c); return h !== null && (h.aim_id == null || h.aim_id === (model.run?.aim ?? null)) }

export const FRAME_WORDS = {
  question: 'Question', edit: 'Edit', askChange: 'Ask Olumi to change it', matters: 'What matters', aims: 'Aims', limits: 'Limits', routes: 'Routes you could take', fullGraph: 'Full graph',
  inWords: 'kept in words', noModel: 'No model yet', build: 'Build a model from this',
  read: 'Olumi’s read', provisional: 'provisional', restsOn: 'Rests on', nextStep: 'Next step',
  copy: 'Copy to share', copied: 'Copied', ask: 'Ask Olumi', brief: 'Your brief', context: 'Model context',
} as const
export const moreCardsWords = (n: number): string => `${n} more ${n === 1 ? 'card' : 'cards'} in the full graph`

const CARD_BOX = 'grid gap-1 rounded-md border p-3'
const EDIT = `${typography.viewPanelMeta} inline-flex min-h-7 items-center gap-1 text-text-body underline underline-offset-2 hover:text-text-header focus-visible:outline-none focus-visible:ring-2`
const BTN = `${typography.viewPanelMeta} inline-flex min-h-7 items-center rounded-md border border-panel-border px-2 text-text-body hover:bg-panel-hover focus-visible:outline-none focus-visible:ring-2`
const OLDER_FOCUS = 'focus-visible:ring-info/50'
const LANE_BOX = 'grid min-w-0 content-start gap-2 rounded-md border bg-panel p-3'
const OLUMI_BORDER = 'border-solid border-info'

/** Core's finding words, verbatim: `run.most_likely.text`, else the head, label and text of `run.waits_on`. */
function findingOf(model: ViewModel): ReadonlyArray<{ at: string; text: string }> | null {
  const run = model.run
  if (run?.most_likely?.text.trim()) return [{ at: 'run.most_likely.text', text: run.most_likely.text }]
  const w = run?.waits_on
  const lines = w == null ? [] : (['head', 'label', 'text'] as const).flatMap((field) =>
    w[field].trim() ? [{ at: `run.waits_on.${field}`, text: w[field] }] : [])
  return lines.length === 0 ? null : lines
}

function Mark({ card, bound, path }: { card: ViewCard; bound: boolean; path?: boolean }): JSX.Element | null {
  if (path) {
    const whose = whoseOf(card)
    if (whose === null) return null
    const words = authorWordsOf(card)
    const at = `${card.id}.${card.author == null ? 'olumi.title' : 'author'}`
    return (
      <Hover words={words} wordsAt={at} data-view={at} role={words ? 'img' : undefined} aria-label={words ?? undefined}>
        {whose === 'person' ? null : <OlumiMark />}
        {whose === 'olumi' ? null : <PersonMark />}
      </Hover>
    )
  }
  const own = card.olumi != null, boundOwn = card.bound?.olumi != null
  if (bound) return boundOwn ? <OlumiMark words={card.bound!.olumi!.title} /> : null
  if (own) return <OlumiMark words={card.olumi!.title} />
  // "Yours" only where neither the card nor its bound is Olumi's; core's author words on hover.
  return boundOwn ? null : <PersonMark words={card.author?.text ?? null} />
}

function Aim({ card, onEdit, lane }: { card: ViewCard; onEdit: (() => void) | null; lane: boolean }): JSX.Element {
  const own = card.olumi != null
  const b = card.bound
  return (
    <li className={`${CARD_BOX} ${own ? lane ? OLUMI_BORDER : 'border-dashed border-info' : 'border-panel-border'}`} data-testid={`frame-card-${card.id}`} data-olumi-card={own ? '' : undefined}>
      <div className="flex items-start gap-1.5">
        <span className={`${BODY} min-w-0 flex-1 break-words`} data-frame="heading"><span data-view={`${card.id}.${own ? 'olumi.title' : 'author.text'}`}><Mark card={card} bound={false} /></span> <span data-view={`${card.id}.heading`}>{card.heading}</span></span>
        {onEdit === null ? null : <button type="button" className={lane ? VIEW_CHIP_CLASS : `${EDIT} ${OLDER_FOCUS}`} data-testid={`frame-edit-${card.id}`} data-view={`${card.id}.heading`} aria-label={`${FRAME_WORDS.edit}: ${card.heading}`}
          onClick={onEdit}>{FRAME_WORDS.edit}</button>}
      </div>
      {b == null ? null : <Hover className={`${BODY} text-text-light`} data-frame="bound" words={b.title} wordsAt={`${card.id}.bound.title`}><span data-view={`${card.id}.bound.text`}>{b.text}</span><span data-view={`${card.id}.bound.olumi.title`}><Mark card={card} bound /></span></Hover>}
    </li>
  )
}

/** `editOf`: an aim's own edit action, the one its row in Model context has (the owner's figure editor where they may edit it, else its details). An aim on the path is not
 *  repeated there, so its Edit is drawn here instead (PL 1142: the owner's route "Question → Edit beside the aim" is kept). */
function ReasoningPath({ cards, model, editOf }: { cards: ViewCard[]; model: ViewModel; editOf: (card: ViewCard) => (() => void) | null }): JSX.Element | null {
  if (cards.length === 0) return null
  return (
    <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row" data-testid="frame-path" data-view="model.cards">
      {cards.map((card, i) => {
        const prev = cards[i - 1]?.id
        const own = card.olumi != null || whoseOf(card) === 'olumi', edit = card.family === 'goal' ? editOf(card) : null
        return (
          <Fragment key={card.id}>
            {model.links.map((link, index) => {
              const forward = link.from === prev && link.to === card.id
              if (!forward && !(link.to === prev && link.from === card.id)) return null
              return (
                <Hover key={index} words={link.title} wordsAt={`model.links.${index}.title`} data-view={`model.links.${index}`}
                  className="inline-flex shrink-0 rotate-90 self-center text-text-light sm:rotate-0"
                  data-testid="frame-path-link" data-from={link.from} data-to={link.to}>
                  <OkIcon id={forward ? 'model-link-to' : 'model-link-from'} size={16} decorative inherit />
                </Hover>
              )
            })}
            <div className={`${LANE_BOX} flex-1 ${own ? OLUMI_BORDER : 'border-panel-border'}`} data-testid="frame-path-card" data-card-id={card.id}>
              <div className="flex items-center justify-between gap-1">
                <NodeShapeIndicator nodeKind={drawKindOf(card, model)} size={14} />
                <Mark card={card} bound={false} path />
              </div>
              <h3 className={`${typography.viewPanelHeadline} m-0 break-words ${own ? 'text-info' : 'text-text-header'}`} data-view={`${card.id}.heading`}>{card.heading}</h3>
              {edit === null ? null : <button type="button" className={`${VIEW_CHIP_CLASS} self-start`} data-testid={`frame-edit-${card.id}`} data-view={`${card.id}.heading`}
                aria-label={`${FRAME_WORDS.edit}: ${card.heading}`} onClick={edit}>{FRAME_WORDS.edit}</button>}
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

function RestsOn({ option }: { option: ViewCard | undefined }): JSX.Element | null {
  const entries = option?.rests_on?.filter((item) => item.label?.trim()) ?? []
  if (option === undefined || entries.length === 0) return null
  return (
    <section className={`${LANE_BOX} border-panel-border`}>
      <h3 className={H}>{FRAME_WORDS.restsOn}</h3>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {entries.map((item) => {
          const at = `${option.id}.rests_on.${item.id}`
          return (
            <li key={item.id} className={`${BODY} min-w-0 rounded-md border px-2 py-1 ${item.whose === 'theirs' ? 'border-panel-border' : OLUMI_BORDER}`}>
              <Hover words={item.author} wordsAt={`${at}.author`} className="inline-flex items-center gap-1">
                {item.whose === 'theirs' ? null : <OlumiMark />}
                {item.whose === 'olumi' ? null : <PersonMark />}
                <span className="min-w-0 break-words" data-view={`${at}.label`}>{item.label}</span>
              </Hover>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type Next = NonNullable<NonNullable<ViewTurn['answer']>['next']>

function NextStep({ next, at }: { next: Next; at: string }): JSX.Element | null {
  const [copiedText, setCopiedText] = useState<string | null>(null)
  const fallback = useRef<HTMLTextAreaElement>(null)
  const parts = next.text ?? []
  const plain = parts.map((part) => 'text' in part ? part.text : '').join('')
  const hasText = plain.trim() !== ''
  const hasLabel = Boolean(next.label?.trim())
  if (!hasText && !hasLabel) return null
  return (
    <section className={`${LANE_BOX} ${OLUMI_BORDER}`}>
      <h3 className={H}>{FRAME_WORDS.nextStep}</h3>
      {hasLabel ? <p className={`${typography.viewPanelHeadline} m-0 break-words text-text-header`} data-view={`${at}.label`}>{next.label}</p> : null}
      {hasText ? <>
        <p className={`${BODY} whitespace-pre-wrap break-words`} data-view={`${at}.text`}><Words parts={parts} at={`${at}.text`} /></p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={VIEW_CHIP_PRIMARY_CLASS} aria-live="polite"
            onClick={async () => { setCopiedText(await copyText(plain, fallback.current) ? plain : null) }}>{copiedText === plain ? FRAME_WORDS.copied : FRAME_WORDS.copy}</button>
          <button type="button" className={VIEW_CHIP_OUTLINE_CLASS}
            onClick={() => requestAsk({ text: plain, label: plain, source: 'frame' })}>{FRAME_WORDS.ask}</button>
        </div>
        <textarea ref={fallback} hidden readOnly value={plain} aria-label={FRAME_WORDS.nextStep}
          className={`${BODY} w-full rounded-md border border-field bg-panel p-2`} data-view={`${at}.text`} />
      </> : null}
    </section>
  )
}

export function FramePage({ view, onClose }: { view: View; onClose: () => void }): JSX.Element | null {
  const model = view.model
  const surface = useFindingSurface()
  const { base } = useModelEdit()
  const lane = isOlumiCoreLane()
  const focus = lane ? 'focus-visible:ring-text-header' : OLDER_FOCUS
  if (model == null) return null
  const aimEdit = (card: ViewCard): (() => void) | null => {
    const bar = barCardOf(model, card.id)
    const target = bar === null ? targetCardOf(model, card) : bar.figure?.edit == null ? null : bar
    const openDetails = () => {
      const opened = useLaneInspector.getState().show({ kind: 'details', target: { kind: 'card', id: card.id } })
      if (lane && opened) onClose()
    }
    return !lane || target === null ? openDetails : base === null ? null : () => {
      if (useLaneInspector.getState().openFigure({ kind: 'card', id: target.id })) onClose()
    }
  }
  const renderAim = (card: ViewCard) => <Aim key={card.id} card={card} onEdit={aimEdit(card)} lane={lane} />
  const q = model.question
  const aims = model.cards.filter((c) => c.family === 'goal'), limits = model.cards.filter((c) => c.family === 'limit'), routes = model.cards.filter((c) => c.family === 'option')
  const more = model.cards.length - aims.length - limits.length - routes.length
  const currentFinding = modelFindingOf(model)
  const editQuestion = () => { if (q.text.trim() !== '') requestAsk({ text: q.text, label: q.text, source: 'frame' }) }
  const question = !q.text?.trim() ? null : (
    <section className="grid min-w-0 gap-2" aria-label={FRAME_WORDS.question}>
      <div className="flex items-start gap-2">
        <h2 className={`${typography.viewPanelBody} m-0 min-w-0 flex-1 break-words font-medium text-text-header`} data-testid="frame-question" data-view="model.question.text">{q.text}</h2>
        {model.cards.length === 0 ? null : <HoverButton type="button" className={`${lane ? VIEW_CHIP_CLASS : EDIT} ${focus}`} data-testid="frame-edit-question" words="Puts the question in the message box, for you to finish and send" onClick={editQuestion}>{FRAME_WORDS.askChange}</HoverButton>}
      </div>
    </section>
  )
  const renderFinding = () => {
    if (currentFinding !== null) {
      return surface === 'frame' ? <div data-view="run.finding"><FindingLine model={model} at="frame" /></div> : null
    }
    const finding = findingOf(model)
    return finding === null ? null : (
      <p className={`${BODY} whitespace-pre-wrap break-words`} data-testid="frame-finding">
        {finding.map(({ at, text }, i) => <Fragment key={at}>{i === 0 ? null : ' '}<span data-view={at}>{text}</span></Fragment>)}
      </p>
    )
  }
  const renderRoutes = (shown: ViewCard[]) => shown.length === 0 ? null : (
    <section className="grid min-w-0 gap-2" aria-label={FRAME_WORDS.routes}>
      <h3 className={H}>{FRAME_WORDS.routes}</h3>
      {model.run?.lead == null || !shown.some((c) => runScoped(c, model)) ? null : <p className={`${typography.viewPanelMeta} m-0 break-words text-text-light`} data-view="run.lead">{model.run.lead}</p>}
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="frame-routes">
        {shown.map((c) => <li key={c.id} className={`${BODY} min-w-0 break-words rounded-md border px-2 py-1 ${c.olumi != null ? lane ? OLUMI_BORDER : 'border-dashed border-info' : 'border-panel-border'}`} data-testid={`frame-route-${c.id}`}>{c.olumi != null ? <><span data-view={`${c.id}.olumi.title`}><OlumiMark words={c.olumi.title} /></span> </> : null}<span data-view={`${c.id}.heading`}>{c.heading}</span>{routeChance(c, model)}</li>)}
      </ul>
    </section>
  )
  const graph = (count: number) => (
    <div className="flex flex-wrap items-center gap-3">
      {count > 0 ? <span className={`${BODY} text-text-light`} data-testid="frame-more" data-view="model.cards">{moreCardsWords(count)}</span> : null}
      <button type="button" className={`${lane ? VIEW_CHIP_OUTLINE_CLASS : BTN} ${focus}`} data-testid="frame-full-graph" onClick={onClose}><OkIcon id="show-in-workspace" size={14} decorative inherit className="mr-1" />{FRAME_WORDS.fullGraph}</button>
    </div>
  )
  if (lane && model.cards.length > 0) {
    let answerIndex = (view.chat?.length ?? 0) - 1
    while (answerIndex >= 0 && view.chat[answerIndex]?.answer == null) answerIndex--
    const turn = view.chat?.[answerIndex]
    const answer = turn?.answer
    const at = `chat.${answerIndex}.answer`
    const opening = answer?.lead?.opening
    const next = answer?.next
    const offers = chatQuestionsAllOf(model).filter((q) => q.choices != null)
    const about = [...new Set(next?.about)].flatMap((id) => model.cards.find((card) => card.id === id) ?? [])
    const firstAim = aims[0]
    const path = [
      ...about.filter((card) => card.family === 'option'),
      ...about.filter((card) => card.family !== 'option' && card !== firstAim),
      ...(about.length > 0 && firstAim !== undefined ? [firstAim] : []),
    ]
    const onPath = new Set(path.map((card) => card.id))
    const otherAims = aims.filter((card) => !onPath.has(card.id))
    const otherRoutes = routes.filter((card) => !onPath.has(card.id))
    // The brief lives once, in Core's top-level `brief` (+ brief_by). Never a chat item: a model built from the conversation
    // starts its chat with the host's build line (L47b; the 1 Dec UI defect).
    const brief = typeof view.brief === 'string' ? view.brief : null
    return (
      <div className="mx-auto grid w-full gap-3 px-4 pb-4 pt-16 lg:px-6" data-testid="frame-page">
        {opening?.trim() ? (
          <section className={`${LANE_BOX} ${OLUMI_BORDER}`} data-testid="frame-read">
            <div className="flex items-center gap-2 text-info">
              <OlumiMark />
              <h2 className={`${typography.viewPanelHeading} m-0`}>{FRAME_WORDS.read}</h2>
              <span className={typography.viewPanelMeta}>{FRAME_WORDS.provisional}</span>
            </div>
            <p className={`${typography.viewPanelHeadline} m-0 line-clamp-3 whitespace-pre-wrap break-words text-text-header`} data-view={`${at}.lead.opening`}>{richText(opening)}</p>
          </section>
        ) : null}
        {renderFinding()}
        <ReasoningPath cards={path} model={model} editOf={aimEdit} />
        <div className="grid grid-flow-row gap-3 empty:hidden lg:grid-flow-col lg:auto-cols-fr">
          <RestsOn option={path.find((card) => card.family === 'option')} />
          {next == null ? null : <NextStep key={turn?.id} next={next} at={`${at}.next`} />}
          {offers.length === 0 ? null : (
            <OlumiAsks key={view.id} scope={`frame:${view.id}`} questions={offers} held={false}
              body={(q) => <QuestionLine text={q.text} id={q.id} edit={q.edit as { prompt: string; ask: string } | null} />}
              defaultOpen {...askHandlersOf(model.edit_base)} />
          )}
        </div>
        <div className="grid items-start gap-3 lg:grid-flow-col lg:auto-cols-fr">
          {!brief?.trim() ? null : (
            <details className={`group ${LANE_BOX} border-panel-border`}>
              <summary className={`${H} cursor-pointer`}>
                {FRAME_WORDS.brief}
                <span className={`${BODY} mt-2 line-clamp-6 whitespace-pre-wrap break-words font-normal group-open:line-clamp-none`} data-view="brief">{brief}</span>
              </summary>
            </details>
          )}
          <section className={`${LANE_BOX} border-panel-border`}>
            <h2 className={H}>{FRAME_WORDS.context}</h2>
            {question}
            {otherAims.length === 0 ? null : <div className="grid gap-1"><span className={LABEL}>{FRAME_WORDS.aims}</span><ul className="m-0 grid list-none gap-2 p-0" data-testid="frame-aims">{otherAims.map(renderAim)}</ul></div>}
            {renderRoutes(otherRoutes)}
            {graph(model.cards.length - onPath.size - otherAims.length - otherRoutes.length)}
          </section>
        </div>
      </div>
    )
  }
  return (
    <div className="mx-auto grid max-w-[880px] gap-4 px-6 pb-12 pt-16" data-testid="frame-page">
      {question}
      {model.cards.length === 0 ? (
        <section className="grid gap-2" data-testid="frame-no-model">
          <p className={H}>{FRAME_WORDS.noModel}</p>
          <div><button type="button" className={`${lane ? VIEW_CHIP_OUTLINE_CLASS : BTN} ${focus}`} data-testid="frame-build" onClick={() => { onClose(); editQuestion() }}>{FRAME_WORDS.build}</button></div>
        </section>
      ) : (
        <>
          {aims.length + limits.length === 0 ? null : (
            <section className="grid gap-4" aria-label={FRAME_WORDS.matters}>
              <h3 className={H}>{FRAME_WORDS.matters}</h3>
              {aims.length === 0 ? null : <div className="grid gap-2"><span className={LABEL}>{FRAME_WORDS.aims}</span><ul className="m-0 grid list-none gap-3 p-0" data-testid="frame-aims">{aims.map(renderAim)}</ul></div>}
              {limits.length === 0 ? null : <div className="grid gap-2"><span className={LABEL}>{FRAME_WORDS.limits}</span><ul className="m-0 grid list-none gap-3 p-0" data-testid="frame-limits">{limits.map(renderAim)}</ul></div>}
            </section>
          )}
          {renderFinding()}
          {renderRoutes(routes)}
          {graph(more)}
        </>
      )}
    </div>
  )
}
