/**
 * Typed fields 13a + 13b, the UI half (CONTRACT dl-takeover/typed-fields; Codex ROOT 02:53:03Z; UI lead's brief 19 Nov). The View is mocked
 * with the contract's shapes on core's own View (fixtures/core-38eebca9/proposal.view3.json, read as p_1):
 *  - `chat[].press` / `turn.press` / unanswered `floor[].press` = { kind, card, label }: the person's row draws core's label · the card's heading,
 *    never `said`; card null → the label alone; absent → today's row (their words).
 *  - Try again on a pressed turn sends `about` + `press` again; card null → neither.
 *  - `chat[].ask` 'challenge' | 'method' draws the "Asked with a method" chrome; 'message' draws their words; absent → the draft entry, as before.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { View } from '../client'
import { setPagePerson, setTeamFetch } from '../../olumiCore/team/api'
import { useViewStore } from '../store'
import { useMe } from '../../olumiCore/me'
import { TurnInFlight, ViewComposer, ViewConversation, askOnPress, restorePendingTurn, useViewChat } from '../ViewChat'
import { useCanvasStore } from '../../canvas/store'
import { askFieldOf, clientPressOf, pressFieldOf, pressKindFor, TEAM_DIFFERENCE_CHIP } from '../press'
import { floorOf } from '../early'
import { FramePage } from '../v12/frame/FramePage'

const fx: View = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/core-38eebca9/proposal.view3.json'), 'utf8'))
const SID = 's_00000000000c', UUID = '00000000-0000-4000-8000-00000000000c'
const CARD = fx.model!.cards.find((c) => c.id === 'per_specialist')!
const EXPLAIN = { kind: 'explain', card: CARD.id, label: 'Asked Olumi to explain' } as const
const PREFILL = 'Explain how Per specialist feeds the result.'
type ChatRow = View['chat'][number]
const row = (over: Record<string, unknown> = {}): ChatRow => ({ ...fx.chat[0]!, by_id: 'p_1', said: PREFILL, ...over } as unknown as ChatRow)
type Turn = NonNullable<View['turn']>
const turnOf = (over: Record<string, unknown> = {}): Turn => ({ job: 41, status: 'failed', said: PREFILL, ask: 'message', by: 'Paul', by_id: 'p_1', words: 'Olumi could not finish this turn.', started: '2026-11-19T03:00:00Z', at: '2026-11-19T03:00:00Z', ...over } as unknown as Turn)

let posts: { url: string; body: Record<string, unknown> }[] = []
beforeEach(() => {
  posts = []
  setPagePerson(null)
  useMe.setState({ me: { id: 'p_1', name: 'Paul' } } as never)
  setTeamFetch((async (url: string, init?: RequestInit) => {
    if (url === '/api/me') return new Response(JSON.stringify({ me: { id: 'p_1', name: 'Paul' } }), { status: 200 })
    if (init?.method === 'POST') { posts.push({ url, body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify({ scenario: SID, job: { id: 42, kind: 'turn', status: 'running', words: '' }, proposal: null, discussion: null }), { status: 202 }) }
    return new Response(JSON.stringify(useViewStore.getState().view), { status: 200 })
  }) as unknown as typeof fetch)
})
afterEach(() => {
  cleanup(); setTeamFetch(null); setPagePerson(null)
  useViewStore.setState({ uuid: null, sid: null, view: null, error: null, status: 'none', stale: false, at: null })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, pressBack: null } as never)
  useMe.setState({ me: null } as never)
  try { sessionStorage.clear() } catch { /* none */ }
})
const on = (view: View) => useViewStore.setState({ uuid: UUID, sid: SID, view: { ...view, id: SID } as View, status: 'ready', error: null, stale: false, at: null })
const conversation = (chat: ChatRow[], floor: unknown[] = [], draft: unknown = null) => render(<ViewConversation chat={chat} floor={floor as never} draft={draft as never} me="p_1" />).container

