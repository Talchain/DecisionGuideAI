import { useId, useLayoutEffect, useRef, useState } from 'react'
import { SinceVersion } from '../../../olumiCore/compare'
import { typography } from '../../../styles/typography'
import { VIEW_CHIP_PRIMARY_CLASS } from '../../../v5/blocks/chipClass'
import { VIEW_SCHEMA, type View } from '../../client'
import { OkIcon, OkIconButton } from '../../look/icons'
import { dismissModelNotice, noticeWords, useModelNotice, type ModelNotice } from '../../notice'
import { useViewStore } from '../../store'
import { ChangeList } from '../changes/ChangeList'
import { reviewBrief } from '../changes/changeRows'
import { useEscapeLayer } from '../edit/escapeLayers'
import { clearVersionAsk, useVersionAsk } from './proposalAsk'
import { versionReviewOf } from './versionReview'

function savedDetails(view: View | null, notice: ModelNotice | null) {
  const version = view?.version
  if (notice?.kind !== 'saved' || view?.schema !== VIEW_SCHEMA || view.id !== notice.sid || version == null ||
      version.n !== notice.n || (notice.versionId !== undefined && version.id !== notice.versionId)) return null
  const review = versionReviewOf(view)
  const since = view.model?.run?.since
  const comparison = since?.to.n === notice.n && (since.lines.length > 0 || since.changed.length > 0) ? since : null
  return review === null && comparison === null ? null : { id: version.id, review, comparison }
}

export function SaveReceipt({ view, notice, returnFocus }: {
  view: View | null
  notice: ModelNotice | null
  returnFocus: () => void
}) {
  const bodyId = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const requestFocus = useRef<{ from: HTMLElement | null } | null>(null)
  const requested = useVersionAsk((s) => s.id)
  const requestNumber = useVersionAsk((s) => s.n)
  const [opened, setOpened] = useState<{ sid: string; id: number; notice: ModelNotice | null } | null>(null)
  const details = savedDetails(view, notice)
  const served = versionReviewOf(view)
  const sameView = opened !== null && opened.sid === view?.id
  const receiptOpen = sameView && opened.notice !== null && opened.notice === notice && opened.id === details?.id
  const requestedOpen = sameView && opened.notice === null && opened.id === served?.version.id
  const review = receiptOpen ? details?.review : requestedOpen ? served : null

  useLayoutEffect(() => {
    if (requested === null) return
    if (requested === served?.version.id && view !== null) {
      const active = document.activeElement
      if (requestFocus.current === null) requestFocus.current = { from: active instanceof HTMLElement && active !== document.body ? active : null }
      setOpened({ sid: view.id, id: requested, notice: details?.id === requested ? notice : null })
    }
    clearVersionAsk()
  }, [requested, requestNumber, served?.version.id, view?.id, details?.id, notice])

  useLayoutEffect(() => {
    if (requestFocus.current !== null && (receiptOpen || requestedOpen)) (toggle.current ?? body.current)?.focus()
  }, [receiptOpen, requestedOpen, requestNumber])

  const restoreRequestFocus = () => {
    const from = requestFocus.current?.from
    requestFocus.current = null
    if (from?.isConnected) from.focus({ preventScroll: true })
    else returnFocus()
  }
  const close = () => {
    setOpened(null)
    if (receiptOpen && toggle.current !== null) {
      requestFocus.current = null
      toggle.current.focus({ preventScroll: true })
    } else restoreRequestFocus()
  }
  const dismiss = () => {
    if (notice?.kind === 'saved') dismissModelNotice(notice)
    setOpened(null)
    restoreRequestFocus()
  }
  useEscapeLayer(receiptOpen || requestedOpen, close)
  useLayoutEffect(() => {
    if (requested === null && opened !== null && !receiptOpen && !requestedOpen) {
      setOpened(null)
      requestFocus.current = null
    }
    const focused = lastFocus.current
    if (focused !== null && (document.activeElement === focused || document.activeElement === document.body) &&
        (!focused.isConnected || focused.closest('[hidden]') !== null)) {
      lastFocus.current = null
      if (toggle.current === null) returnFocus()
      else toggle.current.focus({ preventScroll: true })
    }
  })

  return <>
    {notice?.kind === 'moved' ? <div className="space-y-2" data-testid="view-model-notice-block">
      <p role="status" className={`${typography.viewPanelMeta} text-text-header`} data-testid="view-model-notice" data-notice={notice.kind}>{noticeWords(notice)}</p>
      {view?.model?.run?.since?.to.n === notice.n ? <SinceVersion since={view.model.run.since} movedFirst dense /> : null}
    </div> : null}
    {notice?.kind === 'saved' || requestedOpen ? (
      <div className="space-y-2" data-testid={notice?.kind === 'saved' ? 'view-model-notice-block' : undefined}
        onFocusCapture={(event) => { lastFocus.current = event.target }}
        onBlurCapture={(event) => {
          if (event.relatedTarget !== null && !event.currentTarget.contains(event.relatedTarget)) lastFocus.current = null
        }}>
        {notice?.kind === 'saved' ? (
          <div className="flex min-h-9 items-center gap-2 rounded-lg border border-panel-border p-1 pl-3">
            <OkIcon id="approve" size={14} decorative inherit className="text-text-light" />
            <p role="status" className={`${typography.viewPanelHeading} m-0 flex-1 text-text-header`} data-testid="view-model-notice" data-notice={notice.kind}>{noticeWords(notice)}</p>
            {details === null ? null : <button ref={toggle} type="button" className={VIEW_CHIP_PRIMARY_CLASS}
              data-testid="view-version-review-toggle" aria-expanded={receiptOpen} aria-controls={bodyId} onClick={() => {
                const live = useViewStore.getState()
                if (useModelNotice.getState().notice !== notice || live.sid !== notice.sid || savedDetails(live.view, notice)?.id !== details.id) return
                if (receiptOpen) close()
                else setOpened({ sid: notice.sid, id: details.id, notice })
              }}>
              <OkIcon id="review-changes" size={14} decorative inherit className="text-text-light" />Review
            </button>}
            <OkIconButton id="cancel-close" tone="ghost" size={14} words="Dismiss this note" onClick={dismiss} />
          </div>
        ) : null}
        <div ref={body} id={bodyId} tabIndex={requestedOpen ? -1 : undefined} hidden={!receiptOpen && !requestedOpen}
          data-testid="view-version-review" data-open={receiptOpen || requestedOpen ? 'true' : 'false'} className={`${typography.viewPanelBody} space-y-2`}>
          {review == null ? null : <>
            <div className={requestedOpen ? 'flex items-center justify-between gap-2' : 'sr-only'}>
              <span id={`${bodyId}-label`} data-view="version.label">{review.version.label}</span>
              {requestedOpen ? <OkIconButton id="cancel-close" tone="ghost" words="Close review" onClick={close} /> : null}
            </div>
            <ChangeList changes={review.changes} model={view?.model} at="version.review.changes"
              brief={reviewBrief(view, review.changes, view?.version?.n === 1)} labelledBy={`${bodyId}-label`} />
          </>}
          {receiptOpen && details?.comparison != null ? <SinceVersion since={details.comparison} movedFirst dense /> : null}
        </div>
      </div>
    ) : null}
  </>
}
