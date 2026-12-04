/**
 * THE PERSON'S OWN FIGURE, CHANGED ON ITS CARD (dgai-on-core G4). Offered exactly where core offers it (`card.figure.edit`, present only on
 * a figure the person may set, with no proposal held), in core's own words: its prompt labels the field. What they type goes to core as
 * typed (`POST …/edit` `typed`, API v1.9), and core reads it as its own page does; a figure it cannot read comes back as that card's
 * `figure.edit.ask`, shown here. Nothing is parsed or converted on this page. The edit is the person's: applied at once, then Olumi replies.
 */
import { chipIconChrome, chipTextChrome } from '../styles/controls'
import { useEffect, useState, type MouseEvent } from 'react'
import { create } from 'zustand'
import { tryWhatIf } from './whatif'
import { useUIStore, type OutputTab } from '../stores/uiStore'
import { typography, lookType } from '../styles/typography'
import { EditIcon } from './ds/icons'
import { TeamApiError } from '../olumiCore/team/api'
import { runWrite, useWriteSending } from '../olumiCore/team/writes'
import { isForThisPage, useMe, type Me } from '../olumiCore/me'
import { writes, type View } from './client'
import { useLaneInspector, useLocalBoardSheet } from './v12/edit/inspectorStore'
import { isOlumiCoreLane } from '../olumiCore/lane'
import { useViewStore } from './store'
import { OLDER_VIEW_CHIP_PRIMARY_CLASS, VIEW_CHIP_CLASS, VIEW_CHIP_PRIMARY_CLASS, LOOK_CHIP_CLASS, LOOK_CHIP_PRIMARY_CLASS } from '../v5/blocks/chipClass'
import { noteEditSaved } from './notice'
import { isSizeEdit, type CoreEdit } from './v12/edit/EditForm'
import { editGateNow } from './v12/edit/editGate'
import { useShowToastSafe } from '../canvas/ToastContext'
import { SizeEditButton } from './v12/edit/SizeEditButton'
import { useAnchoredTip } from './look/Tip'

export function giveFigureLabel(name: string): string {
  return `Give a figure for ${name}`
}

/**
 * `id`: the quantity (a card's id, or a waits-on item's); `edit`: core's words for changing it; `label`: the button's words; `place`: where
 * it is drawn (its element ids), since the same figure can be offered on its card and as the next step at once; `tab`: the dock tab a try
 * opens, where its answer is drawn; `primary`: what Enter does, saving (`set`) or trying on a copy (`try`, where the control offers a try).
 */
/** On a card the control keeps its place but shows only on hover, focus or selection, so a card is not a column of links (lane C). Hidden by
 *  visibility, never dimmed: nothing is drawn at a lowered opacity at rest (V12 refinement spec). */
export const QUIET = 'invisible group-hover:visible group-focus-within:visible focus-visible:visible'
/** With `glyph` the pencil (ds/icons EditIcon) is the cue. The words show on hover, focus or selection. */
export const QUIET_WORDS = 'hidden group-hover:inline group-focus-within:inline'
// The older editor is still mounted on shared canvas surfaces.
const FIGURE_PENCIL = 'nodrag inline-flex items-center cursor-pointer text-text-light hover:text-text-body'


/**
 * SET ASIDE AND EDIT (R25, Paul's 6 Nov test: "I can't find manual editing"; on his finish line, DL 7 Nov). While a proposal is held core
 * offers no edit (`edit_base` null by contract, core view.ts), so ✎ offers to set the proposal aside first: it shows what is set aside
 * (core's heading and base), sets it aside on the person's press, reads the View again, and opens this card's editor on the base that read
 * returns, never an earlier one; core refuses an edit on any other base in its own words. Two receipts: "set aside" in the editor, then
 * core's saved version. An edit that then fails leaves the set-aside said and the failure in core's words; nothing reads as saved.
 */
export const useAsideEdit = create<{ readonly id: string | null }>()(() => ({ id: null }))
/** Pre-screen row 6 (DL 10 Nov): the card editors that are open, each with the edit core offered when it opened. While a proposal is held
 *  core offers no edit (`figure.edit` null), and the card dropped its editor with the person's typing; an open one is kept until they close it. */
