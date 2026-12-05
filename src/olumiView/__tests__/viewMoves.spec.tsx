/**
 * The newest reply’s move is a quiet action using Core’s label.
 * A tap sends a structured choice `{ move, at }` through the chat's own write, never words: Olumi's `next.text` is never sent as the
 * person's. A move core refuses as stale (409) re-reads the View and drops the tap, with no retry. The route is a stand-in for core's R2c.
 * Fixture: core's whatif golden, its newest reply carrying a `move` as core's View does from 228d66d.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Position, ReactFlowProvider, type NodeProps } from '@xyflow/react'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
vi.mock('@xyflow/react', async (original) => ({ ...(await original<typeof import('@xyflow/react')>()), Handle: () => null }))
import golden from '../golden/whatif.view.json'
import hiring from '../fixtures/real/hiring-unchecked-first.view3.json'
import type { View } from '../client'
import { ViewChat, ViewComposer, useViewChat } from '../ViewChat'
import { useViewStore } from '../store'
import { useViewLens } from '../lens'
import { useFrameStage } from '../v12/frame/useFrameStage'
import { FramePage } from '../v12/frame/FramePage'
import { FramingPass } from '../v12/frame/FramingPass'
import { useSimpleLevel } from '../v12/simpleStore'
import { useLaneInspector } from '../v12/edit/inspectorStore'
import { CoreCard } from '../previous/CoreCard'
import { ViewLinkEdge } from '../../canvas/edges/ViewLinkEdge'
import { linkIdOf } from '../linkIds'
import { EdgeLabelLayer } from './edgeLabelLayer'
import { boardOf } from '../canvas'
import { setPagePerson, setTeamFetch } from '../../olumiCore/team/api'

const base = golden as unknown as View
const SID = base.id
const last = base.chat.length - 1
/** Every reply with a move, as core's View carries one on each; only the newest is offered as a tap. */
const withMove = (move: string): View => ({ ...base, chat: base.chat.map((t) => (t.answer ? { ...t, answer: { ...t.answer, next: { ...t.answer.next, move } } } : t)) } as View)
const NEXT = withMove('outside_view').chat[last]!.answer!.next
const NEXT_WORDS = NEXT.text.map((p) => ('text' in p ? p.text : '')).join('')

let calls: Array<{ method: string; path: string; body: Record<string, unknown> | undefined }> = []
let refuse: { status: number; error: string; code?: string } | null = null, readFails = false
let served: View
beforeEach(() => {
  calls = []; refuse = null; readFails = false; served = withMove('outside_view')
  setTeamFetch((async (u: unknown, init?: RequestInit) => {
    const method = init?.method ?? 'GET', path = String(u)
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (path === '/api/me') return new Response(JSON.stringify({ me: { id: base.you_id, name: base.you } }), { status: 200 })
    if (method === 'POST') return refuse ? new Response(JSON.stringify({ error: refuse.error, ...(refuse.code ? { code: refuse.code } : {}) }), { status: refuse.status }) : new Response(JSON.stringify({ proposal: null, discussion: true }), { status: 201 })
    if (readFails) return new Response(JSON.stringify({ error: 'Olumi could not do that this time.' }), { status: 500 })
    return new Response(JSON.stringify(served), { status: 200 })
  }) as unknown as typeof fetch)
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-441113f79584', sid: SID, view: served, status: 'ready', error: null, stale: false, at: null })
})
afterEach(() => {
  cleanup(); setTeamFetch(null); setPagePerson(null)
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, gone: null })
  useViewLens.setState({ lens: 'full' })
  useFrameStage.setState({ open: false, armedFor: null })
})
const posts = () => calls.filter((c) => c.method === 'POST')
const reads = () => calls.filter((c) => c.method === 'GET' && c.path.startsWith(`/api/scenarios/${SID}/view`)).length

// CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
describe('the coach\'s next move is one tap', () => {
  it('the newest reply\'s move is one tap with core\'s label; a tap sends the move and where, as a choice, and the View is read again', async () => {
    render(<><ViewChat /><ViewComposer /></>)
    const tap = screen.getByTestId('view-reply-next-move')
    expect(tap.textContent).toBe(NEXT.label)
    await act(async () => { fireEvent.click(tap) })
    await waitFor(() => expect(reads()).toBe(1))
    expect(posts()).toEqual([{ method: 'POST', path: `/api/scenarios/${SID}/messages`, body: { move: 'outside_view', at: NEXT.at, op: expect.any(String) } }])
  })

  it('PL 08:57: with a pending turn last, neither the chat nor the Frame offers the older reply\'s move (one predicate, offeredMove)', () => {
    const pending = { ...served.chat[last]!, id: served.chat[last]!.id + 1, said: 'And then?', answer: null }
    served = { ...served, chat: [...served.chat, pending] } as View
    useViewStore.setState({ view: served })
    render(<><ViewChat /><FramingPass view={served} /></>)
    expect(screen.queryByTestId('view-reply-next-move')).toBeNull()
    // The label may still be read as a reply's words; no control anywhere offers it as a move.
    expect(screen.queryAllByRole('button', { name: NEXT.label })).toHaveLength(0)
  })

  it('NEVER sends next.text as the person\'s words: no text at all, and nothing of Olumi\'s words in the request', async () => {
    render(<><ViewChat /><ViewComposer /></>)
    await act(async () => { fireEvent.click(screen.getByTestId('view-reply-next-move')) })
    await waitFor(() => expect(posts()).toHaveLength(1))
    const body = posts()[0]!.body!
    expect('text' in body).toBe(false)
    expect(JSON.stringify(body)).not.toContain(NEXT_WORDS.slice(0, 20))
    expect(useViewChat.getState().text).toBe('')
  })

  it('a move core refuses as stale (409): core\'s words, the View read again, the tap dropped, and no retry', async () => {
    refuse = { status: 409, error: 'That suggestion is no longer the newest. Here is where the conversation is now.' }
    render(<><ViewChat /><ViewComposer /></>)
    await act(async () => { fireEvent.click(screen.getByTestId('view-reply-next-move')) })
    await waitFor(() => expect(reads()).toBe(1))
    expect(useViewChat.getState().said).toBe('That suggestion is no longer the newest. Here is where the conversation is now.')
    expect(screen.queryByTestId('view-reply-next-move')).toBeNull()
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    expect(posts()).toHaveLength(1)
  })

  it('core\'s one-turn-at-a-time refusal (409, another turn is being answered, core API v1.28): core\'s words, the View read again, and the tap is kept', async () => {
    const BUSY = 'Olumi is still answering the last message here. Send yours once it has answered.'
    refuse = { status: 409, error: BUSY, code: 'turn_busy' }
    readFails = true // even when the View cannot be read after it, the busy refusal is told by its code: the move is kept
    render(<><ViewChat /><ViewComposer /></>)
    await act(async () => { fireEvent.click(screen.getByTestId('view-reply-next-move')) })
    await waitFor(() => expect(useViewChat.getState().said).toBe(BUSY))
    expect(useViewChat.getState().gone ?? null).toBeNull()
    expect(screen.getByTestId('view-reply-next-move')).toBeTruthy()
  })

  it('a pre-mortem move refused with 409 opens the entry lens and closes the Frame', async () => {
    const session = (hiring as unknown as View).session
    served = { ...withMove('pre_mortem'), session }
    refuse = { status: 409, error: session.pre_mortem!.gate }
    useViewStore.setState({ view: served })
    useViewLens.setState({ lens: 'full' })
    useFrameStage.getState().arm(SID)
    // CHANGED BY DESIGN (Paul 4389 Frame/graph, ViewChat.tsx frameShowsMove + FramingPass.tsx): while the Frame is open it serves the move
    // as its one coaching action, so the chat does not repeat the tap; the same takeMove path runs from the Frame's button.
    render(<><ViewChat /><ViewComposer /><FramingPass view={served} /></>)
    expect(screen.queryByTestId('view-reply-next-move')).toBeNull()
    const label = served.chat.filter((t) => t.answer).at(-1)!.answer!.next.label
    await act(async () => { fireEvent.click(within(screen.getByTestId('frame-pass')).getByRole('button', { name: label })) })

    await waitFor(() => expect(useViewLens.getState().lens).toBe('premortem'))
    expect(posts()).toEqual([{ method: 'POST', path: `/api/scenarios/${SID}/messages`, body: { move: 'pre_mortem', at: NEXT.at, op: expect.any(String) } }])
    expect(useFrameStage.getState().open).toBe(false)
  })

  it('any other refusal keeps the tap, in core\'s words, and reads nothing again (a move that may be taken still)', async () => {
    refuse = { status: 429, error: 'You have sent a lot just now. Wait a minute, then try again.' }
    render(<><ViewChat /><ViewComposer /></>)
    await act(async () => { fireEvent.click(screen.getByTestId('view-reply-next-move')) })
    await waitFor(() => expect(useViewChat.getState().said).toBe('You have sent a lot just now. Wait a minute, then try again.'))
    expect(screen.getByTestId('view-reply-next-move')).toBeTruthy()
    expect(reads()).toBe(0)
  })

  it('only the newest reply\'s move is a tap; a View from a core before moves (none carried) offers none', () => {
    render(<><ViewChat /><ViewComposer /></>)
    expect(screen.getAllByTestId('view-reply-next-move')).toHaveLength(1)
    cleanup()
    useViewStore.setState({ view: base })
    render(<><ViewChat /><ViewComposer /></>)
    expect(screen.queryByTestId('view-reply-next-move')).toBeNull()
  })

  it('a reply core does not mark as its newest offers no tap, even shown last: the tap follows core\'s word for which move is current', () => {
    const v = withMove('outside_view')
    useViewStore.setState({ view: { ...v, chat: v.chat.map((t) => (t.answer ? { ...t, answer: { ...t.answer, next: { ...t.answer.next, newest: false } } } : t)) } as View })
    render(<><ViewChat /><ViewComposer /></>)
    expect(screen.queryByTestId('view-reply-next-move')).toBeNull()
  })
})

