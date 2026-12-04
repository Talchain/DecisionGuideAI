/**
 * AI jobs, slice 2 (core API v1.28, 8 Nov 2026): a message is accepted at once and answered in core; the View's `turn` carries where it
 * stands, in core's words. One row per UI case: the chat draws their words and core's line verbatim, with the seconds since core accepted
 * it; Send waits while it is answered; the one poller reads about every 1.5 s while it is answered, then the normal pace; a failed turn
 * shows core's reason and Try again (the same words, a new op); core's one-at-a-time refusal is shown in core's words; an acceptance lost on
 * the way is asked again after a reload by the SAME op, and only on Send. Real stores and poller, a scripted fetch, fake timers.
 */
import { useCanvasStore } from '../../canvas/store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import { setPagePerson, setTeamFetch, UNCERTAIN_WRITE } from '../../olumiCore/team/api'
import { useMe } from '../../olumiCore/me'
import type { View } from '../client'
import { useViewStore } from '../store'
import { followAddress } from '../routeBinding'
import { DRAFT_POLL_MS, POLL_MS, useViewPoll } from '../poll'
import { askAbout, TurnInFlight, ViewConversation, retriedAt, turnAlreadyShown, ViewComposer, isAnswering, pendingTurn, useViewChat, ABOUT_GONE, ASK_UNRESOLVED, PAST_HELD } from '../ViewChat'
import { ViewModelTab } from '../ViewModelTab'
import { CHECK_WORDS } from '../check/words'

const DIR = path.resolve('src/olumiView')
const golden = (n: string): View => JSON.parse(readFileSync(path.join(DIR, 'golden', `${n}.view.json`), 'utf8'))
const SID = 's_00000000000a', UUID = '00000000-0000-4000-8000-00000000000a'
const STARTED = '2026-11-08T15:00:00.000Z'
const BUSY = 'Olumi is still answering the last message here. Send yours once it has answered.'
type Turn = NonNullable<View['turn']>
const turnOf = (over: Partial<Turn> = {}): Turn => ({ job: 31, status: 'answering', said: 'What if demand falls?', ask: 'message', by: 'Paul', by_id: '7', words: 'Olumi is answering.', started: STARTED, at: STARTED, ...over })
/** A scenario with its saved model (core's pricing golden, read as Paul, id 7) and `turn` as given. */
const viewWith = (turn: Turn | null): View => ({ ...golden('pricing'), id: SID, you_id: '7', turn } as unknown as View)

let served: View | 'fail' = viewWith(null), reads: string[] = [], posts: { url: string; body: Record<string, unknown> }[] = [], post: (url: string, body: unknown) => Response
const paul = { id: '7', name: 'Paul' }, sam = { id: '9', name: 'Sam' }
let member = paul
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(Date.parse('2026-11-08T15:00:06.000Z'))
  served = viewWith(null); reads = []; posts = []; member = paul
  post = () => new Response(JSON.stringify({ scenario: SID, job: { id: 31, kind: 'turn', status: 'running', words: 'Olumi is answering.' }, proposal: null, discussion: null, status_url: `/api/scenarios/${SID}/jobs/31` }), { status: 202 })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  try { sessionStorage.clear() } catch { /* none */ }
  setPagePerson(null)
  useMe.setState({ me: paul })
  setTeamFetch((async (url: string, init?: RequestInit) => {
    if (url === '/api/me') return new Response(JSON.stringify({ me: member }), { status: 200 })
    if (init?.method === 'POST') { const body = JSON.parse(String(init.body)); posts.push({ url, body }); return post(url, body) }
    reads.push(url)
    return served === 'fail' ? new Response(JSON.stringify({ error: 'Olumi could not do that this time.' }), { status: 500 }) : new Response(JSON.stringify(served), { status: 200 })
  }) as unknown as typeof fetch)
})
afterEach(() => {
  cleanup(); vi.useRealTimers(); setTeamFetch(null); setPagePerson(null)
  window.history.replaceState(null, '', '/')
  useCanvasStore.getState().clearSelection()
  useViewStore.setState({ uuid: null, sid: null, view: null, error: null, status: 'none', stale: false, at: null })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, asked: undefined })
  useMe.setState({ me: null } as never)
})
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const on = (view: View) => useViewStore.setState({ uuid: UUID, sid: SID, view, status: 'ready', error: null, stale: false, at: null })

