/**
 * What the Olumi tab did besides its own composer, kept on the core lane (review 00054): it answers the canvas's asks (the guidance
 * store's send, prefill, dispatch and busy, which the node coaching icons need), routes a challenge press on one card to core's own
 * challenge route, treats a create whose answer could not be read as maybe saved, and never reuses one scenario's op id for another.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { setTeamFetch, UNCERTAIN_WRITE } from '../../olumiCore/team/api'
import { startFreshScenario } from '../../olumiCore/accounts/MyScenariosPage'
import { useMe } from '../../olumiCore/me'
import { coreScenarioIdOf } from '../../olumiCore/team/sid'
import { useGuidanceStore } from '../../canvas/stores/guidanceStore'
import { canReceiveAsk } from '../../canvas/ui/inspector-v2/askSemantic'
import { bindAskTarget, clearAskTargetBinding } from '../../canvas/ui/inspector-v2/askTargetBinding'
import { useCanvasStore } from '../../canvas/store'
import type { View } from '../client'
import { useViewStore } from '../store'
import { pendingBrief, STILL_ANSWERING, ViewChat, ViewComposer, useAnswersAsks, useViewChat } from '../ViewChat'
import { followAddress } from '../routeBinding'

const view: View = JSON.parse(readFileSync(path.resolve('src/olumiView/golden/pricing.view.json'), 'utf8'))
const card = view.model!.cards.find((c) => c.family === 'quantity')!
const UUID = '00000000-0000-4000-8000-000000000001', SID = 's_000000000001'
let posts: { url: string; body: Record<string, unknown> }[] = []
const answer = (respond: (url: string) => Response | Promise<Response>) => setTeamFetch((async (url: string, init?: RequestInit) => {
  if (init?.method === 'POST') { posts.push({ url, body: JSON.parse(String(init.body)) }); return respond(url) }
  return new Response(JSON.stringify(view), { status: 200 })
}) as unknown as typeof fetch)
const saved = () => answer(() => new Response(JSON.stringify({ proposal: null }), { status: 201 }))
const said = (c: HTMLElement) => c.querySelector('[data-testid="view-chat-said"]')?.textContent

beforeEach(() => {
  posts = []
  useViewChat.setState(useViewChat.getInitialState(), true)
  sessionStorage.clear()
  try { localStorage.clear() } catch { /* none */ }
  useViewStore.setState({ uuid: UUID, sid: SID, view, error: null, status: 'ready', stale: false })
  useCanvasStore.setState({ selection: { nodeIds: new Set(), edgeIds: new Set(), anchorPosition: null } })
})
afterEach(() => {
  window.location.hash = ''
  useMe.setState(useMe.getInitialState(), true)
  setTeamFetch(null)
  useViewStore.setState({ uuid: null, sid: null, view: null, error: null, status: 'none' })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null })
})

