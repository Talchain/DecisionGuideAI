import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../../canvas/ToastContext'
import { setPagePerson, setTeamFetch } from '../../../../olumiCore/team/api'
import { differencesKey, readDifferences, resetDifferences, type Difference, type Differences } from '../../../../olumiCore/team/differences'
import { resetWrites } from '../../../../olumiCore/team/writes'
import { viewPath, type View } from '../../../client'
import { linkIdOf } from '../../../linkIds'
import { useViewStore } from '../../../store'
import { ActionStep } from '../../ActionStep'
import { LaneInspector } from '../LaneInspector'
import { useLaneInspector } from '../inspectorStore'
import type { Call } from './harness'

const fixtures = path.resolve('src/olumiView/fixtures/debate')
const fixture: View = JSON.parse(readFileSync(path.join(fixtures, 'tm04-cara.view3.json'), 'utf8'))
const core: Differences = JSON.parse(readFileSync(path.join(fixtures, 'tm04-differences.core.json'), 'utf8'))
const sid = fixture.id
const holds = { record: 'first_cash_timing', part: 'contract_to_cash' }
const record = 'link:first_cash_timing:contract_to_cash'
const disputed = core.differences.find((d) => d.record === record && d.goal === 'generate_revenue_quickly')!
const agreement: Difference = {
  ...core.differences.find((d) => d.record === record && d.goal === 'enterprise_opportunities')!,
  status: 'same', status_text: 'Both sides give the same chances for this aim.',
}
const figure = core.differences.find((d) => d.kind === 'figure')!
const originalModel = fixture.model!
const linkIndex = originalModel.links.findIndex((l) => l.remove?.record === holds.record && l.remove?.part === holds.part)
const link = { ...originalModel.links[linkIndex]!, holds }
const model = { ...originalModel, links: originalModel.links.map((l, i) => i === linkIndex ? link : l) }
type Action = NonNullable<View['action']>
const linkCrux = {
  kind: 'crux', at_version: fixture.version!.id, crux: holds.record,
  target: { from: link.from, to: link.to, holds }, text: disputed.status_text,
  difference: { record: disputed.record, goal: disputed.goal },
} satisfies Action
const cardCrux = { ...linkCrux, target: { card: link.from } }
const figureAction = {
  kind: 'figure', at_version: fixture.version!.id, aim: figure.goal, fact: figure.record,
  target: { card: figure.record }, text: 'Check the time to the first signed contract.',
  aim_line: 'The time to the first contract could change which option is more likely to reach the aim.', tipping: null,
} satisfies Action
const rowId = `differ-row-${disputed.record}-${disputed.goal}`
const differencesPath = `/api/scenarios/${sid}/differences`
const stepsPath = `${differencesPath}/${record}/steps`
const step = {
  id: 7, at: '2026-11-07T15:05:32.189Z', by: fixture.you, by_id: fixture.you_id,
  step: 'research', version: fixture.version!.n, text: `${fixture.you} agreed to find out`,
} as const

function serve(view: View): Call[] {
  const calls: Call[] = []
  let saved = false
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  setTeamFetch(async (url, init) => {
    const request = String(url)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: request, body })
    if (method === 'GET' && request === '/api/me') return json({ me: { id: view.you_id, name: view.you } })
    if (method === 'POST' && request === stepsPath) {
      saved = true
      return json({ step: step.id }, 201)
    }
    if (method === 'GET' && request === differencesPath) {
      return json({ ...core, differences: [agreement, { ...disputed, steps: saved ? [step] : [] }, figure] })
    }
    if (method === 'GET' && request === viewPath(sid)) return json(view)
    return json({}, 404)
  })
  return calls
}

function mount(view: View, stale = false) {
  useViewStore.setState({ sid, view, status: 'ready', error: null, stale, at: null })
  return render(<ToastProvider><ActionStep view={view} at="chat" /><LaneInspector /></ToastProvider>)
}

function openAction(action: Action) {
  const press = within(screen.getByText(action.text).parentElement!).getByRole('button')
  fireEvent.click(press)
  return within(screen.getByTestId('lane-inspector'))
}

beforeEach(() => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  setPagePerson(fixture.you_id)
})

afterEach(() => {
  cleanup()
  useLaneInspector.setState({ current: null, drafts: {} })
  useViewStore.setState({ sid: null, view: null, status: 'none' })
  setTeamFetch(null)
  setPagePerson(null)
  resetDifferences()
  resetWrites()
  vi.unstubAllEnvs()
})

