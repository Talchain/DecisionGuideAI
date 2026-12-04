import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { lookType } from '../../../styles/typography'
import { chipTextChrome } from '../../../styles/controls'
import { useEffect, useId, useRef } from 'react'
import type { ViewCard, ViewModel, ViewRow } from '../../client'
import { PanelEmpty, PanelPicker, PanelSection, PanelTable } from '../../ds/panel'
import { PANEL_SECTION_STACK } from '../../ds/panel/PanelSection'
import { optionCards } from '../../layout'
import { GlyphMark, Hover } from '../../look/Hover'
import { colourClass, OkIcon } from '../../look/icons'
import '../../look/olumiLook.css'
import { cardOf, chartGroupsOf } from '../../port/pick'
import { pressCard, ringFrom } from '../../reasoning/tabRing'
import { chanceForDots } from '../../resultRange'
import { useViewStore } from '../../store'
import { optionLetters } from '../cards/letters'
import { LetterChip } from '../cards/marks'
import { cardOfRecord, optionPathOf } from '../lenses/layers'
import { ChanceDots } from '../scale/ChanceDots'
import { useCompareSelection, type Pair } from './compareSelection'
import { useFocusSubject } from '../../focus/subject'
import { AskAbout } from '../ask/AskAbout'

export const COMPARE_OPTIONS_CHROME = {
  title: 'Compare options',
  picker: 'Options to compare',
  more: 'More on this aim',
  versions: 'Versions and what-ifs',
} as const

const RING = 'tool-compare-options'
type OptionEntry = { card: ViewCard; letter: string; row: ViewRow | undefined }
const noneReason = (row: Extract<ViewRow, { kind: 'none' }>) => row.text || row.title

function dotsOf(card: ViewCard, row: Extract<ViewRow, { kind: 'chance' }>): number | null {
  const headline = card.headline
  if (headline?.aim_id === row.aim_id &&
    (headline.state === 'none' || (headline.state === 'fixed' && row.chance === 0))) return null
  // Includes the row's own withheld, not-computable and fixed-miss states.
  return chanceForDots(row)
}

function readingOf({ card, row }: OptionEntry) {
  if (row === undefined) return null
  if (row.kind === 'none') return <PanelEmpty scope="cell" reason={noneReason(row)} />

  const likely = row.kind === 'chance' ? row.likely : null
  const ifApproved = row.kind === 'chance' ? row.if_approved : null
  return (
    <Hover words={row.title} className={`${lookType.meta} grid justify-items-start gap-1 text-text-body`}>
      {row.kind === 'chance' && <ChanceDots chance={dotsOf(card, row)} />}
      <span>
        {likely == null ? null : <><GlyphMark mark={likely} className="text-text-header" />{' '}</>}
        {row.olumi == null ? null : <><GlyphMark mark={row.olumi} className={colourClass('--info')} />{' '}</>}
        {ifApproved == null ? null : <><GlyphMark mark={ifApproved} className={colourClass('--info')} />{' '}</>}
        <span>{row.value}</span>
      </span>
    </Hover>
  )
}