describe('the canvas\'s asks reach core through the Olumi tab (00054 #3)', () => {
  it('mounting the tab answers send, prefill, dispatch and busy, so the coaching icons can ask; leaving it lets them go', () => {
    const { unmount } = render(<ViewChat />)
    const g = useGuidanceStore.getState()
    expect([g._sendMessage, g._prefillChat, g._dispatchAction, g._isConversationBusy].every((f) => typeof f === 'function')).toBe(true)
    expect(canReceiveAsk(g)).toBe(true)
    unmount()
    expect(canReceiveAsk(useGuidanceStore.getState())).toBe(false)
  })

  it('the asks stay answered while any holder (the dock, the tab) is on the page, and go with the last (lane audit 24)', () => {
    function Holder() { useAnswersAsks(); return null }
    const dock = render(<Holder />), tab = render(<ViewChat />)
    tab.unmount()
    expect(canReceiveAsk(useGuidanceStore.getState())).toBe(true)
    dock.unmount()
    expect(canReceiveAsk(useGuidanceStore.getState())).toBe(false)
  })

  it('a prefill puts the words in the composer', () => {
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    act(() => { useGuidanceStore.getState()._prefillChat!('What drives the price?') })
    expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('What drives the price?')
  })

  it('a send is a message to core, with an op id', async () => {
    saved(); render(<ViewChat />)
    await act(async () => { useGuidanceStore.getState()._sendMessage!('What drives the price?') })
    await waitFor(() => expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'What drives the price?', op: expect.any(String) } }]))
  })

  it('a challenge pressed on one card of the model goes to core\'s challenge route for that card', async () => {
    saved(); render(<ViewChat />)
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge this', source: 'chip' }) })
    await waitFor(() => expect(posts).toEqual([{ url: `/api/scenarios/${SID}/challenge`, body: { kind: 'assumption', record: card.id, op: expect.any(String) } }]))
  })

  it('a press is about ITS OWN card, not the card the canvas has selected (typed-fields 13b, UI read 19 Nov)', async () => {
    saved(); render(<ViewChat />)
    const other = view.model!.cards.find((c) => c.id !== card.id)!
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    bindAskTarget('Explain this', [other.id], [], true)
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:explain', label: 'Explain', message: 'Explain this', source: 'chip' }) })
    // Typed fields 13b: with its own card it says what kind of press it was (Explain), never without that card.
    await waitFor(() => expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'Explain this', about: other.id, press: 'explain', op: expect.any(String) } }]))
  })
  it('typed fields 13b: a chip not on the press list is a plain message about its card; a press on no single card, and words from the message box, send no press', async () => {
    saved(); const { container } = render(<><ViewChat /><ViewComposer /></>)
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:why', label: 'Why', message: 'Why does this matter?', source: 'chip' }) })
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({ text: 'Why does this matter?', about: card.id, op: expect.any(String) })
    // No single card: neither about nor press.
    useCanvasStore.setState({ selection: { nodeIds: new Set(), edgeIds: new Set(), anchorPosition: null } })
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:explain', label: 'Explain', message: 'Explain the model', source: 'chip' }) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.body).toEqual({ text: 'Explain the model', op: expect.any(String) })
    // The person's own words about the selected card: about, never a press (an edited prefill is their message).
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    act(() => { useViewChat.setState({ text: 'Explain this, but in plain words' }) })
    await act(async () => { fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(3))
    expect(posts[2]!.body).toEqual({ text: 'Explain this, but in plain words', about: card.id, op: expect.any(String) })
  })

  it('a press on several cards is about no one card, whatever is selected', async () => {
    saved(); render(<ViewChat />)
    const other = view.model!.cards.find((c) => c.id !== card.id)!
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    bindAskTarget('Explain these', [card.id, other.id], [], true)
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:explain', label: 'Explain', message: 'Explain these', source: 'chip' }) })
    await waitFor(() => expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'Explain these', op: expect.any(String) } }]))
    clearAskTargetBinding()
  })

  it('a challenge whose answer was lost is sent again AS THAT CHALLENGE, with its op, when its words are sent from the composer (review 00002 #3)', async () => {
    let n = 0
    answer(() => { n++; if (n === 1) throw new TypeError('network'); return new Response(JSON.stringify({ proposal: null }), { status: 201 }) })
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge this', source: 'chip' }) })
    await waitFor(() => expect(useViewChat.getState().text).toBe('Challenge this'))
    await act(async () => { fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts.map((p) => p.url)).toEqual([`/api/scenarios/${SID}/challenge`, `/api/scenarios/${SID}/challenge`])
    expect(posts[1]!.body).toEqual(posts[0]!.body)
    expect(useViewChat.getState().held).toBeNull()
  })

  it('a lost challenge waits for ITS scenario: on another it is neither resent nor dropped; back on its own, Send resends it with its op (review 00003 #2, as Codex 006 #1 bounds it)', async () => {
    // Codex 006 #1 refuses any write for a scenario other than the one the address names (team/api.ts writeTargetsAddress), so the resend
    // that review 00003 #2 sent from another scenario is now made from its own: the same write, the same op, to the same scenario.
    const B = '00000000-0000-4000-8000-000000000002'
    let n = 0
    answer(() => { n++; if (n === 1) throw new TypeError('network'); return new Response(JSON.stringify({ proposal: null }), { status: 201 }) })
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    window.location.hash = `#/scenario/${UUID}`
    useCanvasStore.setState({ currentScenarioId: UUID, selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } } as never)
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge this', source: 'chip' }) })
    await waitFor(() => expect(useViewChat.getState().text).toBe('Challenge this'))
    const held = useViewChat.getState().held
    expect(held).toMatchObject({ sid: SID, uuid: UUID, text: 'Challenge this' })
    // To B by its address: the box is emptied, the challenge kept for A.
    window.location.hash = `#/scenario/${B}`
    await act(async () => { followAddress(B) })
    expect(useViewChat.getState().text).toBe('')
    expect(useViewChat.getState().held).toEqual(held)
    // The same words typed on B are B's own message, never A's challenge.
    act(() => { useViewChat.setState({ text: 'Challenge this' }) })
    await act(async () => { fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.url).toBe('/api/scenarios/s_000000000002/messages')
    expect(useViewChat.getState().held, 'A\'s challenge still waits').toEqual(held)
    // Back on A: its words are in the box, and Send resends that challenge with its op.
    window.location.hash = `#/scenario/${UUID}`
    await act(async () => { followAddress(UUID) })
    expect(useViewChat.getState().text).toBe('Challenge this')
    await act(async () => { fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(3))
    expect(posts[2]).toEqual(posts[0])
    expect(posts[2]!.url).toBe(`/api/scenarios/${SID}/challenge`)
    window.location.hash = ''
  })

  it('changed words after a lost challenge are a new message, not the challenge', async () => {
    let n = 0
    answer(() => { n++; if (n === 1) throw new TypeError('network'); return new Response(JSON.stringify({ proposal: null }), { status: 201 }) })
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    useCanvasStore.setState({ selection: { nodeIds: new Set([card.id]), edgeIds: new Set(), anchorPosition: null } })
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge this', source: 'chip' }) })
    await waitFor(() => expect(useViewChat.getState().text).toBe('Challenge this'))
    act(() => { useViewChat.setState({ text: 'What drives the price instead?' }) })
    await act(async () => { fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!) })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.url).toBe(`/api/scenarios/${SID}/messages`)
  })

  it('any other press says its words to core as a message', async () => {
    saved(); render(<ViewChat />)
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge the brief', source: 'chip' }) })
    await waitFor(() => expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'Challenge the brief', op: expect.any(String) } }]))
  })

  it('busy is true while a write is in flight', async () => {
    let done!: (r: Response) => void
    answer(() => new Promise<Response>((r) => { done = r })); render(<ViewChat />)
    act(() => { useGuidanceStore.getState()._sendMessage!('Hello') })
    await waitFor(() => expect(useGuidanceStore.getState()._isConversationBusy!()).toBe(true))
    await act(async () => { done(new Response('{}', { status: 201 })) })
    await waitFor(() => expect(useGuidanceStore.getState()._isConversationBusy!()).toBe(false))
  })
})

