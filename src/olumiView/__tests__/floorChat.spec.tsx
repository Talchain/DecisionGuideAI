/**
 * THE MODEL-LESS CONVERSATION (core `view.floor`, 14 Nov) and the composer while the first model builds. Real mounted ViewChat and
 * ViewComposer, the real stores, a scripted fetch. Rows bind by identity: the exact words of the person's message and Olumi's reply, the
 * route a Send goes to (a message to THIS scenario, never a new scenario), core's own refusal line, and DOM order against the saved turns.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
vi.mock('../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import { setPagePerson, setTeamFetch } from '../../olumiCore/team/api'
import { useMe } from '../../olumiCore/me'
import type { View, ViewTurn } from '../client'
import { useViewStore } from '../store'
import { useUIStore } from '../../stores/uiStore'
import { ViewChat, ViewComposer, useViewChat } from '../ViewChat'
import { DraftingBoard } from '../DraftingBoard'
import { onFloor, floorOf, floorShown } from '../early'

const golden = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/golden', `${n}.view.json`), 'utf8'))
const SID = 's_00000000000f', UUID = '00000000-0000-4000-8000-00000000000f'
const AT = '2026-11-14T08:00:00.000Z'
const BRIEF = 'Can we raise a seed round in a month?'
const EARLY = 'A month is tight for a raise.\n\nStart with the shortest route.'
const FLOOR_REPLY = 'Two weeks is tight.\n\nLenders usually want:\n- two years of accounts\n- a clear use of funds'
const SAID = 'What if an angel cheque comes first?'
const draft = (status: 'drafting' | 'failed', early?: string) => ({ status, reason: null, at: AT, job: 7, stage: 'building', started: AT, words: status === 'drafting' ? 'Building the model' : 'Olumi could not finish this turn.', ...(early ? { early: { text: early } } : {}) })
const noModel = (over: Record<string, unknown>): View => ({ ...golden('pricing'), id: SID, you_id: '7', you: 'Paul', brief: BRIEF, version: null, proposal: null, model: null, chat: [], ...over } as unknown as View)
const floorRow = { job: 9, at: '2026-11-14T08:05:00.000Z', by: 'Paul', by_id: '7', said: SAID, text: FLOOR_REPLY }

let posts: { url: string; body: unknown }[] = [], post: (url: string) => Response
const show = (view: View, ui: JSX.Element) => { useViewStore.setState({ uuid: UUID, sid: SID, view, status: 'ready', error: null, stale: false, at: null }); return render(ui).container }
beforeEach(() => {
  posts = []; post = () => new Response(JSON.stringify({ error: 'unscripted' }), { status: 500 })
  useUIStore.setState({ activeOutputTab: 'olumi' } as never)
  setPagePerson(null); useMe.setState({ me: { id: '7', name: 'Paul' } } as never)
  setTeamFetch((async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push({ url, body: JSON.parse(String(init.body)) }); return post(url) }
    return new Response(JSON.stringify(useViewStore.getState().view), { status: 200 })
  }) as unknown as typeof fetch)
})
afterEach(() => {
  cleanup(); setTeamFetch(null); setPagePerson(null); useMe.setState({ me: null } as never)
  useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null, stale: false, at: null })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null })
})
const type = (c: HTMLElement, text: string) => { fireEvent.change(c.querySelector('#view-chat-text')!, { target: { value: text } }) }
const send = async (c: HTMLElement) => { await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-composer-send"]')!) }) }

describe('typed reply outcomes', () => {
  type Answer = NonNullable<ViewTurn['answer']>
  const prose = 'Here is what changed in this turn.'
  const heading = 'Proposal history this turn (including earlier versions)'
  const scenario = () => {
    const view = golden('whatif')
    const turn = view.chat.find((entry) => entry.answer !== null)!
    const answer: Answer = { ...turn.answer!, answer: [{ text: prose }] }
    return { view, turn, answer }
  }
  const path = (c: HTMLElement, field: string) => c.querySelector<HTMLElement>(`[data-view="chat.0.answer.outcome.${field}"]`)!

  it('U1–U2: draws each outcome under the answer in order; disclosures follow the typed flags', () => {
    const { view, turn, answer } = scenario()
    answer.outcome = {
      changes: [
        { op: 'add', kind: 'figure', id: 'per_specialist' },
        { op: 'remove', kind: 'option', id: 'hold' },
        { op: 'merge', kind: 'aim', id: 'capacity_goal', into: 'missing_aim' },
        { op: 'unchanged', kind: 'formula', id: 'total_def' },
      ],
      checks: [
        { record: 'per_specialist', quote: 'about 20', speaker: 'Ada', figure: true },
        { record: 'missing_card', quote: 'we might wait', speaker: 'Bea', figure: false },
      ],
      refused: [
        { attempt: ['"First"', '"Second"', '"Third"', '"Fourth"'], codes: ['waits_on_returned'], person: null, folded: true },
        { attempt: [], codes: [], person: null, folded: true },
        { attempt: ['"Repaired"'], codes: [], person: 'That reading needed a unit.', folded: true },
        { attempt: ['"Unrepaired"'], codes: [], person: 'Who gave that figure?', folded: false },
      ],
      intake: [
        { kind: 'unfiled_route', quote: 'hire a contractor', option: 'hold', writer: 'Ada' },
        { kind: 'unfiled_aim', quote: 'reduce the backlog' },
      ],
    }
    const c = show({ ...view, chat: [{ ...turn, answer }] }, <ViewChat />)
    const expected = [
      ['changes.3', 'Nothing needed changing (calculation): "how total capacity is worked out".'],
      ['checks.0', 'Check: Ada reported the figure for “per specialist”. Whose estimate is it?'],
      ['checks.1', 'Check: Bea wrote “we might wait”. Whose view were they reporting?'],
      ['refused.0', 'Attempted "First", "Second", "Third", 1 more. They depended on a change that was not made.'],
      ['refused.1', 'Attempted a change to the model. It was not made.'],
      ['refused.2', 'Attempted "Repaired". That reading needed a unit.'],
      ['changes.0', 'Proposed figure "per specialist".'],
      ['changes.1', 'Proposed removing "Keep current staffing".'],
      ['changes.2', 'Proposed merging "At least 100 a week" into another aim.'],
      ['refused.3', 'Attempted "Unrepaired". Who gave that figure?'],
      ['intake.0', 'Ada’s words “hire a contractor” may name another route; only “Keep current staffing” is in the model from them.'],
      ['intake.1', 'Your words “reduce the backlog” may state an aim of yours that is not in the model as yours yet.'],
    ]
    const fold = path(c, 'history').querySelector('button')!
    expect(fold).toHaveTextContent(heading)
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    for (const field of ['refused.0', 'refused.1', 'refused.2', 'changes.0', 'changes.1', 'changes.2']) {
      expect(path(c, field)).not.toBeVisible()
    }
    expect(path(c, 'refused.3')).toBeVisible()
    expect(path(c, 'changes.3')).toBeVisible()
    expect(path(c, 'checks.0')).toBeVisible()
    fireEvent.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'true')

    const block = c.querySelector('[data-view="chat.0.answer.answer.0.text"]')!
    expect(block).toHaveTextContent(prose)
    expect(path(c, 'checks.1').compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    let previous: Element = block
    for (const [field, words] of expected) {
      const row = path(c, field!)
      expect(row).toBeVisible()
      expect(row.firstChild?.textContent).toBe(words)
      expect(c.querySelectorAll(`[data-view="chat.0.answer.outcome.${field}"]`)).toHaveLength(1)
      expect(previous.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      previous = row
    }
  })

  it('U3: an older reply adds no outcome rows and keeps its original text and history', () => {
    const { view, turn, answer } = scenario()
    answer.history = { heading, lines: ['Attempted an earlier edit. It was not made.'] }
    const c = show({ ...view, chat: [{ ...turn, answer }] }, <ViewChat />)
    expect(c.querySelector('[data-view^="chat.0.answer.outcome"]')).toBeNull()
    expect(c.querySelector('[data-testid="view-chat-answer"]')).toHaveTextContent(prose)
    expect(c.querySelector('[data-testid="view-chat-history"]')).toHaveTextContent(answer.history.lines[0]!)
  })

  it('U4–U5: missing records use the fixed fallbacks; erasing the answer clears the rows and reopening keeps them', () => {
    const { view, turn, answer } = scenario()
    answer.outcome = {
      changes: [
        { op: 'unchanged', kind: 'risk', id: 'missing' },
        { op: 'merge', kind: 'aim', id: 'missing', into: 'also_missing' },
      ],
      checks: [],
      refused: [],
      intake: [],
    }
    const saved = { ...view, chat: [{ ...turn, answer }] }
    const c = show(saved, <ViewChat />)
    expect(path(c, 'changes.0')).toHaveTextContent('Nothing needed changing (risk): an item.')
    expect(path(c, 'changes.1')).toHaveTextContent('Proposed merging an aim into another aim.')
    cleanup()
    const reopened = show(structuredClone(saved), <ViewChat />)
    expect(path(reopened, 'changes.0')).toHaveTextContent('Nothing needed changing (risk): an item.')
    act(() => useViewStore.setState({ view: { ...saved, chat: [{ ...turn, answer: null }] } }))
    expect(reopened.querySelector('[data-view^="chat.0.answer.outcome"]')).toBeNull()
  })

  it('U6: resolves model figure detail and the removed record’s version detail by ID', () => {
    const { view, turn, answer } = scenario()
    const detail = 'Raises weekly capacity by 10 tickets/week.'
    const removed = { id: 'old_effect', top: false, text: 'Extra capacity', detail, family: 'relation', olumi: null }
    answer.outcome = {
      changes: [{ op: 'add', kind: 'figure', id: 'per_specialist' }, { op: 'remove', kind: 'link', id: removed.id }],
      checks: [], refused: [], intake: [],
    }
    const version = { ...view.version!, review: { turn: turn.id, groups: null, changes: [removed] } }
    const c = show({ ...view, version, chat: [{ ...turn, answer }] }, <ViewChat />)
    fireEvent.click(path(c, 'history').querySelector('button')!)
    expect(path(c, 'changes.0').querySelector('p')).toHaveTextContent('10 to 30 tickets/week/specialist')
    expect(path(c, 'changes.1').firstChild?.textContent).toBe('Proposed removing "Extra capacity".')
    expect(path(c, 'changes.1').querySelector('p')).toHaveTextContent(detail)
  })

  it('U7 (r4): a route-time add row', () => {
    const { view, turn, answer } = scenario()
    answer.outcome = {
      changes: [{ op: 'add', kind: 'route_time', id: 'hold' }],
      checks: [], refused: [], intake: [],
    }
    const c = show({ ...view, chat: [{ ...turn, answer }] }, <ViewChat />)
    fireEvent.click(path(c, 'history').querySelector('button')!)
    expect(path(c, 'changes.0').firstChild?.textContent).toBe('Proposed route time for its owner to confirm on "Keep current staffing".')
    expect(path(c, 'changes.0').querySelector('p')).toBeNull()
  })
})

describe('view.floor is drawn as an ordinary conversation where the chat is', () => {
  it('after a failed build: the person\'s words and Olumi\'s reply, as paragraphs and list items, no label; the brief\'s own answer is not drawn twice', () => {
    const view = noModel({ draft: draft('failed', EARLY), floor: [{ job: 7, at: AT, by: 'Paul', by_id: '7', said: BRIEF, text: EARLY }, floorRow] })
    const c = show(view, <ViewChat />)
    const turns = [...c.querySelectorAll('[data-testid="view-floor-turn"]')]
    expect(turns).toHaveLength(1) // the brief's reply equals draft.early (the board draws it): once
    expect(turns[0]!.querySelector('[data-testid="view-floor-said"]')?.textContent).toBe(SAID)
    const reply = turns[0]!.querySelector('[data-testid="view-floor-reply-text"]')!
    expect([...reply.querySelectorAll('[data-reply-para]')].map((p) => p.textContent)).toEqual(['Two weeks is tight.', 'Lenders usually want:'])
    expect([...reply.querySelectorAll('[data-reply-list] li')].map((l) => l.textContent)).toEqual(['two years of accounts', 'a clear use of funds'])
    expect(c.querySelector('[data-testid="view-floor-reply-text-label"]')).toBeNull()
    expect(turns[0]!.getAttribute('data-floor-job')).toBe('9')
  })
  it('keeps the viewer’s name on their floor message for screen readers only while alone', () => {
    const members = [{ id: floorRow.by_id, name: floorRow.by }]
    const view = noModel({ draft: draft('failed'), floor: [floorRow], members })
    const c = show(view, <ViewChat />)
    const name = () => c.querySelector('[data-testid="view-floor-said-bubble"]')?.querySelector('[data-testid="view-said-by"]')
    expect(name()?.textContent).toBe(floorRow.by)
    expect(name()).toHaveClass('sr-only')

    act(() => useViewStore.setState({ view: { ...view, members: [...members, { id: '50', name: 'Jordan' }] } }))
    expect(name()?.textContent).toBe(floorRow.by)
    expect(name()).not.toHaveClass('sr-only')
  })

  it('contrast: with no early on the board the brief\'s reply IS drawn, in order, before the later exchange; absent field = today\'s empty thread', () => {
    const first = { job: 7, at: AT, by: 'Paul', by_id: '7', said: BRIEF, text: EARLY }
    const c = show(noModel({ draft: draft('failed'), floor: [first, floorRow] }), <ViewChat />)
    expect([...c.querySelectorAll('[data-testid="view-floor-said"]')].map((p) => p.textContent)).toEqual([BRIEF, SAID])
    cleanup()
    const none = show(noModel({ draft: draft('failed') }), <ViewChat />)
    expect(none.querySelector('[data-testid="view-floor-turn"]')).toBeNull()
    expect(none.querySelector('[data-testid="view-chat-turns"]')).toBeNull()
  })
  it('groups the projected brief, correction and authoritative reply by identity, including after reopening', () => {
    // Projected field names and accepted row ids from the Nov 14 preview. The second member is the same-words control.
    const g = golden('whatif'), saved = g.chat.find(t => t.answer !== null)!
    const other = { job: 47, at: AT, by: 'Jordan', by_id: '50', said: SAID, text: FLOOR_REPLY }
    const accepted = { seq: 28, kind: 'turn', job: 28, by_id: '7', ask: 'message', proposal: 41, discussion: false, state: 'applied' }
    const projection = { ...g, you_id: '7', draft: { ...draft('drafting'), status: 'done', job: 13, early: null, conversation: [
      { seq: 11, kind: 'brief', job: 13, by_id: '7', ask: null, proposal: 40, discussion: null, state: null },
      accepted,
      { ...accepted, seq: 47, job: 47, by_id: '50', proposal: null, discussion: null, state: null },
    ] }, floor: [other, { ...floorRow, job: 28 }], chat: [
      { ...saved, id: 40, by: 'Paul', by_id: '7', said: BRIEF, early: { text: EARLY } },
      { ...saved, id: 41, by: 'Paul', by_id: '7', said: SAID },
      { ...saved, id: 46, by: 'Paul', by_id: '7', said: 'Renamed the aim on the canvas' },
    ] } as unknown as View
    for (const view of [projection, JSON.parse(JSON.stringify(projection)) as View]) {
      const c = show(view, <ViewChat />)
      const rows = [...c.querySelectorAll('[data-testid="view-chat-turns"] > li')]
      expect(rows.map(r => r.querySelector('[data-view$=".said"],[data-testid="view-floor-said"]')?.textContent)).toEqual([BRIEF, SAID, 'Renamed the aim on the canvas', SAID])
      expect(rows[0]!.querySelectorAll('[data-testid="view-chat-early"]')).toHaveLength(1)
      expect(rows[1]!.querySelector('[data-floor-job="28"] [data-testid="view-floor-reply-text"]')).not.toBeNull()
      expect(rows[1]!.querySelector('[data-testid="view-chat-answer"]')).not.toBeNull()
      expect(rows[1]!.querySelector('[data-view$=".by"]')?.textContent).toBe('Paul')
      expect(rows[3]!.querySelector('[data-testid="view-floor-said-bubble"]')?.textContent).toContain('Jordan')
      // Contract 3: the newest floor exchange's marker is Olumi's reply in it, not the whole exchange.
      expect(rows[3]!.querySelector('[data-latest-floor]')?.getAttribute('data-testid')).toBe('view-floor-reply')
      cleanup()
    }
  })
  it('keeps the latest saved turn available when a newer floor reply follows', () => {
    const g = golden('whatif'), turn = g.chat.find(t => t.answer !== null)!
    const c = show({ ...g, chat: [turn], floor: [{ ...floorRow, job: turn.id + 8 }] } as unknown as View, <ViewChat />)
    expect(c.querySelector('[data-testid="view-chat-latest"]')?.getAttribute('data-view-turn')).toBe('chat.0')
    expect(c.querySelector('[data-latest-floor]')?.closest('[data-testid="view-floor-turn"]')?.textContent).toContain(SAID)
    expect(c.querySelector('[data-latest-floor]')?.getAttribute('data-testid')).toBe('view-floor-reply')
  })
  it('keeps a floor reply ahead of a later chat, including with an unfamiliar entry or an absent optional id', () => {
    const g = golden('whatif'), turn = { ...g.chat[0]!, by_id: '7', id: 90 }
    const conversation = [
      { seq: 10, kind: 'brief', job: 9, by_id: '7' },
      { seq: 15, kind: 'future-kind' },
      { seq: 20, kind: 'turn', by_id: '7', proposal: 90 },
    ]
    const c = show({ ...g, chat: [turn], floor: [floorRow], draft: { ...draft('failed'), conversation } } as unknown as View, <ViewChat />)
    const rows = c.querySelectorAll('[data-testid="view-chat-turns"] > li')
    expect(rows[0]?.getAttribute('data-floor-job')).toBe('9')
    expect(rows[1]?.getAttribute('data-view-turn')).toBe('chat.0')
  })
  it('collapses a failed retry with accepted IDs while retaining distinct earlier replies', () => {
    const g = golden('whatif'), ok = { ...g.chat.find(t => t.answer !== null)!, by_id: '7', said: SAID, id: 50 }
    const failed = { ...ok, id: 40, answer: null, problem: 'The reply failed.' }
    const conversation = [ { seq: 15, kind: 'turn', job: 15, proposal: 40, by_id: '7' },
      { seq: 20, kind: 'turn', job: 20, proposal: 50, by_id: '7' } ]
    const view = { ...g, chat: [failed, ok], draft: { ...draft('failed'), conversation }, floor: [] }
    const c = show(view as unknown as View, <ViewChat />)
    expect(c.querySelector('[data-view-turn="chat.0"]')).toBeNull()
    expect(c.querySelector('[data-view-turn="chat.1"]')).not.toBeNull()
    cleanup()
    const other = { ...floorRow, job: 15, by_id: '8', by: 'Another person' }
    const mismatch = show({ ...view, floor: [other] } as unknown as View, <ViewChat />)
    expect(mismatch.querySelector('[data-testid="view-floor-turn"]')?.textContent).toContain('Another person')
    expect(mismatch.querySelector('[data-view-turn="chat.1"] [data-floor-job="15"]')).toBeNull()
    cleanup()
    const distinct = show({ ...view, floor: [{ ...floorRow, job: 15 }] } as unknown as View, <ViewChat />)
    expect(distinct.querySelector('[data-view-turn="chat.0"] [data-floor-job="15"]')).not.toBeNull()
  })
  it('orders a newer kind by acceptance and groups its two replies only by their matching ids and author', () => {
    const g = golden('whatif'), saved = g.chat.find(t => t.answer !== null)!
    const chat = [
      { ...saved, id: 35, by_id: '8', said: SAID },
      { ...saved, id: 90, by_id: '7', said: SAID, early: { text: EARLY },
        answer: { ...saved.answer!, next: { ...saved.answer!.next, newest: true, move: 'ask:challenge' } } },
    ]
    // The second proposal was accepted first. Its two equally worded replies may only be coalesced for a known brief.
    const conversation = [
      { seq: 10, kind: 'future-kind', job: 50, proposal: 90, by_id: '7' },
      { seq: 20, kind: 'turn', job: 31, proposal: 35, by_id: '8' },
    ]
    const view = { ...g, chat, floor: [{ ...floorRow, job: 50, text: EARLY }], draft: { ...draft('failed'), conversation } }
    const c = show(view as unknown as View, <ViewChat />)
    const rows = c.querySelectorAll('[data-testid="view-chat-turns"] > li')
    expect([...rows].map(r => r.getAttribute('data-view-turn'))).toEqual(['chat.1', 'chat.0'])
    expect(rows[0]!.querySelector('[data-testid="view-chat-early"]')?.textContent).toContain('Start with the shortest route.')
    expect(rows[0]!.querySelector('[data-floor-job="50"]')?.textContent).toContain('Start with the shortest route.')
    expect(rows[0]!.querySelectorAll('[data-testid="view-chat-said-bubble"]')).toHaveLength(1)
    expect(rows[1]!.getAttribute('data-testid')).toBe('view-chat-latest')
    // CHANGED BY DESIGN (system spec P2): the newest reply's real move is drawn once, at the end of the reply that carries it (chat.1, core's newest);
    // there is no card at the top, and no other row draws it. Was: the one Next step card at the top (sx-panel, PANEL-SPEC 1).
    expect(c.querySelector('[data-testid="view-next-step"]')).toBeNull()
    expect(rows[0]!.querySelector('button[data-move="ask:challenge"]')).not.toBeNull()
    expect(c.querySelectorAll('button[data-move]')).toHaveLength(1)
    expect(rows[1]!.querySelector('button[data-move]')).toBeNull()
  })
  it('keeps a failed attempt with its early answer and preserves two legacy contributions whose author is unknown', () => {
    const g = golden('whatif'), ok = { ...g.chat.find(t => t.answer !== null)!, by_id: '7', said: SAID }
    const failed = { ...ok, id: 40, answer: null, problem: 'The reply failed.' }
    const view = { ...g, chat: [{ ...failed, early: { text: EARLY } }, { ...ok, id: 50 }] }
    const c = show(view as unknown as View, <ViewChat />)
    expect(c.querySelector('[data-view-turn="chat.0"] [data-testid="view-chat-early"]')?.textContent).toContain('Start with the shortest route.')
    expect(c.querySelector('[data-view-turn="chat.1"] [data-testid="view-chat-answer"]')).not.toBeNull()
    cleanup()
    const legacy = show({ ...g, chat: [{ ...failed, by_id: null }, { ...ok, id: 50, by_id: null }] }, <ViewChat />)
    expect(legacy.querySelectorAll('[data-testid="view-chat-said-bubble"]')).toHaveLength(2)
  })
  it('merges unpaired floor jobs in acceptance order when their outcomes completed in reverse', () => {
    const g = golden('whatif'), saved = { ...g.chat[0]!, id: 90, by_id: '7' }
    const conversation = [{ seq: 20, kind: 'turn', job: 20, proposal: 90, by_id: '7' }]
    const late = { ...floorRow, job: 30, text: 'A. Completed first.' }
    const early = { ...floorRow, job: 10, text: 'Z. Completed last.' }
    const c = show({ ...g, chat: [saved], floor: [late, early], draft: { ...draft('failed'), conversation } } as unknown as View, <ViewChat />)
    const rows = c.querySelectorAll('[data-testid="view-chat-turns"] > li')
    expect([...rows].map(r => r.getAttribute('data-floor-job') ?? r.getAttribute('data-view-turn'))).toEqual(['10', 'chat.0', '30'])
  })
  it('without accepted ids, keeps saved chat and floor order and never swallows a separate job with the same words', () => {
    const g = golden('whatif')
    const a = { ...floorRow, job: 18, said: 'FIRST SENT' }, b = { ...floorRow, job: 6, said: 'SECOND SENT' }
    const c = show({ ...g, floor: [a, b] } as unknown as View, <ViewChat />)
    const order = [...c.querySelectorAll('[data-view-turn], [data-testid="view-floor-turn"]')].map(e => e.getAttribute('data-view-turn') ?? e.querySelector('[data-testid="view-floor-said"]')!.textContent)
    expect(order).toEqual([...g.chat.map((_, i) => `chat.${i}`), 'FIRST SENT', 'SECOND SENT'])
    cleanup()
    const later = { ...floorRow, job: 10, said: BRIEF, text: EARLY }
    const same = show(noModel({ draft: draft('failed', EARLY), floor: [later] }), <ViewChat />)
    expect(same.querySelector('[data-testid="view-floor-said"]')?.textContent).toBe(BRIEF)
  })
  it('retains distinct answers across draft retries, including a brief floor that disagrees with the answer on the board', () => {
    const original = { ...floorRow, job: 7, said: BRIEF, text: EARLY }
    const retryAnswer = 'A later draft attempt found a different issue.'
    const sameJobDifferentReply = show(noModel({ draft: draft('failed', retryAnswer), floor: [original] }), <ViewChat />)
    expect(sameJobDifferentReply.querySelector('[data-testid="view-floor-reply"]')?.textContent).toContain('A month is tight')
    cleanup()
    const first = { seq: 2, kind: 'brief', job: 7, by_id: '7', proposal: 40, ask: null, discussion: null, state: null }
    const saved = { ...golden('whatif').chat[0]!, id: 40, by: 'Paul', by_id: '7', said: BRIEF, early: { text: retryAnswer } }
    const newerDraft = { ...draft('failed'), job: 19, conversation: [first] }
    const v = { ...golden('whatif'), chat: [saved], floor: [original], draft: newerDraft } as unknown as View
    const c = show(v, <ViewChat />)
    const row = c.querySelector('[data-testid="view-chat-turns"] > li')!
    expect(row.querySelector('[data-testid="view-chat-early"]')?.textContent).toContain(retryAnswer)
    expect(row.querySelector('[data-testid="view-floor-reply-text"]')?.textContent).toContain('A month is tight')
    expect(row.querySelectorAll('[data-testid="view-chat-said-bubble"]')).toHaveLength(1)
  })
  it('readers: malformed floor entries are dropped, absent is none, onFloor needs no model and a build that is running or kept something', () => {
    expect(floorOf({ floor: [{ job: 1, at: AT, by: 'a', by_id: 'b', said: 's', text: 't' }, { job: 'x' }, null, { job: 2, at: AT, said: 's', text: ' ' }] })).toHaveLength(1)
    expect(floorOf({})).toEqual([])
    expect(onFloor(noModel({ draft: draft('drafting') }))).toBe(true)
    expect(onFloor(noModel({ draft: draft('failed', EARLY) }))).toBe(true)
    expect(onFloor(noModel({ draft: draft('failed') }))).toBe(true) // a saved brief, nothing kept: still this scenario
    expect(onFloor(noModel({ draft: draft('failed'), brief: '' }))).toBe(false) // no brief held: today's rule
    expect(onFloor(noModel({ draft: draft('failed'), floor: [floorRow] }))).toBe(true)
    expect(onFloor(golden('whatif'))).toBe(false)
    expect(floorShown(noModel({ draft: draft('failed'), floor: [floorRow] }))).toHaveLength(1)
  })
})

describe('the composer while the first model builds, and after a failed build', () => {
  it('while it builds: Send is enabled once something is typed, and goes to THIS scenario as a message, never as a new brief', async () => {
    const c = show(noModel({ draft: draft('drafting', EARLY) }), <ViewComposer />)
    const box = c.querySelector<HTMLTextAreaElement>('#view-chat-text')!
    expect(box.disabled).toBe(false)
    post = () => new Response(JSON.stringify({ scenario: SID, job: null, proposal: 4, discussion: true, status_url: null }), { status: 202 })
    type(c, SAID)
    expect(c.querySelector<HTMLButtonElement>('[data-testid="view-composer-send"]')!.disabled).toBe(false)
    await send(c)
    expect(posts.map((p) => p.url)).toEqual([`/api/scenarios/${SID}/messages`])
    expect((posts[0]!.body as { text: string }).text).toBe(SAID)
  })
  it('core still refuses a message while the model builds (409): its own line is shown, the words stay in the box, nothing crashes', async () => {
    const REFUSAL = 'this scenario has no model yet'
    const c = show(noModel({ draft: draft('drafting') }), <ViewComposer />)
    post = () => new Response(JSON.stringify({ error: REFUSAL }), { status: 409 })
    type(c, SAID)
    await send(c)
    expect(c.querySelector('[data-testid="view-chat-said"]')?.textContent).toBe(REFUSAL)
    expect(c.querySelector<HTMLTextAreaElement>('#view-chat-text')!.value).toBe(SAID)
    expect(posts).toHaveLength(1)
  })
  it('after a failed build that kept Olumi\'s answer: the composer asks a follow-up of the same scenario (a message), not a new brief', async () => {
    const c = show(noModel({ draft: draft('failed', EARLY) }), <ViewComposer />)
    expect(c.querySelector('label[for="view-chat-text"]')?.textContent).toBe('Message Olumi')
    expect(c.querySelector('[data-testid="view-brief-intro"]')).toBeNull()
    post = () => new Response(JSON.stringify({ scenario: SID, job: null, proposal: 4, discussion: true, status_url: null }), { status: 202 })
    type(c, SAID)
    await send(c)
    expect(posts.map((p) => p.url)).toEqual([`/api/scenarios/${SID}/messages`])
  })
  it('a failed first draft with a saved brief and NO early answer: the next message posts to THIS scenario (a message), never a new scenario', async () => {
    const c = show(noModel({ draft: draft('failed') }), <ViewComposer />)
    expect(c.querySelector('label[for="view-chat-text"]')?.textContent).toBe('Message Olumi')
    post = () => new Response(JSON.stringify({ scenario: SID, job: null, proposal: 4, discussion: true, status_url: null }), { status: 202 })
    type(c, SAID)
    await send(c)
    expect(posts.map((p) => p.url)).toEqual([`/api/scenarios/${SID}/messages`])
    expect(posts.some((p) => p.url === '/api/scenarios')).toBe(false)
    expect((posts[0]!.body as { text: string }).text).toBe(SAID)
  })
  it('contrast: no scenario yet (nothing on screen) still takes a brief and starts one', () => {
    useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null, stale: false, at: null })
    const c = render(<ViewComposer />).container
    expect(c.querySelector('label[for="view-chat-text"]')?.textContent).toBe('Your brief')
  })
  it('Try again after a failed first draft retries THE SAME scenario (its draft route, a new op), and the composer stays usable', async () => {
    const c = show(noModel({ draft: draft('failed') }), <div><DraftingBoard /><ViewComposer /></div>)
    expect(c.querySelector<HTMLTextAreaElement>('#view-chat-text')!.disabled).toBe(false)
    post = () => new Response(JSON.stringify({ scenario: SID, job: 8, status_url: null }), { status: 202 })
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-drafting-again"]')!) })
    expect(posts.map((p) => p.url)).toEqual([`/api/scenarios/${SID}/draft`])
    expect(typeof (posts[0]!.body as { op: unknown }).op).toBe('string')
  })
  it('the saved brief stays readable on the failed board (ported from the new-look line, a5ba906de): the exact words; absent brief draws nothing', () => {
    const c = show(noModel({ draft: draft('failed') }), <DraftingBoard />)
    expect(c.querySelector('[data-testid="view-draft-brief"] p')?.textContent).toBe(BRIEF)
    cleanup()
    const none = show(noModel({ draft: draft('failed'), brief: '' }), <DraftingBoard />)
    expect(none.querySelector('[data-testid="view-draft-brief"]')).toBeNull()
  })
  it('a Try again that does not go through leaves the same scenario on screen and the composer usable', async () => {
    const c = show(noModel({ draft: draft('failed') }), <div><DraftingBoard /><ViewComposer /></div>)
    post = () => new Response(JSON.stringify({ error: 'busy' }), { status: 409 })
    await act(async () => { fireEvent.click(c.querySelector('[data-testid="view-drafting-again"]')!) })
    expect(useViewStore.getState().sid).toBe(SID)
    expect(c.querySelector<HTMLTextAreaElement>('#view-chat-text')!.disabled).toBe(false)
    expect(posts.every((p) => p.url !== '/api/scenarios')).toBe(true)
  })
})
