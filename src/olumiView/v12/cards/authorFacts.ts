import type { ViewCard, ViewModel } from '../../client'
import { barCardOf, linkIdOf } from '../../layout'
import { withheldValues } from '../contract'
import { otherRows, rowAuthorMark, sharedRowStates } from '../detailed/said'
import { headlineChanceRow } from './words'

export type Whose = 'olumi' | 'person' | 'mixed'
/** Whose a card is, from core's `author.by` (`brief` is the person's own words); a card with no author line is Olumi's only where core marks
 *  it so. Null where core says neither: no mark is made up. */
export function whoseOf(card: ViewCard): Whose | null {
  const by = card.author?.by
  if (by === 'olumi' || (by == null && card.olumi != null)) return 'olumi'
  if (by === 'mixed') return 'mixed'
  return by == null ? null : 'person'
}
/** Core's author words for the hover: its line, then its title (the quote, or Olumi's reason). */
export const authorWordsOf = (card: ViewCard): string | null =>
  [card.author?.text, card.author?.title].filter((x): x is string => x != null && x !== '').join(' · ') || card.olumi?.title || null

export type AuthorFact = { about: string; whose: Whose; words: string; adoptedBy?: string }

/** The attribution carried by a card's fields and the rows and links it represents. */
export function authorFactsOf(card: ViewCard, model: ViewModel | null): AuthorFact[] {
  const facts = new Map<string, AuthorFact>()
  const add = (about: string | undefined, whose: Whose | null, words: string | null | undefined, adoptedBy?: string, linkId?: string) => {
    if (!about || whose === null || !words) return
    const key = JSON.stringify(linkId === undefined ? [about, words] : [linkId])
    const prior = facts.get(key)
    if (prior === undefined) facts.set(key, { about, whose, words, ...(adoptedBy === undefined ? {} : { adoptedBy }) })
    else {
      if (prior.whose !== whose) prior.whose = 'mixed'
      if (adoptedBy !== undefined) prior.adoptedBy = adoptedBy
    }
  }
  const headingOf = (id: string | null | undefined) => model?.cards.find((c) => c.id === id)?.heading
  const addAuthor = (subject: ViewCard) => add(subject.heading, whoseOf(subject), authorWordsOf(subject))
  const addFigure = (subject: ViewCard) => {
    const estimate = subject.family === 'quantity' && subject.figure != null && subject.olumi != null && subject.author?.by !== 'olumi'
    if (estimate || subject.adopted != null) {
      add(subject.heading, 'olumi', subject.olumi?.title || subject.adopted?.question, subject.adopted?.by)
    }
  }

  if (whoseOf(card) !== null) addAuthor(card)
  const chance = headlineChanceRow(card)
  add(chance?.aim || headingOf(chance?.aim_id), 'olumi', chance?.olumi?.title)
  addFigure(card)
  add(card.heading, 'olumi', card.bound?.olumi?.title)
  const bar = model === null ? null : barCardOf(model, card.id)
  if (bar !== null) {
    if (whoseOf(bar) !== null) addAuthor(bar)
    addFigure(bar)
  }

  const key = model?.key ?? []
  // Before Core assigned key IDs, its Olumi item was identified by the diamond glyph.
  const bandWords = key.find((item) => item.id === 'olumi')?.text
    ?? key.find((item) => item.id == null && item.glyph === '◆')?.text
  const withheld = new Set(withheldValues(card).map((value) => value.option))
  for (const band of card.values ?? []) {
    if (band.olumi && !withheld.has(band.option)) add(headingOf(band.option), 'olumi', bandWords)
  }

  if (card.family === 'option') {
    for (const { r } of otherRows(card)) {
      if (headingOf(r.aim_id) === undefined) add('aim' in r && r.aim ? r.aim : card.heading, 'olumi', rowAuthorMark(r)?.title)
    }
  } else {
    const shared = sharedRowStates(model, true).get(card.id)
    if (shared === undefined) {
      for (const option of model?.cards ?? []) {
        if (option.family !== 'option') continue
        for (const { r } of otherRows(option)) {
          if (r.aim_id === card.id) add(option.heading, 'olumi', rowAuthorMark(r)?.title)
        }
      }
    }
    add(card.heading, 'olumi', shared?.olumi?.title)
  }

  if (model !== null) {
    for (const [index, link] of model.links.entries()) {
      const author = link.causal?.author
      if (link.from === card.id && author?.by === 'olumi') {
        add(headingOf(link.to), 'olumi', author.title || author.text, undefined, linkIdOf(model, index))
      }
    }
  }
  return [...facts.values()]
}
