import { describe, expect, it } from 'vitest'
import type { View } from '../../client'
import studio from '../../fixtures/core-38eebca9/studio.view3.json'
import cafe from '../../fixtures/core-78c3afc4/cafe-waits.view3.json'
import { checkNeedsOf } from '../items'

const modelOf = (v: unknown) => (v as View).model!

it('uses the wait title and record id for a plain edit without a matching card', () => {
  const base = modelOf(cafe)
  const run = base.run!
  // Core schema.ts:80 (15e9c8ecb): run.waits_on.items supplies the figure record id, title and edit.
  const item = {
    id: 'wait_training_hours', text: 'Training hours', title: 'Hours of training per person',
    answer: false, unknown: null, edit: { prompt: 'How many hours?', ask: 'Type the number of hours.' },
  }
  const readOnly = { ...item, id: 'wait_trainer_count', text: 'Trainer count', edit: null }
  const model = { ...base, run: { ...run, waits_on: { ...run.waits_on!, items: [item, readOnly] } } }
  expect(model.cards.some((card) => card.id === item.id || card.id === readOnly.id)).toBe(false)
  const needs = checkNeedsOf(model)
  expect(needs.find(({ key }) => key === `waits:${item.id}`)?.action)
    .toEqual({ kind: 'edit', id: item.id, edit: item.edit, label: item.title })
  expect(needs.find(({ key }) => key === `waits:${readOnly.id}`)?.action).toEqual({ kind: 'none' })
})

// PL 1514: a no-result row hidden by a shared blocker's coverage must not consume an editable wait it names.
describe('Check keeps an editable wait that only a hidden blocker row names', () => {
  it.each([
    ['Studio', studio, 'member_mood'],
    ['Café', cafe, 'tip_gain'],
  ])('%s lists the %s wait with its edit', (_name, view, id) => {
    const items = checkNeedsOf(modelOf(view))
    const wait = items.find((item) => item.kind === 'waits' && item.cards.includes(id))
    expect(wait).toBeDefined()
    expect(wait!.action.kind).toBe('edit')
  })

  it('CONTRAST: each wait id is still listed once', () => {
    for (const [view, id] of [[studio, 'member_mood'], [cafe, 'tip_gain']] as const) {
      const listed = checkNeedsOf(modelOf(view)).filter((item) => (item.kind === 'waits' || item.kind === 'size') && item.cards.includes(id))
      expect(listed).toHaveLength(1)
    }
  })
})
