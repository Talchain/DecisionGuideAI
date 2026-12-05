import { lookType } from '../../../styles/typography'
import type { ViewModel } from '../../client'

const headingsByCards = new WeakMap<ViewModel['cards'], ReadonlyMap<string, string>>()

export function JointChance({ cards, index, version }: {
  cards: ViewModel['cards']
  index: number
  version: number | undefined
}) {
  const card = cards[index]
  const fact = card?.joint_chance ?? null
  if (card?.family !== 'option' || fact === null || fact.version !== version) return null

  const cached = headingsByCards.get(cards)
  const headings = cached ?? new Map(cards.map((c) => [c.id, c.heading]))
  if (cached === undefined) headingsByCards.set(cards, headings)

  const conditions = [...fact.aims, ...fact.limits].flatMap((id) => {
    const heading = headings.get(id)
    return heading === undefined ? [] : [{ id, heading }]
  })
  const holders = [...new Set(fact.premises.flatMap(({ holder }) => holder === null ? [] : [holder]))]
  const at = `model.cards.${index}.joint_chance`

  return (
    <div className="space-y-1 whitespace-pre-wrap break-words" data-view-fact={fact.fact}>
      <p className={`${lookType.body} m-0 text-text-body`} data-view={`${at}.text`}>{fact.text}</p>
      <p className={`${lookType.tabular} m-0 text-text-header`} data-view={`${at}.value`}>{fact.value}</p>
      {conditions.length === 0 ? null : (
        <ul className={`${lookType.meta} m-0 list-none p-0 text-text-body`}>
          {conditions.map(({ id, heading }) => <li key={id}>{heading}</li>)}
        </ul>
      )}
      {holders.length === 0 ? null : (
        <ul className={`${lookType.meta} m-0 list-none p-0 text-text-body`}>
          {holders.map((holder) => <li key={holder}>{holder}</li>)}
        </ul>
      )}
    </div>
  )
}
