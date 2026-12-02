import { typography } from '../../../styles/typography'
import type { View, ViewTurn } from '../../client'
import { PanelSection } from '../../ds/panel'
import { changeRowOf, type ReviewChange } from '../changes/changeRows'

type Outcome = NonNullable<NonNullable<ViewTurn['answer']>['outcome']>

const HISTORY_HEADING = 'Proposal history this turn (including earlier versions)'
const KIND_WORD = new Map([
  ['figure', 'figure'], ['option', 'option'], ['formula', 'calculation'],
  ['risk', 'risk'], ['aim', 'aim'], ['link', 'link'], ['note', 'note'],
  ['route_time', 'route time for its owner to confirm on'],
])

function refusalLine({ attempt, codes, person }: Outcome['refused'][number]) {
  const firstThree = attempt.slice(0, 3)
  if (attempt.length > 3) firstThree.push(`${attempt.length - 3} more`)
  const subjects = attempt.length === 0 ? 'a change to the model' : firstThree.join(', ')
  const plural = attempt.length > 1
  const waits = codes.length > 0 && codes.every((code) => code === 'waits_on_returned')
  const detail = person ?? (waits
    ? `${plural ? 'They' : 'It'} depended on a change that was not made.`
    : plural ? 'They were not made.' : 'It was not made.')
  return `Attempted ${subjects}. ${detail}`
}

export function ReplyOutcome({ outcome, view, reviewChanges, at }: {
  outcome: Outcome
  view: View | null
  reviewChanges?: readonly ReviewChange[]
  at: string
}) {
  const records = view?.collab?.records
  const rowOf = (id: string, kind: string, text = '') => changeRowOf(view?.model, { id, top: false, family: kind, text })
  const labelOf = (id: string, modelName: string) => records?.find((record) => record.id === id)?.label || modelName
  const visibleHistory = []
  const foldedHistory = []
  const unchanged = []

  for (const [i, refusal] of outcome.refused.entries()) {
    const path = `${at}.refused.${i}`
    const row = <li key={path} data-view={path}>{refusalLine(refusal)}</li>
    if (refusal.folded) foldedHistory.push(row)
    else visibleHistory.push(row)
  }
  for (const [i, { op, kind, id, into }] of outcome.changes.entries()) {
    const path = `${at}.changes.${i}`
    const word = KIND_WORD.get(kind) ?? kind
    const review = reviewChanges?.find((change) => !change.top && change.id === id)
    const row = rowOf(id, kind, review?.text)
    const name = labelOf(id, row.name)
    const label = name ? `"${name}"` : op === 'merge' ? 'an aim' : 'an item'
    if (op === 'unchanged') {
      unchanged.push(<p key={path} data-view={path}>{`Nothing needed changing (${word}): ${label}.`}</p>)
      continue
    }
    const target = op === 'merge' && into !== undefined ? labelOf(into, rowOf(into, 'aim').name) : ''
    const line = op === 'merge'
      ? `Proposed merging ${label} into ${target ? `"${target}"` : 'another aim'}.`
      : op === 'remove' ? `Proposed removing ${label}.` : `Proposed ${word} ${label}.`
    const detail = kind === 'route_time' ? null : review?.detail || row.recordDetail
    foldedHistory.push(
      <li key={path} data-view={path}>
        <span>{line}</span>
        {detail ? <p className="m-0 whitespace-pre-line text-text-light">{detail}</p> : null}
      </li>,
    )
  }

  return (
    <>
      {unchanged}
      {outcome.checks.map(({ record, quote, speaker, figure }, i) => (
        <p key={i} data-view={`${at}.checks.${i}`}>{figure
          ? `Check: ${speaker} reported the figure for “${labelOf(record, rowOf(record, 'figure').name) || 'an item'}”. Whose estimate is it?`
          : `Check: ${speaker} wrote “${quote}”. Whose view were they reporting?`}</p>
      ))}
      {foldedHistory.length > 0 ? (
        <PanelSection variant="quiet" fold="closed" heading={HISTORY_HEADING} data-testid="view-chat-outcome-history" data-view={`${at}.history`}>
          <ul className={typography.viewPanelMeta}>{foldedHistory}</ul>
        </PanelSection>
      ) : visibleHistory.length > 0 ? <p className={typography.viewPanelMeta}>{HISTORY_HEADING}</p> : null}
      {visibleHistory.length > 0 ? <ul className={typography.viewPanelMeta}>{visibleHistory}</ul> : null}
      {outcome.intake.map((item, i) => (
        <p key={i} data-view={`${at}.intake.${i}`}>{item.kind === 'unfiled_route'
          ? `${item.writer ? `${item.writer}’s words` : 'The words'} “${item.quote}” may name another route; only “${labelOf(item.option, rowOf(item.option, 'option').name) || 'an item'}” is in the model from them.`
          : `Your words “${item.quote}” may state an aim of yours that is not in the model as yours yet.`}</p>
      ))}
    </>
  )
}