describe('13b: a pressed message is drawn as core\'s label and the card, never as typed words', () => {
  it('on a saved chat turn: label · heading, and not `said`; card null: the label alone; contrast: no press, their words', () => {
    on(fx)
    let c = conversation([row({ press: EXPLAIN, ask: 'message' })])
    const p = c.querySelector('[data-testid="view-chat-press"]')!
    expect(p.textContent).toBe(`${EXPLAIN.label} · ${CARD.heading}`)
    expect(p.getAttribute('data-press')).toBe('explain')
    expect(p.getAttribute('data-press-card')).toBe(CARD.id)
    expect(c.textContent).not.toContain(PREFILL)
    cleanup()
    c = conversation([row({ press: { ...EXPLAIN, card: null } })])
    expect(c.querySelector('[data-testid="view-chat-press"]')!.textContent).toBe(EXPLAIN.label)
    cleanup()
    c = conversation([row()])
    expect(c.querySelector('[data-testid="view-chat-press"]')).toBeNull()
    expect(c.textContent).toContain(PREFILL)
  })
  it('on the turn being answered (`turn.press`) and on an unanswered floor turn (`floor[].press`)', () => {
    on(fx)
    let c = render(<TurnInFlight turn={turnOf({ press: { kind: 'ask_about', card: CARD.id, label: 'Asked Olumi about' } })} me="p_1" />).container
    expect(c.querySelector('[data-testid="view-chat-press"]')!.textContent).toBe(`Asked Olumi about · ${CARD.heading}`)
    expect(c.textContent).not.toContain(PREFILL)
    cleanup()
    const floor = [{ job: 40, at: '2026-11-19T02:59:00Z', by: 'Paul', by_id: 'p_1', said: PREFILL, text: '', unanswered: { status: 'failed', words: 'Olumi could not answer this.' }, press: EXPLAIN }]
    c = conversation([], floor)
    expect(c.querySelector('[data-testid="view-chat-press"]')!.textContent).toBe(`${EXPLAIN.label} · ${CARD.heading}`)
    expect(c.querySelector('[data-testid="view-floor-said"]')).toBeNull()
    cleanup()
    // Contrast: the same unanswered floor turn from an older core (no press) draws their words.
    c = conversation([], [{ ...floor[0], press: undefined }])
    expect(c.querySelector('[data-testid="view-floor-said"]')!.textContent).toBe(PREFILL)
  })
  it('reads the field by type only: an unknown kind, an empty label or a non-string card is an older core (today\'s row)', () => {
    expect(pressFieldOf({ press: EXPLAIN })).toEqual(EXPLAIN)
    expect(pressFieldOf({ press: { ...EXPLAIN, kind: 'summarise' } })).toBeNull()
    expect(pressFieldOf({ press: { ...EXPLAIN, label: ' ' } })).toBeNull()
    expect(pressFieldOf({ press: { ...EXPLAIN, card: 7 } })).toBeNull()
    expect(pressFieldOf({})).toBeNull()
    expect(askFieldOf({ ask: 'consider' })).toBe('consider')
    expect(askFieldOf({ ask: 'other' })).toBeNull()
  })
})