describe('tool asks in the composer', () => {
  const [bound, live] = viewWith(null).model!.cards
  const select = (id: string) => act(() => useCanvasStore.setState({ selection: { nodeIds: new Set([id]), edgeIds: new Set(), anchorPosition: null } }))
  const type = (value = 'What does this depend on?') => fireEvent.change(screen.getByRole('textbox'), { target: { value } })
  const send = async () => { await act(async () => { fireEvent.click(screen.getByTestId('view-composer-send')) }); await tick(0) }

  beforeEach(() => { on(viewWith(null)); select(live!.id) })

  it('shows and sends the bound heading and card after the canvas selection moves', async () => {
    select(bound!.id)
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('')
    select(live!.id)
    expect(screen.getByTestId('selection-chip-label').textContent).toBe(`About: ${bound!.heading}`)
    type()
    await send()
    expect(posts.map(({ body }) => body.about)).toEqual([bound!.id])
    expect(useViewChat.getState().asked).toBeUndefined()
  })

  it('keeps explicit none even with a card selected and uses selection for the next ordinary draft', async () => {
    render(<ViewComposer />)
    type()
    act(() => askAbout(null))
    expect(screen.queryByTestId('selection-chip-label')).toBeNull()
    await send()
    type('An ordinary question')
    await send()
    expect(posts.map(({ body }) => body.about)).toEqual([undefined, live!.id])
  })

  it.each(['scenario id', 'page id'] as const)('holds the draft after a change of %s', async (change) => {
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    const draft = useViewChat.getState().asked
    act(() => {
      if (change === 'scenario id') useViewStore.setState({ sid: 's_00000000000b' })
      if (change === 'page id') useViewStore.setState({ uuid: '00000000-0000-4000-8000-00000000000b' })
    })
    await send()
    expect(posts).toHaveLength(0)
    expect(screen.getByRole('alert').textContent).toBe(ASK_UNRESOLVED)
    expect(useViewChat.getState()).toMatchObject({ asked: draft, text: 'What does this depend on?' })
  })

  it('sends without a subject when the bound card was removed', async () => {
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    const v = viewWith(null)
    act(() => on({ ...v, model: { ...v.model!, cards: v.model!.cards.filter((c) => c.id !== bound!.id) } }))
    expect(screen.queryByTestId('selection-chip-label')).toBeNull()
    type()
    await send()
    expect(posts.map(({ body }) => body.about)).toEqual([undefined])
  })

  it.each(['solo', 'team'] as const)('replays the same payload and op after a lost acceptance, a View refresh and a selection move (%s)', async (mode) => {
    const view = mode === 'team' ? { ...viewWith(null), members: [paul, sam] } : viewWith(null)
    if (mode === 'team') {
      setPagePerson(paul.id)
      window.history.replaceState(null, '', `/#/scenario/${UUID}`)
    }
    on(view)
    select(bound!.id)
    const accept = post
    post = () => { throw new TypeError('network down') }
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    await send()
    expect(screen.getByRole('alert').textContent).toBe(UNCERTAIN_WRITE)
    expect(posts[0]).toEqual({ url: `/api/scenarios/${SID}/messages`, body: { about: bound!.id, text: 'What does this depend on?', op: expect.any(String) } })
    served = { ...view, version: { ...view.version!, id: 999 } }
    await act(async () => { await useViewStore.getState().refresh() })
    expect(useViewStore.getState().view?.version?.id).toBe(999)
    select(live!.id)
    expect(screen.getByTestId('selection-chip-label').textContent).toBe(`About: ${bound!.heading}`)
    expect(screen.queryByRole('button', { name: 'Clear the subject' })).toBeNull()
    post = accept
    await send()
    expect(posts).toHaveLength(2)
    expect(posts[1]).toEqual(posts[0])
    expect(useViewChat.getState().asked).toBeUndefined()
  })

  it('sends a fresh bound draft without a subject after the same version change', async () => {
    select(bound!.id)
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    const draft = useViewChat.getState().asked
    const view = viewWith(null)
    served = { ...view, version: { ...view.version!, id: 999 } }
    await act(async () => { await useViewStore.getState().refresh() })
    select(live!.id)
    expect(useViewChat.getState().asked).toEqual({ ...draft, about: null })
    expect(screen.queryByTestId('selection-chip-label')).toBeNull()
    await send()
    expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'What does this depend on?', op: expect.any(String) } }])
  })

  it('an edited retry is a fresh draft: after a version change it shows and sends no subject, under a new op (P5H, S4)', async () => {
    post = () => { throw new TypeError('network down') }
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    await send()
    const view = viewWith(null)
    served = { ...view, version: { ...view.version!, id: 999 } }
    await act(async () => { await useViewStore.getState().refresh() })
    act(() => useViewChat.setState({ text: 'And what else does it depend on?' }))
    expect(screen.queryByTestId('selection-chip-label')).toBeNull()
    await send()
    expect(posts).toHaveLength(2)
    expect(posts[1]!.body).toEqual({ text: 'And what else does it depend on?', op: expect.any(String) })
    expect(posts[1]!.body['op']).not.toBe(posts[0]!.body['op'])
  })

  it('holds a frozen retry on a past version and replays the same op on the latest', async () => {
    const accept = post
    post = () => { throw new TypeError('network down') }
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    await send()
    await act(async () => { await useViewStore.getState().look(1) })
    expect(screen.getByTestId('view-composer-past').textContent).toContain(PAST_HELD)
    expect((screen.getByTestId('view-composer-send') as HTMLButtonElement).disabled).toBe(true)
    await send()
    expect(posts).toHaveLength(1)
    await act(async () => { fireEvent.click(screen.getByTestId('view-composer-back')) })
    expect(useViewStore.getState().at).toBeNull()
    post = accept
    await send()
    expect(posts).toEqual([posts[0], posts[0]])
  })

  it.each(['fresh', 'frozen'] as const)('holds a %s draft after a change of page person', async (state) => {
    setPagePerson(paul.id)
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    if (state === 'frozen') {
      const accept = post
      post = () => { throw new TypeError('network down') }
      await send()
      expect(posts).toHaveLength(1)
      post = accept
    }
    const draft = useViewChat.getState().asked
    member = sam
    setPagePerson(sam.id)
    await send()
    expect(posts).toHaveLength(state === 'frozen' ? 1 : 0)
    expect(screen.getByRole('alert').textContent).toBe(ASK_UNRESOLVED)
    expect(useViewChat.getState()).toMatchObject({ asked: draft, text: 'What does this depend on?' })
  })

  it('Escape clears both the frozen binding and its text', async () => {
    post = () => { throw new TypeError('network down') }
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    await send()
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(useViewChat.getState()).toMatchObject({ text: '', asked: undefined })
    await send()
    expect(posts).toHaveLength(1)
  })

  it('CONTRAST: Escape keeps words edited after a frozen send (PL 15:34)', async () => {
    post = () => { throw new TypeError('network down') }
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    type()
    await send()
    act(() => useViewChat.setState({ text: 'What else does this depend on?' }))
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(useViewChat.getState().text).toBe('What else does this depend on?')
    expect(posts).toHaveLength(1)
  })

  it('clears the bound subject from the chip', async () => {
    render(<ViewComposer />)
    act(() => askAbout(bound!.id))
    fireEvent.click(screen.getByRole('button', { name: 'Clear the subject' }))
    expect(useViewChat.getState().asked).toBeUndefined()
    expect(screen.queryByTestId('selection-chip-label')).toBeNull()
    type()
    await send()
    expect(posts.map(({ body }) => body.about)).toEqual([undefined])
  })

  it('offers one neutral Model Ask and sends each editable group ask without the selected card', async () => {
    render(<><ViewModelTab model={viewWith(null).model} /><ViewComposer /></>)
    fireEvent.click(screen.getByRole('button', { name: CHECK_WORDS.ask }))
    expect(useViewChat.getState()).toMatchObject({ text: '', asked: { about: null } })
    fireEvent.click(screen.getByTestId('view-model-toggle-all'))
    const words = viewWith(null).model_words
    for (const [label, draft] of [[words.askOption, words.askOptionDraft], [words.askRisk, words.askRiskDraft], [words.askLink, words.askLinkDraft]]) {
      fireEvent.click(screen.getByRole('button', { name: label }))
      expect((document.getElementById('view-chat-text') as HTMLTextAreaElement).value).toBe(draft)
      expect(posts).toHaveLength(0)
      await send()
      expect(posts.splice(0).map(({ body }) => [body.text, body.about])).toEqual([[draft, undefined]])
    }
  })
})

