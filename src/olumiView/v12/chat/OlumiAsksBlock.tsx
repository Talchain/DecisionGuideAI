import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWriteSending } from '../../../olumiCore/team/writes'
import { controls, chipTextChrome } from '../../../styles/controls'
import { lookType } from '../../../styles/typography'
import { PanelSection } from '../../ds/panel'
import { FigureEdit } from '../../FigureEdit'
import { chatQuestionsAllOf } from '../../layout'
import { FoldChevron } from '../../look/FoldChevron'
import { OkIconButton } from '../../look/icons'
import { editKey } from '../../model/editing'
import { useViewStore } from '../../store'
import { draftKeyOf, type AskHandlers, useOlumiAsks } from './OlumiAsks'
import { clearQuestionAsk, useQuestionAsk } from './proposalAsk'

const PRIMARY = `${chipTextChrome} ${lookType.action} ${controls.act}`
export const REMOVE_QUESTIONS = 'Remove these questions'
// Page and session only. Each removal belongs to one viewer and the exact questions Core served.
const removed = new Set<string>()
export const resetRemovedQuestions = (): void => removed.clear()

const focusAnswer = (block: HTMLElement) => {
  const control = block.querySelector<HTMLElement>('textarea:not(:disabled), input:not(:disabled), button:not(:disabled):not([data-testid="view-question-remove"]):not([data-testid="view-question-toggle"])')
  const target = control ?? block
  target.focus({ preventScroll: true })
}