// L47b (Core ae0d71157 shape, A2-A3 AGREE 81902): a build-press item is the host's line (by 'Olumi', by_id 'olumi', said = label); its press is
// the build-only variant { kind: 'build', card: null, label, by, by_id } naming the presser. Client presses never carry by/by_id.
describe('13b: Core\'s served build press is one action line attributed to the presser, never a said bubble', () => {
  const BUILD = { kind: 'build', card: null, label: 'Build a model from this', by: 'Paul', by_id: 'p_1' } as const
  const HOST = { by: 'Olumi', by_id: 'olumi', said: BUILD.label }
  it('reads the build variant by type: card null and a named presser required; client presses ignore by/by_id; unknown kinds stay an older core', () => {
    expect(pressFieldOf({ press: BUILD })).toEqual(BUILD)
    expect(pressFieldOf({ press: { kind: 'build', card: null, label: BUILD.label } })).toBeNull()
    expect(pressFieldOf({ press: { ...BUILD, by: ' ' } })).toBeNull()
    expect(pressFieldOf({ press: { ...BUILD, card: CARD.id } })).toBeNull()
    expect(pressFieldOf({ press: { ...EXPLAIN, by: 'Paul', by_id: 'p_1' } })).toEqual(EXPLAIN)
    expect(pressFieldOf({ press: { ...BUILD, kind: 'summarise' } })).toBeNull()
  })
  it('a saved chat item with a build press draws one action line "<presser> · <label>", with no said bubble and no item author', () => {
    on(fx)
    const c = conversation([row({ ...HOST, press: BUILD, ask: 'message' })])
    const p = c.querySelector('[data-testid="view-chat-press"]')!
    expect(p).not.toBeNull()
    expect(p.getAttribute('data-press')).toBe('build')
    expect(p.textContent).toBe(`${BUILD.by} · ${BUILD.label}`)
    expect(p.querySelector('[data-view$=".press.by"]')?.textContent).toBe(BUILD.by)
    expect(c.querySelector('[data-testid="view-chat-said-bubble"]')).toBeNull()
    expect(c.querySelector('[data-testid="view-said-by"]')).toBeNull()
    expect(c.textContent).not.toContain('Olumi' + BUILD.label)
  })
  it('an unanswered floor item with a build press draws the same action line, with no said bubble and no author', () => {
    on(fx)
    const floor = [{ job: 77, at: '2026-12-01T21:30:00Z', ...HOST, text: '', unanswered: { status: 'running', words: null }, press: BUILD }]
    const c = conversation([], floor)
    const p = c.querySelector('[data-testid="view-chat-press"]')
    expect(p?.textContent).toBe(`${BUILD.by} · ${BUILD.label}`)
    expect(c.querySelector('[data-testid="view-floor-said-bubble"]')).toBeNull()
    expect(c.querySelector('[data-testid="view-said-by"]')).toBeNull()
  })
  it('an ANSWERED floor build item keeps its press through the floor parse (floorOf), as an unanswered one does', () => {
    const rows = floorOf({ floor: [{ job: 9, at: '2026-12-01T21:31:00Z', ...HOST, text: 'Olumi drafted the model.', press: BUILD }] })
    expect(rows).toHaveLength(1)
    expect(rows[0]!.press).toEqual(BUILD)
  })
  it('the Frame\'s "Your brief" fold reads the View\'s brief, never a build item first in chat', () => {
    const BRIEF = 'Our launch slips a month; six developers spend a quarter of their time on legacy fixes.'
    on(fx)
    const v = { ...fx, id: SID, brief: BRIEF, chat: [row({ ...HOST, press: BUILD, ask: 'message' })] } as View
    const c = render(<FramePage view={v} onClose={() => {}} />).container
    expect(c.textContent).toContain(BRIEF)
    expect(c.querySelector('[data-view="chat.0.said"]')).toBeNull()
  })
  it('GUARD (green at base): a build item in flight is the host\'s line and offers no Try again; clientPressOf never returns a build press', () => {
    const built = turnOf({ ...HOST, press: BUILD })
    on({ ...fx, turn: built } as View)
    const c = render(<TurnInFlight turn={built} me="p_1" />).container
    expect(c.querySelector('[data-testid="view-chat-turn-again"]')).toBeNull()
    expect(clientPressOf(BUILD)).toBeNull()
    expect(clientPressOf(EXPLAIN)).toEqual(EXPLAIN)
  })
})

describe('13b: Try again asks again as the same press about the same card', () => {
  it('sends about + press from `turn.press`; card null sends neither (a plain message)', async () => {
    const pressed = turnOf({ press: EXPLAIN })
    on({ ...fx, turn: pressed } as View)
    let c = render(<TurnInFlight turn={pressed} me="p_1" />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-chat-turn-again"]')!) })
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ url: `/api/scenarios/${SID}/messages`, body: { text: PREFILL, about: CARD.id, press: 'explain', op: expect.any(String) } })
    cleanup(); useViewChat.setState({ ops: new Map(), busy: false })
    const gone = turnOf({ job: 43, press: { ...EXPLAIN, card: null } })
    on({ ...fx, turn: gone } as View)
    c = render(<TurnInFlight turn={gone} me="p_1" />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-chat-turn-again"]')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.body).toEqual({ text: PREFILL, op: expect.any(String) })
  })
})

