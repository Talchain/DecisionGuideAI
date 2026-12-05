import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../../canvas/ToastContext'
import type { View, ViewLink } from '../../../client'
import { linkIdOf } from '../../../layout'
import { useViewStore } from '../../../store'
import { useStoredFocusSubject } from '../../../focus/state'
import { LaneEditingLayer } from '../LaneEditingLayer'
import { useLaneInspector } from '../inspectorStore'
import { approved, install, uninstall } from './harness'

const support = 'Higher turnout has only followed sessions advertised in advance.'
const caveat = 'It stays a claim in words: nothing is worked out from it.'
const source = 'Estimated from the attendance notes supplied by Maya.'
const hold = { record: 'relationship_record', part: null }
const causal: NonNullable<ViewLink['causal']> = {
  sign: 'unknown', of: 'more_of_from', target: 'attendance', disputed: true,
  author: { by: 'olumi', text: 'Olumi inferred', title: source },
  strength: { state: 'in_words', figure: null, low: null, likely: null, high: null, unit: null, per: null, share: null, relative_to: null },
  text: caveat,
}
const mark: NonNullable<View['collab']['link_marks']>[number] = {
  link: hold, from: 'from', to: 'to', line: true, card: null, kind: 'disagreement', views: [], stances: [],
  text: 'Maya doubts this link', label: 'Doubt', title: 'Maya doubts it because of the advertising.',
  status_text: 'There is no number for this link yet.', reading: null, question: null,
}
const entry = (id: number, record: string, text: string): View['evidence'][number] => ({
  id, at: '', by: 'Maya', by_id: 'maya', text, source: 'Attendance log', link: null,
  concerns: [record], stance: 'challenges', version: 1, considered: null,
  stance_text: 'Challenges it', switch_text: '', mark_label: '', mark_title: '', bears_on_text: null,
})

function mount(patch: Partial<ViewLink> = {}, shared = false, past = false, questions?: NonNullable<View['model']>['questions']) {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  const view = approved()
  const model = view.model!
  const link = { ...model.links[1]!, causal, direction: 'depends' as const, confidence: 'unsure' as const, holds: hold, ...patch }
  const links = model.links.map((l, i) => i === 1 ? link : l)
  if (shared) links.push(link)
  const fixture = {
    ...view, gated: false, model: { ...model, links, ...(questions === undefined ? {} : { questions }) }, collab: { ...view.collab, link_marks: [mark] },
    evidence: [entry(4, hold.record, support), entry(9, link.from, 'Evidence about the source card.')],
  }
  install(fixture)
  if (past) useViewStore.setState({ at: 1 })
  useLaneInspector.getState().open({ kind: 'link', id: linkIdOf(fixture.model, 1) })
  render(<ToastProvider><LaneEditingLayer /></ToastProvider>)
  return within(screen.getByTestId('lane-inspector'))
}

afterEach(() => {
  cleanup()
  uninstall()
  useLaneInspector.setState({ current: null })
  vi.unstubAllEnvs()
})

describe('causal link inspection', () => {
  it('keeps the relationship, model limitation, authorship and people’s reasons in the selected link', () => {
    const sheet = mount()
    expect(sheet.getByText('Depends on conditions')).toBeVisible()
    expect(sheet.getByText('Disputed')).toBeVisible()
    expect(sheet.getByText('Unsure')).toBeVisible()
    expect(sheet.getByRole('heading', { name: 'What to check' })).toBeVisible()
    // CHANGED BY DESIGN (PL 08:57): with no question from Core, a neutral missing state; no coaching words written by the UI.
    expect(sheet.getByTestId('lane-inspector-check-missing')).toHaveTextContent(/^No question yet$/)
    expect(sheet.queryByText(/What evidence would help/)).toBeNull()
    expect(sheet.queryByRole('button', { name: 'Test this assumption' })).toBeNull()
    expect(sheet.getByText(caveat)).toHaveAttribute('data-view', 'links.1.causal.text')
    expect(sheet.getByText(source)).toBeVisible()
    expect(sheet.getByTestId('lane-inspector-link-views')).toHaveTextContent(mark.title)
    expect(sheet.getByTestId('lane-inspector-link-views')).toHaveTextContent(mark.status_text!)
    expect(sheet.getByTestId('lane-inspector-evidence-4')).toHaveTextContent(support)
    expect(sheet.queryByTestId('lane-inspector-evidence-9')).not.toBeInTheDocument()
    expect(sheet.getByTestId('inspector-figure-typed')).toBeInTheDocument()
    expect(sheet.getByTestId('lane-inspector-remove-link')).toBeInTheDocument()
  })

  it('shows Core’s own question about the disputed link, by its record id, with its View path (PL 08:57)', () => {
    const asked = { id: 'q-link', text: 'Which sessions were advertised, and how many came?', about: hold.record, role: null, unit: null }
    const other = { id: 'q-other', text: 'A question about another record?', about: 'other_record', role: null, unit: null }
    const sheet = mount({}, false, false, [other, asked])
    const shown = sheet.getByTestId('lane-inspector-check-question')
    expect(shown.textContent).toBe(asked.text)
    expect(shown).toHaveAttribute('data-view', 'model.questions.1.text')
    expect(sheet.queryByTestId('lane-inspector-check-missing')).toBeNull()
    expect(sheet.queryByText(other.text)).toBeNull()
  })

  it('takes a disputed link’s recorded sizing figure into the existing what-if flow', () => {
    const figure = approved().model!.cards.find((card) => card.family === 'quantity')!
    const sheet = mount({ causal: { ...causal, strength: { ...causal.strength, figure: figure.id } } })
    fireEvent.click(sheet.getByRole('button', { name: 'Test this assumption' }))
    expect(useStoredFocusSubject.getState().subject).toMatchObject({ kind: 'assumption', id: figure.id })
    expect(screen.queryByTestId('lane-inspector')).toBeNull()
  })

  it('shows the relationship for a shared key and keeps both writes unavailable', () => {
    const sheet = mount({}, true)
    expect(sheet.getByText(caveat)).toBeVisible()
    expect(sheet.getByText(/editing is unavailable/i)).toBeVisible()
    expect(sheet.queryByTestId('inspector-figure-typed')).not.toBeInTheDocument()
    expect(sheet.queryByTestId('lane-inspector-remove-link')).not.toBeInTheDocument()
  })

  it('keeps evidence and opinions belonging to a whole record off a different part', () => {
    const sheet = mount({ holds: { ...hold, part: 'second' } })
    expect(sheet.getByText(caveat)).toBeVisible()
    expect(sheet.queryByTestId('lane-inspector-evidence-4')).not.toBeInTheDocument()
    expect(sheet.queryByTestId('lane-inspector-link-views')).not.toBeInTheDocument()
  })

  it('keeps live evidence and disagreement off a past version', () => {
    const sheet = mount({}, false, true)
    expect(sheet.getByText(caveat)).toBeVisible()
    expect(sheet.queryByTestId('lane-inspector-evidence-4')).not.toBeInTheDocument()
    expect(sheet.queryByTestId('lane-inspector-link-views')).not.toBeInTheDocument()
  })
})