describe('the waiting seconds are per job (Codex panel round 2: core\'s `started` once accepted; job-scoped before)', () => {
  const secs = (c: HTMLElement) => c.querySelector('[data-testid="view-chat-turn-seconds"]')?.textContent
  const nowIso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString()
  it('UT-S1 a slow acceptance: seconds run from Send before core accepts, then from core\'s own `started` (core accepted late, so the count does not still include the wait before it)', async () => {
    const { container, rerender } = render(<TurnInFlight turn={null} me="7" />)
    await tick(5000)
    expect(secs(container), 'before acceptance: since Send').toBe(' 5 s')
    rerender(<TurnInFlight turn={turnOf({ started: nowIso(-1000) })} me="7" />)
    await tick(0)
    expect(secs(container), "core's start was less than five seconds ago").toBeUndefined()
    await tick(4000)
    expect(secs(container)).toBe(' 5 s')
  })
  it('UT-S2 a retained failed turn followed by a NEW job: the new job counts from its own start, never from the earlier one', async () => {
    const { container, rerender } = render(<TurnInFlight turn={turnOf({ status: 'failed', words: 'The model changed; send your message again' })} me="7" />)
    expect(secs(container), 'a finished turn draws no seconds').toBeUndefined()
    await tick(10000)
    rerender(<TurnInFlight turn={turnOf({ job: 32, started: nowIso() })} me="7" />)
    await tick(0)
    expect(secs(container), 'the new job starts with the clock hidden').toBeUndefined()
    await tick(5000)
    expect(secs(container)).toBe(' 5 s')
  })
  it('UT-S3 CONTRAST: back to waiting for a NEW acceptance after an earlier job ended restarts the clock at Send', async () => {
    const { container, rerender } = render(<TurnInFlight turn={turnOf({ started: nowIso() })} me="7" />)
    await tick(5000)
    expect(secs(container)).toBe(' 5 s')
    rerender(<TurnInFlight turn={turnOf({ status: 'failed', words: 'Gone' })} me="7" />)
    await tick(20000)
    rerender(<TurnInFlight turn={null} me="7" />)
    await tick(0)
    expect(secs(container)).toBeUndefined()
    await tick(5000)
    expect(secs(container), 'the next Send counts from itself').toBe(' 5 s')
  })
})

