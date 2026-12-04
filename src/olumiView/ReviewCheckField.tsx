import { useId, useLayoutEffect, useRef } from 'react'
import { Button } from '../components/ui/Button'
import { controls } from '../styles/controls'
import { lookType } from '../styles/typography'
import type { View } from './client'
import { consumeReviewCheckHandoff, edit, remove, reviewDraftOf, save, useReviewCheck } from './reviewCheck'

export function ReviewCheck({ draftKey, check, footOpen }: {
  draftKey: string
  check: NonNullable<View['review_check']>
  footOpen?: boolean
}): JSX.Element {
  const { text, editing, saving, receipt, savedId, acked } = useReviewCheck(() => reviewDraftOf(draftKey))
  const handoff = useReviewCheck((s) => s.handoff?.key === draftKey ? s.handoff : null)
  const fieldId = useId()
  const hintId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const focusEditor = useRef(false)
  const returnFromSave = useRef(false)
  const { copy, note: servedNote } = check
  const note = acked !== null && servedNote?.id !== acked.id ? acked : servedNote
  const showingNote = note !== null && !editing

  useLayoutEffect(() => {
    if (!editing || !focusEditor.current) return
    focusEditor.current = false
    textarea.current?.focus()
  }, [editing])

  useLayoutEffect(() => {
    if (!returnFromSave.current) return
    if (showingNote) {
      if (document.activeElement === document.body) editButton.current?.focus()
      returnFromSave.current = false
    } else if (!saving) {
      returnFromSave.current = false
    }
  }, [saving, showingNote])

  useLayoutEffect(() => {
    const field = textarea.current
    if (!footOpen || handoff === null || field === null || useReviewCheck.getState().handoff !== handoff) return
    field.focus()
    if (field.ownerDocument.activeElement !== field) return
    const end = field.value.length
    field.setSelectionRange(end, end)
    consumeReviewCheckHandoff(handoff)
  }, [footOpen, handoff, showingNote])

  const privacy = <p className={`${lookType.meta} text-text-light`} data-view="review_check.copy.privacy">{copy.privacy}</p>
  return (
    <div className="min-w-0 space-y-2 text-left" data-testid="view-check">
      {showingNote ? <>
        <p className={`${lookType.body} whitespace-pre-wrap break-words text-text-body`} data-testid="view-check-note" data-view="review_check.note.text">{note.text}</p>
        {privacy}
        <div className="flex flex-wrap gap-2">
          <Button ref={editButton} size="chip" typeless className={lookType.controlCompact} variant="secondary" disabled={saving} onClick={() => {
            focusEditor.current = true
            edit(draftKey, note.text)
          }} data-testid="view-check-edit" data-view="review_check.copy.edit">{copy.edit}</Button>
          <Button size="chip" typeless variant="secondary" aria-disabled={saving} className={`${lookType.controlCompact} aria-disabled:opacity-40`}
            onClick={() => { if (!saving) void remove(draftKey) }}
            data-testid="view-check-remove" data-view="review_check.copy.remove">{copy.remove}</Button>
        </div>
      </> : <>
        <label htmlFor={fieldId} className={`${lookType.heading} block text-text-header`} data-view="review_check.copy.question">{copy.question}</label>
        <p id={hintId} className={`${lookType.meta} text-text-body`} data-view="review_check.copy.hint">{copy.hint}</p>
        {privacy}
        <textarea ref={textarea} id={fieldId} aria-describedby={hintId} rows={3} maxLength={copy.max_chars} value={text}
          onChange={(event) => edit(draftKey, event.target.value)}
          className={`${controls.editableTextarea} ${lookType.body} block text-text-body focus-visible:ring-2 focus-visible:ring-text-header`}
          data-testid="view-check-text" data-view="review_check.copy.max_chars"
          data-review-check-board-editor={footOpen === undefined ? draftKey : undefined} />
        <Button size="chip" typeless disabled={!saving && text.trim() === ''} aria-disabled={saving} className={`${lookType.controlCompact} aria-disabled:opacity-40`}
          onBlur={(event) => { if (event.relatedTarget !== null) returnFromSave.current = false }}
          onClick={(event) => {
            if (saving) return
            returnFromSave.current = event.currentTarget === document.activeElement
            void save(draftKey, text)
          }} data-testid="view-check-save" data-view="review_check.copy.save">{copy.save}</Button>
      </>}
      <p role="status" className={`${lookType.meta} text-text-body`}>
        {showingNote && receipt === 'saved' && servedNote?.id === savedId
          ? <span data-testid="view-check-receipt" data-view="review_check.copy.saved">{copy.saved}</span> : null}
        {receipt === 'failed'
          ? <span data-testid="view-check-failed" data-view="review_check.copy.save_failed">{copy.save_failed}</span> : null}
      </p>
    </div>
  )
}
