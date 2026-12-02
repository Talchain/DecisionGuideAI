/**
 * "Olumi's question" card (17 Nov, calm panel mock v2, Paul; W3 24 Nov: the full list). At rest it is ONE row (Olumi's mark, the chosen question,
 * a chevron), with "N left to check" above it (18 Nov audit chat-2, chat-3: nothing open over the thread). Opened, it lists
 * EVERY question core serves, numbered, in core's order; a number chooses its question for the one answer box, the person's green "Use this" and
 * Skip as a neutral icon. Nothing is counted as answered: core serves no answer receipt here, and a question core has its answer for is simply no
 * longer served, so N is what is left. The four method icons are the composer's alone, never repeated here (Paul, 19 Nov).
 * The card is Olumi's (a panel with an --info border); every word of it is viewPanelBody.
 *
 * The questions are core's, in core's words, as `chatQuestionsAllOf` draws them (model.trial_questions first, then core's check-first-ordered
 * model.questions, else model.coaching_questions). Core serves no answer type, so a question that names a figure with its editor (`id` and `edit`) is answered in that figure's own
 * editor (`body`, ViewChat's QuestionLine: its own write), and every other question takes plain words. "Use this" sends the person's words,
 * and only those, through the conversation's own send path (`onAnswer`: the same `say` a typed message uses; core's question is never sent as
 * the person's); nothing else is sent. The
 * questions not shown stay in the page, hidden, in core's words.
 *
 * A draft belongs to ONE question of ONE scenario: it is kept under the scenario, the question's key and the question's exact words, so a
 * question core rewrites, or another scenario's question at the same place, never shows words typed for a different question (Codex, 17 Nov).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { controls } from '../../../styles/controls'
import { HIT_44 } from '../../../styles/hitArea'
import { OkIcon, OkIconButton } from '../../look/icons'
import { FoldChevron } from '../../look/FoldChevron'
import { HoverButton } from '../../look/Hover'
import { useLaneInspector } from '../edit/inspectorStore'
import { useViewStore } from '../../store'

/** `answers`: core's typed question id (question-answer CONTRACT §2) when core sent this question typed: the answer is bound to it by identity. */
type ChoiceId = 'c1' | 'c2' | 'c3'
export interface AskedQuestion {
  readonly key: string; readonly view: string; readonly text: string; readonly id: string | null; readonly edit: object | null; readonly answers?: string | null
  readonly choices?: readonly { id: ChoiceId; label: string; value?: number | null }[] | null
  readonly role?: 'value' | 'due' | 'measure' | 'route_time' | null
  readonly correctDuration?: boolean
}

export const USE_THIS = 'Use this'
/** Chrome words only: the box's prompt and the chevron's names. The question itself is core's. */
export const ANSWER_PLACEHOLDER = 'Your answer'
export const OPEN_ANSWER = 'Answer this question'
export const CLOSE_ANSWER = 'Close the answer box'
/** The green act: Olumi's green with an ink label (Paul, 17 Nov: no black buttons). Drawn only once there are words, so it is never seen disabled. */
const USE_CLASS = `${controls.chipText} font-medium inline-flex items-center ${controls.act}`

/** The identity of one question's draft: the scenario, the question's key and its exact words. */
export const draftKeyOf = (scope: string, q: Pick<AskedQuestion, 'key' | 'text'>): string => JSON.stringify([scope, q.key, q.text])

/** Question sets the person removed (Paul, 19 Nov: "not just collapse, but remove"): the card stays gone on this page, for this viewer, for
 *  exactly these questions in these words (draftKeyOf: scenario, key and text; Codex 11:15:52Z), and comes back for a new or reworded question.
 *  A targeted open restores the set. Page and session only: nothing is written to core or to storage. */
const removed = new Set<string>()
export const REMOVE_QUESTIONS = 'Remove these questions'
/** Tests only: forget every removal (the set lives for the page). */
export const resetRemovedQuestions = (): void => removed.clear()