export const useOpenFigureEdits = create<{ readonly open: ReadonlyMap<string, { prompt: string; ask: string }> }>()(() => ({ open: new Map() }))
const keepOpen = (id: string, edit: { prompt: string; ask: string } | null) => useOpenFigureEdits.setState((s) => { const open = new Map(s.open); if (edit) open.set(id, edit); else open.delete(id); return { open } })
export const ASIDE_WORDS = {
  offer: 'Set aside the pending change and edit',
  first: 'To change this figure, Olumi\'s pending change is set aside first. Nothing in it is applied.',
  confirm: 'Set aside and edit',
  done: 'The pending change is set aside. Your figure is saved only when you set it.',
  notShown: 'Set aside, but Olumi could not show the model just now. Reload the page to edit.',
} as const

export function heldEditProposal(view: View | null, sid: string | null, at: number | null, me: Me | null): View['proposal'] {
  const proposal = view?.proposal ?? null
  if (proposal === null || view === null || sid === null || at !== null || proposal.base === null || view.model?.edit_base !== null || !isForThisPage(view, me)) return null
  return proposal
}

export function HeldEditOffer({ id, label = 'Change figure', place = 'view-figure', guarded = false }: { id: string; label?: string; place?: string; guarded?: boolean }): JSX.Element | null {
  const sid = useViewStore((s) => s.sid)
  const view = useViewStore((s) => s.view)
  const at = useViewStore((s) => s.at)
  const me = useMe((s) => s.me)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [restoreFocus, setRestoreFocus] = useState(false)
  const tip = useAnchoredTip(ASIDE_WORDS.offer)
  const p = heldEditProposal(view, sid, at, me)
  const fold = () => {
    setRestoreFocus(false)
    setOpen(false)
    setError(null)
  }
  useLocalBoardSheet(isOlumiCoreLane() && p !== null && open, fold)
  if (p === null) return null
  const close = () => {
    fold()
    if (guarded) setRestoreFocus(true)
  }
  const aside = async () => {
    if (busy) return
    setBusy(true); setError(null)
    try {
      await writes.discard(p.id)
      // The editor opens on this card once the View read after the set-aside draws its edit (core's new `edit_base`).
      useAsideEdit.setState({ id })
      if (!(await useViewStore.getState().refresh())) setError(ASIDE_WORDS.notShown)
    } catch (e) {
      useAsideEdit.setState({ id: null })
      setError(e instanceof TeamApiError ? e.message : 'That did not go through. Nothing was set aside.')
    } finally { setBusy(false) }
  }
  if (!open) return (
    <>
      <button type="button" data-testid={`${place}-aside-edit-${id}`} data-card-action="" autoFocus={restoreFocus} onClick={() => { tip.dismiss(); setOpen(true) }} aria-label={`${label}: ${ASIDE_WORDS.offer}`} {...tip.handlers} aria-describedby={tip.describedBy}
        className={(isOlumiCoreLane() ? `${chipIconChrome} ${lookType.controlCompact} ${FIGURE_PENCIL}` : /* @look-type-older */ String.raw`nodrag ${typography.viewLabel} inline-flex min-h-7 [.react-flow\_\_node_&]:min-h-6 min-w-7 [.react-flow\_\_node_&]:min-w-6 items-center cursor-pointer text-text-light hover:text-text-body`)}><EditIcon /></button>
      {tip.tip}
    </>
  )
  return (
    <div className="ok-float ok-held-edit-offer nodrag nopan grid" role="group" aria-label={ASIDE_WORDS.offer} data-testid={`${place}-aside-${id}`}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !busy) close() }}>
      <p className={isOlumiCoreLane() ? lookType.meta : /* @look-type-older */ typography.viewLabel}>{ASIDE_WORDS.first}</p>
      <p className={`${isOlumiCoreLane() ? lookType.meta : /* @look-type-older */ typography.viewLabel} text-text-light`}><span data-view="proposal.heading">{p.heading}</span> · <span data-view="proposal.on">{p.on}</span></p>
      {error && <p role="alert" data-testid={`${place}-aside-error-${id}`} className={`${isOlumiCoreLane() ? lookType.meta : /* @look-type-older */ typography.viewLabel} text-danger`}>{error}</p>}
      <div className="flex gap-[var(--ok-float-stack,var(--space-2))]">
        <button type="button" autoFocus disabled={!guarded && busy} aria-disabled={guarded && busy ? true : undefined} onClick={() => void aside()} data-testid={`${place}-aside-confirm-${id}`}
          className={isOlumiCoreLane() ? LOOK_CHIP_PRIMARY_CLASS : OLDER_VIEW_CHIP_PRIMARY_CLASS}>{ASIDE_WORDS.confirm}</button>
        <button type="button" disabled={!guarded && busy} aria-disabled={guarded && busy ? true : undefined} onClick={() => { if (!busy) close() }}
          className={isOlumiCoreLane() ? LOOK_CHIP_CLASS : VIEW_CHIP_CLASS}>Cancel</button>
      </div>
    </div>
  )
}

