/**
 * The newest reply’s move is a quiet action using Core’s label.
 * A tap sends a structured choice `{ move, at }` through the chat's own write, never words: Olumi's `next.text` is never sent as the
 * person's. A move core refuses as stale (409) re-reads the View and drops the tap, with no retry. The route is a stand-in for core's R2c.
 * Fixture: core's whatif golden, its newest reply carrying a `move` as core's View does from 228d66d.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import golden from '../golden/whatif.view.json'
import hiring from '../fixtures/real/hiring-unchecked-first.view3.json'
import type { View } from '../client'
import { ViewChat, ViewComposer, useViewChat } from '../ViewChat'
import { useViewStore } from '../store'
import { useViewLens } from '../lens'
import { useFrameStage } from '../v12/frame/useFrameStage'
import { FramingPass } from '../v12/frame/FramingPass'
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
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-441113f79584', sid: SID, view: served, status: 'ready', error: null, stale: false })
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
