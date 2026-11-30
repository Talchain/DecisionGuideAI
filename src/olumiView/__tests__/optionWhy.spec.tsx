import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, render } from '@testing-library/react'
import type { View } from '../client'
import { ViewCard } from '../../canvas/nodes/ViewCardNode'

const face = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/cardface', `${n}.view3.json`), 'utf8'))
afterEach(cleanup)

const model = face('bakery').model!
const card = model.cards.find((c) => c.family === 'option' && c.headline?.state === 'chance')!
const W = "met more often than not only when 'extra sold per oven' is above about 18. That sits inside your 10 to 30 range, so this chance depends on how likely values above 18 are, which you haven't said"
const headline = { ...card.headline!, why: W }

describe('the option card explains its headline chance when opened', () => {
  it('Y1 draws the chance note verbatim once after the option rows', () => {
    const { container } = render(<ViewCard card={{ ...card, headline }} selected />)
    const notes = container.querySelectorAll('[data-option-why]')
    expect(notes).toHaveLength(1)
    const note = notes[0]!
    expect(note.textContent).toBe(W)
    expect(container.textContent!.split(W)).toHaveLength(2)
    expect(note).toHaveAttribute('data-option-why', card.id)
    expect(note).toHaveAttribute('data-view', `${card.id}.headline.why`)
    expect(note.closest('[data-view-more]')).toBeVisible()
    const rows = container.querySelector('[data-option-rows]')!
    expect(rows.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('Y2 keeps the face text and title identical at rest and hides the opened block', () => {
    const { container, rerender } = render(<ViewCard card={{ ...card, headline: { ...headline, why: null } }} />)
    const baseline = container.querySelector('[data-option-face]')!
    const text = baseline.textContent
    const title = baseline.getAttribute('title')

    rerender(<ViewCard card={{ ...card, headline }} />)
    const line = container.querySelector('[data-option-face]')!
    expect([line.textContent, line.getAttribute('title')]).toEqual([text, title])
    expect(line.textContent).not.toContain(W)
    expect(line.getAttribute('title')).not.toContain(W)
    expect(container.querySelector('[data-view-more]')).toHaveAttribute('hidden')
  })

  it('Y3 draws the fixed chance note when opened', () => {
    const { container } = render(<ViewCard card={{ ...card, headline: { ...headline, state: 'fixed' } }} selected />)
    const note = container.querySelector('[data-option-why]')
    expect(note?.textContent).toBe(W)
    expect(note).toBeVisible()
  })

  it('Y4 omits the note for a withheld chance', () => {
    const { container } = render(<ViewCard card={{ ...card, headline: { ...headline, state: 'none' } }} selected />)
    expect(container.querySelector('[data-option-why]')).toBeNull()
  })

  it('Y5 omits the note for a non-option card', () => {
    const goal = model.cards.find((c) => c.family === 'goal')!
    const { container } = render(<ViewCard card={{ ...goal, headline }} selected />)
    expect(container.querySelector('[data-option-why]')).toBeNull()
  })

  it('Y6 omits the note when why is null or empty', () => {
    const { container, rerender } = render(<ViewCard card={{ ...card, headline: { ...headline, why: null } }} selected />)
    expect(container.querySelector('[data-option-why]')).toBeNull()
    rerender(<ViewCard card={{ ...card, headline: { ...headline, why: '' } }} selected />)
    expect(container.querySelector('[data-option-why]')).toBeNull()
  })

  it('Y7 omits the note when it repeats the headline title', () => {
    const { container } = render(<ViewCard card={{ ...card, headline: { ...headline, why: headline.title } }} selected />)
    expect(container.querySelector('[data-option-why]')).toBeNull()
  })

  it('Y8 opens the block for the note alone when there are no rows', () => {
    const withoutRows = {
      ...card,
      rows: [],
      status: null,
      reason: null,
      premises: [],
      change: null,
      author: null,
      badge: null,
      face: { title: null, line: null },
    }
    const { container, rerender } = render(<ViewCard card={{ ...withoutRows, headline: { ...headline, why: null } }} selected />)
    expect(container.querySelector('[data-view-more]')).toBeNull()

    rerender(<ViewCard card={{ ...withoutRows, headline }} selected />)
    const panel = container.querySelector('[data-view-more]')
    expect(panel).toBeVisible()
    expect(panel?.querySelector('[data-option-why]')?.textContent).toBe(W)
  })
})