/** Said when the figure saved but the View could not be read again, so the old figure is never shown as current. */
export const SAVED_NOT_SHOWN = 'Saved, but Olumi could not show it just now. Reload the page to see it.'

/**
 * THE ONE SET-FIGURE PATH: the person's typed figure to core's edit route on `base`, under the key every editor of this figure shares (one write is
 * one write wherever it is pressed), then the saved version said at once and the View read again. True when the new View shows it; false when the
 * save went through but the View could not be read. Core's refusal throws as it says it (`TeamApiError`). The direct card editor uses it.
 */
export async function setFigure(sid: string, base: number, id: string, typed: string): Promise<boolean> {
  const saved = await runWrite(`${sid}:edit:${id}`, { op: true }, { base, quantity: id, typed }, (op) => writes.edit(sid, base, id, typed, op!))
  // Core's 201 IS saved (R25, DL ruling: no AI call on its path): its version is said at once, as an approval's is.
  noteEditSaved(saved)
  return useViewStore.getState().modelChanged()
}

/** Said in an open editor once the model has a newer version than the one it opened on, and the press that moves the edit onto it. */
export const MOVED_ON = 'The model has changed since you opened this.', USE_LATEST = 'Use the latest version'

function FigureEditInPlace({ id, edit, label = 'Change figure', place = 'view-figure', quiet = false, glyph, words = true, lead, leadAt, tab = 'results', primary = 'set', opener, solid = false, inlineAnswer = false, disabled = false, onAnswerSaved }: { solid?: boolean; inlineAnswer?: boolean; disabled?: boolean; onAnswerSaved?: () => void; id: string; edit: CoreEdit; label?: string; place?: string; quiet?: boolean; glyph?: boolean; words?: boolean; lead?: string; leadAt?: string; tab?: OutputTab; primary?: 'set' | 'try'; opener?: JSX.Element }): JSX.Element | null {
  const lane = isOlumiCoreLane()
  const actionInk = lane ? 'text-text-header' : 'text-info'
  const primaryClass = lane ? LOOK_CHIP_PRIMARY_CLASS : inlineAnswer ? VIEW_CHIP_PRIMARY_CLASS : OLDER_VIEW_CHIP_PRIMARY_CLASS
  const sid = useViewStore((s) => s.sid)
  const hasView = useViewStore((s) => s.view !== null)
  const viewer = useViewStore((s) => s.view?.you_id)
  const live = useViewStore((s) => s.view?.model?.edit_base ?? null)
  const withdrawnHeld = useViewStore((s) => s.view?.model_words?.withdrawnHeld ?? null)
  const anotherEditor = useLaneInspector((s) => inlineAnswer && (s.current !== null || s.localSheets.size > 0))
  const me = useMe((s) => s.me)
  // The pencil's and the opener's hover is core's own ask, through the one Tip (never a native title).
  const tip = useAnchoredTip(edit?.ask)
  // Opened by a set-aside on this card (R25): open at once, with the set-aside said until the editor closes.
  const [asideFor] = useState(() => place === 'view-figure' && useAsideEdit.getState().id === id)
  // The editor on a card (and the aim's, which opens its target's) is one of the five surfaces the one surface store holds (surfaces step 2): opening it
  // closes whatever else was open, and anything else opening closes it. Its typed words stay here, in this card, whatever closes it. Editors in the panel
  // and the chat keep their own open state.
  const onCanvas = place === 'view-figure' || opener !== undefined
  const surfaceKey = `${place}:${id}`
  const heldHere = useLaneInspector((s) => s.current !== null && s.current.kind === 'editor' && s.current.key === surfaceKey)
  const [openLocal, setOpenLocal] = useState(false)
  const open = inlineAnswer || (onCanvas ? heldHere : openLocal)
  // The wait editor opens inside the route's Sheet and shares its surface.
  useLocalBoardSheet(lane && !inlineAnswer && !onCanvas && open && place !== 'sheet-check', () => setOpenLocal(false))
  const key = `${sid}:edit:${id}`
  const setOpen = (v: boolean): void => {
    if (!onCanvas) setOpenLocal(v)
    else if (v) useLaneInspector.getState().show({ kind: 'editor', key: surfaceKey, busyKey: key })
    else useLaneInspector.getState().close('editor', surfaceKey)
  }
  useEffect(() => { if (asideFor) { useAsideEdit.setState({ id: null }); setOpen(true) } }, [asideFor])
  // A card that goes (or is drawn again) takes its open editor with it: nothing is left holding the one slot.
  useEffect(() => () => { if (onCanvas) useLaneInspector.getState().close('editor', surfaceKey) }, [onCanvas, surfaceKey])
  // The base the editor opened on (PL 7 Nov): a background re-read while the person types never moves their draft onto a newer version;
  // core refuses an edit on any base but the latest in its own words ("this figure was edited on a different version").
  const [opened, setOpened] = useState<number | null>(() => (asideFor ? live : null))
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [trying, setTrying] = useState(false)
  useEffect(() => { if (!open) setError(null) }, [open])
  const sending = useWriteSending(key)
  // Row 6: an open card editor is on record while it is open, so its card keeps it when core stops offering the edit.
  useEffect(() => { if (place !== 'view-figure') return; keepOpen(id, open && edit ? edit : null); return () => { if (!open) keepOpen(id, null) } }, [place, id, open, edit])
  // DL 09:50Z (1): another card's words that open this editor (`opener`, the aim's question) are that card's own words: where no editor is
  // offered here (not this person's page, no version, no edit), they are drawn as plain words, never dropped.
  if (!edit || sid === null || !hasView || !isForThisPage({ you_id: viewer ?? null }, me)) return opener ?? null
  // A RISK's chance and size, or a link's strength, is core's `…/size` route, never `…/edit` (which refuses it: a risk is not a figure). Core
  // says so with `route: 'size'`; the lane's own size form takes it, in core's field words. A plain figure edit keeps this editor.
  // The pencil uses the card action hook. The contents wrapper takes no box.
  if (primary === 'try' && isSizeEdit(edit)) return opener ?? null
  if (isSizeEdit(edit)) return <span className="contents" {...(glyph !== undefined ? { 'data-card-action': '' } : {})}><SizeEditButton edit={edit} subject={label} label={label} glyph={glyph} className={glyph === undefined ? (lane ? `${chipTextChrome} ${lookType.controlCompact} nodrag inline-flex items-center cursor-pointer ${actionInk} underline underline-offset-2 ${quiet ? QUIET : ''}` : /* @look-type-older */ String.raw`nodrag ${typography.viewLabel} inline-flex min-h-7 [.react-flow\_\_node_&]:min-h-6 items-center cursor-pointer ${actionInk} underline underline-offset-2 ${quiet ? QUIET : ''}`) : (lane ? `${words ? chipTextChrome : chipIconChrome} ${lookType.controlCompact} ${FIGURE_PENCIL}` : /* @look-type-older */ String.raw`nodrag ${typography.viewLabel} inline-flex min-h-7 [.react-flow\_\_node_&]:min-h-6 min-w-7 [.react-flow\_\_node_&]:min-w-6 items-center cursor-pointer text-text-light hover:text-text-body`)}>{opener}</SizeEditButton></span>
  // No version to edit (a proposal is held): nothing is offered, but an editor already open stays, with its typing (row 6).
  if (live === null && (!open || (inlineAnswer && opened === null))) return opener ?? null
  if (anotherEditor) return null
  const heldNote = live === null ? withdrawnHeld : null
  const base = (open && opened !== null ? opened : live) ?? 0
  const openNow = () => { setOpened(live); setOpen(true) }

  const save = async () => {
    if (disabled || primary === 'try' || typed.trim() === '' || sending || live === null) return
    setError(null)
    try {
      if (await setFigure(sid, base, id, typed)) {
        setOpen(false)
        setTyped('')
        if (inlineAnswer) {
          setOpened(null)
          onAnswerSaved?.()
        }
      } else setError(SAVED_NOT_SHOWN)
    } catch (e) {
      setError(e instanceof TeamApiError ? e.message : 'That did not go through. Nothing was saved.')
    }
  }

  /** The same figure on a copy, nothing saved (core's what-if); its answer is drawn over the chances (`tab`, opened for it: Results, or Reasoning when tried there) until the View moves on. */
  const tryIt = async () => {
    if (typed.trim() === '' || sending || trying || live === null) return
    setError(null); setTrying(true)
    // TM-27: once tried, the editor closes so the card shows the try in place ("Trying …", the way back) and the board can bring the
    // options' chances into view; what was typed is kept for a second look.
    try { await tryWhatIf(sid, base, id, typed); setOpen(false); useUIStore.getState().forceActivateOutputTab(tab) } catch (e) {
      setError(e instanceof TeamApiError ? e.message : 'That did not go through. Nothing was tried.')
    } finally { setTrying(false) }
  }

  // DL 06:57Z (1): another card's own words open this figure's editor (the aim's question opens its target's), the words as the button.
  const panel = place === 'view-figure' || opener !== undefined
  if (!open && opener !== undefined) {
    return <><button type="button" data-testid={`${place}-edit-${id}`} onClick={() => { tip.dismiss(); openNow() }} {...tip.handlers} aria-describedby={tip.describedBy} className={`nodrag ${lane ? lookType.cardFigure : /* @look-type-older */ typography.viewValue} cursor-pointer text-left underline decoration-dotted underline-offset-2 hover:text-text-header`}>{opener}</button>{tip.tip}</>
  }
  if (!open) {
    return (
      glyph === undefined
        ? <button type="button" data-testid={`${place}-edit-${id}`} onClick={openNow}
          className={solid ? `nodrag ${primaryClass}` : (lane ? `${chipTextChrome} ${lookType.controlCompact} nodrag inline-flex items-center cursor-pointer ${actionInk} underline underline-offset-2 ${quiet ? QUIET : ''}` : /* @look-type-older */ String.raw`nodrag ${typography.viewLabel} inline-flex min-h-7 [.react-flow\_\_node_&]:min-h-6 items-center cursor-pointer ${actionInk} underline underline-offset-2 ${quiet ? QUIET : ''}`)}>{label}</button>
        : <span data-testid={`${place}-give-${id}`}>{lead === undefined ? null : <><span data-view={leadAt}>{lead}</span>{' '}</>}<button type="button" data-testid={`${place}-edit-${id}`} data-card-action="" onClick={() => { tip.dismiss(); openNow() }} aria-label={label} {...tip.handlers} aria-describedby={tip.describedBy}
          className={(lane ? `${words ? chipTextChrome : chipIconChrome} ${lookType.controlCompact} ${FIGURE_PENCIL}` : /* @look-type-older */ String.raw`nodrag ${typography.viewLabel} inline-flex min-h-7 [.react-flow\_\_node_&]:min-h-6 min-w-7 [.react-flow\_\_node_&]:min-w-6 items-center cursor-pointer text-text-light hover:text-text-body`)}>
          <EditIcon testid={`${place}-glyph-${id}`} />
          {words ? <>{' '}<span aria-hidden="true" data-testid={`${place}-words-${id}`} className={`underline underline-offset-2 ${quiet ? QUIET_WORDS : ''}`}>{label}</span></> : null}
        {/* S1 (Paul's "do now", 11 Nov): core's lead ends on the control ("Give your figure with ✎"); no stop of the UI's after it. */}
        </button>{tip.tip}</span>
    )
  }
  return (
    <>
    {/* DL 09:50Z (2): while the editor it opened is open, the opener's words stay on their card, plain (the panel floats below). */}
    {opener ?? null}
    {/* D2 (strategy canvas audit, 10 Nov; the design owner's call): on a card the editor opens as a panel under the card, out of the card's
        flow, so opening it never changes the card's height and never re-lays out the board; elsewhere it stays in place. */}
    <form className={`nodrag nopan grid gap-2 ${panel ? 'absolute left-0 top-full z-30 mt-1 w-[280px] rounded-md border border-panel-border bg-panel p-3 shadow-2' : ''}`} data-figure-edit-panel={panel ? id : undefined} data-testid={`${place}-form-${id}`}
      onSubmit={(e) => { e.preventDefault(); void (primary === 'try' ? tryIt() : save()) }}
      onKeyDown={(e) => {
        if (onCanvas && e.key === 'Escape') return
        e.stopPropagation()
        if (e.key !== 'Escape' || sending) return
        if (inlineAnswer) e.currentTarget.closest('section')?.focus()
        else {
          setOpen(false)
          setError(null)
        }
      }}>
      {asideFor ? <p className={`${isOlumiCoreLane() ? lookType.meta : /* @look-type-older */ typography.viewLabel} text-text-light`} data-testid={`${place}-aside-done-${id}`}>{ASIDE_WORDS.done}</p> : null}
      <label htmlFor={`${place}-${id}`} className={isOlumiCoreLane() ? lookType.meta : /* @look-type-older */ typography.viewLabel}>{edit.prompt}</label>
      <input id={`${place}-${id}`} data-testid={`${place}-typed-${id}`} autoFocus={!inlineAnswer} autoComplete="off" spellCheck={false}
        value={typed} disabled={disabled || sending} onChange={(e) => {
          if (inlineAnswer && opened === null) setOpened(live)
          setTyped(e.target.value)
          if (error) setError(null)
        }}
        className={`${lane ? lookType.body : /* @look-type-older */ typography.viewLabel} w-full rounded-sm border border-field bg-panel px-2 py-1 text-text-body focus:outline-none focus-visible:ring-2 ${lane ? 'focus-visible:ring-text-header' : 'focus-visible:ring-info/50'}`} />
      {error && <p role="alert" data-testid={`${place}-error-${id}`} className={`${isOlumiCoreLane() ? lookType.meta : /* @look-type-older */ typography.viewLabel} text-danger`}>{error}</p>}
      {/* Pre-screen row 7 (DL 10 Nov): the model moved on while this editor was open, so core refuses its base every time and only Cancel
          and reopen got out. One press moves this edit onto the latest version and keeps what was typed; it is the person's press, never
          done for them (PL 7 Nov: a re-read never moves their draft by itself). */}
      {heldNote === null ? null : <p role="status" className={`${lane ? lookType.body : /* @look-type-older */ typography.viewLabel} text-text-body`} data-testid={`${place}-held-${id}`} data-view="model_words.withdrawnHeld">{heldNote}</p>}
      {live !== null && opened !== null && opened !== live ? (
        <p className={`${lane ? lookType.body : /* @look-type-older */ typography.viewLabel} text-text-body`} data-testid={`${place}-moved-${id}`}>{MOVED_ON}{' '}
          <button type="button" disabled={sending} data-testid={`${place}-rebase-${id}`} className={(lane ? `${chipTextChrome} ${lookType.controlCompact} nodrag inline-flex items-center underline underline-offset-2 hover:text-text-header` : String.raw`nodrag inline-flex min-h-7 [.react-flow\_\_node_&]:min-h-6 items-center underline underline-offset-2 hover:text-text-header`)}
            onClick={() => { setOpened(live); setError(null) }}>{USE_LATEST}</button></p>
      ) : null}
      {/* Try is the person's act, in ink, never Olumi's blue (blue audit, 10 Nov). */}
      {/* D2: each button on one line (they wrapped to three in a card); the row wraps between buttons, never inside one. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {primary === 'set' ? <button type="submit" data-testid={`${place}-set-${id}`} disabled={disabled || sending || typed.trim() === '' || live === null}
          className={`${primaryClass} whitespace-nowrap`}>{inlineAnswer ? 'Answer' : 'Set figure'}</button> : null}
        {inlineAnswer ? null : <>
          <button type={primary === 'try' ? 'submit' : 'button'} data-testid={`${place}-try-${id}`} disabled={sending || trying || typed.trim() === '' || live === null} onClick={primary === 'try' ? undefined : () => void tryIt()}
            className={primary === 'try' ? `order-first ${primaryClass} whitespace-nowrap` : (lane ? `${chipTextChrome} ${lookType.controlCompact} whitespace-nowrap cursor-pointer disabled:bg-panel-border disabled:border-panel-border disabled:text-text-light disabled:cursor-not-allowed border border-panel-border text-text-body hover:text-text-header` : /* @look-type-older */ String.raw`${typography.viewLabel} min-h-7 [.react-flow\_\_node_&]:min-h-6 whitespace-nowrap cursor-pointer rounded-sm px-2 py-0.5 disabled:bg-panel-border disabled:border-panel-border disabled:text-text-light disabled:cursor-not-allowed border border-panel-border text-text-body hover:text-text-header`)}>Try without saving</button>
          <button type="button" disabled={sending} onClick={() => { setOpen(false); setError(null) }}
            className={(lane ? `${chipTextChrome} ${lookType.controlCompact} whitespace-nowrap cursor-pointer text-text-light underline underline-offset-2` : /* @look-type-older */ String.raw`${typography.viewLabel} min-h-7 [.react-flow\_\_node_&]:min-h-6 whitespace-nowrap cursor-pointer text-text-light underline underline-offset-2`)}>Cancel</button>
        </>}
      </div>
    </form>
    </>
  )
}

