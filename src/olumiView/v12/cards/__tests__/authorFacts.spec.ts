import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import type { View, ViewCard, ViewLink, ViewModel } from '../../../client'
import { authorFactsOf } from '../authorFacts'
import { headlineChanceRow } from '../words'

const load = (name: string) => (JSON.parse(readFileSync(`src/olumiView/fixtures/${name}.view3.json`, 'utf8')) as View).model!
const eu = load('core-38eebca9/european')
const bakery = load('core-38eebca9/bakery-asked')
const capacity = load('figure-first/given-point')
const heading = (model: ViewModel, id: string) => model.cards.find((card) => card.id === id)!.heading
const mark = { glyph: '◆', title: 'Core attribution' }
const fact = (about: string, words: string) => ({ about, whose: 'olumi', words })

describe('Core authorship facts on canvas cards', () => {
  it('uses the typed card author and then the headline chance attribution', () => {
    const card = eu.cards.find((c) => c.id === 'broader_entry')!
    const row = headlineChanceRow(card)!
    expect(authorFactsOf(card, eu)).toEqual(expect.arrayContaining([fact(row.aim, row.olumi!.title)]))
    const person = eu.cards.find((c) => c.id === 'starting_customers')!
    expect(authorFactsOf(person, eu)[0]).toEqual({
      about: person.heading, whose: 'person', words: [person.author!.text, person.author!.title].filter(Boolean).join(' · '),
    })
  })

  it('retains the offer and adopter as distinct fields on the figure fact', () => {
    const card = eu.cards.find((c) => c.id === 'starting_customers')!
    const adopted: ViewCard = { ...card, olumi: mark, adopted: { by: 'Bea', offered_by: 'olumi', question: 'Use the estimate?' } }
    expect(authorFactsOf(adopted, eu).slice(0, 2)).toEqual([
      authorFactsOf(card, eu)[0], { ...fact(card.heading, mark.title), adoptedBy: 'Bea' },
    ])
    expect(authorFactsOf({ ...adopted, olumi: null }, eu)[1]).toEqual({ ...fact(card.heading, adopted.adopted!.question), adoptedBy: 'Bea' })
  })

  it('adds a separate estimate only for a quantity with a figure and a different author', () => {
    const card = { ...eu.cards.find((c) => c.id === 'starting_customers')!, olumi: mark }
    const author = { by: 'olumi' as const, text: 'Suggested by Olumi', title: 'Based on the brief' }
    const authored = { ...card, author }
    const authorFact = fact(card.heading, `${author.text} · ${author.title}`)
    const estimateFact = fact(card.heading, mark.title)
    expect(authorFactsOf(authored, null)).toEqual([authorFact])
    expect(authorFactsOf(card, null)).toEqual([authorFactsOf({ ...card, olumi: null }, null)[0], estimateFact])
    expect(authorFactsOf({ ...card, figure: null }, null)).toEqual(authorFactsOf({ ...card, olumi: null }, null))
    expect(authorFactsOf({
      ...authored, adopted: { by: 'Bea', offered_by: 'olumi', question: 'Use the estimate?' },
    }, null)).toEqual([authorFact, { ...estimateFact, adoptedBy: 'Bea' }])
  })

  it.each([false, true])('keeps the aim bound and the folded bar as separate subjects (legacy author: %s)', (legacy) => {
    const aim = bakery.cards.find((c) => c.id === 'within_budget')!
    const source = bakery.cards.find((c) => c.id === 'budget')!
    const bar: ViewCard = {
      ...source, bar_of: aim.id, olumi: mark, figure: legacy ? null : source.figure,
      author: legacy ? null : { by: 'olumi', text: 'Suggested by Olumi', title: mark.title },
    }
    const model = { ...bakery, cards: bakery.cards.map((c) => c.id === bar.id ? bar : c) }
    const card = { ...aim, bound: { ...aim.bound!, olumi: mark } }
    const facts = authorFactsOf(card, model)
    const words = legacy ? mark.title : `Suggested by Olumi · ${mark.title}`
    expect(facts.filter((f) => f.about === bar.heading)).toEqual([fact(bar.heading, words)])
    expect(facts).toContainEqual(fact(aim.heading, mark.title))
  })

  it('uses the Core key for each attributed band and keeps same-word bands distinct', () => {
    const card = capacity.cards.find((c) => c.id === 'total_capacity')!
    const key = capacity.key.find((item) => item.id === 'olumi')!.text
    const facts = authorFactsOf(card, capacity)
    expect(facts.filter((f) => f.words === key)).toEqual([
      fact(heading(capacity, 'add_one'), key), fact(heading(capacity, 'add_two'), key),
    ])
  })

  it('reads the legacy band attribution from Core’s key when the key has no IDs', () => {
    const model = load('real/capacity')
    const card = model.cards.find((c) => c.id === 'total_resolutions')!
    const key = model.key.find((item) => item.glyph === '◆')!
    expect(key.id).toBeUndefined()
    const expected = card.values!.filter((v) => v.olumi).map((band) => fact(heading(model, band.option), key.text))
    expect(expected.length).toBeGreaterThan(0)
    expect(authorFactsOf(card, model)).toEqual(expect.arrayContaining(expected))
  })

  it('keeps result attribution on its receiving aim, or on the option when the aim has no card', () => {
    const option = capacity.cards.find((c) => c.id === 'add_one')!
    const row = option.rows.find((r) => r.kind === 'limit')!
    const aim = capacity.cards.find((c) => c.id === row.aim_id)!
    expect(authorFactsOf(aim, capacity)).toContainEqual(fact(option.heading, row.olumi!.title))
    expect(authorFactsOf(option, { ...capacity, cards: capacity.cards.filter((c) => c !== aim) }))
      .toContainEqual(fact(row.aim, row.olumi!.title))
  })

  it('keeps separately addressable outgoing links with identical words and excludes incoming and human-authored links', () => {
    const [source, a, b, c] = eu.cards
    const link = (from: ViewCard, to: ViewCard, by: 'olumi' | 'person' = 'olumi'): ViewLink => ({
      ...eu.links[0]!, from: from.id, to: to.id,
      causal: { sign: 'increases', of: 'more_of_from', target: to.id, disputed: false, author: { by, text: '', title: mark.title },
        strength: { state: 'unsized', figure: null, low: null, likely: null, high: null, unit: null, per: null, share: null, relative_to: null }, text: '' },
    })
    const model = { ...eu, links: [link(source!, a!), link(source!, a!), link(source!, b!), link(c!, source!), link(source!, c!, 'person')] }
    expect(authorFactsOf(source!, model).filter((f) => f.words === mark.title)).toEqual([
      fact(a!.heading, mark.title), fact(a!.heading, mark.title), fact(b!.heading, mark.title),
    ])
  })
})