describe('a turn answered in core', () => {
  it('UT1 draws their words, then core\'s line verbatim as an accessible status with the seconds since core accepted it; another member\'s turn names them and offers no Try again', () => {
    on(viewWith(turnOf()))
    const mine = render(<TurnInFlight turn={turnOf()} me="7" />).container
    expect(mine.querySelector('[data-view="turn.said"]')?.textContent).toBe('What if demand falls?')
    const status = mine.querySelector('[role="status"]')!
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(mine.querySelector('[data-view="turn.words"]')?.textContent).toBe('Olumi is answering.')
    expect(mine.querySelector('[data-testid="view-chat-turn-seconds"]')?.textContent).toBe(' 6 s')
    // DL-538: the bubble names whose words it holds, the viewer's own quieter (this row replaced "mine names no one")
    const by = mine.querySelector('[data-view="turn.by"]')!
    expect([by.textContent, by.parentElement === mine.querySelector('[data-view="turn.said"]')!.parentElement, by.classList.contains('text-text-light')]).toEqual([turnOf().by, true, true])
    cleanup()
    const theirs = render(<TurnInFlight turn={turnOf({ by: 'Sam', by_id: '9', status: 'failed', words: 'the model changed while Olumi was working; send your message again' })} me="7" />).container
    expect(theirs.querySelector('[data-view="turn.by"]')?.textContent).toBe('Sam')
    expect(theirs.querySelector('[data-view="turn.words"]')?.textContent).toBe('the model changed while Olumi was working; send your message again')
    expect(theirs.querySelector('[data-testid="view-chat-turn-again"]')).toBeNull()
  })

  it('UT2 Send waits while a turn is answered, and the poller reads about every 1.5 s until it is answered, then at the normal pace', async () => {
    served = viewWith(turnOf())
    on(viewWith(turnOf()))
    expect(isAnswering(useViewStore.getState().view)).toBe(true)
    useViewChat.setState({ text: 'And another thing' })
    const composer = render(<ViewComposer />).container
    expect((composer.querySelector('[data-testid="view-composer-send"]') as HTMLButtonElement).disabled).toBe(true)
    renderHook(() => useViewPoll(true))
    const viewReads = () => reads.filter((r) => r.includes('/view?'))
    await tick(DRAFT_POLL_MS + 10)
    expect(viewReads()).toHaveLength(1)
    await tick(DRAFT_POLL_MS + 10)
    expect(viewReads()).toHaveLength(2)
    served = viewWith(null) // answered: its proposal is the conversation's turn now
    await tick(DRAFT_POLL_MS + 10)
    expect(viewReads()).toHaveLength(3)
    expect(useViewStore.getState().view?.turn ?? null).toBeNull()
    expect((composer.querySelector('[data-testid="view-composer-send"]') as HTMLButtonElement).disabled).toBe(false)
    await tick(POLL_MS - DRAFT_POLL_MS * 2)
    expect(viewReads()).toHaveLength(3) // back to the normal pace: nothing more until POLL_MS
    await tick(DRAFT_POLL_MS * 2)
    expect(viewReads()).toHaveLength(4)
    expect(posts).toEqual([]) // reading never writes
  })

  it('UT3b Try again on a plain message sent about a card sends that card again (core turn.about); one the model no longer holds goes about none', async () => {
    const card = golden('pricing').model!.cards[0]!.id
    const failed = { ...turnOf({ status: 'failed', words: 'Olumi could not finish this turn. Please try again in a moment.' }), about: card } as Turn
    served = viewWith(turnOf({ job: 32 }))
    on(viewWith(failed))
    let c = render(<TurnInFlight turn={failed} me="7" />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-chat-turn-again"]')!) })
    await tick(0)
    expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'What if demand falls?', about: card, op: expect.any(String) } }])
    cleanup(); posts = []
    const gone = { ...failed, job: 33, about: 'no_such_card' } as Turn
    on(viewWith(gone))
    c = render(<TurnInFlight turn={gone} me="7" />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-chat-turn-again"]')!) })
    await tick(0)
    expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'What if demand falls?', op: expect.any(String) } }])
  })

  it('UT3 a failed turn of theirs shows core\'s reason and Try again, which sends the same words under a NEW op', async () => {
    const failed = turnOf({ status: 'failed', words: 'Olumi could not finish this turn. Please try again in a moment.' })
    served = viewWith(turnOf({ job: 32 }))
    on(viewWith(failed))
    const c = render(<TurnInFlight turn={failed} me="7" />).container
    expect(c.querySelector('[data-view="turn.words"]')?.textContent).toBe('Olumi could not finish this turn. Please try again in a moment.')
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-chat-turn-again"]')!) })
    await tick(0)
    expect(posts).toEqual([{ url: `/api/scenarios/${SID}/messages`, body: { text: 'What if demand falls?', op: expect.any(String) } }])
    // A failed challenge (or method question, move, evidence to consider) is asked again from its own control: it is never sent as words.
    cleanup()
    const challenge = turnOf({ status: 'failed', ask: 'challenge', said: "What are we assuming about 'Add one specialist', and what if it's wrong?", words: 'Olumi could not finish this turn. Please try again in a moment.' })
    on(viewWith(challenge))
    expect(render(<TurnInFlight turn={challenge} me="7" />).container.querySelector('[data-testid="view-chat-turn-again"]')).toBeNull()
  })

  it('UT4 core\'s one-turn-at-a-time refusal is shown in core\'s words, never a raw error, and the words stay in the box', async () => {
    post = () => new Response(JSON.stringify({ error: BUSY }), { status: 409 })
    on(viewWith(null))
    useViewChat.setState({ text: 'Is 20 right?' })
    const c = render(<ViewComposer />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    expect(c.querySelector('[data-testid="view-chat-said"]')?.textContent).toBe(BUSY)
    expect(useViewChat.getState().text).toBe('Is 20 right?')
    expect(posts).toHaveLength(1)
  })

  it('UT5b reload restores the message subject and op while the canvas selection stays put, even if the subject is gone', async () => {
    const [subject, other] = viewWith(null).model!.cards
    const card = subject!.id, selected = other!.id
    const select = (ids: string[]) => useCanvasStore.setState({ selection: { nodeIds: new Set(ids), edgeIds: new Set(), anchorPosition: null } })
    const reload = () => { cleanup(); useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, asked: undefined }); select([selected]) }
    post = () => { throw new TypeError('network down') }
    on(viewWith(null)); select([card])
    useViewChat.setState({ text: 'Is this too high?' })
    const c = render(<ViewComposer />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    const sent = posts[0]!.body['op']
    expect(posts[0]!.body).toEqual({ text: 'Is this too high?', about: card, op: sent })
    expect(pendingTurn('7')).toEqual({ sid: SID, text: 'Is this too high?', op: sent, about: card })
    reload()
    post = () => new Response(JSON.stringify({ scenario: SID, job: { id: 31, kind: 'turn', status: 'running', words: 'Olumi is answering.' }, proposal: null, discussion: null, status_url: '' }), { status: 202 })
    on(viewWith(null))
    const again = render(<ViewComposer />).container
    await tick(0)
    expect(useViewChat.getState()).toMatchObject({ text: 'Is this too high?', asked: { about: card } })
    expect(screen.getByTestId('selection-chip-label').textContent).toBe(`About: ${subject!.heading}`)
    expect([...useCanvasStore.getState().selection.nodeIds]).toEqual([selected])
    expect(posts).toHaveLength(1)
    await act(async () => { fireEvent.click(again.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    expect(posts[1]!.body).toEqual({ text: 'Is this too high?', about: card, op: sent })
    // CONTRAST: the card has gone from the model by the time the page is back.
    try { sessionStorage.setItem('olumi-pending-turn:7', JSON.stringify({ sid: SID, text: 'About a gone card', op: 'op-gone-0001', about: 'no_such_card' })) } catch { /* none */ }
    reload()
    on(viewWith(null))
    const third = render(<ViewComposer />).container
    await tick(0)
    expect(useViewChat.getState()).toMatchObject({ text: 'About a gone card', asked: { about: 'no_such_card' } })
    expect([...useCanvasStore.getState().selection.nodeIds]).toEqual([selected])
    expect(screen.getByRole('alert').textContent).toBe(ABOUT_GONE)
    expect(posts).toHaveLength(2)
    await act(async () => { fireEvent.click(third.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    expect(posts[2]!.body).toEqual({ text: 'About a gone card', op: 'op-gone-0001', about: 'no_such_card' })
  })
  it('recovers a lost acceptance after sending the same words in another scenario', async () => {
    const uuidB = '00000000-0000-4000-8000-00000000000b', sidB = 's_00000000000b'
    const message = 'Could demand fall?'
    const send = async () => { await act(async () => { fireEvent.click(screen.getByTestId('view-composer-send')) }) }
    served = viewWith(null)
    on(served)
    render(<ViewComposer />)
    post = () => { throw new TypeError('network down') }
    fireEvent.change(screen.getByRole('textbox'), { target: { value: message } })
    await send()
    const first = posts[0]!

    served = { ...viewWith(null), id: sidB }
    await act(async () => { followAddress(uuidB) })
    expect(useViewChat.getState().text).toBe('')
    post = () => new Response('{}', { status: 202 })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: message } })
    await send()
    expect(posts[1]?.url).toBe(`/api/scenarios/${sidB}/messages`)
    expect(posts[1]?.body['op']).not.toBe(first.body['op'])

    served = viewWith(null)
    await act(async () => { followAddress(UUID) })
    expect(useViewChat.getState().text).toBe(message)
    expect(posts).toHaveLength(2)
    await send()
    expect(posts[2]).toEqual(first)
  })

  it('UT5 an acceptance lost on the way: after a reload the message is back in the box with the SAME op, sent only on Send, even when the View shows the same words', async () => {
    post = () => { throw new TypeError('network down') }
    on(viewWith(null))
    useViewChat.setState({ text: 'Lost on the way' })
    const c = render(<ViewComposer />).container
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    const sent = posts[0]!.body['op']
    expect(pendingTurn('7')).toEqual({ sid: SID, text: 'Lost on the way', op: sent, about: null })
    cleanup()
    // The reload: a fresh composer state; nothing is sent by reading.
    useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null })
    post = () => new Response(JSON.stringify({ scenario: SID, job: { id: 31, kind: 'turn', status: 'running', words: 'Olumi is answering.' }, proposal: null, discussion: null, status_url: '' }), { status: 202 })
    on(viewWith(null))
    const again = render(<ViewComposer />).container
    await tick(0)
    expect(useViewChat.getState().text).toBe('Lost on the way')
    expect(posts).toHaveLength(1)
    await act(async () => { fireEvent.click(again.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    expect(posts).toHaveLength(2)
    expect(posts[1]!.body).toEqual({ text: 'Lost on the way', op: sent })
    expect(pendingTurn('7')).toBeNull()
    // The same words on the View (Sam's message, or an earlier one of theirs) prove nothing about this op: it is put back, with its op.
    cleanup()
    sessionStorage.setItem('olumi-pending-turn:7', JSON.stringify({ sid: SID, text: 'What if demand falls?', op: 'op-same-words-0001' }))
    useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null })
    on(viewWith(turnOf({ by: 'Sam', by_id: '9', status: 'failed', words: 'Olumi could not finish this turn. Please try again in a moment.' })))
    const third = render(<ViewComposer />).container
    await tick(0)
    expect(useViewChat.getState().text).toBe('What if demand falls?')
    await act(async () => { fireEvent.click(third.querySelector('[data-testid="view-composer-send"]')!) })
    await tick(0)
    expect(posts[2]!.body).toEqual({ text: 'What if demand falls?', op: 'op-same-words-0001' })
  })
})