type FigureEditProps = Parameters<typeof FigureEditInPlace>[0]

/** Size edits keep their cue even while a proposal is held. */
export function canOfferFigureEdit(view: View | null, sid: string | null, me: Me | null, edit: CoreEdit): boolean {
  return edit != null && sid !== null && view !== null && isForThisPage(view, me) &&
    (view.model?.edit_base != null || isSizeEdit(edit))
}

/**
 * SURFACES STEP 5: ON THE LANE A FIGURE IS CHANGED IN ONE PLACE, the details panel's Value row (v12/inspect/ValueRow.tsx), whichever control opened it. This control
 * opens the named card's details with the shared field focused. An analysis Try opener only runs a what-if.
 * The older look opens its in-place editor.
 */
function FigureOpener({ id, edit, label = 'Change figure', place = 'view-figure', quiet = false, glyph, words = true, lead, leadAt, tab, primary, opener, solid = false }: FigureEditProps): JSX.Element | null {
  useViewStore((s) => s.at) // redrawn when the version on screen changes, so the pencil's title never goes stale
  const sid = useViewStore((s) => s.sid)
  const view = useViewStore((s) => s.view)
  const me = useMe((s) => s.me)
  const showToast = useShowToastSafe()
  // The gate and what it says are read before any early return so the hover (the one Tip) is one hook per render: a held pencil says why in the gate's own words, as the title did.
  const live = view?.model?.edit_base ?? null
  const size = edit ? isSizeEdit(edit) : false
  const gate = editGateNow()
  const off = size ? !gate.ok : live === null
  const why = off && !gate.ok ? gate.why : undefined
  const tip = useAnchoredTip(!edit ? undefined : opener !== undefined || glyph !== undefined ? why ?? edit.ask : why)
  // Set aside and edit (R25): the card this was set aside for opens its Value row at once, with the set-aside said there.
  const [asideFor] = useState(() => place === 'view-figure' && useAsideEdit.getState().id === id)
  useEffect(() => { if (asideFor) { useAsideEdit.setState({ id: null }); useLaneInspector.getState().openFigure({ kind: 'card', id }, 'aside', { ...(tab !== undefined ? { tab } : {}) }) } }, [asideFor, id])
  // DL 09:50Z (1): another card's words that open this figure's editor (`opener`) are drawn as plain words where no editor is offered here, never dropped.
  if (!canOfferFigureEdit(view, sid, me, edit) || (primary === 'try' && size)) return opener ?? null
  // A press the gate refuses says why, in the gate's own words (core's, or the existing sentence for a past version or another person's page), as the hover already did.
  const press = (event: MouseEvent<HTMLButtonElement>): void => {
    tip.dismiss()
    if (off) {
      if (why !== undefined) showToast(why, 'warning')
      return
    }
    useLaneInspector.getState().openFigure({ kind: 'card', id }, primary === 'try' ? 'try' : 'value', { ...(tab !== undefined ? { tab } : {}), opener: event.currentTarget })
  }
  if (opener !== undefined) {
    return <><button type="button" data-testid={`${place}-edit-${id}`} onClick={press} aria-disabled={off || undefined} {...tip.handlers} aria-describedby={tip.describedBy} className={`nodrag ${lookType.cardFigure} cursor-pointer text-left hover:text-text-header ${place === 'view-aim' ? 'text-text-header no-underline' : 'underline decoration-dotted underline-offset-2'}`}>{opener}</button>{tip.tip}</>
  }
  return glyph === undefined
    ? <><button type="button" data-testid={`${place}-edit-${id}`} onClick={press} aria-disabled={off || undefined} {...tip.handlers} aria-describedby={tip.describedBy}
      className={solid ? `nodrag ${LOOK_CHIP_PRIMARY_CLASS}` : `${chipTextChrome} ${lookType.controlCompact} nodrag inline-flex items-center cursor-pointer text-text-header underline underline-offset-2 ${quiet ? QUIET : ''}`}>{label}</button>{tip.tip}</>
    : <span data-testid={`${place}-give-${id}`} {...(size ? { 'data-card-action': '' } : {})}>{lead === undefined ? null : <><span data-view={leadAt}>{lead}</span>{' '}</>}<button type="button" data-testid={`${place}-edit-${id}`} data-card-action="" onClick={press} aria-label={label} aria-disabled={off || undefined} {...tip.handlers} aria-describedby={tip.describedBy}
      className={`${words ? chipTextChrome : chipIconChrome} ${lookType.controlCompact} ${FIGURE_PENCIL}`}>
      <EditIcon testid={`${place}-glyph-${id}`} />
      {words ? <>{' '}<span aria-hidden="true" data-testid={`${place}-words-${id}`} className={`underline underline-offset-2 ${quiet ? QUIET_WORDS : ''}`}>{label}</span></> : null}
    </button>{tip.tip}</span>
}

/**
 * ONE KIND STAYS ON ITS OLD PATH, said plainly: a figure core offers to change that has NO CARD on the board (a line's own figure: "worth checking first" gives some). The details panel
 * is a card's or a link's, so there are no details to open for it; it keeps this editor in place. The route Sheet also uses the inline editor
 * for a served wait when its own Value row does not offer that edit.
 */
export function FigureEdit({ inPlace = false, ...props }: FigureEditProps & { inPlace?: boolean }): JSX.Element | null {
  const hasCard = useViewStore((s) => s.view?.model?.cards.some((c) => c.id === props.id) === true)
  return isOlumiCoreLane() && hasCard && !inPlace && (!props.inlineAnswer || isSizeEdit(props.edit)) ? <FigureOpener {...props} /> : <FigureEditInPlace {...props} />
}