describe('13b: a press whose acceptance was lost comes back after a reload as that press (Codex HOLD 03:05:28Z)', () => {
  const OP = 'press-op-0000001'
  const keep = () => sessionStorage.setItem('olumi-pending-turn:p_1', JSON.stringify({ sid: SID, text: PREFILL, op: OP, about: CARD.id, press: 'explain' }))
  const send = async (c: HTMLElement) => { await act(async () => { fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) }) }
  it('an unchanged Send resends {text, about, press} under the ORIGINAL op; an edited Send is a plain message under a new op', async () => {
    on(fx); keep()
    expect(restorePendingTurn()).toBe(true)
    let c = render(<ViewComposer />).container
    expect(useViewChat.getState().text).toBe(PREFILL)
    await send(c)
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ url: `/api/scenarios/${SID}/messages`, body: { text: PREFILL, about: CARD.id, press: 'explain', op: OP } })
    cleanup(); useViewChat.setState({ text: '', busy: false } as never)
    on(fx); keep()
    expect(restorePendingTurn()).toBe(true)
    c = render(<ViewComposer />).container
    act(() => { useViewChat.setState({ text: 'Explain it in plain words, please' }) })
    await send(c)
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.body).toEqual({ text: 'Explain it in plain words, please', op: expect.any(String) })
    expect(posts[1]!.body['op']).not.toBe(OP)
  })
})

