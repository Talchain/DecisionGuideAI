import { useMemo, type ReactNode } from 'react'
import { NodeShapeIndicator } from '../../../canvas/nodes/NodeShapeIndicator'
import { typography } from '../../../styles/typography'
import type { ViewModel } from '../../client'
import { PanelSection } from '../../ds/panel'
import { Hover } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { useAnchoredTip } from '../../look/Tip'
import { OlumiMark, PersonMark } from '../cards/marks'
import { whoseOf } from '../cards/authorFacts'
import { changeKey, groupChangeRows, type ReviewChange } from './changeRows'

const HEADINGS = { aim: 'Aim', options: 'Options', risks: 'Risks', factors: 'Factors', links: 'Links', other: 'Other' }
const SHAPES = { aim: 'goal', options: 'option', risks: 'risk', factors: 'factor', other: 'constraint' } as const

export const NEEDED_BY = 'Needed by:'
export const KEPT_WITHOUT = 'Kept without:', REFUSAL_NEEDS = 'What you ticked needs this:'

type Reason = { at: string; why: string }
export type ChangeSelection = {
  ticked: boolean
  toggle: () => void
  busy: boolean
  neededBy: readonly string[]
  reasons: readonly Reason[]
  without: readonly (Reason & { text: string })[]
  refused: readonly string[]
  oneOf: Reason | null
}

type Brief = { text: string; by?: string }
type ChangeListProps = {
  changes: readonly ReviewChange[]
  model?: ViewModel | null
  at: string
  lines?: readonly number[]
  brief?: Brief | null
  selection?: (index: number) => ChangeSelection | undefined
  testId?: string
  labelledBy?: string
  scroll?: boolean
  showBrief?: boolean
  bulkSelection?: ReactNode
}

