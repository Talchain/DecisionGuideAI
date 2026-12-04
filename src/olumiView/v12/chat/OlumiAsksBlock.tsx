import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'
import { FigureEdit } from '../../FigureEdit'
import { chatQuestionsAllOf } from '../../layout'
import { OkIconButton } from '../../look/icons'
import { useViewStore } from '../../store'
import { draftKeyOf, type AskHandlers, useOlumiAsks } from './OlumiAsks'
import { clearQuestionAsk, useQuestionAsk } from './proposalAsk'

const PRIMARY = `${controls.chipText} font-medium ${controls.act}`
export const REMOVE_QUESTIONS = 'Remove these questions'
// Page and session only. Each removal belongs to one viewer and the exact questions Core served.
const removed = new Set<string>()
export const resetRemovedQuestions = (): void => removed.clear()

const focusAnswer = (block: HTMLElement) => {
  const control = block.querySelector<HTMLElement>('textarea:not(:disabled), input:not(:disabled), button:not(:disabled):not([data-testid="view-question-remove"])')
  const target = control ?? block
  target.focus({ preventScroll: true })
}

export function OlumiAsksBlock({ scope, held, visible, ...handlers }: AskHandlers & { scope: string; held: boolean; visible: boolean }) {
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
  const key = useQuestionAsk((s) => s.key)
  const revision = useQuestionAsk((s) => s.n)
  const block = useRef<HTMLElement>(null)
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
    if (block.current !== null) {
      block.current.scrollIntoView?.({ block: 'nearest' })
      focusAnswer(block.current)
    }
    clearQuestionAsk()
  }, [visible, key, revision, q?.key, requested, request, isRemoved, setKey])

  const restoreFocus = () => requestAnimationFrame(() => {
    if (!visible || useViewStore.getState().view?.id !== scope) return
    const active = document.activeElement
    if (active !== document.body && !block.current?.contains(active)) return
    if (block.current !== null) focusAnswer(block.current)
    else if (focusHome.current?.isConnected) focusHome.current.focus({ preventScroll: true })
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
    <section ref={block} tabIndex={-1} className={`${typography.viewPanelBody} relative rounded-md border border-panel-border bg-panel p-3`}
      data-testid="view-model-question" aria-label="Olumi asks" aria-busy={sending} onFocus={(e) => {
        const panel = e.currentTarget.closest('[data-testid="view-chat-float"]')
        focusHome.current = (panel ?? document).querySelector<HTMLElement>('#view-chat-text')
      }}>
      <div className="space-y-2">
        <h2 className={`${typography.viewPanelMeta} m-0 pr-8 font-medium text-text-header`}>Olumi asks</h2>
        <p className="m-0 whitespace-pre-wrap text-text-header" data-testid="view-model-question-text" data-view={q.view} data-question-id={q.id ?? q.answers ?? undefined}>{q.text}</p>
        {showFigure && q.id !== null ? (
          <FigureEdit key={mine} id={q.id} edit={q.edit} label="Answer" place="view-question" solid inlineAnswer disabled={disabled} onAnswerSaved={restoreFocus} />
        ) : null}
        {choices.length === 0 ? null : (
          <div role="group" aria-label={q.text} className="flex flex-wrap items-center gap-2">
            {choices.map(({ id, label }, index) => (
              <button key={id} type="button" className={index === 0 && !canType ? PRIMARY : `${controls.chipText} border border-panel-border text-text-body`}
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
      </div>
      <div className="absolute right-3 top-1.5">
        <OkIconButton id="cancel-close" tone="ghost" testid="view-question-remove" words={REMOVE_QUESTIONS}
          onClick={() => { removed.add(setKey); setRemovalRevision((n) => n + 1) }} />
      </div>
    </section>
  )
}
