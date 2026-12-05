import { modelEditNow } from '../../model/editing'
import { PANEL_FRAME, PANEL_SECTION_HEADER, PANEL_SECTION_STACK } from '../../ds/panel/PanelSection'
import { PanelSection } from '../../ds/panel'
import { chipIconChrome, controls } from '../../../styles/controls'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { ICONS, OkIcon, OkIconButton } from '../../look/icons'
import { Hover, HoverButton } from '../../look/Hover'
import { typography, lookType } from '../../../styles/typography'
import { LOOK_CHIP_CLASS } from '../../../v5/blocks/chipClass'
import { cardEditRows, linkEditRows } from '../../../canvas/contextMenu/laneMenu'
import { useLaneCtx } from '../../../canvas/contextMenu/useLaneMenu'
import { useShowToast } from '../../../canvas/ToastContext'
import { useCanvasStore } from '../../../canvas/store'
import { AttentionNoteBody, ATTENTION_CARD_COPY } from '../../../canvas/components/AttentionNoteBody'
import { clearOlumiAttention, type OlumiAttention } from '../../../canvas/utils/olumiAttention'
import { useIsViewer } from '../../../lib/viewerMode'
import { CANVAS_LAYER_CLASS } from '../../../canvas/layers'
import { NodeShapeIndicator } from '../../../canvas/nodes/NodeShapeIndicator'
import type { NodeTarget } from '../../../canvas/contextMenu/types'
import type { ViewCard, ViewLink, ViewModel } from '../../client'
import type { FigureRange } from '../contract'
import { figureRange, isDisputedLink, linkRole, sizedLink } from '../contract'
import { useFigureDiffers, WhereYouDiffer } from '../../../olumiCore/team/CardDispute'
import { CommitToThisButton } from '../team/CommitForm'
import { useCommitted } from '../team/CommittedMark'
import { FigureInspector, INSPECTOR_WORDS, WhatItMoves } from '../inspect/FigureInspector'
import { CardValueRow, ValueRow } from '../inspect/ValueRow'
import { CONNECTION_WORDS, connectionsOf } from '../inspect/connections'
import { focusNodeById } from '../../../canvas/utils/focusHelpers'
import { useUIStore } from '../../../stores/uiStore'
import { focusAssumption } from '../../focus/subject'
import { useViewStore } from '../../store'
import { useDriverOf } from '../../lens'
import { linkAtId, linkEndHeading, linkWriteAuthority, type LinkControl } from '../../layout'
import { coreHoverValueOf } from '../../previous/CoreCard'
import { actionOf, actionTargetOf } from '../actions'
import { ActionDifference } from './ActionDifference'
import { isSizeEdit, type EditSpec } from './EditForm'
import { OLDER_DETAILS_FORM_ANCHOR, openLaneForm, openLinkRemoval } from './structuralEdits'
import { RenameHeading } from './RenameHeading'
import { canRenameCard } from './renameCard'
import { CardWords } from '../../SelectedRename'
import { changesNoFigure, movedBy, SelectedExplain } from '../../look/SelectedExplain'
import { useLaneEditor } from './editorStore'
import { detailsOf, returnDetailsFocus, useLaneInspector, type DetailsTarget } from './inspectorStore'
import { optionValuesOf } from './optionValues'
import { boardNotesOf, disputeNoteLines, restsOnNoteLines, workedNoteLines, worthCheckingNoteLines, type BoardNoteLine } from './boardNoteLines'
import { DETAILS_H, DETAILS_X, DETAILS_Y, stayBeside } from './placeBeside'
import { RouteChecks } from './RouteChecks'
import { LinkCausalDetails } from './LinkCausalDetails'
import { OlumiMark, PersonMark } from '../cards/marks'
import { useFrameStage } from '../frame/useFrameStage'

const NOOP = () => undefined
/** The box's own fixed words (chrome). */
export const BOX_WORDS = {
  value: 'Value', from: 'Where this comes from', more: 'More options', actions: 'Actions', edit: 'Edit',
  restsOn: 'Rests on', toCheck: 'To check', openQuestions: 'Open questions', working: 'Working', disputes: 'Disputes',
} as const

function SharedLinkDetails({ model, link }: { model: ViewModel; link: ViewLink }) {
  return (
    <>
      <p className="m-0 text-text-body">{linkEndHeading(model, link.from)} → {linkEndHeading(model, link.to)}</p>
      <p className="m-0 text-text-body">These connections can be viewed here. Editing is unavailable for this pair.</p>
    </>
  )
}

function LinkStrengthRow({ id, link }: LinkControl) {
  const drawn = useRef<LinkControl>()
  const edit = link.size?.edit
  if (drawn.current === undefined && isSizeEdit(edit)) drawn.current = { id, link }
  return drawn.current === undefined ? null : <ValueRow item={{ kind: 'link', id, linkControl: drawn.current, edit: isSizeEdit(edit) ? edit : null, subject: link.size?.text ?? '' }} />
}
/**
 * The one small form, from the box's buttons: it takes the box's place (one thing open at a time). On the lane it is placed beside the same
 * card by the same rule as the box (`beside`: never over the card, inside the free canvas); the older look keeps its fixed anchor, as before.
 */
