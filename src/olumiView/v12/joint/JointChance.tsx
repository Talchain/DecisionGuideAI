import { lookType } from '../../../styles/typography'
import type { ViewModel } from '../../client'
import { shownModel, useViewStore } from '../../store'

const indexesByCards = new WeakMap<ViewModel['cards'], ReadonlyMap<string, number>>()

export function JointChance({ cardId }: { cardId: string }) {
  const model = useViewStore(shownModel)
  const version = useViewStore((s) => s.view?.version?.n)
  if (model === null || version === undefined) return null

  const { cards } = model
  const cached = indexesByCards.get(cards)
  const indexes = cached ?? new Map(cards.map((card, index) => [card.id, index]))
  if (cached === undefined) indexesByCards.set(cards, indexes)

  const index = indexes.get(cardId)
  if (index === undefined) return null
  const card = cards[index]
  const fact = card?.joint_chance ?? null
  if (card?.family !== 'option' || fact === null || fact.version !== version) return null

  const conditions = [...fact.aims, ...fact.limits].flatMap((id) => {
    const conditionIndex = indexes.get(id)
    const heading = conditionIndex === undefined ? undefined : cards[conditionIndex]?.heading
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