export function OlumiAsks({ questions, scope, body, held, onAnswer, onChoose, defaultOpen = false, startKey = null }: {
  questions: readonly AskedQuestion[]
  /** The scenario these questions belong to (the View's id): part of every draft's identity. */
  scope: string
  /** A question's own words, or its figure's editor where core gives one (ViewChat's QuestionLine). */
  body: (q: AskedQuestion) => ReactNode
  /** Nothing is sent while a write holds the conversation. */
  held: boolean
  /** The person's words for this question, through the conversation's own send; true once sent. */
  onAnswer: (q: AskedQuestion, answer: string, notice?: (text: string | null) => void) => Promise<boolean>
  onChoose?: (q: AskedQuestion, choice: ChoiceId) => Promise<boolean>
  /** Opens at rest (the first screen's offer, DL 30 Nov); every other caller keeps the folded default. */
  defaultOpen?: boolean
  startKey?: string | null
}): JSX.Element | null {
  // The chosen question by its identity, not its place: core drops a question once it has its answer, so a place would skip the next one (buddy, 24 Nov).
  const [atKey, setAtKey] = useState<string | null>(startKey)
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({})
  const [correctionNotice, setCorrectionNotice] = useState<{ key: string; text: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [choosing, setChoosing] = useState<string | null>(null)
  const [openedBy, setOpenedBy] = useState<'toggle' | 'row' | null>(defaultOpen ? 'toggle' : null)
  const open = openedBy !== null
  const answerBox = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { if (openedBy === 'row') answerBox.current?.focus() }, [openedBy])
  const openAnswer = () => {
    if (open) answerBox.current?.focus()
    else setOpenedBy('row')
  }
  // PL 0544.2: a deadline's second meaning (c3) is shown only once its "Something else" (c2) was pressed on this question, on this page; never before.
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set())
  // One surface at a time (Paul, 19 Nov): a card's pop-over opening folds this answer box. What was typed stays in `drafts`, and the question stays as one row.
  const popover = useLaneInspector((s) => (s.current?.kind === 'details' ? s.current.n : null))
  useEffect(() => { if (popover !== null) setOpenedBy(null) }, [popover])
  const [, bump] = useState(0)
  const viewer = useViewStore((st) => st.view?.you_id ?? null)
  const n = questions.length
  const setKey = JSON.stringify([viewer, ...questions.map((x) => draftKeyOf(scope, x))])
  useLayoutEffect(() => {
    if (startKey === null) return
    setAtKey(startKey)
    setOpenedBy('row')
    if (removed.delete(setKey)) bump((x) => x + 1)
  }, [startKey, setKey])
  if (n === 0 || removed.has(setKey)) return null
  const found = atKey === null ? -1 : questions.findIndex((x) => x.key === atKey)
  const i = found >= 0 ? found : 0, q = questions[i]!
  const head = n === 1 ? 'Olumi’s question' : 'Olumi’s questions'
  const own = q.id !== null && q.edit !== null
  const canAnswer = !own && (q.role !== 'route_time' || (q.correctDuration && onChoose !== undefined))
  const mine = draftKeyOf(scope, q)
  const typed = drafts[mine] ?? ''
  const testid = (k: number) => (k === 0 ? 'view-model-question-text' : `view-model-question-text-${k}`)
  const use = async () => {
    if (sending || held || typed.trim() === '') return
    setSending(true)
    try {
      const note = (text: string | null) => setCorrectionNotice(text === null ? null : { key: mine, text })
      const wrote = await (q.correctDuration ? onAnswer(q, typed, note) : onAnswer(q, typed))
      if (wrote) { setDrafts((d) => ({ ...d, [mine]: '' })); setAtKey(q.correctDuration ? null : questions[i + 1]?.key ?? null) }
    } finally { setSending(false) }
  }
  const choose = async (choice: ChoiceId) => {
    if (onChoose === undefined || held || sending || choosing !== null) return
    setChoosing(mine)
    try {
      if (await onChoose(q, choice)) setAtKey(q.role === 'route_time' && choice === 'c2' ? null : questions[i + 1]?.key ?? null)
      else if (choice === 'c2' && q.choices?.some((c) => c.id === 'c3')) setRevealed((r) => new Set(r).add(mine))
    } finally { setChoosing(null) }
  }
  const shown = q.choices?.filter((c) => c.id !== 'c3' || revealed.has(mine)) ?? null
  return (
    <section className={`${typography.viewPanelBody} space-y-3 rounded-md border border-info/30 bg-panel p-3`} data-testid="view-model-question" aria-label={head} data-asked={i + 1} data-asked-of={n} data-open={open ? '' : undefined}>
      <p className="sr-only">{head}</p>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 flex-none"><OkIcon id="olumi-mark" size={14} decorative /></span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className={`${typography.viewPanelMeta} text-text-light`} data-testid="view-question-count">{n} left to check</p>
          {/* At rest the chosen question alone; open, every question core serves, numbered, in core's order (W3, 24 Nov). */}
          <ol className="space-y-1" data-testid="view-question-list">
            {questions.map((x, k) => (
              <li key={x.key} hidden={!open && k !== i}
                // `flex` would beat the base [hidden] rule (Tailwind preflight), so a folded row carries no display class at all (buddy, 24 Nov).
                className={!open && k !== i ? undefined : 'flex items-start gap-2'} aria-current={open && n > 1 && k === i ? 'step' : undefined}
                onClick={k !== i ? undefined : (e) => {
                  const target = e.target
                  if (!(target instanceof Element) || !e.currentTarget.contains(target) || target.closest('button, form')) return
                  e.currentTarget.querySelector<HTMLButtonElement>('[data-view] button')?.click()
                }}>
                {!open || n === 1 ? null : (
                  <button type="button" onClick={() => setAtKey(x.key)} aria-label={`Question ${k + 1} of ${n}`} data-testid={`view-question-pick-${k}`}
                    className={`${controls.chipIcon} ${HIT_44} mt-0.5 flex-none text-center ${k === i ? 'font-medium text-text-header' : 'text-text-light'}`}>{k + 1}</button>
                )}
                <div className={`min-w-0 flex-1${x.role === 'route_time' ? ' whitespace-pre-wrap' : ''}`} data-testid={testid(k)} data-view={x.view} data-question-id={x.id ?? undefined}>
                  {k !== i || own ? body(x) : (
                    <button type="button" onClick={openAnswer} aria-expanded={open} aria-controls="view-question-open"
                      className={`block w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-text-header${x.role === 'route_time' ? ' whitespace-pre-wrap' : ''}`}>{body(x)}</button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
        <HoverButton words={open ? CLOSE_ANSWER : OPEN_ANSWER} type="button" aria-expanded={open} aria-controls="view-question-open" aria-label={open ? CLOSE_ANSWER : OPEN_ANSWER} data-testid="view-question-toggle" onClick={() => setOpenedBy((by) => by === null ? 'toggle' : null)}
          className={`${controls.chipIcon} inline-flex flex-none items-center justify-center text-text-light hover:bg-panel-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}>
          <FoldChevron open={open} />
        </HoverButton>
        <OkIconButton id="cancel-close" tone="ghost" testid="view-question-remove" words={REMOVE_QUESTIONS}
          onClick={() => { removed.add(setKey); bump((x) => x + 1) }} />
      </div>
      {!open ? null : (
        <div id="view-question-open" className="space-y-3" data-testid="view-question-open">
          {q.answers == null || shown == null || onChoose === undefined || (held && choosing !== mine) ? null : (
            <div role="group" aria-label={q.text} aria-busy={choosing === mine} className="flex flex-wrap items-center gap-1">
              {shown.map(({ id, label }) => <button key={id} type="button" className={USE_CLASS} data-choice={id} disabled={sending || choosing !== null} onClick={() => void choose(id)}>{label}</button>)}
            </div>
          )}
          {!canAnswer ? null : (
            <textarea ref={answerBox} rows={2} value={typed} disabled={held || sending || choosing !== null} aria-label={q.correctDuration ? 'Corrected duration' : q.text}
              placeholder={q.correctDuration ? 'For example, 7 weeks' : ANSWER_PLACEHOLDER} data-testid="view-question-answer"
              onChange={(e) => { const v = e.target.value; setDrafts((d) => ({ ...d, [mine]: v })) }}
              className={`${typography.viewPanelBody} block w-full resize-none rounded-md border border-panel-border bg-panel px-2 py-1 text-text-body outline-none focus:border-text-light`} />
          )}
          {correctionNotice?.key === mine ? <p role="alert">{correctionNotice.text}</p> : null}
          <div className="flex flex-wrap items-center gap-1">
            {!canAnswer || typed.trim() === '' ? null : <button type="button" disabled={held || sending || choosing !== null} onClick={() => void use()} className={USE_CLASS} data-testid="view-question-use">{q.correctDuration ? 'Review correction' : USE_THIS}</button>}
            {i >= n - 1 ? null : <OkIconButton id="skip-question" tone="ghost" testid="view-question-skip" onClick={() => setAtKey(questions[i + 1]?.key ?? null)} />}
          </div>
        </div>
      )}
    </section>
  )
}
