import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../../canvas/ToastContext'
import type { View, ViewCard, ViewModel } from '../../../client'
import { PortAnalysisTab } from '../../../port/PortAnalysisTab'
import { useViewStore } from '../../../store'
import { LaneEditingLayer } from '../../edit/LaneEditingLayer'
import { approved, install, uninstall } from '../../edit/__tests__/harness'
import { useLaneInspector } from '../../edit/inspectorStore'
import { JointChance } from '../JointChance'

type JointFact = NonNullable<ViewCard['joint_chance']>
type Fixture = View & { model: ViewModel }

const base = approved()
const model = base.model!
const optionIndex = model.cards.findIndex((card) => card.id === 'single_country_test')
const option = model.cards[optionIndex]!
const aim = model.cards.find((card) => card.id === 'reach_customer_target')!
const limit = model.cards.find((card) => card.id === 'investment_limit')!
const scope = {
  version: 1,
  aims: [aim.id],
  limits: [limit.id],
  premises: [
    { id: 'retention', by: 'person', holder: 'Maya O’Neil' },
    { id: 'investment', by: 'person', holder: 'Maya O’Neil' },
    { id: 'timing', by: 'olumi', holder: 'Olumi' },
    { id: 'fees', by: 'person', holder: null },
  ],
} satisfies Pick<JointFact, 'version' | 'aims' | 'limits' | 'premises'>

const chance = {
  ...scope,
  aims: [aim.id, 'folded_customer_target'],
  fact: 'joint-single-country',
  chance: 0.1234,
  value: '12%',
  text: 'Testing one country has a 12% chance of reaching the customer target within the investment budget.',
} satisfies JointFact

const withheld = {
  ...scope,
  aims: [aim.id, 'unmeasured_margin'],
  limits: [limit.id, 'unknown_cash_floor'],
  fact: 'joint-broader-entry',
  withheld: [
    { id: 'unmeasured_margin', cause: 'missing' },
    { id: 'unknown_cash_floor', cause: 'blocked' },
  ],
  value: 'Not calculated',
  text: 'For entering multiple European countries, “unmeasured_margin” has no measure and “unknown_cash_floor” has no route through the model.',
} satisfies JointFact

function fixture(fact?: JointFact, version = base.version): Fixture {
  const cards = model.cards.map((card) => card === option && fact !== undefined ? { ...card, joint_chance: fact } : card)
  return { ...base, version, model: { ...model, cards } }
}

function renderReader(view: Fixture) {
  install(view)
  return render(<JointChance cardId={option.id} />)
}

function renderSurfaces(view: Fixture) {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  install(view)
  useLaneInspector.getState().open({ kind: 'card', id: option.id })
  render(<ToastProvider><PortAnalysisTab /><LaneEditingLayer /></ToastProvider>)
}

afterEach(() => {
  cleanup()
  uninstall()
  vi.unstubAllEnvs()
  useLaneInspector.setState({ current: null })
})

it('R1 draws the sentence, value, resolved headings and distinct holders verbatim', () => {
  const { container } = renderReader(fixture(chance))
  const words = screen.getByText(chance.text)
  expect(words.textContent).toBe(chance.text)
  expect(words).toHaveAttribute('data-view', `model.cards.${optionIndex}.joint_chance.text`)
  expect(screen.getByText(chance.value).textContent).toBe(chance.value)
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    aim.heading, limit.heading, 'Maya O’Neil', 'Olumi',
  ])
  expect(container.textContent).not.toContain('folded_customer_target')
})

it('R2 draws Core’s withheld sentence and value without a percentage or bar', () => {
  const { container } = renderReader(fixture(withheld))
  const words = screen.getByText(withheld.text)
  expect(words.textContent).toBe(withheld.text)
  expect(screen.getByText(withheld.value).textContent).toBe(withheld.value)
  for (const { id, cause } of withheld.withheld) {
    expect(screen.getByText(id, { exact: false })).toBe(words)
    expect(screen.queryByText(cause, { exact: false })).toBeNull()
  }
  expect(container.textContent).not.toContain('%')
  expect(container.querySelector('progress, meter, [role="progressbar"], svg, [data-option-track]')).toBeNull()
})

it('R3 hides a fact for a different version and pending facts with or without an approved version', () => {
  const { container } = renderReader(fixture({ ...chance, version: 2 }))
  expect(container).toBeEmptyDOMElement()
  act(() => useViewStore.setState({ view: fixture({ ...chance, version: null }) }))
  expect(container).toBeEmptyDOMElement()
  act(() => useViewStore.setState({ view: fixture({ ...chance, version: null }, null) }))
  expect(container).toBeEmptyDOMElement()
})

it('R4 draws nothing for an older option card without a joint fact', () => {
  const { container } = renderReader(fixture())
  expect(container).toBeEmptyDOMElement()
})

it('R5 draws each option once in Analysis in model order and the selected option once in its Sheet', () => {
  const view = fixture(chance)
  view.model.cards = view.model.cards.map((card) => (
    card.id === 'broader_entry' ? { ...card, joint_chance: withheld } : card
  ))
  renderSurfaces(view)

  const analysis = screen.getByTestId('port-analysis-tab')
  const sheet = screen.getByTestId('lane-inspector')
  expect(sheet).toHaveAttribute('data-box-card', option.id)
  expect([...analysis.querySelectorAll('[data-view$=".joint_chance.text"]')].map((line) => line.textContent))
    .toEqual([withheld.text, chance.text])
  expect(within(analysis).getByText(chance.text).textContent).toBe(chance.text)
  expect(within(sheet).getByText(chance.text).textContent).toBe(chance.text)
  expect(within(sheet).queryByText(withheld.text)).toBeNull()
})

it('R6 hides the joint result in the open option Sheet and Analysis when the View becomes stale', () => {
  renderSurfaces(fixture(chance))
  expect(screen.getAllByText(chance.text)).toHaveLength(2)

  act(() => useViewStore.setState({ stale: true }))

  const sheet = screen.getByTestId('lane-inspector')
  expect(sheet).toHaveAttribute('data-box-card', option.id)
  expect(sheet.querySelector('[data-view$=".joint_chance.text"]')).toBeNull()
  expect(screen.queryByTestId('port-analysis-tab')).toBeNull()
})

it('R7 draws the same current joint sentence and value once in the option Sheet and once in Analysis', () => {
  renderSurfaces(fixture(chance))

  const analysis = screen.getByTestId('port-analysis-tab')
  const sheet = screen.getByTestId('lane-inspector')
  expect(sheet).toHaveAttribute('data-box-card', option.id)
  for (const surface of [analysis, sheet]) {
    const lines = surface.querySelectorAll('[data-view$=".joint_chance.text"], [data-view$=".joint_chance.value"]')
    expect(Array.from(lines, (line) => line.textContent)).toEqual([chance.text, chance.value])
  }
})