const openFormHere = (spec: EditSpec): void => {
  const open = useLaneInspector.getState().current
  const lane = isOlumiCoreLane()
  const beside = lane && open?.kind === 'details' ? open.target : undefined
  openLaneForm(spec, lane ? undefined : OLDER_DETAILS_FORM_ANCHOR, beside)
}

type Range = (card: ViewCard, r: FigureRange) => ReactNode
/** `range`: the slot for a figure's range chart (the scale lane's RangeBar); called only for a card whose View carries a numeric range. */
export function LaneInspector({ range }: { range?: Range } = {}): JSX.Element | null {
  return isOlumiCoreLane() ? <LaneBox range={range} /> : <OlderInspector range={range} />
}

/** Open a card's Sheet, with edit intent only when the current View allows editing. */
export function openCardSheet(cardId: string, { edit = false, opener }: { edit?: boolean; opener?: HTMLElement | SVGElement } = {}): boolean {
  const target = { kind: 'card', id: cardId } as const
  const current = useLaneInspector.getState().current
  const same = current?.kind === 'details' && current.target.kind === 'card' && current.target.id === cardId ? current : null
  const back = opener ?? same?.opener
  return useLaneInspector.getState().show({
    kind: 'details', target,
    ...(back === undefined ? {} : { opener: back }),
    ...(edit && canOpenCardEditor(cardId) ? { edit: 'value' as const } : {}),
  })
}

function canOpenCardEditor(id: string): boolean {
  return modelEditNow().base !== null && useViewStore.getState().view?.model?.cards.some((card) => card.id === id && card.figure?.edit != null) === true
}

function Committed({ card }: { card: string }): JSX.Element | null {
  const k = useCommitted(card)
  if (k === null) return null
  return (
    <p className="m-0 flex items-start gap-2 text-text-body" data-testid="lane-inspector-committed" data-commitment={k.id}>
      <OkIcon id="committed" size={14} decorative className="mt-1" /><span className="min-w-0 break-words">{k.lines.join(' · ')}</span>
    </p>
  )
}

function NoteMarks({ line }: { line: BoardNoteLine }) {
  return <>{line.marks?.map((mark) => (
    <span key={mark} data-view={line.markAt} role="img" aria-label={ICONS[mark].hover} className="mt-1 inline-flex flex-none"><OkIcon id={mark} size={14} decorative /></span>
  ))}</>
}

function CardNoteSection({ label, lines, id }: { label: string; lines: readonly BoardNoteLine[]; id: string }) {
  if (lines.length === 0) return null
  return (
    <PanelSection lane variant="quiet" fold="closed" heading={label} data-testid={id}>
      <ul className="m-0 list-none space-y-2 p-0 text-text-body">
        {lines.map((line) => (
          <li key={line.at} className="flex items-start gap-2">
            <NoteMarks line={line} /><span data-view={line.at} className="min-w-0 whitespace-pre-wrap break-words">{line.text}</span>
          </li>
        ))}
      </ul>
    </PanelSection>
  )
}

function CardDisputes({ card }: { card: ViewCard }) {
  const differences = useFigureDiffers(card.id)
  // These two Core surfaces have no shared dispute identifier for matching a line to a revealed difference.
  if (differences.length > 0) return null
  return <CardNoteSection label={BOX_WORDS.disputes} lines={disputeNoteLines(card)} id="lane-inspector-disputes" />
}

function openAssumption(record: string, close: () => void) {
  focusNodeById(record)
  focusAssumption(record)
  useUIStore.getState().forceActivateOutputTab('stress')
  close()
}