it.each([['link', linkCrux], ['card', cardCrux]] as const)('Q1 the crux %s Sheet starts with the exact record and goal', async (kind, action) => {
  const view = { ...fixture, model, action }
  serve(view)
  await readDifferences(sid, differencesKey(sid, { ...view, signature: 'previous-view' }))
  mount(view)
  const sheet = openAction(action)
  expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-kind', kind)
  expect(sheet.queryByTestId(rowId)).toBeNull()
  const row = await sheet.findByTestId(rowId)
  expect(row.parentElement?.firstElementChild).toBe(row)
  expect(sheet.getAllByTestId(/^differ-row-.*-status$/).map((p) => p.textContent)).toEqual([disputed.status_text])
  expect(sheet.queryByTestId(`differ-row-${record}-${agreement.goal}`)).toBeNull()
  expect(within(row).getByRole('button', { name: 'Keep as a disagreement' })).toBeEnabled()
})

it('Q2 research saves to the exact record, then both sides and the attributed step survive a fresh Sheet', async () => {
  const view = { ...fixture, model, action: linkCrux }
  const calls = serve(view)
  const first = mount(view)
  const sheet = openAction(linkCrux)
  const row = within(await sheet.findByTestId(rowId))
  const assertSides = (card: ReturnType<typeof within>) => {
    const sides = within(card.getByTestId(`${rowId}-sides`)).getAllByRole('listitem')
    expect(sides).toHaveLength(disputed.sides.length)
    disputed.sides.forEach((side, index) => {
      expect(sides[index]).toHaveAttribute('data-difference-side', side.holder_id)
      expect(sides[index]).toHaveTextContent(side.text)
    })
  }
  assertSides(row)
  expect(row.queryByTestId(`${rowId}-steps`)).toBeNull()
  await act(async () => { fireEvent.click(row.getByRole('button', { name: 'Agree to find out' })) })
  expect(await row.findByTestId(`${rowId}-steps`)).toHaveTextContent(step.text)
  expect(row.getByRole('button', { name: 'Agree to find out' })).toHaveAttribute('aria-pressed', 'true')
  assertSides(row)
  await waitFor(() => expect(calls.filter((c) => c.path.startsWith(`/api/scenarios/${sid}/`))).toEqual([
    { method: 'GET', path: differencesPath, body: undefined },
    { method: 'POST', path: stepsPath, body: { step: 'research' } },
    { method: 'GET', path: differencesPath, body: undefined },
    { method: 'GET', path: viewPath(sid), body: undefined },
  ]))

  first.unmount()
  resetDifferences()
  useLaneInspector.setState({ current: null, drafts: {} })
  mount(view)
  const fresh = openAction(linkCrux)
  const restored = within(await fresh.findByTestId(rowId))
  expect(restored.getByTestId(`${rowId}-steps`)).toHaveTextContent(step.text)
  assertSides(restored)
  expect(calls.filter((c) => c.method === 'GET' && c.path === differencesPath)).toHaveLength(3)
})

it('Q3 the figure action’s Sheet draws no difference card even when Core has a difference for the figure', async () => {
  const view = { ...fixture, model, action: figureAction }
  serve(view)
  await readDifferences(sid, differencesKey(sid, view))
  mount(view)
  expect(openAction(figureAction).queryAllByTestId(/^differ-row-.*-status$/)).toHaveLength(0)
})

it.each([['no action', null], ['another link’s action', linkCrux]] as const)('Q4 with %s, the Sheet draws no difference card', async (_case, action) => {
  const view = { ...fixture, model, action }
  serve(view)
  await readDifferences(sid, differencesKey(sid, view))
  const index = action === null ? linkIndex : 0
  mount(view)
  act(() => { useLaneInspector.getState().open({ kind: 'link', id: linkIdOf(model, index) }) })
  expect(within(screen.getByTestId('lane-inspector')).queryAllByTestId(/^differ-row-.*-status$/)).toHaveLength(0)
})

it.each([
  ['S2 hides the crux difference card and its steps in an open Sheet while the View is stale', true],
  ['S3 restores the crux difference card and its steps in the same Sheet when the View is current', false],
] as const)('%s', async (_row, stale) => {
  const view = { ...fixture, model, action: linkCrux }
  serve(view)
  await readDifferences(sid, differencesKey(sid, view))
  mount(view, true)
  act(() => { useLaneInspector.getState().open({ kind: 'link', id: linkIdOf(model, linkIndex) }) })
  const sheetElement = screen.getByTestId('lane-inspector')
  const sheet = within(sheetElement)

  if (stale) {
    expect(sheet.queryAllByTestId(/^differ-row-.*-status$/)).toHaveLength(0)
    expect(sheet.queryByRole('button', { name: 'Keep as a disagreement' })).toBeNull()
    expect(sheet.queryByRole('button', { name: 'Agree to find out' })).toBeNull()
    return
  }
  act(() => { useViewStore.setState({ stale: false }) })
  expect(screen.getByTestId('lane-inspector')).toBe(sheetElement)
  const row = within(sheet.getByTestId(rowId))
  expect(row.getByRole('button', { name: 'Keep as a disagreement' })).toBeEnabled()
  expect(row.getByRole('button', { name: 'Agree to find out' })).toBeEnabled()
})