describe('an ask made while Olumi is still answering is kept, never lost (00055)', () => {
  it('the words wait in the composer, each kept after the last (00056 #1), which says so, and nothing is sent twice', async () => {
    let done!: (r: Response) => void
    answer(() => new Promise<Response>((r) => { done = r }))
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    act(() => { useGuidanceStore.getState()._sendMessage!('Hello') })
    await waitFor(() => expect(useGuidanceStore.getState()._isConversationBusy!()).toBe(true))
    act(() => { useGuidanceStore.getState()._sendMessage!('Set rent to £7,500') })
    act(() => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge this', source: 'chip' }) })
    expect(posts).toHaveLength(1)
    expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('Set rent to £7,500\nChallenge this')
    expect(said(container)).toBe(STILL_ANSWERING)
    await act(async () => { done(new Response('{}', { status: 201 })) })
    expect(posts).toHaveLength(1)
  })
})

describe('core\'s own sentence for a failed send reaches the person, and the words stay to send again (coreFailureWords.spec, on the View lane)', () => {
  const said401 = 'Open your private link again to keep working.'
  for (const [status, words] of [
    [401, said401],
    [409, 'The model moved while you were typing. Nothing was saved.'],
    [429, 'Too many requests. Try again in 30 seconds.'],
    [502, 'Olumi could not finish that. Nothing was saved.'],
  ] as const) {
    it(`${status}: core's words, verbatim, and the message kept in the composer`, async () => {
      answer(() => new Response(JSON.stringify({ error: words }), { status }))
      const { container } = render(<><ViewChat /><ViewComposer /></>)
      act(() => { useViewChat.setState({ text: 'What matters most here?' }) })
      await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click() })
      await waitFor(() => expect(said(container)).toBe(words))
      expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('What matters most here?')
    })
  }
})