describe('13b: a press is declared, never inferred, and a failed one keeps its identity (Codex ROOT 03:07:18Z, report 037cbe59)', () => {
  it('only a listed template chip gets a press (Explain, Team\'s difference ask); an unlisted chip, no chip (a person\'s own answer) or no single card gets none', () => {
    expect(pressKindFor('ask:explain', CARD.id)).toBe('explain')
    expect(pressKindFor(TEAM_DIFFERENCE_CHIP, CARD.id)).toBe('ask_about')
    expect(pressKindFor('ask:why', CARD.id)).toBeNull()
    expect(pressKindFor('', CARD.id)).toBeNull()
    expect(pressKindFor('ask:explain', null)).toBeNull()
  })
  it('a press that did not go through, sent again unchanged from the message box, keeps its card, kind and op; edited, it is the person\'s own message', async () => {
    on(fx)
    let n = 0
    setTeamFetch((async (url: string, init?: RequestInit) => {
      if (url === '/api/me') return new Response(JSON.stringify({ me: { id: 'p_1', name: 'Paul' } }), { status: 200 })
      if (init?.method === 'POST') { posts.push({ url, body: JSON.parse(String(init.body)) }); n++; if (n === 1) throw new TypeError('network'); return new Response(JSON.stringify({ scenario: SID, job: { id: 44, kind: 'turn', status: 'running', words: '' }, proposal: null, discussion: null }), { status: 202 }) }
      return new Response(JSON.stringify(useViewStore.getState().view), { status: 200 })
    }) as unknown as typeof fetch)
    useCanvasStore.setState({ selection: { nodeIds: new Set([CARD.id]), edgeIds: new Set(), anchorPosition: null } })
    const c = render(<ViewComposer />).container
    let sent: boolean | null = null
    await act(async () => { sent = await askOnPress({ id: 'ask:explain', message: PREFILL }) })
    expect(sent).toBe(false)
    expect(useViewChat.getState().text).toBe(PREFILL)
    useCanvasStore.setState({ selection: { nodeIds: new Set(), edgeIds: new Set(), anchorPosition: null } })
    await act(async () => { fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[0]!.body).toEqual({ text: PREFILL, about: CARD.id, press: 'explain', op: expect.any(String) })
    expect(posts[1]!.body).toEqual(posts[0]!.body)
  })
})

describe('13b: a press put back belongs to its own scenario and person (Codex 6afc8c1a)', () => {
  const SID_B = 's_00000000000d', UUID_B = '00000000-0000-4000-8000-00000000000d'
  const toB = () => useViewStore.setState({ uuid: UUID_B, sid: SID_B, view: { ...fx, id: SID_B } as View, status: 'ready', error: null, stale: false, at: null })
  const failing = () => {
    const release: Array<() => void> = []
    setTeamFetch((async (url: string, init?: RequestInit) => {
      if (url === '/api/me') return new Response(JSON.stringify({ me: { id: 'p_1', name: 'Paul' } }), { status: 200 })
      if (init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) })
        if (posts.length === 1) return new Promise<Response>((_, reject) => release.push(() => reject(new TypeError('network'))))
        return new Response(JSON.stringify({ scenario: SID_B, job: { id: 45, kind: 'turn', status: 'running', words: '' }, proposal: null, discussion: null }), { status: 202 })
      }
      return new Response(JSON.stringify(useViewStore.getState().view), { status: 200 })
    }) as unknown as typeof fetch)
    return release
  }
  it('A\'s press fails after the page moved to B: nothing is put back; the same words sent on B are a plain message on B', async () => {
    on(fx)
    const release = failing()
    useCanvasStore.setState({ selection: { nodeIds: new Set([CARD.id]), edgeIds: new Set(), anchorPosition: null } })
    let pending!: Promise<boolean>
    act(() => { pending = askOnPress({ id: 'ask:explain', message: PREFILL }) })
    await waitFor(() => expect(posts).toHaveLength(1))
    toB()
    await act(async () => { release[0]!(); await pending })
    expect(useViewChat.getState().pressBack ?? null).toBeNull()
    useCanvasStore.setState({ selection: { nodeIds: new Set(), edgeIds: new Set(), anchorPosition: null } })
    const c = render(<ViewComposer />).container
    act(() => { useViewChat.setState({ text: PREFILL }) })
    await act(async () => { fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]).toEqual({ url: `/api/scenarios/${SID_B}/messages`, body: { text: PREFILL, op: expect.any(String) } })
  })
  it('A\'s press fails on A: its descriptor is A\'s; on B the same words are a plain message and A\'s descriptor stays A\'s', async () => {
    on(fx)
    const release = failing()
    useCanvasStore.setState({ selection: { nodeIds: new Set([CARD.id]), edgeIds: new Set(), anchorPosition: null } })
    let pending!: Promise<boolean>
    act(() => { pending = askOnPress({ id: 'ask:explain', message: PREFILL }) })
    await waitFor(() => expect(posts).toHaveLength(1))
    await act(async () => { release[0]!(); await pending })
    expect(useViewChat.getState().pressBack).toMatchObject({ text: PREFILL, about: CARD.id, press: 'explain', uuid: UUID, person: 'p_1' })
    toB()
    useCanvasStore.setState({ selection: { nodeIds: new Set(), edgeIds: new Set(), anchorPosition: null } })
    const c = render(<ViewComposer />).container
    act(() => { useViewChat.setState({ text: PREFILL }) })
    await act(async () => { fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]).toEqual({ url: `/api/scenarios/${SID_B}/messages`, body: { text: PREFILL, op: expect.any(String) } })
  })
})

describe('13a: "Asked with a method" reads core\'s chat[].ask', () => {
  it('ask challenge or method draws the chrome; ask message draws their words even where the draft entry says method; absent: the draft entry, as before', () => {
    on(fx)
    let c = conversation([row({ ask: 'method' })])
    expect(c.querySelector('[data-testid="view-chat-pressed"]')!.getAttribute('data-pressed')).toBe('method')
    cleanup()
    // The draft's own conversation entry for this turn says method (the page reads it from the View it is shown).
    const draft = { conversation: [{ seq: 1, kind: 'turn', by_id: 'p_1', proposal: fx.chat[0]!.id, ask: 'method' }] }
    on({ ...fx, draft } as unknown as View)
    c = conversation([row({ ask: 'message' })], [], draft)
    expect(c.querySelector('[data-testid="view-chat-pressed"]')).toBeNull()
    expect(c.textContent).toContain(PREFILL)
    cleanup()
    c = conversation([row()], [], draft)
    expect(c.querySelector('[data-testid="view-chat-pressed"]')!.getAttribute('data-pressed')).toBe('method')
  })
})