export function ChangeList({ changes, model, at, lines, brief, selection, testId = 'view-changes', labelledBy, scroll, showBrief = true, bulkSelection }: ChangeListProps) {
  const groups = useMemo(() => groupChangeRows(model, changes, lines), [model, changes, lines])
  return (
    <div className={`${typography.viewPanelBody} min-w-0 break-words text-text-body${scroll ? ' max-h-80 overflow-y-auto' : ''}`}
      role={labelledBy ? 'region' : undefined} tabIndex={scroll || labelledBy ? 0 : undefined} data-testid={testId} aria-labelledby={labelledBy}>
      {brief && showBrief ? (
        <div className="mb-2 grid gap-1 rounded-md border border-panel-border bg-panel px-4 py-3" data-change-brief="">
          <p className={`${typography.viewPanelHeading} m-0 flex items-center gap-2 text-text-header`}>
            <PersonMark />{brief.by ? <span><span data-view="brief_by">{brief.by}</span>’s brief</span> : 'Brief'}
          </p>
          <blockquote className={`${typography.panelQuestion} m-0 whitespace-pre-wrap`} data-view="brief">“{brief.text}”</blockquote>
        </div>
      ) : null}
      {bulkSelection}
      <div className="divide-y divide-panel-border">
        {groups.map(({ kind, rows }) => (
          <section key={kind} data-change-kind={kind} className="py-2">
            <h3 className={`${typography.viewPanelHeading} m-0 flex items-center gap-2 text-text-header`}>
              {kind === 'links' ? <OkIcon id="model-relationship" size={12} decorative /> : <NodeShapeIndicator nodeKind={SHAPES[kind]} />}
              {HEADINGS[kind]} <span className={`${typography.viewPanelTabular} text-text-light`}>{rows.length}</span>
            </h3>
            <ul className="m-0 list-none p-0 pl-5">
              {rows.map(({ change, index, row }) => (
                <ChangeRow key={changeKey(change)} change={change} row={row} index={index} at={at} brief={brief?.text} selection={selection?.(index)} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function ChangeRow({ change, row, index, at, brief, selection }: {
  change: ReviewChange
  row: ReturnType<typeof groupChangeRows>[number]['rows'][number]['row']
  index: number
  at: string
  brief?: string
  selection?: ChangeSelection
}) {
  const path = `${at}.${index}`
  const { name, ends, headingAt, card, linkAuthor } = row
  const why = change.together?.why ?? null
  const detail = change.detail === brief || change.detail === name ? '' : change.detail
  const markTitle = change.olumi?.title
  const markWords = markTitle !== brief ? markTitle : undefined
  const line = <Hover words={detail === '' ? why : null} data-change-name={path}
    data-view={ends === null ? headingAt ?? `${path}.text` : undefined}
    data-view-hover={why === null ? undefined : `${path}.together.why`}>
    {ends === null ? name : <>
      <span data-view={ends.from.at}>{ends.from.heading}</span> <OkIcon id="model-link-to" decorative /><span className="sr-only">to</span> <span data-view={ends.to.at}>{ends.to.heading}</span>
    </>}
  </Hover>
  const whose = (card ? whoseOf(card) : null) ?? linkAuthor?.by
  const source = card?.author ?? linkAuthor
  const sourceWords = [source?.text, source?.title, source == null ? card?.olumi?.title : null]
    .filter((words) => words && words !== brief).join('\n')
  const person = whose === 'mixed' || (whose != null && whose !== 'olumi' && change.olumi == null)
  const olumi = change.olumi != null || whose === 'olumi' || whose === 'mixed'
  const summaryTip = useAnchoredTip([why, markWords || (why === null ? sourceWords : null)].filter(Boolean).join('\n') || undefined)
  const tickId = `view-change-tick-${index}`
  return (
    <li className="flex min-h-6 items-start gap-2 py-1" data-change={changeKey(change)}>
      {selection && <label className="inline-flex h-6 w-6 flex-none cursor-pointer items-center justify-center" data-target-for={tickId}>
        <input type="checkbox" checked={selection.ticked} disabled={selection.busy} onChange={selection.toggle} aria-label={`Choose ${name}`} data-testid={tickId} />
      </label>}
      <div className="min-w-0 flex-1">
        {detail === '' ? line : (
          <><PanelSection variant="quiet" fold="closed" heading={line} toggle={{ ...summaryTip.handlers, 'aria-describedby': summaryTip.describedBy }}>
            <p className="m-0 whitespace-pre-line text-text-light" data-view={`${path}.detail`}>{detail}</p>
          </PanelSection>{summaryTip.tip}</>
        )}
        {selection?.ticked && <>
          {why !== null && <p className="m-0 text-text-light" data-view={`${path}.together.why`} data-testid={`view-change-why-${index}`}>{why}</p>}
          {selection.neededBy.length > 0 && <p className="m-0 text-text-light" data-testid={`view-change-needed-by-${index}`}>{NEEDED_BY} {selection.neededBy.join(' · ')}</p>}
          {selection.reasons.map((reason) => <p key={reason.at} className="m-0 text-text-light" data-view={reason.at} data-change-reason="">{reason.why}</p>)}
          {selection.without.map((off) => <p key={off.at} className="m-0 text-text-light" data-view={off.at} data-testid={`view-change-without-${index}`}>{KEPT_WITHOUT} {off.text}{off.why === '' ? null : <> · {off.why}</>}</p>)}
          {selection.oneOf && <p className="m-0 text-text-light" data-view={selection.oneOf.at} data-testid={`view-change-one-of-${index}`}>{selection.oneOf.why}</p>}
        </>}
        {selection && selection.refused.length > 0 && <p className="m-0 text-text-header" data-testid={`view-change-refused-${index}`}>{REFUSAL_NEEDS}{selection.refused.filter(Boolean).map((words, i) => <span key={i}> {words}</span>)}</p>}
      </div>
      {person || olumi ? <span className="flex flex-none items-center gap-1">
        {person && <PersonMark words={sourceWords || 'Person'} focusable={detail === ''} />}
        {olumi && <span data-view={change.olumi == null ? undefined : `${path}.olumi.title`}>
          <OlumiMark words={markWords || sourceWords || 'Olumi'} focusable={detail === ''} />
        </span>}
      </span> : null}
    </li>
  )
}