// Codex d9d66e579 (old look, 14 Nov), ported to the new look for DL journey (5): the saved failed reply and its job share one notice.
describe('the saved failed reply and its job share one notice', () => {
  it('keeps the saved row and gives it one retry without repeating the message or failure', () => {
    const failed = turnOf({ status: 'failed', words: 'Olumi could not finish its reply.' })
    const last: View['chat'][number] = { id: 32, by: 'Paul', by_id: failed.by_id, version: 'version 1', earlier: false, status: null, answer: null, said: failed.said!, broke: null, problem: failed.words, marks: [], choice: null }
    const state = { chat: [last], turn: failed }
    const c = render(<><ViewConversation chat={state.chat} me="7" /><TurnInFlight turn={failed} me="7" shown={turnAlreadyShown(state)} /></>).container
    expect(c.textContent!.split(failed.words!)).toHaveLength(2)
    expect(c.textContent!.split(failed.said!)).toHaveLength(2)
    expect(c.querySelectorAll('[data-testid="view-chat-turn-again"]')).toHaveLength(1)
    expect(turnAlreadyShown({ ...state, turn: { ...failed, status: 'answering' } })).toBe(false)
    expect(turnAlreadyShown({ ...state, turn: { ...failed, by_id: '9' } })).toBe(false)
    expect(turnAlreadyShown({ ...state, turn: { ...failed, said: 'something else' } })).toBe(false)
  })
})

