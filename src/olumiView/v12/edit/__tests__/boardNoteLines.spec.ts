import { describe, expect, it } from 'vitest'
import type { ViewCard, ViewLink, ViewModel } from '../../../client'
import { cardNoteLines, effectNoteLine, indexBoardNotes, linkNoteLines } from '../boardNoteLines'

const card = { id: 'from', heading: 'Source heading', rests_on: [] } as unknown as ViewCard
const link = { from: 'from', to: 'to', title: '', causal: null } as ViewLink
const target = { text: 'Target heading', at: 'to.heading' }
const headings = new Map([['from', 'Source heading'], ['to', 'Target heading']])
const causal = { text: 'Core’s causal words', sign: 'increases' } as NonNullable<ViewLink['causal']>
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
    expect(read({ rests_on: [{ id: 'a', whose, label: 'Original label' }, { id: 'b', whose }] })).toMatchObject([{ text: 'Original label', marks }])
  })

  it('reads dispute lines and omits absent dispute lines', () => {
    const disputed = [{ line: 'Open dispute' }, {}] as ViewCard['disputed']
    expect(read({ disputed })).toMatchObject([{ text: 'Open dispute' }])
  })

  it('reads worth-checking text and omits absent text', () => {
    const worth_checking = [{ text: 'Check the source' }, {}] as ViewCard['worth_checking']
    expect(read({ worth_checking })).toMatchObject([{ text: 'Check the source' }])
  })

  it('uses only questions about the card and omits an absent question', () => {
    const model = { cards: [card], links: [], question: { text: 'Scenario question' }, questions: [
      { about: 'from', text: 'Who checked this?' }, { about: 'to', text: 'Other question' }, { about: null, text: 'General question' }, { about: 'from' },
    ] } as unknown as ViewModel
    expect(indexBoardNotes(model).cards.get('from')).toMatchObject([{ text: 'Who checked this?' }])
  })

  it('reads worked step and coefficient labels, omitting either when absent', () => {
    const worked = { steps: [{ label: 'Units per month', coefficient: { label: 'Contract length' } }, { label: 'Volume' }, { coefficient: {} }] } as ViewCard['worked']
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
