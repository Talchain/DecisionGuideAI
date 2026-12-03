import { describe, expect, it } from 'vitest'
import type { ViewCard, ViewLink, ViewModel } from '../../../client'
import { cardNoteLines, effectNoteLine, indexBoardNotes, linkNoteLines } from '../boardNoteLines'
import { causal, disputed, link, questions, restsOn, source as card, target, worked, worthChecking } from './boardNoteFixtures'

const headings = new Map([['from', 'Source heading'], ['to', 'Target heading']])
const read = (patch: Partial<ViewCard>) => cardNoteLines({ ...card, ...patch }, [], [])

describe('Board note fields', () => {
  it('uses causal wording whole beside the outgoing target heading', () => {
    expect(effectNoteLine({ ...link, causal }, target, 'links.0')).toMatchObject({ heading: target, text: 'Core’s causal words', at: 'links.0.causal.text' })
  })

  it('uses the served sign when wording is absent', () => {
    expect(effectNoteLine({ ...link, causal: { ...causal, text: '' } }, target, 'links.0')).toMatchObject({ ...target, marks: ['link-raises'], markAt: 'links.0.causal.sign' })
  })

  it('omits effects with no causal fields or no target heading', () => {
    expect(effectNoteLine(link, target, 'links.0')).toBeNull()
    expect(effectNoteLine({ ...link, causal }, undefined, 'links.0')).toBeNull()
  })

  it.each([
    ['theirs', ['person-mark']],
    ['olumi', ['olumi-mark']],
    ['mixed', ['person-mark', 'olumi-mark']],
  ] as const)('shows the rests-on label and %s mark and omits an absent label', (whose, marks) => {
    expect(read({ rests_on: restsOn(whose) })).toMatchObject([{ text: 'Original label', marks }])
  })

  it('reads dispute lines and omits absent dispute lines', () => {
    expect(read({ disputed })).toMatchObject([{ text: 'Open dispute' }])
  })

  it('reads worth-checking text and omits absent text', () => {
    expect(read({ worth_checking: worthChecking })).toMatchObject([{ text: 'Check the source' }])
  })

  it('uses only questions about the card and omits an absent question', () => {
    const model = { cards: [card], links: [], question: { text: 'Scenario question' }, questions } as unknown as ViewModel
    expect(indexBoardNotes(model).cards.get('from')).toMatchObject([{ text: 'Who checked this?' }])
  })

  it('reads worked step and coefficient labels, omitting either when absent', () => {
    expect(read({ worked }).map((line) => line.text)).toEqual(['Units per month', 'Contract length', 'Volume'])
    expect(read({})).toEqual([])
  })

  it('reads link endpoints, sign, wording, size and author, with no title override', () => {
    const author = { by: 'person', text: 'Stated by Ana', title: 'Author detail' } as const
    const size = { text: 'About twice as much' } as ViewLink['size']
    const lines = linkNoteLines({ ...link, causal: { ...causal, author }, title: 'Fallback', size }, headings, 'links.0')
    expect(lines.map((line) => line.text)).toEqual(['Source heading → Target heading', 'Core’s causal words', 'About twice as much', 'Stated by Ana'])
    expect(lines[0]?.marks).toEqual(['link-raises'])
  })

  it('falls back to direction and title and omits unserved headings, size and author', () => {
    const lines = linkNoteLines({ ...link, direction: 'depends', title: 'Core’s link title' }, new Map([['to', 'Target heading']]), 'links.0')
    expect(lines.map((line) => line.text)).toEqual(['Target heading', 'Core’s link title'])
    expect(lines[0]?.marks).toEqual(['link-depends'])
    expect(linkNoteLines(link, new Map(), 'links.0')).toEqual([])
  })
})
