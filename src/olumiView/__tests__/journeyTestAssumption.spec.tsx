import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../canvas/ToastContext'
import { useCanvasStore } from '../../canvas/store'
import { registerFocusHelpers } from '../../canvas/utils/focusHelpers'
import { setPagePerson, setTeamFetch } from '../../olumiCore/team/api'
import { useUIStore } from '../../stores/uiStore'
import type { View } from '../client'
import { installCanvasFocus } from '../focus/canvas'
import bakery from '../fixtures/core-38eebca9/bakery-asked.view3.json'
import replayView from '../port/__tests__/fixtures/sci13-size-replay.view3.json'
import replayAnswer from '../port/__tests__/fixtures/sci13-size-replay.whatif.json'
import { useViewStore } from '../store'
import { useViewChat } from '../ViewChat'
import type { WhatIfAnswer } from '../whatif'
import { LaneEditingLayer } from '../v12/edit/LaneEditingLayer'
import { useLaneInspector } from '../v12/edit/inspectorStore'
import { install, SID, uninstall } from '../v12/edit/__tests__/harness'
import { STRESS_WORDS, StressTestTab } from '../v12/tools/StressTest'

const replay = replayView as unknown as View
const answer = replayAnswer as unknown as WhatIfAnswer
const variant = answer.variants[0]!
const tested = replay.model!.cards.find((card) => card.id === variant.edits[0]!.quantity)!
const ranking = replay.model!.run!.find_out!
const start = replay.model!.cards.find((card) => card.id === ranking[0]!.figures[0]!.id)!
const evidenceQuestion = 'How many developers were working on the launch at the start?'
const insufficient = { ...bakery, id: SID } as unknown as View
const unsized = insufficient.model!.cards.find((card) => card.id === 'oven_price')!
const missing = insufficient.model!.run!.waits_on!.items.find((item) => item.id === unsized.id)!

const run = replay.model!.run!
const comparison: View = {
  ...replay, id: SID,
  model: {
    ...replay.model!,
    run: {
      ...run,
      // Put the captured what-if's input first to exercise a ranked figure outside the option drivers.
      find_out: ranking.map((group) => group.aim !== run.most_likely!.aim_id ? group : {
        ...group,
        figures: [{ ...group.figures[0]!, id: tested.id, label: tested.heading, whose: 'theirs' as const }, ...group.figures],
      }),
    },
    questions: [{ id: 'developer-evidence', about: tested.id, text: evidenceQuestion, role: 'value', unit: null }],
  },
}

function Workspace() {
  const activeTab = useUIStore((state) => state.activeOutputTab)
  return <ToastProvider><LaneEditingLayer />{activeTab === 'stress' && <StressTestTab />}</ToastProvider>
}

let removeFocus: () => void
let removeCanvasFocus: () => void
let beforeCanvas: ReturnType<typeof useCanvasStore.getState>
let beforeUi: ReturnType<typeof useUIStore.getState>
let beforeChat: ReturnType<typeof useViewChat.getState>

beforeEach(() => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  beforeCanvas = useCanvasStore.getState()
  beforeUi = useUIStore.getState()
  beforeChat = useViewChat.getState()
  useUIStore.getState().setActiveOutputTab('results')
  useViewChat.setState({ busy: false, said: null, ops: new Map() })
  removeCanvasFocus = installCanvasFocus()
  removeFocus = registerFocusHelpers((id) => useCanvasStore.getState().selectNodes([id]), () => undefined)
})

afterEach(() => {
  cleanup()
  removeFocus()
  removeCanvasFocus()
  uninstall()
  setPagePerson(null)
  useUIStore.setState(beforeUi)
  useViewChat.setState(beforeChat)
  useCanvasStore.setState({ nodes: beforeCanvas.nodes, selection: beforeCanvas.selection })
  vi.unstubAllEnvs()
})