describe('the View action takes the next step', () => {
  let levels: ReturnType<typeof useSimpleLevel.getState>['levels']
  beforeEach(() => {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    levels = useSimpleLevel.getState().levels
    useSimpleLevel.setState({ levels: { ...levels, [SID]: 'simple' } })
    useLaneInspector.setState({ current: null })
  })
  afterEach(() => {
    useSimpleLevel.setState({ levels })
    useLaneInspector.setState({ current: null })
    vi.unstubAllEnvs()
  })

  function mountFigureAction(stale = false) {
    const model = served.model!
    const card = { ...model.cards.find((c) => c.id === 'capacity_target')!, bar_of: 'capacity_goal' }
    served = { ...served, model: { ...model, cards: model.cards.map((c) => c.id === card.id ? card : c) } }
    const action = {
      kind: 'figure', at_version: served.version!.id, aim: 'capacity_goal', fact: card.id,
      target: { card: card.id }, text: 'Check the weekly capacity target.',
      aim_line: 'The weekly target could change which option is more likely to meet demand.', tipping: null,
    } as const
    const acted = { ...served, action }
    const Node = CoreCard as unknown as (props: NodeProps) => JSX.Element
    const onClose = vi.fn()
    const surfaces = (view: View) => <>
      <ViewChat /><FramePage view={view} onClose={onClose} />
      <ReactFlowProvider>
        {boardOf(view.model!, {}).model.cards.filter((c) => c.id === card.id || c.id === 'capacity_goal').map((c) => (
          <Node key={c.id} {...({ id: c.id, type: 'viewCard', data: { card: c }, selected: false,
            dragging: false, zIndex: 0, isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0 } as unknown as NodeProps)} />
        ))}
      </ReactFlowProvider>
    </>
    useViewStore.setState({ view: acted, stale })
    const { container, rerender } = render(surfaces(acted))
    return { action, card, container, renderView: (view: View) => rerender(surfaces(view)) }
  }

  it('P3 shares one figure press on each surface and restores the reply move without an action', () => {
    const { action, card, container, renderView } = mountFigureAction()
    const chat = screen.getByTestId('view-chat-scroll')
    const frame = screen.getByTestId('frame-pass')
    const foot = container.querySelector<HTMLElement>(`[data-simple-foot="${card.id}"]`)!
    expect(container.querySelectorAll('[data-view="action.text"]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-action-target]')).toHaveLength(1)
    expect(within(chat).queryByTestId('view-reply-next-move')).toBeNull()
    expect(within(chat).getByTestId('view-chat-latest').textContent).toContain(NEXT_WORDS)
    expect(within(frame).queryByRole('button', { name: NEXT.label })).toBeNull()
    for (const surface of [chat, frame, foot]) {
      const step = surface.querySelectorAll('[data-action-step]')
      expect(step).toHaveLength(1)
      expect(step[0]!.querySelector('[data-view="action.text"]')?.textContent).toBe(action.text)
      // By the step's own button (a name query over the whole chat thread is slow in jsdom); its name is the card's own heading.
      const press = step[0]!.querySelector<HTMLButtonElement>('button')!
      expect(press.textContent).toBe(card.heading)
      fireEvent.click(press)
      expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: card.id } })
      expect((useLaneInspector.getState().current as { opener?: unknown }).opener, 'the press is the opener').toBe(press)
    }

    act(() => { useLaneInspector.getState().close(); useViewStore.setState({ view: served }) })
    renderView(served)
    expect(container.querySelector('[data-action-step], [data-action-target]')).toBeNull()
    expect(container.querySelector(`[data-simple-card="${card.id}"]`)).toBeNull()
    // Read the surfaces again: the Frame's section may remount between the store update and the rerender (in the app both come from the same View).
    expect(within(screen.getByTestId('view-chat-scroll')).getByTestId('view-reply-next-move').textContent).toBe(NEXT.label)
    expect(within(screen.getByTestId('frame-pass')).getByRole('button', { name: NEXT.label }).getAttribute('data-view')).toBe(`chat.${last}.answer.next.label`)
  })

  it('keeps the action on all three surfaces after a failed reply and holds it while a turn is in flight', () => {
    const { action, card, container, renderView } = mountFigureAction()
    const lastTurn = served.chat.at(-1)!
    const failed: View = {
      ...served, action,
      chat: [...served.chat, { ...lastTurn, id: lastTurn.id + 1, status: null, answer: null, unanswered: { status: 'failed', words: 'w' } }],
    }
    act(() => { useViewStore.setState({ view: failed }) })
    renderView(failed)

    const chat = screen.getByTestId('view-chat-scroll')
    const frame = screen.getByTestId('frame-pass')
    const foot = container.querySelector<HTMLElement>(`[data-simple-foot="${card.id}"]`)!
    for (const surface of [chat, frame, foot]) {
      const steps = surface.querySelectorAll('[data-action-step]')
      expect(steps).toHaveLength(1)
      expect(steps[0]!.querySelector('[data-view="action.text"]')?.textContent).toBe(action.text)
    }

    const at = '2026-11-04T01:07:00Z'
    const answering: View = {
      ...failed,
      turn: { job: 31, status: 'answering', said: 'And then?', ask: 'message', by: failed.you, by_id: failed.you_id, words: null, started: at, at },
    }
    act(() => { useViewStore.setState({ view: answering }) })
    renderView(answering)
    expect(container.querySelector('[data-action-step], [data-view="action.text"]')).toBeNull()
  })

  it.each([
    ['S1 hides the figure press and reply move while the View is stale', true],
    ['S3 restores the figure press on each surface when the same View is current', false],
  ] as const)('%s', (_row, stale) => {
    const { card, container } = mountFigureAction(true)
    if (!stale) act(() => { useViewStore.setState({ stale: false }) })

    const chat = screen.getByTestId('view-chat-scroll')
    const frame = screen.getByTestId('frame-page')
    const graphCard = container.querySelector<HTMLElement>(`[data-simple-card="${card.id}"]`)!
    const expectedPresses = stale ? [] : [card.heading]
    for (const [name, surface] of [['chat', chat], ['Frame', frame], ['graph card', graphCard]] as const) {
      const labels = Array.from(surface.querySelectorAll('[data-action-step]'), (step) => step.querySelector('button')?.textContent)
      expect(labels, name).toEqual(expectedPresses)
    }
    expect(within(chat).queryByTestId('view-reply-next-move')).toBeNull()
    expect(within(frame).queryByRole('button', { name: NEXT.label })).toBeNull()
  })

  it('P4 opens the exact parallel line whose holds match Core’s crux', async () => {
    const line = served.model!.links[0]!
    const holds = { record: 'capacity_relation', part: 'capacity' }
    const other = { ...line, holds: { ...holds, part: 'other' }, title: 'Other capacity relationship' }
    const match = { ...line, holds }
    const model = { ...served.model!, key: served.model!.key ?? [], links: [other, match] }
    const action = {
      kind: 'crux', at_version: served.version!.id, crux: holds.record,
      target: { from: line.from, to: line.to, holds }, text: 'Check how specialist capacity changes total capacity.',
      difference: { record: 'link:capacity_relation:capacity', goal: 'capacity_goal' },
    } as const
    useViewStore.setState({ view: { ...served, model, action } })
    const Edge = ViewLinkEdge as unknown as (props: Record<string, unknown>) => JSX.Element
    const { container } = render(<ReactFlowProvider><EdgeLabelLayer><svg>
      {model.links.map((link, i) => <Edge key={i} id={linkIdOf(model, i)} source={link.from} target={link.to}
        sourceX={0} sourceY={0} targetX={100} targetY={100} sourcePosition={Position.Bottom} targetPosition={Position.Top} data={{ link, i }} />)}
    </svg></EdgeLabelLayer></ReactFlowProvider>)
    const id = linkIdOf(model, 1)
    expect(container.querySelectorAll('[data-action-target]')).toHaveLength(1)
    expect(container.querySelector('[data-view="action.text"]')?.textContent).toBe(action.text)
    const press = screen.getByRole('button', { name: match.title })
    expect(press.getAttribute('data-action-target')).toBe(id)
    expect(press.tabIndex).toBe(0)
    press.focus()
    await userEvent.setup().keyboard('[Enter]')
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'link', id } })
    expect((useLaneInspector.getState().current as { opener?: unknown }).opener === press, 'the press is the opener').toBe(true)
  })
})