export function OlumiAsksBlock({ scope, held, visible, ...handlers }: AskHandlers & { scope: string; held: boolean; visible: boolean }) {
  const sid = useViewStore((s) => s.sid)
  const viewer = useViewStore((s) => s.view?.you_id ?? null)
  const typedQuestions = useViewStore((s) => s.view?.model?.questions)
  const trialQuestions = useViewStore((s) => s.view?.model?.trial_questions)
  const legacyQuestions = useViewStore((s) => s.view?.model?.coaching_questions)
  const canOpenSize = useViewStore((s) => s.view?.model?.edit_base != null)
  const questions = useMemo(() => chatQuestionsAllOf({
    ...(typedQuestions === undefined ? {} : { questions: typedQuestions }),
    ...(trialQuestions === undefined ? {} : { trial_questions: trialQuestions }),
    ...(legacyQuestions === undefined ? {} : { coaching_questions: legacyQuestions }),
  }), [typedQuestions, trialQuestions, legacyQuestions])
  const setKey = JSON.stringify([viewer, ...questions.map((q) => draftKeyOf(scope, q))])
  const isRemoved = removed.has(setKey)
  const [, setRemovalRevision] = useState(0)
  const { q, open, mine, choices, hasFigure, canType, typed, draft, request, submit, sending, notice } = useOlumiAsks(questions, scope, held, handlers)
  const figureId = hasFigure ? q?.id : null
  const figureSending = useWriteSending(editKey.figure(sid, figureId ?? ''))
  const [expanded, setExpanded] = useState(false)
  const keepExpanded = sending || figureSending || notice !== null
  const bodyOpen = expanded || keepExpanded
  const bodyId = useId()
  const key = useQuestionAsk((s) => s.key)
  const revision = useQuestionAsk((s) => s.n)
  const block = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const focusOnExpand = useRef(false)
  const focusHome = useRef<HTMLElement | null>(null)
  const requested = open.some((item) => item.key === key)
  useLayoutEffect(() => {
    if (!visible || key === null || !requested) return
    if (isRemoved) {
      removed.delete(setKey)
      setRemovalRevision((n) => n + 1)
      return
    }
    if (q?.key !== key) { request(key); return }
    if (!expanded) { setExpanded(true); return }
    if (block.current !== null) {
      block.current.scrollIntoView?.({ block: 'nearest' })
      focusAnswer(block.current)
    }
    clearQuestionAsk()
  }, [visible, key, revision, q?.key, requested, request, isRemoved, setKey, expanded])
  useLayoutEffect(() => {
    if (!bodyOpen || !focusOnExpand.current) return
    focusOnExpand.current = false
    if (block.current !== null) focusAnswer(block.current)
  }, [bodyOpen])

  const restoreFocus = () => requestAnimationFrame(() => {
    if (!visible || useViewStore.getState().view?.id !== scope) return
    const active = document.activeElement
    if (active !== document.body && !block.current?.contains(active)) return
    if (block.current !== null) {
      if (body.current?.hidden === false) focusAnswer(block.current)
    } else if (focusHome.current?.isConnected) focusHome.current.focus({ preventScroll: true })
  })
  const send = async (choice?: Parameters<typeof submit>[0]) => {
    const restore = block.current?.contains(document.activeElement) === true
    await submit(choice)
    if (restore) restoreFocus()
  }

  if (q === undefined || isRemoved) return null
  const disabled = held || sending
  const showFigure = q.id !== null && hasFigure && (q.edit?.route !== 'size' || canOpenSize)
  return (
    <PanelSection lane frame headingLevel="h2" sectionRef={block} tabIndex={-1}
      data-testid="view-model-question" aria-label="Olumi asks" aria-busy={sending} onFocus={(e) => {
        const panel = e.currentTarget.closest('[data-testid="view-chat-float"]')
        focusHome.current = (panel ?? document).querySelector<HTMLElement>('#view-chat-text')
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !bodyOpen || keepExpanded || body.current?.querySelector('[role="alert"]')) return
        event.preventDefault()
        setExpanded(false)
        block.current?.querySelector<HTMLButtonElement>('[data-testid="view-question-toggle"]')?.focus({ preventScroll: true })
      }}
      heading={<button type="button" aria-expanded={bodyOpen} aria-controls={bodyId}
        aria-disabled={keepExpanded || undefined} data-testid="view-question-toggle"
        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-text-header"
        onClick={(e) => {
          if (keepExpanded) return
          if (bodyOpen) {
            // FigureEdit owns its error. Keep the editor visible while it is showing one.
            if (body.current?.querySelector('[role="alert"]')) return
            setExpanded(false)
            e.currentTarget.focus({ preventScroll: true })
          } else {
            focusOnExpand.current = true
            setExpanded(true)
          }
        }}>
        <span className={`${lookType.meta} shrink-0 ${bodyOpen ? 'text-text-header' : 'text-text-light'}`}>Olumi asks</span>
        {bodyOpen ? null : <span className={`${lookType.body} min-w-0 flex-1 whitespace-normal break-words text-text-header`}>{q.text}</span>}
        <FoldChevron open={bodyOpen} className="text-text-light" />
      </button>}
      action={<OkIconButton id="cancel-close" tone="ghost" testid="view-question-remove" words={REMOVE_QUESTIONS}
          onClick={() => { removed.add(setKey); setRemovalRevision((n) => n + 1) }} />}
      bodyRef={body} bodyProps={{ id: bodyId, hidden: !bodyOpen }}>
      <p className={`m-0 ${lookType.body} whitespace-pre-wrap text-text-header`} data-testid="view-model-question-text" data-view={q.view} data-question-id={q.id ?? q.answers ?? undefined}>{q.text}</p>
      {showFigure && q.id !== null ? (
        <FigureEdit key={mine} id={q.id} edit={q.edit} label="Answer" place="view-question" solid inlineAnswer disabled={disabled} onAnswerSaved={restoreFocus} />
      ) : null}
      {choices.length === 0 ? null : (
        <div role="group" aria-label={q.text} className="flex flex-wrap items-center gap-2">
          {choices.map(({ id, label }) => (
            <button key={id} type="button" className={`${chipTextChrome} ${lookType.control} border border-panel-border text-text-body`}
              data-choice={id} disabled={disabled} onClick={() => void send(id)}>{label}</button>
          ))}
        </div>
      )}
      {!canType ? null : (
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
          <textarea rows={2} value={typed} disabled={disabled} aria-label={q.correctDuration ? 'Corrected duration' : q.text}
            data-testid="view-question-answer" onChange={(e) => draft(e.target.value)}
            className="min-w-0 flex-1 resize-none rounded-md border border-panel-border bg-panel px-2 py-1 text-text-body focus-visible:ring-2 focus-visible:ring-text-header" />
          <button type="submit" disabled={disabled || typed.trim() === ''} className={PRIMARY} data-testid="view-question-use">{q.correctDuration ? 'Review correction' : 'Answer'}</button>
        </form>
      )}
      {notice === null ? null : <p role="alert">{notice}</p>}
    </PanelSection>
  )
}