describe('a send from the canvas that core refuses keeps its words (00056 #2)', () => {
  it('the words go to the composer with core\'s own sentence, so the person can send them again', async () => {
    answer(() => new Response(JSON.stringify({ error: 'text is too long (at most 4,000 characters)' }), { status: 413 }))
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    act(() => { useViewChat.setState({ text: 'My draft' }) })
    await act(async () => { useGuidanceStore.getState()._sendMessage!('Set rent to £7,500') })
    await waitFor(() => expect(said(container)).toBe('text is too long (at most 4,000 characters)'))
    expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('My draft\nSet rent to £7,500')
  })

  it('a press whose answer never came keeps its words too', async () => {
    answer(() => { throw new TypeError('network') })
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    await act(async () => { useGuidanceStore.getState()._dispatchAction!({ id: 'ask:challenge', label: 'Challenge', message: 'Challenge the brief', source: 'chip' }) })
    await waitFor(() => expect(said(container)).toBe(UNCERTAIN_WRITE))
    expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('Challenge the brief')
  })
})

describe('a brief whose answer could not be read may have been saved (00054 #4)', () => {
  it('it says so, keeps the brief and its op id, and pairs nothing', async () => {
    const fresh = '1b4e28ba-2fa1-41d2-883f-0016d3cca427'
    useViewStore.setState({ uuid: fresh, sid: null, view: null, error: null, status: 'none' })
    answer(() => new Response('{"scen', { status: 201 }))
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    act(() => { useViewChat.setState({ text: 'Should we raise the price?' }) })
    await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click() })
    await waitFor(() => expect(said(container)).toBe(UNCERTAIN_WRITE))
    expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('Should we raise the price?')
    expect(coreScenarioIdOf(fresh)).toBeNull()
    await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click() })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.body['op']).toBe(posts[0]!.body['op'])
  })
})

describe('a brief answered with JSON null may have been saved (00055/00056 ledger)', () => {
  it('it says so and keeps the brief, never "Nothing was saved"', async () => {
    const fresh = '1b4e28ba-2fa1-41d2-883f-0016d3cca427'
    useViewStore.setState({ uuid: fresh, sid: null, view: null, error: null, status: 'none' })
    answer(() => new Response('null', { status: 201 }))
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    act(() => { useViewChat.setState({ text: 'Should we raise the price?' }) })
    await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click() })
    await waitFor(() => expect(said(container)).toBe(UNCERTAIN_WRITE))
    expect((container.querySelector('#view-chat-text') as HTMLTextAreaElement).value).toBe('Should we raise the price?')
    expect(coreScenarioIdOf(fresh)).toBeNull()
  })
})

describe('an op id belongs to one scenario and one kind of write (00054 #5)', () => {
  it('the same brief sent from another new scenario after a lost answer is a new write', async () => {
    const A = '1b4e28ba-2fa1-41d2-883f-0016d3cca427', B = '2c5f39cb-3ab2-42e3-994f-1127e4ddb538'
    useMe.setState({ me: { id: '7', name: 'Paul' } })
    useViewStore.setState({ uuid: A, sid: null, view: null, error: null, status: 'none' })
    answer(() => { throw new TypeError('network') })
    const { container } = render(<><ViewChat /><ViewComposer /></>)
    act(() => { useViewChat.setState({ text: 'Should we raise the price?' }) })
    await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click() })
    await waitFor(() => expect(said(container)).toBe(UNCERTAIN_WRITE))
    act(() => {
      startFreshScenario()
      useViewStore.setState({ uuid: B, sid: null })
    })
    const box = container.querySelector<HTMLTextAreaElement>('#view-chat-text')!
    expect(box.value).toBe('')
    fireEvent.change(box, { target: { value: 'Should we raise the price?' } })
    await act(async () => { [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click() })
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.body['op']).not.toBe(posts[0]!.body['op'])
    expect(pendingBrief('7', A)?.op).toBe(posts[0]!.body['op'])
    expect(pendingBrief('7', B)?.op).toBe(posts[1]!.body['op'])
  })
})