// DL journey (5), driven at 04:30Z on run 1 pending: Try again on the zero-call server failed again, and the thread drew the message and the
// failure twice (one saved row per attempt). The same person's same words sent again are one message; the newest attempt stands.
describe('a message sent again is one message in the thread', () => {
  const failed = turnOf({ status: 'failed', words: 'Olumi could not finish its reply.' })
  const row = (id: number, over: Partial<View['chat'][number]> = {}): View['chat'][number] => ({ id, by: 'Paul', by_id: failed.by_id, version: 'version 1', earlier: false, status: null, answer: null, said: failed.said!, broke: null, problem: failed.words, marks: [], choice: null, ...over })
  it('two failed attempts of the same words: one message, one failure, bound to the newest row', () => {
    const chat = [row(31), row(33)]
    const c = render(<><ViewConversation chat={chat} me="7" /><TurnInFlight turn={failed} me="7" shown={turnAlreadyShown({ chat, turn: failed })} /></>).container
    expect(c.textContent!.split(failed.words!)).toHaveLength(2)
    expect(c.textContent!.split(failed.said!)).toHaveLength(2)
    expect(c.querySelector('[data-view-turn="chat.1"]')).not.toBeNull()
    expect(c.querySelector('[data-view-turn="chat.0"]')).toBeNull()
    expect(c.querySelectorAll('[data-testid="view-chat-turn-again"]')).toHaveLength(1)
  })
  it('CONTRAST: a different message after a failure keeps both; an answered row is never folded', () => {
    expect(retriedAt([row(31), row(33, { said: 'Another question' })], 0)).toBe(false)
    expect(retriedAt([row(31, { problem: null }), row(33)], 0)).toBe(false)
  })
})