function AimDetails({ model, entries, headingId }: { model: ViewModel; entries: readonly OptionEntry[]; headingId: string }) {
  const details = entries.map(({ card, letter, row }) => {
    if (row?.kind === 'none') return row.title === '' ? null : { card, letter, explanation: row.title }
    if (row?.kind !== 'chance') return null
    const figure = row.driver == null ? undefined : cardOfRecord(model, row.driver.figure)
    if (row.outcome == null && row.tail == null && figure == null) return null
    return { card, letter, outcome: row.outcome, tail: row.tail, figure }
  }).filter((detail) => detail !== null)
  if (details.length === 0) return null

  return (
    <PanelSection lane={isOlumiCoreLane()} fold="closed" heading={COMPARE_OPTIONS_CHROME.more} toggle={{ 'aria-describedby': headingId }}>
      <div className={`${lookType.meta} grid gap-2 py-1 text-text-light`}>
        {details.map(({ card, letter, explanation, outcome, tail, figure }) => (
          <div key={card.id} className="flex min-w-0 items-baseline">
            <span className="olumi-look contents"><LetterChip letter={letter} /></span>
            <div className="grid min-w-0 gap-1 break-words">
              {explanation === undefined ? null : <span>{explanation}</span>}
              {outcome == null ? null : <Hover words={outcome.title}>{outcome.text}</Hover>}
              {tail == null ? null : <span>{tail.text}</span>}
              {figure == null ? null : (
                <span className="flex items-start gap-1">
                  <OkIcon id="why-moves" size={14} decorative />
                  <span className="min-w-0">{figure.heading}</span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </PanelSection>
  )
}

const COLUMNS = [
  { key: 'option', label: null },
  { key: 'reading', label: null },
]

function AimGroup({ model, aimId, entries }: {
  model: ViewModel
  aimId: string | null
  entries: readonly OptionEntry[]
}) {
  const headingId = useId()
  const aim = entries.map(({ row }) => row).find((row) => row !== undefined && row.kind !== 'none')?.aim
    ?? cardOf(model, aimId)?.heading ?? ''
  const groups: [OptionEntry, ...OptionEntry[]][] = []
  const noneGroups = new Map<string, [OptionEntry, ...OptionEntry[]]>()
  for (const entry of entries) {
    const { row } = entry
    const reason = row?.kind === 'none' ? noneReason(row) : undefined
    const group = reason === undefined ? undefined : noneGroups.get(reason)
    if (group !== undefined) {
      group.push(entry)
      continue
    }
    const next: [OptionEntry] = [entry]
    groups.push(next)
    if (reason !== undefined) noneGroups.set(reason, next)
  }

  const rows = groups.map(([first, ...rest]) => {
    const group = [first, ...rest]
    return {
      key: rest.length === 0 ? first.card.id : `none|${aimId}|${first.card.id}`,
      lead: <span className="olumi-look inline-flex flex-wrap gap-1">{group.map(({ card, letter }) => <LetterChip key={card.id} letter={letter} />)}</span>,
      cells: {
        option: <div className="grid justify-items-start">{group.map(({ card }) => (
          <button key={card.id} type="button" onClick={() => pressCard(card.id)}
            className={`${chipTextChrome} ${lookType.controlCompact} min-w-0 text-left text-text-header`}>
            {card.heading}
          </button>
        ))}</div>,
        reading: readingOf(first),
      },
    }
  })

  return (
    <PanelSection lane={isOlumiCoreLane()} heading={<span id={headingId}>{aim}</span>}>
      <PanelTable caption={aim} columns={COLUMNS} rows={rows} />
      <AimDetails model={model} entries={entries} headingId={headingId} />
    </PanelSection>
  )
}

function OptionComparison({ model, options, a, b, setPair }: {
  model: ViewModel
  options: ViewCard[]
  a: ViewCard
  b: ViewCard | undefined
  setPair: (pair: Pair<string>) => void
}) {
  const aId = a.id
  const bId = b?.id
  const subject = useFocusSubject()
  const subjectId = subject?.source === 'canvas' && (subject.kind === 'option' || subject.kind === 'card') && options.some((card) => card.id === subject.id) ? subject.id : null
  const handledSubject = useRef<string | null>(null)
  const tool = useRef<HTMLElement>(null)

  useEffect(() => {
    if (handledSubject.current === subjectId) return
    handledSubject.current = subjectId
    if (subjectId === null || bId === undefined || subjectId === aId || subjectId === bId) return
    setPair([aId, subjectId])
    // Retarget focus to the new chip unless a picker button already has it.
    const pickerButtons = tool.current?.querySelectorAll<HTMLButtonElement>('[data-ds="panel-picker"] > button')
    if (pickerButtons !== undefined && !Array.from(pickerButtons).some((button) => button === document.activeElement)) {
      pickerButtons[options.findIndex((card) => card.id === subjectId)]?.focus()
    }
  }, [aId, bId, options, setPair, subjectId])

  useEffect(() => {
    // Canvas emphasis is card-only in this slice. Links stay unlit.
    const aCards = optionPathOf(model, aId).cards
    ringFrom(RING, bId === undefined ? [...aCards] : [...aCards, ...optionPathOf(model, bId).cards])
  }, [model, aId, bId])
  useEffect(() => () => ringFrom(RING, []), [])

  const letters = optionLetters(model)
  const optionRows = options.map((card) => ({
    card,
    letter: letters.get(card.id)!,
    rows: new Map(card.rows.map((row) => [row.aim_id, row])),
  }))
  const aims = new Set<string | null>(chartGroupsOf(model).map((group) => group.aimId))
  for (const { rows } of optionRows) {
    for (const aimId of rows.keys()) aims.add(aimId)
  }

  const lane = isOlumiCoreLane()
  const aimGroups = [...aims].map((aimId) => (
    <AimGroup key={aimId} model={model} aimId={aimId}
      entries={optionRows.map(({ card, letter, rows }) => ({ card, letter, row: rows.get(aimId) }))} />
  ))
  const contents = (
    <>
      <PanelPicker kind="multi" label={COMPARE_OPTIONS_CHROME.picker}
        items={optionRows.map(({ card, letter }) => ({
          key: card.id,
          lead: <span className="olumi-look contents"><LetterChip letter={letter} /></span>,
          text: card.heading,
        }))}
        pressed={bId === undefined ? [aId] : [aId, bId]}
        onPress={(id) => {
          if (bId === undefined || id === bId) return
          setPair(id === aId ? [bId, aId] : [aId, id])
        }} />
      {lane && aimGroups.length > 0 ? <div className={PANEL_SECTION_STACK}>{aimGroups}</div> : aimGroups}
      <AskAbout target={subjectId} />
    </>
  )
  const attrs = { 'aria-label': COMPARE_OPTIONS_CHROME.title, 'data-form': 'TT-compare', 'data-testid': RING, 'data-paired': 'false' }
  return lane ? (
    <PanelSection lane sectionRef={tool} {...attrs}>{contents}</PanelSection>
  ) : (
    <section ref={tool} className="grid min-w-0 gap-5" {...attrs}>{contents}</section>
  )
}

export function CompareOptions({ model }: { model: ViewModel }) {
  const sid = useViewStore((s) => s.sid)
  const picked = useCompareSelection((s) => s.byScenario.get(sid))
  const setPair = useCompareSelection((s) => s.setPair)
  const options = optionCards(model)
  const pickedA = options.find((card) => card.id === picked?.[0])
  const pickedB = options.find((card) => card.id === picked?.[1])
  const missing = picked !== undefined && (!pickedA || !pickedB)
  useEffect(() => {
    if (missing) setPair(sid, null)
  }, [missing, setPair, sid])

  const [first, second] = options
  if (!first) return null
  return <OptionComparison model={model} options={options}
    a={pickedA && pickedB ? pickedA : first} b={pickedA && pickedB ? pickedB : second} setPair={(pair) => setPair(sid, pair)} />
}
