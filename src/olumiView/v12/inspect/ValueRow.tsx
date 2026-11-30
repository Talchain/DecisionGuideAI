import { useEffect, useRef, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { Hover } from '../../look/Hover'
import { VIEW_CHIP_CLASS, VIEW_CHIP_PRIMARY_CLASS } from '../../../v5/blocks/chipClass'
import { useUIStore } from '../../../stores/uiStore'
import { TeamApiError } from '../../../olumiCore/team/api'
import { useWriteSending } from '../../../olumiCore/team/writes'
import { isForThisPage, useMe } from '../../../olumiCore/me'
import type { ViewCard } from '../../client'
import { isOlumis } from '../lenses/layers'
import { canOfferFigureEdit, ASIDE_WORDS, MOVED_ON, SAVED_NOT_SHOWN, USE_LATEST, setFigure } from '../../FigureEdit'
import { useViewStore } from '../../store'
import { tryWhatIf } from '../../whatif'
import { FORM_WORDS, isSizeEdit, submitEdit, type CoreEdit, type EditSpec } from '../edit/EditForm'
import { editGateNow } from '../edit/editGate'
import { prepareFaceEdit, useLaneInspector } from '../edit/inspectorStore'
import { EMPTY_DRAFT, useEditorFocusReturn, useLaneEditor } from '../edit/editorStore'
import { resolveLinkControl, type LinkControl } from '../../layout'
import { canonicalJson } from '../../../lib/canonical-hash'

export const VALUE_WORDS = { change: 'Change figure', changeOlumi: "Change to your figure (was Olumi's estimate)", save: FORM_WORDS.save, tryIt: 'Try without saving', saved: 'Saved.' } as const

/** What the row changes: a card's figure (a quantity, or a risk's size) or a link's strength, in core's words. `olumis`: the figure is Olumi's estimate. */
export type ValueItem = { readonly id: string; readonly edit: CoreEdit; readonly subject: string; readonly olumis?: boolean } &
  ({ readonly kind: 'card' } | { readonly kind: 'link'; readonly linkControl: LinkControl })

type Field = { readonly key: 'typed' | 'chance' | 'change'; readonly label: string; readonly hint: string; readonly optional: boolean }
const fieldsOf = (edit: NonNullable<CoreEdit>): Field[] => (isSizeEdit(edit)
  ? edit.fields.map((f) => ({ key: f.key, label: f.prompt, hint: f.ask, optional: edit.fields.length > 1 }))
  // The label is core's own prompt, whole and said once. Whose figure it is stands on the Value row above it (core's source line), so no chrome word is prefixed.
  : [{ key: 'typed', label: edit.prompt, hint: edit.ask, optional: false }])

const BASE_KEY = 'base'
const hasTypedValue = (values: Record<string, string>): boolean =>
  Object.entries(values).some(([key, value]) => key !== BASE_KEY && value.trim() !== '')

export function CardValueRow({ card, face, children }: { card: ViewCard; face?: string; children?: ReactNode }) {
  return <ValueRow item={{ kind: 'card', id: card.id, edit: card.figure?.edit ?? null, subject: card.heading, olumis: isOlumis(card) }} face={face} opener={children} />
}

export function ValueRow({ item, face, opener }: { item: ValueItem; face?: string; opener?: ReactNode }): JSX.Element | null {
  const sid = useViewStore((s) => s.sid), view = useViewStore((s) => s.view), me = useMe((s) => s.me)
  const { kind, id } = item
  const live = view?.model?.edit_base ?? null
  const drawnLink = item.kind === 'link' ? item.linkControl : undefined
  const linkCanAct = drawnLink === undefined || resolveLinkControl(view?.model, drawnLink).ok
  // Core stopped offering the edit while this row held typing (Olumi's change is held): the field and the typing stay, core says why, nothing is sent.
  const seen = useRef<NonNullable<CoreEdit> | null>(null)
  if (item.edit != null) seen.current = item.edit
  const edit = item.edit ?? seen.current
  const sizeEdit = edit != null && isSizeEdit(edit) ? edit : null
  const size = sizeEdit !== null
  // Both surfaces share the draft and its pinned base until a different field starts. A link draft belongs to the authority that opened it.
  const draftKey = drawnLink !== undefined
    ? `${sid}:inspector-strength:${id}:${canonicalJson({ remove: drawnLink.link.remove, edit: drawnLink.link.size?.edit })}`
    : sizeEdit !== null ? `${sid}:size:${sizeEdit.record}` : `${sid}:inspector-figure:${id}`
  const key = sizeEdit !== null ? `${sid}:size:${sizeEdit.record}` : `${sid}:edit:${id}`
  const host = face === undefined ? `sheet:value:${kind}:${id}` : `face:value:${face}`
  const active = useLaneEditor((s) => s.active?.key === draftKey && s.active.host === host ? s.active : null)
  const { values, error, receipt: note, trying } = useLaneEditor((s) => s.drafts[draftKey] ?? EMPTY_DRAFT)
  useEditorFocusReturn(host, draftKey)
  const sending = useWriteSending(key)
  const first = useRef<HTMLInputElement | null>(null)
  const typedAny = hasTypedValue(values)
  const pinned = values[BASE_KEY] === undefined ? null : Number(values[BASE_KEY])
  const editor = useLaneEditor.getState()
  const store = (next: Record<string, string>): void => editor.update(draftKey, { values: next })
  const setError = (error: string | null): void => editor.update(draftKey, { error })
  const asked = useLaneInspector((s) => (face === undefined && s.current?.kind === 'details' && (s.current.edit === 'value' || s.current.edit === 'try' || s.current.edit === 'aside') && s.current.target.kind === kind && s.current.target.id === id ? s.current : null))
  const tryOnly = asked?.edit === 'try'
  const fresh = active !== null && asked?.edit === 'aside'
  const tab = asked?.tab ?? 'results'
  const start = (from?: HTMLElement): boolean => {
    if (!editor.start({ key: draftKey, host, writeKey: key, opener: from })) return false
    const draft = useLaneEditor.getState().drafts[draftKey]
    if (live !== null && (draft === undefined || !hasTypedValue(draft.values))) store({ [BASE_KEY]: String(live) })
    return true
  }
  useEffect(() => {
    if (asked !== null) start(document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked])
  useEffect(() => {
    if (active === null) return
    first.current?.focus({ preventScroll: true })
    if (face === undefined) first.current?.scrollIntoView?.({ block: 'nearest' })
  }, [active, face])
  useEffect(() => () => {
    const editor = useLaneEditor.getState()
    if (editor.active?.host === host && editor.active.key === draftKey) editor.release()
  }, [host, draftKey])
  const fallback = opener === undefined ? null : <>{opener}</>
  if (edit == null || sid === null || view === null || !isForThisPage(view, me)) return fallback
  if (face !== undefined && active === null && !canOfferFigureEdit(view, sid, me, item.edit)) return fallback
  const withdrawn = item.edit == null
  if (withdrawn && !typedAny && active === null) return fallback
  if (!linkCanAct && !(withdrawn && live === null && typedAny)) return null
  const fields = fieldsOf(edit)
  const base = pinned ?? live
  const spec = (b: number): EditSpec | null => (sizeEdit === null ? null : { kind: 'size', sid, base: b, edit: sizeEdit, subject: item.subject, ...(drawnLink === undefined ? {} : { linkControl: drawnLink }) })
  const ready = fields.every((f) => f.optional || (values[f.key] ?? '').trim() !== '') && fields.some((f) => (values[f.key] ?? '').trim() !== '')
  const can = active !== null && ready && !sending && !trying && linkCanAct && !withdrawn && live !== null && base !== null
  const set = (field: string, value: string): void => editor.update(draftKey, {
    values: { ...useLaneEditor.getState().drafts[draftKey]?.values, [field]: value },
    error: null,
    receipt: null,
  })
  const save = async (): Promise<void> => {
    if (tryOnly || !can || base === null || useLaneEditor.getState().active !== active) return
    const state = useViewStore.getState()
    if (drawnLink !== undefined && (state.sid !== sid || !resolveLinkControl(state.view?.model, drawnLink).ok)) return
    editor.update(draftKey, { error: null, receipt: null })
    try {
      const sized = spec(base)
      const shown = sized !== null ? (await submitEdit(sized, values), await useViewStore.getState().modelChanged()) : await setFigure(sid, base, id, values['typed'] ?? '')
      if (shown) {
        editor.update(draftKey, { values: {}, receipt: VALUE_WORDS.saved })
        if (face !== undefined && useLaneEditor.getState().active === active) editor.release(true)
      } else setError(SAVED_NOT_SHOWN)
    } catch (e) {
      setError(e instanceof TeamApiError ? e.message : FORM_WORDS.failed)
    }
  }
  /** The same figure on a copy, nothing saved (core's what-if); its answer is drawn over the chances, so the panel lets go of the board. What was typed is kept for a second look. */
  const tryIt = async (): Promise<void> => {
    if (!can || base === null || size || useLaneEditor.getState().active !== active) return
    setError(null); editor.update(draftKey, { trying: true })
    const showing = useLaneInspector.getState().current
    try {
      await tryWhatIf(sid, base, id, values['typed'] ?? '')
      if (useLaneInspector.getState().current === showing && useLaneEditor.getState().active === active) {
        useUIStore.getState().forceActivateOutputTab(tab)
        if (face === undefined) useLaneInspector.getState().close('details')
        else editor.release(true)
      }
    } catch (e) {
      setError(e instanceof TeamApiError ? e.message : 'That did not go through. Nothing was tried.')
    } finally { editor.update(draftKey, { trying: false }) }
  }
  const submit = tryOnly ? tryIt : save
  // No version to edit (Olumi's change is held, or an earlier version is drawn): the field says so in core's words and sends nothing.
  const gate = editGateNow()
  const heldNote = live === null ? view.model_words?.withdrawnHeld ?? (gate.ok ? null : gate.why) : null
  const moved = pinned !== null && live !== null && pinned !== live
  const note2 = sizeEdit === null ? null : sizeEdit.note

  const receipt = note == null ? null : <p role="status" data-testid="inspector-figure-note" className={`${typography.viewPanelMeta} text-text-body`}>{note}</p>
  return (
    <>
      {face === undefined ? null : <button hidden={active !== null} type="button" data-testid={`face-value-${face}`} aria-disabled={live === null || undefined}
        className={`nodrag nopan ${typography.viewValue} cursor-pointer text-left underline decoration-dotted underline-offset-2`}
        onClick={(e) => {
          e.stopPropagation()
          if (live !== null && prepareFaceEdit()) start(e.currentTarget)
        }}>{opener}</button>}
      {face !== undefined && active === null ? receipt : (
        <form className={`grid min-w-0 ${face === undefined ? 'gap-2' : 'ok-card-gap-stack nodrag nopan'}`} data-card-action="" data-testid="inspector-your-figure" data-value-row={`${kind}:${id}`} aria-busy={sending || undefined}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => { e.preventDefault(); void submit() }} onKeyDown={(e) => {
            if (e.key !== 'Escape') { e.stopPropagation(); return }
            if (active === null || e.nativeEvent.isComposing) return
            e.stopPropagation()
            e.preventDefault()
            if (!sending) {
              if (active.opener === undefined && document.activeElement instanceof HTMLElement) document.activeElement.blur()
              editor.release(true)
            }
          }}>
          {fresh ? <p className={`${typography.viewPanelMeta} text-text-light`} data-testid="inspector-figure-aside">{ASIDE_WORDS.done}</p> : null}
          {fields.map((f, i) => (
            <div key={f.key} className={`grid ${face === undefined ? 'gap-2' : 'ok-card-gap-stack'}`}>
              <Hover as="label" focusable={false} {...{ htmlFor: `inspector-figure-${face ?? kind}-${id}-${f.key}` }} className={`${typography.viewPanelMeta} font-medium text-text-header`} words={f.hint}>{f.label}</Hover>
              <input id={`inspector-figure-${face ?? kind}-${id}-${f.key}`} ref={i === 0 ? first : undefined} data-testid={`inspector-figure-${f.key}`} autoComplete="off" spellCheck={false} value={values[f.key] ?? ''} readOnly={sending} placeholder={size ? f.hint : undefined}
                onFocus={(e) => {
                  if (active !== null || face !== undefined) return
                  start(e.relatedTarget instanceof HTMLElement ? e.relatedTarget : undefined)
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  void submit()
                }}
                onChange={(e) => {
                  if (active === null && !start()) return
                  set(f.key, e.target.value)
                }}
                className={`${face === undefined ? typography.viewPanelBody : typography.viewValue} w-full rounded-sm border border-field bg-panel text-text-body focus:outline-none focus-visible:ring-2 focus-visible:ring-text-header ${face === undefined ? 'px-2 py-1' : 'ok-card-badge-inset'}`} />
            </div>
          ))}
          {note2 === null ? null : <p className={`${typography.viewPanelMeta} text-text-light`} data-testid="inspector-figure-core-note">{note2}</p>}
          {error != null ? <p role="alert" data-testid="inspector-figure-note" className={`${typography.viewPanelMeta} text-warning-ink`}>{error}</p>
            : receipt}
          {heldNote === null ? null : <p role="status" className={`${typography.viewPanelMeta} text-text-body`} data-testid="inspector-figure-held" data-view="model_words.withdrawnHeld">{heldNote}</p>}
          {moved ? (
            <p className={`${typography.viewPanelMeta} text-text-body`} data-testid="inspector-figure-moved">{MOVED_ON}{' '}
              <button type="button" disabled={sending} data-testid="inspector-figure-rebase" className={`nodrag ${VIEW_CHIP_CLASS}`}
                onClick={() => { store({ ...values, [BASE_KEY]: String(live) }); setError(null) }}>{USE_LATEST}</button></p>
          ) : null}
          {/* The buttons are drawn once there is something to send: a Set (or Try) beside an empty field is a control dimmed at rest with no reason. Enter in the field still submits. */}
          {!typedAny ? null : (
            <div className={`flex flex-wrap ${face === undefined ? 'gap-2' : 'ok-card-gap-stack'}`}>
              {tryOnly ? null : <button type="submit" data-testid="inspector-figure-set" disabled={!can} className={VIEW_CHIP_PRIMARY_CLASS}>
                {size ? VALUE_WORDS.save : item.olumis === true ? VALUE_WORDS.changeOlumi : VALUE_WORDS.change}</button>}
              {size ? null : <button type={tryOnly ? 'submit' : 'button'} data-testid="inspector-figure-try" disabled={!can} onClick={tryOnly ? undefined : () => void tryIt()} className={tryOnly ? VIEW_CHIP_PRIMARY_CLASS : VIEW_CHIP_CLASS}>{VALUE_WORDS.tryIt}</button>}
            </div>
          )}
        </form>
      )}
    </>
  )
}
