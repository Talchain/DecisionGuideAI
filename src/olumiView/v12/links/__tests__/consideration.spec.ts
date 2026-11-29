import { describe, expect, it } from 'vitest'
import type { View, ViewLink, ViewModel } from '../../../client'
import proposal from '../../../golden/proposal.view.json'
import { isConsiderationLink } from '../consideration'

const fixture = (proposal as unknown as View).model!
const model: ViewModel = {
  ...fixture,
  cards: [...fixture.cards, { ...fixture.cards[0]!, id: 'claim', family: 'claim' }],
}
const link: ViewLink = {
  ...fixture.links[0]!, from: 'hold', to: 'capacity_goal', kind: 'reason', label: '', title: 'Option and aim',
}

describe('isConsiderationLink', () => {
  it('recognises an unlabelled option-to-goal reason link', () => {
    expect(isConsiderationLink(model, link)).toBe(true)
  })

  it('excludes a claim-to-goal reason link', () => {
    expect(isConsiderationLink(model, { ...link, from: 'claim' })).toBe(false)
  })

  it('excludes a plain option-to-goal link', () => {
    expect(isConsiderationLink(model, { ...link, kind: 'plain' })).toBe(false)
  })
})