function openFromGraph(id: string) {
  act(() => {
    useCanvasStore.getState().selectNodes([id])
    useLaneInspector.getState().open({ kind: 'card', id })
  })
  fireEvent.click(screen.getByRole('button', { name: 'Test this assumption' }))
  expect(useUIStore.getState().activeOutputTab).toBe('stress')
  expect(screen.queryByTestId('lane-inspector')).toBeNull()
}

function mount(view: View, id: string) {
  const stub = install(view)
  useCanvasStore.setState({
    nodes: view.model!.cards.map((card) => ({ id: card.id, position: { x: 0, y: 0 }, data: { label: card.heading } })),
    selection: { nodeIds: new Set(), edgeIds: new Set(), anchorPosition: null },
  })
  const mounted = render(<Workspace />)
  openFromGraph(id)
  return { ...mounted, stub }
}

describe('Test this assumption from the graph', () => {
  it('tries a ranked figure outside the option drivers and reads each option from the captured what-if', async () => {
    const { stub } = mount(comparison, start.id)
    stub.answer = { status: 200, body: { ...answer, scenario: SID } }
    const saved = structuredClone(comparison.model)
    const ranked = screen.getByText('Worth finding out').closest('section')!
    expect(stub.calls).toEqual([])
    expect(comparison.model!.cards.some((card) => card.rows.some((row) => row.kind === 'chance' && row.driver?.figure === tested.id))).toBe(false)
    fireEvent.click(within(ranked).getByRole('button', { name: tested.heading }))
    expect(useCanvasStore.getState().selection.nodeIds).toEqual(new Set([tested.id]))
    expect(stub.calls).toEqual([])

    const author = screen.getByTestId('assumption-author')
    expect(author).toHaveTextContent(tested.author!.text)
    fireEvent.pointerEnter(author)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(tested.author!.title)
    fireEvent.pointerLeave(author)
    expect(screen.getByText(evidenceQuestion)).toBeVisible()

    // A range with equal bounds exercises the typed form without changing the replay's point.
    const typed = '7 to 7'
    fireEvent.change(screen.getByRole('textbox', { name: STRESS_WORDS.tryValue }), { target: { value: typed } })
    fireEvent.click(screen.getByRole('button', { name: STRESS_WORDS.try }))
    const compared = await screen.findByTestId('view-whatif-key-compare')
    expect(screen.getByText('What-if · Nothing saved')).toBeVisible()
    expect(stub.posts()).toEqual([{
      method: 'POST', path: `/api/scenarios/${SID}/whatif`,
      body: { base: comparison.version!.id, variants: [{ edits: [{ quantity: tested.id, typed }] }] },
    }])
    expect(compared.querySelectorAll('[data-whatif-key-option]')).toHaveLength(variant.rows.length)
    for (const { option_id: id, rows } of variant.rows) {
      const option = comparison.model!.cards.find((card) => card.id === id)!
      const group = compared.querySelector<HTMLElement>(`[data-whatif-key-option="${id}"]`)!
      expect(within(group).getByText(option.heading)).toBeVisible()
      for (const [index, row] of option.rows.entries()) {
        if (row.kind === 'chance') expect(group.querySelector(`[data-view="${id}.rows.${index}.value"]`)?.textContent).toBe(row.value)
      }
      for (const [index, row] of rows.entries()) {
        if (row.kind === 'chance') expect(group.querySelector(`[data-view="whatif.${id}.rows.${index}.value"]`)?.textContent).toBe(row.value)
      }
      for (const size of variant.size!.filter((item) => item.option === id)) {
        expect(group.querySelector(`[data-whatif-size="${id}:${size.goal}"]`)?.textContent).toBe(size.line)
      }
    }

    act(() => useUIStore.getState().setActiveOutputTab('results'))
    expect(screen.queryByTestId('tool-stress')).toBeNull()
    openFromGraph(tested.id)
    expect(screen.queryByText('What-if · Nothing saved')).toBeNull()
    expect(screen.getByRole('textbox', { name: STRESS_WORDS.tryValue })).toHaveValue('')
    expect(useViewStore.getState().view?.model).toEqual(saved)
    expect(stub.posts()).toHaveLength(1)
  })

  it('uses Core’s missing-input words for an unsized figure and makes no request while writing the exercise', () => {
    const { stub } = mount(insufficient, unsized.id)
    expect(screen.getByRole('status')).toHaveTextContent(missing.title)
    expect(screen.queryByRole('textbox', { name: STRESS_WORDS.tryValue })).toBeNull()
    expect(screen.queryByText('What-if · Nothing saved')).toBeNull()
    expect(document.querySelector('[data-view-row], [data-stress-chance], [data-whatif-size]')).toBeNull()
    fillPreMortem()
    expect(stub.calls).toEqual([])
  })

  it('discards a late trial even when the same figure is reopened before the reply', async () => {
    mount(comparison, tested.id)
    let deliver!: (value: Response) => void
    const pending = new Promise<Response>((resolve) => { deliver = resolve })
    const post = vi.fn(() => pending)
    setTeamFetch((_input, init) => init?.method === 'POST' ? post() : Promise.resolve(
      new Response(JSON.stringify({ me: { id: comparison.you_id, name: comparison.you } })),
    ))
    fireEvent.change(screen.getByRole('textbox', { name: STRESS_WORDS.tryValue }), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: STRESS_WORDS.try }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    openFromGraph(start.id)
    openFromGraph(tested.id)
    const reply = new Response(JSON.stringify({ ...answer, scenario: SID }))
    const read = vi.spyOn(reply, 'json')
    await act(async () => { deliver(reply) })
    expect(read).toHaveBeenCalledOnce()
    expect(screen.queryByText('What-if · Nothing saved')).toBeNull()
    expect(screen.getByRole('textbox', { name: STRESS_WORDS.tryValue })).toHaveValue('')
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('sends the completed pre-mortem as one ordinary message and closes its panel', async () => {
    const { stub } = mount(insufficient, unsized.id)
    const { form, option } = fillPreMortem()
    fireEvent.click(within(form).getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Pre-mortem' })).toBeNull())
    expect(stub.posts()).toEqual([{
      method: 'POST', path: `/api/scenarios/${SID}/messages`,
      body: { text: `Pre-mortem on ${option.heading}: failure: The oven arrives late; early sign: No confirmed delivery date; check: Ask the supplier for a date in writing`,
        op: expect.stringMatching(/^[A-Za-z0-9-]{8,64}$/) },
    }])
  })

  it('sends nothing when one pre-mortem answer is empty', () => {
    const { stub } = mount(insufficient, unsized.id)
    const { form } = fillPreMortem()
    fireEvent.change(within(form).getByRole('textbox', { name: 'One check the team controls' }), { target: { value: '   ' } })
    fireEvent.submit(form)
    expect(form).toBeVisible()
    expect(stub.calls).toEqual([])
  })
})

function fillPreMortem() {
  const option = insufficient.model!.cards.find((card) => card.family === 'option' && card.status === null)!
  fireEvent.click(screen.getByRole('button', { name: 'Imagine it failed' }))
  const form = screen.getByRole('form', { name: 'Pre-mortem' })
  const panel = within(form)
  fireEvent.change(panel.getByRole('combobox', { name: 'Option' }), { target: { value: option.id } })
  expect(panel.getByRole('group')).toHaveAccessibleName(`Imagine ${option.heading} failed. Think about ${unsized.heading}.`)
  fireEvent.change(panel.getByRole('textbox', { name: 'A plausible failure' }), { target: { value: 'The oven arrives late' } })
  fireEvent.change(panel.getByRole('textbox', { name: 'One early warning sign' }), { target: { value: 'No confirmed delivery date' } })
  fireEvent.change(panel.getByRole('textbox', { name: 'One check the team controls' }), { target: { value: 'Ask the supplier for a date in writing' } })
  return { form, option }
}