function Connections({ card, model, effects }: { card: ViewCard; model: ViewModel | null; effects?: readonly BoardNoteLine[] }): JSX.Element | null {
  const edges = useCanvasStore((s) => s.edges)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const connected = useMemo(() => (model === null ? [] : connectionsOf(model, card, edges, effects)), [model, card, edges, effects])
  const links = useMemo(() => {
    const byNeighbour = new Map<string, Array<{ id: string; title: string; disputed: boolean }>>()
    if (model === null) return byNeighbour
    for (const edge of edges) {
      const incoming = edge.target === card.id
      if (!incoming && edge.source !== card.id) continue
      const link = linkAtId(model, edge.id)?.link
      if (link === undefined || link.kind === 'reason') continue
      const neighbour = incoming ? edge.source : edge.target
      const key = `${incoming ? 'in' : 'out'}:${neighbour}`
      const item = { id: edge.id, title: link.title, disputed: isDisputedLink(link) }
      const existing = byNeighbour.get(key)
      if (existing === undefined) byNeighbour.set(key, [item])
      else existing.push(item)
    }
    return byNeighbour
  }, [model, card.id, edges])
  const sets = card.family === 'option' ? card.sets ?? [] : []
  const groups = connected.length === 0 && sets.length > 0 ? [{ heading: CONNECTION_WORDS.changes, items: [], remaining: [] }] : connected
  if (groups.length === 0) return null
  return (
    <div className={PANEL_SECTION_STACK} data-testid="lane-inspector-connections">
      {groups.map((g) => (
        <PanelSection lane key={g.heading} heading={g.heading} data-connections={g.heading}>
            <ul className="m-0 list-none space-y-2 p-0">
              {g.heading === CONNECTION_WORDS.changes && sets.map((set, i) => {
                const at = `${card.id}.sets.${i}`
                return (
                  <li key={`set:${set.id}`} className="flex flex-wrap items-start gap-x-2 text-text-body" data-view={at}>
                    <Hover className="min-w-0 break-words" words={set.label} wordsAt={`${at}.label`} data-view={`${at}.label`}>{set.label}</Hover>
                    <Hover className="min-w-0 break-words" words={set.figure?.title} wordsAt={`${at}.figure.title`} data-view={`${at}.figure.text`}>{set.figure?.text}</Hover>
                    <span className="inline-flex shrink-0 gap-1" data-view={`${at}.whose`}>
                      {set.whose === 'theirs' ? null : <OlumiMark words={set.author ?? 'Olumi'} />}
                      {set.whose === 'olumi' ? null : <PersonMark words={set.author ?? 'Person'} />}
                    </span>
                  </li>
                )
              })}
              {(expanded.has(g.heading) ? [...g.items, ...g.remaining] : g.items).map((i) => {
                const relationships = links.get(`${g.heading === CONNECTION_WORDS.drivenBy ? 'in' : 'out'}:${i.id}`) ?? []
                return (
                  <li key={i.id} className="flex items-start gap-2 text-text-body" data-connected={i.id} data-connected-kind={i.kind ?? undefined}>
                    {i.kind === null ? null : <NodeShapeIndicator nodeKind={i.kind} dashedOutline={i.dashed} size={10} className="mt-1 flex-none" />}
                    <div className="min-w-0 break-words">
                      <div className="flex items-start gap-2">
                        {i.effects?.filter((line) => line.marks !== undefined).map((line) => <NoteMarks key={line.markAt ?? line.at} line={line} />)}
                        <span data-connected-name="" className="min-w-0">{i.name}</span>
                      </div>
                      {i.effects?.map((line) => line.heading === undefined ? null : (
                        <div key={line.at} data-view={line.at} className="whitespace-pre-wrap break-words">{line.text}</div>
                      ))}
                      {relationships.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {relationships.map((link) => (
                            <button key={link.id} type="button" className={`${LOOK_CHIP_CLASS} min-w-0 whitespace-normal text-left`}
                              data-connection-link={link.id} aria-label={`${link.disputed ? 'Follow disputed assumption' : 'Inspect link'}: ${link.title || i.name}`}
                              onClick={(event) => {
                                if (link.disputed) useCanvasStore.getState().selectNodeWithoutHistory(card.id)
                                useLaneInspector.getState().open({ kind: 'link', id: link.id }, event.currentTarget)
                              }}>
                              {link.disputed ? 'Follow disputed assumption' : relationships.length === 1 ? 'Inspect link' : link.title || 'Inspect link'}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
              {g.remaining.length > 0 && (
                <li data-connections-more={g.remaining.length}>
                  <button type="button" className={LOOK_CHIP_CLASS} aria-expanded={expanded.has(g.heading)}
                    onClick={() => setExpanded((current) => {
                      const next = new Set(current)
                      if (next.has(g.heading)) next.delete(g.heading)
                      else next.add(g.heading)
                      return next
                    })}>
                    {expanded.has(g.heading) ? 'Show fewer' : `Show ${g.remaining.length} more`}
                  </button>
                </li>
              )}
            </ul>
        </PanelSection>
      ))}
    </div>
  )
}

function LaneSheet({ target: { kind, id }, heading, close, actions, plainOpening, children }: {
  target: DetailsTarget
  heading: ReactNode
  close: ReactNode
  actions: ReactNode
  plainOpening: number | null
  children: ReactNode
}) {
  const box = useRef<HTMLElement>(null)
  const header = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const footer = useRef<HTMLDivElement>(null)
  const [wholeSheetScrolls, setWholeSheetScrolls] = useState(false)
  const frameOpen = useFrameStage((s) => s.open)
  const fromAction = useLaneInspector((s) => s.current?.kind === 'details' && s.current.opener?.closest('[data-action-step]') != null)
  // The Frame's stage makes canvas siblings inert. Its Sheet needs to stay inside that stage to keep both the Sheet and its opener usable.
  const frameHost = frameOpen && fromAction ? document.querySelector('[data-testid="frame-stage"]') : null
  // A plain opening focuses the keyboard stop. The stop follows the scroller when the sheet changes scroll mode.
  useLayoutEffect(() => {
    const sheet = box.current, content = body.current
    if (sheet === null || content === null) return
    const active = sheet.ownerDocument.activeElement
    const scroller = wholeSheetScrolls ? sheet : content
    const previousScroller = wholeSheetScrolls ? content : sheet
    if (active === previousScroller || (plainOpening !== null && !sheet.contains(active))) {
      scroller.focus({ preventScroll: true })
    }
  }, [plainOpening, wholeSheetScrolls, frameHost])
  const hasActions = actions != null

  useLayoutEffect(() => stayBeside(() => box.current, { kind, id }, { x: DETAILS_X, y: DETAILS_Y, h: DETAILS_H }), [kind, id, frameHost])
  useLayoutEffect(() => {
    const sheet = box.current!, top = header.current!, content = body.current!, bottom = footer.current
    const px = (value: string) => Number.parseFloat(value) || 0
    // Measure the space left by the chrome in either scroll mode, including the float's inset and gaps.
    const update = () => {
      const style = getComputedStyle(sheet)
      const chrome = top.offsetHeight + (bottom?.offsetHeight ?? 0) + px(style.rowGap) * (hasActions ? 2 : 1)
      const room = sheet.clientHeight - px(style.paddingTop) - px(style.paddingBottom) - chrome
      setWholeSheetScrolls(sheet.clientHeight > 0 && room < px(getComputedStyle(content).lineHeight))
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(sheet)
    observer.observe(top)
    if (bottom !== null) observer.observe(bottom)
    return () => observer.disconnect()
  }, [kind, id, hasActions, frameHost])

  const frame = `nodrag nopan fixed ${CANVAS_LAYER_CLASS.sheet} ok-float ${PANEL_FRAME} ok-lane-box ${lookType.body} left-[var(--lane-details-x,76px)] top-[var(--lane-details-y,112px)] flex flex-col ${wholeSheetScrolls ? 'overflow-y-auto' : 'overflow-hidden'}`
  const sheet = (
    <aside ref={box} data-olumi-look-portal="" role="complementary" aria-label="Details" data-testid="lane-inspector" data-state="pinned" data-kind={kind}
      data-box-card={kind === 'card' ? id : undefined} tabIndex={wholeSheetScrolls ? 0 : undefined} className={frame}>
      <div ref={header} className={`${PANEL_SECTION_HEADER} shrink-0`}>
        {heading}
        {close}
      </div>
      <div ref={body} className={`min-h-0 ${PANEL_SECTION_STACK} ${wholeSheetScrolls ? 'shrink-0' : 'overflow-y-auto'}`}
        data-details-scroll={wholeSheetScrolls ? undefined : ''} tabIndex={wholeSheetScrolls ? undefined : 0}>
        {children}
      </div>
      {hasActions ? <div ref={footer} className="shrink-0 space-y-1" data-testid="lane-inspector-actions">{actions}</div> : null}
    </aside>
  )
  return frameHost === null ? sheet : createPortal(sheet, frameHost)
}

const proposalIcon = { added: 'proposal-added', changed: 'proposal-changed' } as const

function CardSheetNote({ cardId, opening }: { cardId: string; opening: number | null }) {
  const attention = useCanvasStore((s) => {
    const hold = s.olumiAttention
    return hold?.nodeIds[0] === cardId && (hold.note || hold.caveat) && s.nodes.some((n) => n.id === cardId) ? hold : null
  })
  const [held, setHeld] = useState({ attention, key: 0 })
  // A replacement hold can reuse both the card and turn ID. Key the draft and fold to the hold itself.
  if (held.attention !== attention) setHeld({ attention, key: held.key + 1 })
  return attention === null ? null : <SheetNote key={held.key} attention={attention} cardId={cardId} opening={opening} />
}

function SheetNote({ attention, cardId, opening }: { attention: OlumiAttention; cardId: string; opening: number | null }) {
  const id = useId()
  const nodes = useCanvasStore((s) => s.nodes)
  const savedModel = useCanvasStore((s) => s.lastServerGraphHash)
  const viewer = useIsViewer()
  const [answer, setAnswer] = useState('')
  const [whyOpen, setWhyOpen] = useState(false)

  useLayoutEffect(() => {
    if (opening !== null) document.getElementById(id)?.focus()
  }, [id, opening])

  const focusDetails = () => document.getElementById(id)?.parentElement?.closest<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true })
  const dismiss = () => {
    focusDetails()
    clearOlumiAttention()
  }
  return (
    <PanelSection lane id={id} tabIndex={-1} heading={attention.note?.title || ATTENTION_CARD_COPY.note}
      marker={<OkIcon id="olumi-mark" size={14} decorative />} aria-label={ATTENTION_CARD_COPY.note} data-testid="lane-inspector-note">
      <AttentionNoteBody attention={attention} anchorId={cardId} nodes={nodes} savedModel={savedModel}
        lane live sheet viewer={viewer} answer={answer} setAnswer={setAnswer} whyOpen={whyOpen} setWhyOpen={setWhyOpen}
        dismiss={dismiss} onDetails={focusDetails} />
    </PanelSection>
  )
}

function LaneBox({ range }: { range?: Range }): JSX.Element | null {
  const target = useLaneInspector(detailsOf)
  // The shared editor holds an unfinished draft when the sheet closes or hands the field back to the board.
  const editingValue = useLaneEditor((s) => s.active?.host.startsWith('sheet:value:') === true)
  const renaming = useLaneEditor((s) => s.active?.host.startsWith('sheet:name:') === true)
  const section = useLaneInspector((s) => (s.current !== null && s.current.kind === 'details' ? s.current.section ?? null : null))
  const noteOpening = useLaneInspector((s) => s.current?.kind === 'details' && s.current.section === 'note' ? s.current.n : null)
  const checkOpening = useLaneInspector((s) => s.current?.kind === 'details' && s.current.section === 'check' ? s.current.n : null)
  const plainOpening = useLaneInspector((s) => s.current?.kind === 'details' && s.current.edit === undefined ? s.current.n : null)
  const opening = useLaneInspector((s) => s.current?.kind === 'details' && s.current.target.kind === 'link' ? s.current.n : 0)
  const close = useLaneInspector((s) => s.close)
  const view = useViewStore((s) => s.view)
  const sid = useViewStore((s) => s.sid)
  const past = useViewStore((s) => s.at !== null)
  const showToast = useShowToast()
  const ctx = useLaneCtx({ showToast, onClose: NOOP, openForm: openFormHere, openRemove: openLinkRemoval })
  const model = view?.model ?? null
  const card = target?.kind === 'card' ? model?.cards.find((c) => c.id === target.id) ?? null : null
  const line = target?.kind === 'link' && model !== null ? linkAtId(model, target.id) : null
  const link = line?.link ?? null
  const shared = line !== null && model !== null && !linkWriteAuthority(model, line.i).ok
  // The item gone from the model: pinned details close rather than show what is not there (another scenario closes them in LaneEditingLayer).
  useEffect(() => { if (target !== null && card === null && link === null) close() }, [target, card, link, close])
  // The Value row is the one place a figure, a risk's size or a link's strength is changed (surfaces step 5), so no button here opens a form for them.
  const linkId = target?.id
  const rows = useMemo(() => (card !== null ? cardEditRows(card, ctx) : link !== null && linkId !== undefined ? linkEditRows({ id: linkId, link }, ctx) : []).filter((r) => r.id !== 'size' && r.id !== 'change-figure'), [card, link, linkId, ctx])
  const [more, setMore] = useState(false)
  // While "What would change" is on: core's own sentence for each option this card's figure moves most (what the card's pop-up said then).
  const drives = useDriverOf(target?.kind === 'card' ? target.id : '')
  const shown = target !== null && (card !== null || link !== null)
  const at = target !== null && shown ? `${target.kind}:${target.id}` : ''
  useEffect(() => { setMore(false) }, [at])
  if (target === null || (card === null && link === null)) return null
  const action = past ? null : actionOf(view)
  const actionTarget = view !== null && action?.kind === 'crux' ? actionTargetOf(view, action) : null
  const actionDifference = view !== null && sid !== null && action?.kind === 'crux' && action.difference != null
    && actionTarget?.kind === target.kind && actionTarget.id === target.id
    ? <ActionDifference sid={sid} view={view} difference={action.difference} /> : null
  const closeX = <button type="button" aria-label="Close details" onClick={() => { const was = useLaneInspector.getState().current; close(); returnDetailsFocus(was) }} className={`${chipIconChrome} ${lookType.controlCompact} grid flex-none cursor-pointer place-items-center text-text-light hover:bg-panel-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`}><OkIcon id="cancel-close" size={14} decorative inherit /></button>
  const chip = (r: (typeof rows)[number]) => {
    const Icon = r.icon
    return <HoverButton key={r.id} type="button" disabled={!r.enabled} words={r.enabled ? r.tooltip : (r.disabledReason ?? r.tooltip)} data-testid={`lane-inspector-${r.id}`} onClick={() => { if (!r.enabled) return; setMore(false); r.action() }}
      className={LOOK_CHIP_CLASS}>{Icon && <Icon size={14} />}{r.label}</HoverButton>
  }

  if (line !== null && link !== null && model !== null) {
    const disputed = isDisputedLink(link)
    const recordedSize = link.causal?.strength?.figure
    const sizeFigures = new Set(!disputed || shared || past ? [] : typeof recordedSize === 'string' ? [recordedSize] : model.links.flatMap((wire) => {
      if (linkRole(wire) !== 'size') return []
      const pair = sizedLink(wire)
      return pair?.from === link.from && pair.to === link.to ? [wire.from] : []
    }))
    const input = sizeFigures.size === 1
      ? model.cards.find((card) => card.family === 'quantity' && sizeFigures.has(card.id)) : undefined
    return (
    <LaneSheet target={target} close={closeX} plainOpening={plainOpening}
      heading={<h2 className={`${lookType.heading} min-w-0 break-words text-text-header`} data-testid="lane-inspector-title" data-view={`links.${line.i}.title`}>{link.title}</h2>}
      actions={rows.length === 0 && input === undefined ? null : <div className="flex flex-wrap gap-1" role="group" aria-label={BOX_WORDS.actions}>
        {input === undefined ? null : <button type="button" className={LOOK_CHIP_CLASS} onClick={() => openAssumption(input.id, close)}>
          <OkIcon id="what-if" size={14} decorative inherit />{INSPECTOR_WORDS.testAssumption}
        </button>}{rows.map(chip)}
      </div>}>
      {actionDifference}
      <LinkCausalDetails view={past ? null : view} model={model} link={link} index={line.i} shared={shared}>
        <LinkStrengthRow key={`${target.id}:${opening}`} id={target.id} link={link} />
      </LinkCausalDetails>
    </LaneSheet>
    )
  }

  const c = card!
  const notes = model === null ? null : boardNotesOf(model)
  const value = coreHoverValueOf(c)
  const perOption = optionValuesOf(c, model)
  const sourceBesideValue = value?.source != null && value.source !== c.author?.text
  const said = new Set([sourceBesideValue ? value?.source : null, c.author?.text])
  const option = c.family === 'option'
  const headline = c.headline
  // The uncalculated result's title carries the missing-path next step. A typed wait can still supply a separate next step.
  const showsMissingPath = headline?.state === 'none' && !!headline.title && !headline.shared && !c.needs?.length
    && c.rows.some((row) => row.kind === 'none' && !row.computed && row.aim_id === headline.aim_id)
  const r = c.figure === null ? null : figureRange(c)
  // The card's own ask action (the right-click menu's "Explain"), pointed at this card's canvas node.
  const node = useCanvasStore.getState().nodes.find((n) => n.id === c.id)
  const ask = node === undefined ? null : () => ctx.act.ask({ kind: 'node', nodeId: node.id, nodeType: node.type as NodeTarget['nodeType'], node, screenPos: { x: 0, y: 0 } }, 'explain_element')
  const canTry = c.family === 'quantity'
  // The source fold holds Core's account and, for an option, the calculations it feeds.
  // C6 (20 Nov, said once): a sentence core's `detail` already holds is the detail's, drawn once there, never again as its own line.
  const inDetail = (s: string | null | undefined): boolean => s != null && s !== '' && c.detail.includes(s)
  const figureSaid = c.figure !== null && c.figure.title !== '' && c.figure.title !== c.figure.text && !inDetail(c.figure.title) ? c.figure.title : null
  const explain = option && view !== null && (movedBy(view, c).length > 0 || changesNoFigure(view, c))
  // The rest of what the card's old pop-up said, in core's words, each once: an option's own line, the reason, and (lens on) what it drives.
  // (A person's author line carries core's account of it, their own words quoted: drawn here, not left to a browser tip.)
  const also = [c.author != null && c.author.by !== 'olumi' && c.author.title !== c.author.text ? c.author.title : null, option ? c.face?.line?.text ?? null : null, c.figure === null && c.rows.length === 0 ? null : c.reason ?? null, ...(drives ?? []).map((o) => o.driver?.title ?? null)]
    // Said once: core's `detail` (drawn first in the fold) usually ends with the author's account whole; a line the detail already holds is not drawn again.
    .filter((x, i, a): x is string => x != null && x !== '' && x !== value?.text && x !== c.headline?.title && !c.detail.includes(x) && a.indexOf(x) === i)
  const olumiSaid = c.olumi === null || said.has(c.olumi.title) || inDetail(c.olumi.title) ? null : c.olumi.title
  const hasFrom = olumiSaid !== null || c.detail !== '' || figureSaid !== null || explain || also.length > 0
  const heading = (
    <div className="min-w-0">
      {canRenameCard(c) ? <RenameHeading key={c.id} card={c} gate={ctx.gate} />
        : <h2 className={`${lookType.heading} break-words text-text-header`} data-testid="lane-inspector-title">{c.heading}</h2>}
      <p className={`${lookType.meta} m-0 mt-2 flex flex-wrap items-center gap-2 empty:hidden text-text-light`} data-testid="lane-inspector-authorship">
        {c.olumi === null ? null : <span role="img" aria-label={c.olumi.title} className="inline-flex" data-testid="lane-inspector-olumi"><OkIcon id="olumi-mark" size={14} decorative /></span>}
        <CardWords id={c.id} card={c} ids={{ author: 'lane-inspector-author', basis: 'lane-inspector-basis' }} only="author" />
        {sourceBesideValue ? <span className="text-info" data-testid="lane-inspector-value-source">{value?.source}</span> : null}
        {c.status === null ? null : <span data-testid="lane-inspector-status">{c.status}</span>}
      </p>
    </div>
  )
  const actions = (
    <>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={BOX_WORDS.actions}>
        {option && c.status === null ? <CommitToThisButton option={c.id} secondary={editingValue} /> : null}
        {ask === null ? null : <button type="button" data-testid="inspector-ask" onClick={ask} className={LOOK_CHIP_CLASS}><OkIcon id="ask-about-this" size={14} decorative inherit />{INSPECTOR_WORDS.ask}</button>}
        {!canTry ? null : <button type="button" data-testid="inspector-test-assumption" onClick={() => openAssumption(c.id, close)} className={LOOK_CHIP_CLASS}><OkIcon id="what-if" size={14} decorative inherit />{INSPECTOR_WORDS.testAssumption}</button>}
        {rows.length === 0 ? null : <OkIconButton id="more" size={14} tone="ghost" className="focus-visible:ring-text-header" pressed={more} onClick={() => setMore((m) => !m)} testid="lane-inspector-more" />}
      </div>
      {more && rows.length > 0 ? <div className="flex flex-wrap gap-1" role="group" aria-label={BOX_WORDS.edit}>{rows.map(chip)}</div> : null}
    </>
  )
  return (
    <LaneSheet target={target} heading={heading} close={closeX} actions={actions} plainOpening={plainOpening}>
      {actionDifference}
      <CardSheetNote cardId={c.id} opening={noteOpening} />
      {option ? <RouteChecks key={`${c.id}:${checkOpening}`} card={c} model={model} label={BOX_WORDS.toCheck} open={section === 'check'} /> : null}
      {/* A held proposal's change to this card, in Core's words. */}
      {c.change == null ? null : (
        <Hover as="p" words={c.change.title} focusable={false} className={`m-0 whitespace-pre-line break-words ${lookType.meta} text-info`} data-testid="lane-inspector-change" data-change-kind={c.change.kind}>
          <OkIcon id={proposalIcon[c.change.kind]} size={14} decorative className="ok-lane-proposal-icon" testid={`lane-inspector-change-${c.change.kind}-icon`} />{c.change.title}
        </Hover>
      )}
      {/* Per-option workings and their approval marks. */}
      {perOption === null ? null : (
        <PanelSection lane heading={BOX_WORDS.value} data-testid="lane-inspector-value">
            <ul className="m-0 list-none space-y-2 break-words p-0 text-text-header" data-testid="lane-inspector-figure">
              {perOption.map((o) => (
                <li key={o.option} data-option-value={o.option} data-option-withheld={o.withheld || undefined}>
                  {o.heading === '' ? null : `${o.heading}: `}<span className={o.withheld ? 'text-text-light' : undefined}>{o.text}</span>
                  {o.ifApproved === null ? null : (
                    <>{' '}<Hover words={o.ifApproved.title} focusable={false} className="text-info whitespace-pre-line" data-testid="lane-inspector-if-approved" data-view={`${c.id}.values.${o.at}.if_approved`}>
                      {/* Core sends this mark only when approval would change the current value. */}
                      <OkIcon id={proposalIcon.changed} size={14} decorative className="ok-lane-proposal-icon" testid="lane-inspector-if-approved-icon" />{o.ifApproved.title}
                    </Hover></>
                  )}
                </li>
              ))}
            </ul>
        </PanelSection>
      )}
      <CardWords id={c.id} card={c} ids={{ author: 'lane-inspector-author', basis: 'lane-inspector-basis' }} only="basis" />
      {option && !showsMissingPath && headline?.add ? <p className="m-0 whitespace-pre-wrap break-words text-text-body" data-testid="lane-inspector-add">{headline.add}</p> : null}
      {(range === undefined || r === null) && (c.figure === null || renaming) ? null : (
        <PanelSection lane>
          {range === undefined || r === null ? null : <div data-testid="inspector-range">{range(c, r)}</div>}
          {c.figure === null || renaming ? null : <CardValueRow key={c.id} card={c} />}
        </PanelSection>
      )}
      <div className={`${PANEL_SECTION_STACK} empty:hidden`}>
        {c.figure === null ? null : <WhatItMoves figure={c.id} />}
        {/* 3. A commitment. 4. Where the team differs. 5. What it is connected to. */}
        {option ? <Committed card={c.id} /> : null}
        <WhereYouDiffer card={c.id} open={section === 'differ'} />
        <Connections key={`${c.id}:connections`} card={c} model={model} effects={(option ? notes?.routeEffects : notes?.effects)?.get(c.id)} />
        {option ? null : <>
          <CardNoteSection key={`${c.id}:rests-on`} label={BOX_WORDS.restsOn} lines={restsOnNoteLines(c)} id="lane-inspector-rests-on" />
          <CardNoteSection key={`${c.id}:to-check`} label={BOX_WORDS.toCheck} lines={worthCheckingNoteLines(c)} id="lane-inspector-to-check" />
        </>}
        <CardNoteSection key={`${c.id}:questions`} label={BOX_WORDS.openQuestions} lines={notes?.questions.get(c.id) ?? []} id="lane-inspector-questions" />
        <CardNoteSection key={`${c.id}:working`} label={BOX_WORDS.working} lines={workedNoteLines(c)} id="lane-inspector-working" />
        <CardDisputes key={c.id} card={c} />
        {/* 6. Where it comes from: core's own account, folded. */}
        {!hasFrom ? null : (
          <PanelSection lane variant="quiet" fold="closed" heading={BOX_WORDS.from} data-testid="lane-inspector-from">
            {/* Olumi's own account of what it proposed (its mark is in the header, and the value says whose it is): whole here, in Olumi's blue. */}
            {olumiSaid === null ? null : <p className="m-0 break-words text-info" data-testid="lane-inspector-source">{olumiSaid}</p>}
            {c.detail === '' ? null : <p className="m-0 break-words text-text-body" data-testid="lane-inspector-detail">{c.detail}</p>}
            {figureSaid === null ? null : <p className="m-0 break-words text-text-body" data-testid="lane-inspector-figure-said">{figureSaid}</p>}
            {also.map((x) => <p key={x} className="m-0 break-words text-text-body" data-testid="lane-inspector-also">{x}</p>)}
            {!explain || view === null ? null : <SelectedExplain view={view} id={c.id} testid="lane-inspector-explain" workingsOnly />}
          </PanelSection>
        )}
      </div>
    </LaneSheet>
  )
}

/** The older look (off the lane): the details panel at its fixed corner, one scrolling box, with its own figure field and form buttons, as before. */
function OlderInspector({ range }: { range?: Range }): JSX.Element | null {
  const target = useLaneInspector(detailsOf), close = useLaneInspector((s) => s.close)
  const view = useViewStore((s) => s.view)
  const showToast = useShowToast()
  const ctx = useLaneCtx({ showToast, onClose: NOOP, openForm: openFormHere })
  const model = view?.model ?? null
  const card = target?.kind === 'card' ? model?.cards.find((c) => c.id === target.id) ?? null : null
  const line = target?.kind === 'link' && model !== null ? linkAtId(model, target.id) : null
  const link = line?.link ?? null
  const shared = line !== null && model !== null && !linkWriteAuthority(model, line.i).ok
  useEffect(() => { if (target !== null && card === null && link === null) close() }, [target, card, link, close])
  // The "Your figure" field below carries its own "Change figure" button, so the edit row for it is not drawn as well (said once).
  const figureField = card?.figure?.edit != null && !isSizeEdit(card.figure.edit)
  const linkId = target?.id
  const rows = useMemo(() => (card !== null ? cardEditRows(card, ctx) : link !== null && linkId !== undefined ? linkEditRows({ id: linkId, link }, ctx) : []).filter((r) => !(figureField && r.id === 'change-figure')), [card, link, linkId, ctx, figureField])
  if (target === null || (card === null && link === null)) return null
  const title = card !== null ? card.heading : link!.title
  const node = card === null ? undefined : useCanvasStore.getState().nodes.find((n) => n.id === card.id)
  const ask = node === undefined ? null : () => ctx.act.ask({ kind: 'node', nodeId: node.id, nodeType: node.type as NodeTarget['nodeType'], node, screenPos: { x: 0, y: 0 } }, 'explain_element')
  return (
    <aside role="complementary" aria-label="Details" data-testid="lane-inspector" data-kind={target.kind}
      className={`nodrag nopan fixed left-[76px] top-[112px] ${CANVAS_LAYER_CLASS.sheet} max-h-[60vh] w-[280px] space-y-2 overflow-y-auto rounded-lg border border-panel-border bg-panel p-3 shadow-2 ${typography.viewPanelBody}`}>
      <div className="flex items-start justify-between gap-2">
        <h2 className={`${typography.viewPanelBody} min-w-0 break-words text-text-header`} data-testid="lane-inspector-title">{title}</h2>
        <button type="button" aria-label="Close details" onClick={() => close()} className={`${controls.chipIcon} grid flex-none cursor-pointer place-items-center text-text-light hover:bg-panel-hover`}><OkIcon id="cancel-close" decorative inherit /></button>
      </div>
      {card === null ? null : (
        <>
          {card.detail === '' ? null : <p className="text-text-body" data-testid="lane-inspector-detail">{card.detail}</p>}
          {card.figure === null ? null : <Hover as="p" className="text-text-body" words={card.figure.title} data-testid="lane-inspector-figure">{card.figure.text}</Hover>}
          {card.olumi === null ? null : <p className={`${typography.viewPanelMeta} text-info`} data-testid="lane-inspector-source"><span aria-hidden="true">{card.olumi.glyph} </span>{card.olumi.title}</p>}
          {card.status === null ? null : <p className={`${typography.viewPanelMeta} text-text-light`}>{card.status}</p>}
          <FigureInspector card={card} range={range} onAsk={ask} onClose={() => close()} />
        </>
      )}
      {link === null || model === null ? null : shared ? <SharedLinkDetails model={model} link={link} /> : (
        <>
          {link.size === undefined ? null : <Hover as="p" className="text-text-body" words={link.size.title} data-testid="lane-inspector-strength">{link.size.text}</Hover>}
          {link.causal?.author == null ? null : <Hover as="p" className={`${typography.viewPanelMeta} text-text-light`} words={link.causal.author.title} data-testid="lane-inspector-source">{link.causal.author.text}</Hover>}
        </>
      )}
      {rows.length === 0 ? null : (
        <div className="flex flex-wrap gap-1 pt-1" role="group" aria-label="Edit">
          {rows.map((r) => (
            <HoverButton key={r.id} type="button" disabled={!r.enabled} words={r.enabled ? r.tooltip : (r.disabledReason ?? r.tooltip)} data-testid={`lane-inspector-${r.id}`} onClick={r.enabled ? r.action : undefined}
              className={`${controls.chipText} cursor-pointer border border-panel-border text-text-body hover:bg-panel-hover`}>{r.label}</HoverButton>
          ))}
        </div>
      )}
    </aside>
  )
}
