import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { Button } from '../components/ui/Button'
import { controls } from '../styles/controls'
import { typography } from '../styles/typography'
import type { View } from './client'
import { consumeReviewCheckHandoff, edit, remove, reviewDraftOf, save, useReviewCheck } from './reviewCheck'

export function ReviewCheck({ sid, check, footOpen }: { sid: string; check: NonNullable<View['review_check']>; footOpen?: boolean }): JSX.Element {
  const { text, editing, saving, receipt, savedId } = useReviewCheck(() => reviewDraftOf(sid))
  const handoff = useReviewCheck((s) => s.handoff?.sid === sid ? s.handoff : null)
  const fieldId = useId()
  const hintId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const focusOnEdit = useRef(false)
  useEffect(() => {
    if (!editing || !focusOnEdit.current) return
    focusOnEdit.current = false
    textarea.current?.focus()
  }, [editing])
  useLayoutEffect(() => {
    const field = textarea.current
    if (!footOpen || handoff === null || field === null || !consumeReviewCheckHandoff(handoff)) return
    const end = field.value.length
    field.focus()
    field.setSelectionRange(end, end)
  }, [footOpen, handoff])
  const { copy, note } = check
  const privacy = <p className={`${typography.viewPanelMeta} text-text-light`} data-view="review_check.copy.privacy">{copy.privacy}</p>

  return (
    <div className="min-w-0 space-y-2 text-left" data-testid="view-check">
      {note !== null && !editing ? <>
        <p className={`${typography.viewPanelBody} whitespace-pre-wrap break-words text-text-body`} data-testid="view-check-note" data-view="review_check.note.text">{note.text}</p>
        {privacy}
        <div className="flex flex-wrap gap-2">
          <Button size="chip" variant="secondary" disabled={saving} onClick={() => {
            focusOnEdit.current = true
            edit(sid, note.text)
          }}
            data-testid="view-check-edit" data-view="review_check.copy.edit">{copy.edit}</Button>
          <Button size="chip" variant="secondary" disabled={saving} onClick={() => void remove(sid)}
            data-testid="view-check-remove" data-view="review_check.copy.remove">{copy.remove}</Button>
        </div>
      </> : <>
        <label htmlFor={fieldId} className={`${typography.viewPanelHeading} block text-text-header`} data-view="review_check.copy.question">{copy.question}</label>
        <p id={hintId} className={`${typography.viewPanelMeta} text-text-body`} data-view="review_check.copy.hint">{copy.hint}</p>
        {privacy}
        <textarea ref={textarea} id={fieldId} aria-describedby={hintId} rows={3} maxLength={copy.max_chars} value={text} onChange={(event) => edit(sid, event.target.value)}
          className={`${controls.editableTextarea} ${typography.viewPanelBody} block text-text-body focus-visible:ring-2 focus-visible:ring-text-header`}
          data-testid="view-check-text" data-view="review_check.copy.max_chars" data-review-check-board-editor={footOpen === undefined ? sid : undefined} />
        <Button size="chip" disabled={saving || text.trim() === ''} onClick={() => void save(sid, text)}
          data-testid="view-check-save" data-view="review_check.copy.save">{copy.save}</Button>
      </>}
      <p role="status" className={`${typography.viewPanelMeta} text-text-body`}>
        {receipt === 'saved' && note?.id === savedId ? <span data-testid="view-check-receipt" data-view="review_check.copy.saved">{copy.saved}</span> : null}
        {receipt === 'failed' ? <span data-testid="view-check-failed" data-view="review_check.copy.save_failed">{copy.save_failed}</span> : null}
      </p>
    </div>
  )
}
