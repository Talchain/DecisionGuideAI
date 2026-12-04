/**
 * sx-panel (PANEL-SPEC, 16 Nov 2026): the right-hand panel carries the coaching cleanly. One row per behaviour, bound by identity (test ids,
 * `data-view` paths, core's exact words read back from the View) with a contrast, on core's recorded Views (golden/proposal: a proposal waiting
 * and a newest reply with a real move, the state every benchmark journey of 17 Nov ends in; fixtures/session/after-find-first: no proposal,
 * the newest reply's move is the step; golden/bakery: a figure the chances wait on). Long replies are added in the shape core sends them
 * (first draft: core's label line, the answer, core's check heading, the check; later replies: an opening paragraph, then lists of 6 to 21
 * items), with invented words.
 *
 * 1. One next step, at the top, its button in view at rest.   2. The opening of every reply shows; a long reply folds its tail; one 18 px line;
 *                                                              a "## " line is a lead-in (the reply contract keeps core's markers, 17 Nov).
 * 3. No second rendering of what is drawn elsewhere.          4. One input for one thing.
 * 5. No form open unless asked.                               6. The composer keeps its four method icons and its menu.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { View, ViewTurn } from '../../../client'
import { useViewStore } from '../../../store'
import { useUIStore } from '../../../../stores/uiStore'
import { REST_ITEMS, REVIEW_CHANGES, REVIEW_LABEL, ViewChat, ViewComposer, useViewChat } from '../../../ViewChat'
import { VIEW_NOTE_SLOT } from '../../../note'
import { lookType } from '../../../../styles/typography'
import { resetRemovedQuestions } from '../OlumiAsksBlock'
import { askProposalReview, useProposalAsk, useQuestionAsk } from '../proposalAsk'

const golden = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/golden', `${n}.view.json`), 'utf8'))
const session = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/session', `${n}.view3.json`), 'utf8'))
const show = (view: View, composer = false) => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  return render(<><ViewChat />{composer ? <ViewComposer /> : null}</>).container
}
const q = <T extends Element = HTMLElement>(c: ParentNode, id: string) => c.querySelector<T & HTMLElement>(`[data-testid="${id}"]`)
const qa = (c: ParentNode, id: string) => [...c.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]
const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
const words = (parts: readonly ({ text: string } | { cite: string })[]) => parts.map((p) => ('text' in p ? p.text : '')).join('')
type Answer = NonNullable<ViewTurn['answer']>
const withAnswer = (v: View, i: number, a: Partial<Answer>): View => ({ ...v, chat: v.chat.map((t, j) => (j === i && t.answer !== null ? { ...t, answer: { ...t.answer, ...a } } : t)) })

beforeEach(() => useUIStore.setState({ activeOutputTab: 'olumi' } as never))
afterEach(() => {
  cleanup()
  resetRemovedQuestions()
  useProposalAsk.setState(useProposalAsk.getInitialState())
  useQuestionAsk.setState(useQuestionAsk.getInitialState())
  useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null, at: null })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, gone: null })
})

// Invented words in core's real shapes (benchmark round 0, 17 Nov: every first answer carries `first_answer` and its heading; later replies run
// 700 to 3,400 characters with up to 21 list items and no Why lines).
const LABEL = 'A first answer from your brief and general knowledge, written before the model. Not checked against the model.'
const HEADING = 'Olumi’s check against the model'
const OPENING = 'The tea room can open on Sundays if the extra staff cost is covered by at least thirty more covers a day, which nobody has counted yet.'
const FIRST = [
  LABEL, '', OPENING, '', 'What each side rests on:', '',
  '- Sunday walkers ask for tables and leave when the room is full.', '- Two of the staff have said they want one free weekend day.',
  '- The kitchen would need a second delivery on Saturday.', '- The landlord allows Sunday trading from spring.', '- A trial month would show the real count.',
  '', 'One middle path is to open for lunch only.', '', HEADING, '', 'The model holds the staff cost but not the extra covers, so it cannot yet say which way it falls.',
].join('\n')
const LATER_OPEN = 'Counting the turned-away walkers is the quickest way to size this.'
const ITEMS = ['Keep a tally by the door for four Sundays.', 'Note the time each group leaves.', 'Ask the bakery for a Saturday slot.', 'Check last spring’s takings.', 'Ask the two staff which day suits.', 'Price a lunch-only menu.']
const LATER_END = 'Bring the tally back and Olumi will put it on the covers card.'
const LATER = [LATER_OPEN, '', ...ITEMS.map((x) => `- ${x}`), '', LATER_END].join('\n')

describe('1. the proposal waits behind one foot-row chip', () => {
  it('a waiting proposal: its chip opens the existing collapsed review below the conversation; the change list waits for another press', () => {
    const view = golden('proposal'), p = view.proposal!
    const c = show(view)
    const top = q(c, 'view-chat-pinned')!, scroll = q(c, 'view-chat-scroll')!
    expect(top).toHaveAttribute('hidden')
    fireEvent.click(q(c, 'view-chat-foot-proposal')!)
    expect(top).not.toHaveAttribute('hidden')
    // CHANGED BY DESIGN (17 Nov, the calm panel): the pending proposal is one line at the thread's FOOT, below the thread and never inside it (was: above it).
    expect(before(scroll, top)).toBe(true) // below the thread, never over it
    expect(scroll.contains(top)).toBe(false)
    expect(qa(c, 'view-next-step')).toHaveLength(1) // ONE step on the panel
    const review = q(top, 'view-proposal-review')!
    expect(review.getAttribute('data-open')).toBe('false') // closed at rest
    expect(q(top, 'view-proposal-row')!.textContent).toBe(`${p.heading} · ${p.on}`) // core's words, exactly
    const approve = q(top, 'view-approve')!
    // CHANGED BY DESIGN (18 Nov, Paul: smallest possible buttons): Approve is a tick icon button; core's word is its name and hover, not drawn text.
    expect(approve.getAttribute('aria-label')).toContain(p.actions?.approve ?? 'Approve')
    expect(approve.querySelector('svg')).not.toBeNull()
    expect(approve.closest('[hidden]')).toBeNull() // in view at rest, not inside a hidden body
    expect(qa(top, 'view-set-aside')).toHaveLength(1) // CONTRAST to the readings row below: no reading waits, so Set aside is offered at rest
    expect(q(top, 'view-changes')).toBeNull() // the list is read on a press, never approved blind from it
    // Review draws the list under the same card, with Approve still there once.
    fireEvent.click(q(top, 'view-proposal-review-toggle')!)
    expect(review.getAttribute('data-open')).toBe('true')
    expect(q(top, 'view-changes')).not.toBeNull()
    expect(qa(c, 'view-approve')).toHaveLength(1)
  })

  // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  it('P2: the newest reply\'s move is one quiet reply link named with core\'s words', () => {
    const view = session('after-find-first'), k = view.chat.length - 1, next = view.chat[k]!.answer!.next
    expect([view.proposal, next.newest, typeof next.move]).toEqual([null, true, 'string']) // the fixture's own state, bound here
    const c = show(view, true)
    expect(q(c, 'view-chat-step')).toBeNull()
    expect(q(c, 'view-next-step')).toBeNull()
    const latest = q(c, 'view-chat-latest')!
    const footer = q(c, 'view-composer-footer')!
    const tap = q(latest, 'view-reply-next-move')!
    expect(tap).toHaveAccessibleName(next.label)
    expect(tap).toHaveClass('text-text-light', 'no-underline')
    const thread = q(c, 'view-chat-turns')!
    expect(q(thread, 'view-next-move')).toBeNull()
    expect(q(thread, 'view-composer-next-move')).toBeNull()
    expect(q(latest, 'view-chat-next')!.textContent).toBe(words(next.text))
    expect(qa(c, 'view-reply-next-move')).toHaveLength(1)
    expect(c.querySelectorAll(`[data-view="chat.${k}.answer.next.text.0.text"]`)).toHaveLength(1)
    expect(q(footer, 'view-reply-next-move')).toBeNull()
    // An older reply keeps its own next line, under it, with no tap.
    expect(c.querySelector('[data-view-turn="chat.0"] [data-testid="view-chat-next"]')).not.toBeNull()
  })

  // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  it('with a proposal waiting, the next step stays in the reply beside a quiet action', () => {
    const view = golden('proposal'), k = view.chat.length - 1
    const c = show(view, true)
    const latest = q(c, 'view-chat-latest')!
    expect(latest.querySelector(`[data-view="chat.${k}.answer.next.label"]`)?.textContent).toBe(view.chat[k]!.answer!.next.label)
    const tap = q(latest, 'view-reply-next-move')!
    expect(tap).toHaveAccessibleName(view.chat[k]!.answer!.next.label)
    expect(tap).toHaveClass('text-text-light', 'no-underline')
    expect(tap).not.toHaveClass('ok-icon-btn-primary')
    expect(q(c, 'view-chat-step')).toBeNull()
  })

  it('Olumi\'s readings wait for a choice: the closed card\'s filled button opens the review instead of approving blind', () => {
    const view = golden('proposal'), p = view.proposal!
    const marks = [{ what: 'Weekly visitors', status: 'Olumi read your message as 40 a week', title: 'From your words', reading: { id: 'r1' } }]
    const c = show({ ...view, proposal: { ...p, marks } } as unknown as View)
    const top = q(c, 'view-chat-pinned')!
    expect(q(top, 'view-approve')).toBeNull()
    // Line reviewer F4: core refuses a set-aside that leaves a carried reading unsettled (409), so it is not offered on the closed card either.
    expect(q(top, 'view-set-aside')).toBeNull()
    const review = q(top, 'view-review-changes')!
    expect(review).toHaveTextContent(REVIEW_CHANGES)
    fireEvent.click(review)
    expect(q(top, 'view-proposal-review')!.getAttribute('data-open')).toBe('true')
    expect(q(top, 'view-reading-0')).not.toBeNull() // the choice is now in front of the person
    expect(qa(c, 'view-approve')).toHaveLength(1) // and Approve with it, once
    expect(qa(c, 'view-set-aside')).toHaveLength(1) // and Set aside, where Keep the original can be sent with it
  })
})

describe('the pending proposal’s reply', () => {
  it('puts one Review icon in the matching reply’s facts, even with a newer turn', () => {
    const view = golden('proposal'), p = view.proposal!
    const c = show({ ...view, chat: [...view.chat, { ...view.chat[0]!, id: p.id + 1 }] })
    const turn = c.querySelector(`[data-view-turn="chat.${view.chat.findIndex((t) => t.id === p.id)}"]`)!
    // CHANGED BY DESIGN (P0): Review is an icon button in the facts row, before the version.
    const row = q(turn, 'view-reply-tools')!
    const button = q(row, 'view-chat-reply-review')!
    expect(qa(c, 'view-chat-reply-review')).toEqual([button])
    expect(button).toHaveAccessibleName(REVIEW_LABEL)
    expect(button.querySelector('svg')).not.toBeNull()
    expect(before(button, q(row, 'view-chat-version')!)).toBe(true)
  })

  it('does not draw a Review icon on the pending proposal’s turn when it has no answer', () => {
    const view = golden('proposal'), id = view.proposal!.id
    const chat = view.chat.map((t) => (t.id === id ? { ...t, answer: null } : t))
    const c = show({ ...view, chat })
    const turn = c.querySelector(`[data-view-turn="chat.${chat.findIndex((t) => t.id === id)}"]`)
    expect(turn).toBeInTheDocument()
    expect(q(c, 'view-chat-foot-proposal')).toBeVisible()
    expect(q(turn!, 'view-chat-reply-review')).toBeNull()
  })

  it('removes the original reply’s Review icon when the proposal is replaced or cleared', () => {
    const view = golden('proposal'), p = view.proposal!
    const c = show(view)
    expect(q(c, 'view-chat-reply-review')).not.toBeVisible() // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    act(() => useViewStore.setState({ view: { ...view, proposal: { ...p, id: p.id + 1 } } }))
    expect(q(c, 'view-chat-reply-review')).toBeNull()
    act(() => useViewStore.setState({ view: { ...view, proposal: null } }))
    expect(q(c, 'view-chat-reply-review')).toBeNull()
  })

  it('asks to review the pending proposal and opens its foot source and change list on a press', () => {
    const view = golden('proposal')
    const c = show(view)
    const foot = q(c, 'view-chat-foot-proposal')!
    expect(foot).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(q(c, 'view-chat-reply-review')!)
    expect(useProposalAsk.getState()).toEqual({ id: null, n: 1 })
    expect(foot).toHaveAttribute('aria-expanded', 'true')
    expect(q(c, 'view-proposal-review')).toHaveAttribute('data-open', 'true')
    expect(q(c, 'view-changes')).toBeVisible()
  })

  it('ignores a stale Review press and opens the displayed proposal when it is still pending', () => {
    const view = golden('proposal'), p = view.proposal!
    useUIStore.getState().setActiveOutputTab('diagnostics')
    const c = show(view)
    const chip = q(c, 'view-chat-reply-review')!

    act(() => {
      useViewStore.setState({ view: { ...view, proposal: { ...p, id: p.id + 1 } } })
      expect(q(c, 'view-chat-reply-review')).toBe(chip)
      fireEvent.click(chip)
    })
    expect(useProposalAsk.getState()).toEqual({ id: null, n: 0 })
    expect(useUIStore.getState().activeOutputTab).toBe('diagnostics')
    expect(q(c, 'view-proposal-review')).toHaveAttribute('data-open', 'false')
    expect(q(c, 'view-chat-foot-proposal')).toHaveAttribute('aria-expanded', 'false')

    cleanup()
    useUIStore.getState().setActiveOutputTab('diagnostics')
    const remounted = show(view)
    fireEvent.click(q(remounted, 'view-chat-reply-review')!)
    expect(useProposalAsk.getState().n).toBe(1)
    expect(useUIStore.getState().activeOutputTab).toBe('olumi')
    expect(q(remounted, 'view-proposal-review')).toHaveAttribute('data-open', 'true')
  })

  it('keeps the proposal row closed when the same View remounts after a served Review request', () => {
    const view = golden('proposal')
    const c = show(view)
    const foot = q(c, 'view-chat-foot-proposal')!
    fireEvent.click(q(c, 'view-chat-reply-review')!)
    expect(foot).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(foot)
    expect(foot).toHaveAttribute('aria-expanded', 'false')

    cleanup()
    const remounted = render(<ViewChat />).container
    expect(q(remounted, 'view-chat-foot-proposal')).toHaveAttribute('aria-expanded', 'false')
    expect(q(remounted, 'view-proposal-review')).toHaveAttribute('data-open', 'false')
  })

  it('opens the proposal row and change list on mount after a Review request from another tab', () => {
    const view = golden('proposal')
    useViewStore.setState({ view })
    useUIStore.getState().setActiveOutputTab('diagnostics')
    expect(askProposalReview()).toBe(true)
    expect(useUIStore.getState().activeOutputTab).toBe('olumi')

    const c = show(view)
    expect(q(c, 'view-chat-foot-proposal')).toHaveAttribute('aria-expanded', 'true')
    expect(q(c, 'view-proposal-review')).toHaveAttribute('data-open', 'true')
    expect(q(c, 'view-changes')).toBeVisible()
    expect(useProposalAsk.getState()).toEqual({ id: null, n: 1 })
  })

  it('clears a Review request when no proposal row is offered and leaves a later row closed', async () => {
    const view = golden('proposal'), id = view.proposal!.id
    const c = show({ ...view, proposal: null })
    expect(q(c, 'view-chat-foot-proposal')).toBeNull()
    act(() => useProposalAsk.setState({ id, n: 1 }))
    expect(useProposalAsk.getState()).toEqual({ id: null, n: 1 })

    act(() => useViewStore.setState({ view }))
    await waitFor(() => expect(q(c, 'view-chat-foot-proposal')).toBeInTheDocument())
    expect(q(c, 'view-chat-foot-proposal')).toHaveAttribute('aria-expanded', 'false')
    expect(q(c, 'view-proposal-review')).toHaveAttribute('data-open', 'false')
  })
})

it('keeps the in-flight turn’s name visible when the viewer has no id yet', () => {
  const view = golden('proposal'), member = view.members[0]!
  // The page can receive a name before core supplies ids.
  const c = show({ ...view, members: [member], you_id: null, turn: {
    job: 31, status: 'answering', said: view.chat[0]!.said, ask: 'message', by: member.name,
    by_id: null, words: null, started: '2026-11-25T12:00:00Z', at: '2026-11-25T12:00:00Z',
  } } as unknown as View)
  const name = q(q(c, 'view-chat-turn-job')!, 'view-said-by')!
  expect(name).toBeVisible()
  expect(name).not.toHaveClass('sr-only')
})

describe('2. the opening of each reply and its Full answer', () => {
  it('an older first answer with no lead unfolds Core’s label, opening, middle and full check', () => {
    const base = golden('proposal')
    const view = withAnswer(base, 0, { answer: [{ text: FIRST }], first_answer: { label: LABEL, heading: HEADING } } as Partial<Answer>)
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const c = show(view)
    fireEvent.click(q(c, 'view-chat-earlier')!.querySelector('button')!)
    const t0 = c.querySelector<HTMLElement>('[data-view-turn="chat.0"]')!
    expect(q(t0, 'view-reply-full-body')).not.toBeVisible()
    fireEvent.click(q(t0, 'view-reply-full')!.querySelector('button')!)
    expect(t0.querySelector('[data-reply-label]')?.textContent).toBe(LABEL)
    expect(t0.querySelector('[data-reply-opening]')?.textContent).toBe(OPENING)
    expect(t0.querySelector('[data-reply-heading]')?.textContent).toBe(HEADING) // the check always shows
    expect(t0).toHaveTextContent('The model holds the staff cost but not the extra covers')
    expect(t0).toHaveTextContent('What each side rests on:') // the middle at rest: no lead, nothing folded
    expect(t0).toHaveTextContent('A trial month would show the real count.')
    expect(q(t0, 'view-reply-fold')).toBeNull() // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  })

  it('a later reply with no lead shows the opening and unfolds every original list item and paragraph', () => {
    const base = golden('proposal'), k = base.chat.length - 1
    const c = show(withAnswer(base, k, { answer: [{ text: LATER }] }))
    const latest = q(c, 'view-chat-latest')!
    expect(latest.querySelector('[data-reply-opening]')?.textContent).toBe(LATER_OPEN)
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(q(latest, 'view-reply-full-body')).not.toBeVisible()
    fireEvent.click(q(latest, 'view-reply-full')!.querySelector('button')!)
    const shown = [...latest.querySelectorAll('[data-reply-list] > li')].map((li) => li.textContent)
    expect(shown).toEqual(ITEMS) // every item, in core's order (was the first REST_ITEMS behind a fold)
    expect(ITEMS.length).toBeGreaterThan(REST_ITEMS)
    expect(latest).toHaveTextContent('Bring the tally back and Olumi will put it on the covers card.')
    expect(q(latest, 'view-reply-fold')).toBeNull()
    // The short fallback uses the same Full answer disclosure.
    cleanup()
    const short = q(show(withAnswer(base, k, { answer: [{ text: 'Count the walkers first.\n\nThen we size the room.' }] })), 'view-chat-latest')!
    expect(q(short, 'view-reply-fold')).toBeNull()
    expect(q(short, 'view-reply-full-body')).toHaveTextContent('Then we size the room.') // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    // CONTRAST (the lead path): the same long reply WITH core's lead keeps the one "Full answer" disclosure, closed at rest.
    cleanup()
    const led = q(show(withAnswer(base, k, { answer: [{ text: LATER }], lead: { opening: 'Count the walkers first.', points: ['Then size the room.'] } } as Partial<Answer>)), 'view-chat-latest')!
    const toggle = q(led, 'view-reply-full')?.querySelector('button[aria-expanded]')
    expect([toggle?.textContent, toggle?.getAttribute('aria-expanded')]).toEqual(['Full answer', 'false'])
  })

  it('a cite keeps its number by its place in core\'s parts while the blocks before it are folded', () => {
    const base = golden('proposal')
    const cut = FIRST.indexOf('- A trial month would show the real count.') + '- A trial month would show the real count'.length
    expect(cut).toBeGreaterThan(100)
    // part 1 (a cite) sits in the folded list; part 3 (a cite) in core's check, which always shows.
    const answer = [{ text: FIRST.slice(0, cut) }, { cite: 'Trial note' }, { text: `.\n\n${HEADING}\n\nThe check rests on one source` }, { cite: 'Staff rota' }, { text: '.' }]
    const t0 = show(withAnswer(base, 0, { answer, first_answer: { label: LABEL, heading: HEADING } } as Partial<Answer>)).querySelector<HTMLElement>('[data-view-turn="chat.0"]')!
    expect(t0.querySelector('[data-view-cite="chat.0.answer.answer.1.cite"]')?.textContent).toBe('1') // drawn whole (no lead): its own place
    expect(t0.querySelector('[data-view-cite="chat.0.answer.answer.3.cite"]')?.textContent).toBe('2') // its own place, not 1
  })

  it('a line core opens with two to six hashes is a lead-in, hashes dropped, kept at rest with the opening; one hash or seven is words, as typed', () => {
    const base = golden('proposal'), k = base.chat.length - 1
    const text = ['## What to count first', LATER_OPEN, '', '# One hash stays as typed.', '', '####### Seven stay as typed.', '', ...ITEMS.map((x) => `- ${x}`)].join('\n')
    const latest = q(show(withAnswer(base, k, { answer: [{ text }] })), 'view-chat-latest')!
    const leadIn = latest.querySelector<HTMLElement>('[data-reply-lead-in]')!
    expect(leadIn.textContent).toBe('What to count first')
    expect(leadIn.querySelector(`[data-view="chat.${k}.answer.answer.0.text"]`)?.textContent).toBe('What to count first')
    expect(leadIn.className).toContain(lookType.heading) // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
    expect(latest.querySelectorAll('[data-reply-lead-in]')).toHaveLength(1)
    expect(latest.querySelector('[data-reply-opening]')?.textContent).toBe(LATER_OPEN) // the opening still shows at rest, under its lead-in
    expect(q(latest, 'view-reply-fold')).toBeNull() // no lead: drawn whole
    // CONTRAST: one hash, or seven, is the person-facing words as core wrote them.
    const paras = [...latest.querySelectorAll('[data-reply-para]')].map((p) => p.textContent)
    expect(paras).toContain('# One hash stays as typed.')
    expect(paras).toContain('####### Seven stay as typed.')
  })

  it('P2/P4: the reply\'s next step numbers its cites after the answer\'s; the Why lines (in the reply\'s one facts disclosure) follow the next step\'s', () => {
    const v = session('after-find-first'), k = v.chat.length - 1, t = v.chat[k]!
    const view = withAnswer(v, k, {
      answer: [{ text: 'An answer.' }, { cite: 'Answer source' }],
      next: { ...t.answer!.next, text: [{ text: 'Count the walkers.' }, { cite: 'Next source' }] },
      why: [[{ text: 'A reason.' }, { cite: 'Why source' }]],
    } as Partial<Answer>)
    const c = show(view)
    expect(q(c, 'view-next-step')).toBeNull() // no card at the top: the step is the reply's own
    const latest = q(c, 'view-chat-latest')!
    expect(latest.querySelector(`[data-view-cite="chat.${k}.answer.answer.1.cite"]`)?.textContent).toBe('1')
    expect(q(latest, 'view-chat-next')!.querySelector(`[data-view-cite="chat.${k}.answer.next.text.1.cite"]`)?.textContent).toBe('2')
    expect(latest.querySelector(`[data-view-cite="chat.${k}.answer.why.0.1.cite"]`), 'the Why lines wait behind the facts disclosure').toBeNull()
    fireEvent.click(q(latest, 'view-reply-rests')!)
    expect(latest.querySelector(`[data-view-cite="chat.${k}.answer.why.0.1.cite"]`)?.textContent).toBe('3')
  })

  // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
  it('uses the same body token for the opening sentence and the rest of each reply', () => {
    const base = golden('proposal'), k = base.chat.length - 1
    const withLead = (view: View, i: number, opening: string) => withAnswer(view, i, {
      answer: [{ text: LATER }], lead: { opening, points: ['Then size the room.'] },
    })
    const expectBodyType = (reply: HTMLElement, words: string) => {
      const opening = reply.querySelector('[data-testid="view-reply-lead"] [data-reply-opening]')
      expect(opening?.textContent).toBe(words)
      expect(reply.querySelectorAll('[data-reply-opening]')).toHaveLength(1)
      expect(opening).toHaveClass(lookType.body) // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
      expect(reply).toHaveClass(lookType.body)
      const full = q(reply, 'view-reply-full')!
      const body = q(full, 'view-reply-full-body')!
      expect(body).not.toBeVisible()
      fireEvent.click(full.querySelector('button')!)
      expect(body).toBeVisible()
      expect(reply.querySelector('[data-reply-opening]')).toBeNull()
      const paragraphs = [...body.querySelectorAll('[data-reply-para]')]
      const items = [...body.querySelectorAll('[data-reply-list] > li > span:first-child')]
      expect(paragraphs.map((p) => p.textContent)).toEqual([LATER_OPEN, LATER_END])
      expect(items.map((item) => item.textContent)).toEqual(ITEMS)
      for (const paragraph of paragraphs) expect(paragraph).toHaveClass(lookType.body) // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
    }
    const earlier = withLead(base, 0, LATER_OPEN)
    const short = show(withLead(earlier, k, LATER_OPEN))
    expectBodyType(q(q(short, 'view-chat-latest')!, 'view-chat-answer')!, LATER_OPEN)
    cleanup()
    const long = `${OPENING} It also depends on the weather.`
    const c = show(withLead(earlier, k, long))
    fireEvent.click(q(c, 'view-chat-earlier')!.querySelector('button')!)
    expectBodyType(q(q(c, 'view-chat-latest')!, 'view-chat-answer')!, long)
    expectBodyType(q(c.querySelector('[data-view-turn="chat.0"]')!, 'view-chat-answer')!, LATER_OPEN)
  })
})

describe('3 and 4. nothing said twice; one input for one thing', () => {
  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Panel-7-olumi-asks-sheet.dc.html: 24)
  it('draws the first figure question once with one editor and keeps later questions out of the panel', () => {
    const view = golden('bakery'), item = view.model!.run!.waits_on!.items.find((i) => i.edit !== null)!
    const trial = [{ id: item.id, title: 'What does the new oven cost?', edit: item.edit }, { id: 'flour_price', title: 'What does a sack of flour cost?', edit: null }]
    const c = show({ ...view, model: { ...view.model!, trial_questions: trial } } as unknown as View)
    expect(q(c, 'view-next-step'), 'the UI chooses no figure step of its own (system spec P2)').toBeNull()
    expect(q(c, 'next-figure-edit-' + item.id)).toBeNull()
    // CHANGED BY DESIGN (asks quiet-row variant, DL 4 Dec; for Paul's pick)
    fireEvent.click(q(c, 'view-question-toggle')!)
    expect(c.querySelectorAll(`[data-question-id="${item.id}"]`)).toHaveLength(1)
    expect(q(c, 'view-model-question-text')).toHaveTextContent(trial[0]!.title)
    expect(c.querySelectorAll('[data-question-id="flour_price"]')).toHaveLength(0)
  })
})

describe('5 and 6. no form unless asked; the composer keeps its tools', () => {
  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Main.dc.html: 153)
  it('the commitment form opens only on its own press', async () => {
    const c = show(session('after-find-first'))
    expect(q(c, 'commit-form-action')).toBeNull()
    expect(q(c, 'commit-form-open'), 'no foot text button').toBeNull()
    const open = q(render(<ViewComposer />).container, 'view-next-record')
    expect(open).not.toBeNull()
    await act(async () => { fireEvent.click(open!) })
    expect(q(c, 'commit-form-action')).not.toBeNull() // CONTRAST: asked for, it opens
  })

  it('the composer keeps its four method icons and the ⋯ menu beside Send', () => {
    useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: session('after-find-first').id, view: session('after-find-first'), status: 'ready', error: null, stale: false, at: null })
    const c = render(<ViewComposer />).container
    expect(['assumption', 'opposite', 'disconfirming', 'outside'].map((k) => q(c, `view-composer-method-${k}`) !== null)).toEqual([true, true, true, true])
    expect(q(c, 'view-actions-button')).not.toBeNull()
    expect(q(c, 'view-composer-send')).not.toBeNull()
  })
})


describe('the conversation ends at its newest turn', () => {
  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Panel-7: one block)
  it('D3b focuses the requested question in the single inline block, including after removal', () => {
    const view = golden('proposal')
    const firstQuestion = { id: 'training', text: 'How long does training take?', about: null, role: null, unit: null }
    const requested = { id: 'deadline', text: 'Is 31 March your deadline?' }
    const c = show({
      ...view,
      turn: null,
      model: {
        ...view.model!,
        edit_base: 7,
        trial_questions: [],
        questions: [firstQuestion, {
          ...requested, about: null, role: 'due', unit: 'day',
          choices: [{ id: 'c1', label: '31 March', value: 90 }, { id: 'c2', label: 'Something else', value: null }],
        }],
      },
    })
    const block = q(c, 'view-model-question')!
    expect(block).toBeVisible()
    expect(q(c, 'view-chat-foot-asks')).toBeNull()
    // CHANGED BY DESIGN (asks quiet-row variant, DL 4 Dec; for Paul's pick)
    const toggle = q(block, 'view-question-toggle')!
    expect(toggle).toHaveAccessibleName(`Olumi asks ${firstQuestion.text}`)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    act(() => useQuestionAsk.setState(({ n }) => ({ key: `q:${requested.id}`, n: n + 1 })))

    expect(qa(c, 'view-model-question')).toEqual([block])
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(q(block, 'view-model-question-text')).toHaveTextContent(requested.text)
    expect(c).not.toHaveTextContent(firstQuestion.text)
    const answer = block.querySelector('[data-choice="c1"]')
    expect(answer).toHaveTextContent('31 March')
    expect(answer).toHaveFocus()

    fireEvent.click(q(block, 'view-question-remove')!)
    expect(q(c, 'view-model-question')).toBeNull()

    act(() => useQuestionAsk.setState(({ n }) => ({ key: `q:${requested.id}`, n: n + 1 })))

    const restored = q(c, 'view-model-question')!
    expect(qa(c, 'view-model-question')).toEqual([restored])
    expect(q(restored, 'view-model-question-text')).toHaveTextContent(requested.text)
    expect(restored.querySelector('[data-choice="c1"]')).toHaveFocus()
  })

  // CHANGED BY DESIGN (AI panel P2, Paul 3 Dec; board Main.dc.html: 149)
  it('the newest reply ends the turns, followed by Olumi asks, with proposal and note closed at the foot', async () => {
    const view = golden('proposal')
    const c = show({ ...view, turn: null, model: { ...view.model!, trial_questions: [], questions: [], coaching_questions: ['What evidence is missing?'] } })
    const scroll = q(c, 'view-chat-scroll')!, turns = q(c, 'view-chat-turns')!, latest = q(c, 'view-chat-latest')!
    const block = q(c, 'view-model-question')!
    expect(scroll.contains(block)).toBe(true)
    expect(before(turns, block)).toBe(true)
    expect(scroll.firstElementChild!.lastElementChild).toBe(block)
    expect(turns.lastElementChild).toBe(latest)
    expect(latest.querySelector('[data-testid="view-chat-answer"]')).not.toBeNull()
    expect(q(c, 'view-chat-foot-note')).toBeNull()
    // The existing portal supplies the note after the chat has mounted.
    const slot = c.querySelector<HTMLElement>(`[${VIEW_NOTE_SLOT}]`)!
    const note = document.createElement('section')
    note.textContent = 'A note from the existing canvas surface'
    act(() => { slot.append(note) })
    await waitFor(() => expect(q(c, 'view-chat-foot-note')).not.toBeNull())
    const row = q(c, 'view-chat-foot-row')!
    for (const id of ['proposal', 'note']) {
      const chip = q(c, `view-chat-foot-${id}`)!
      expect(row.contains(chip)).toBe(true)
      expect(chip).toHaveAttribute('aria-expanded', 'false')
    }
    expect(q(c, 'view-chat-pinned')).toHaveAttribute('hidden')
    expect(q(c, 'view-next-step')).not.toBeVisible()
    expect(q(c, 'view-chat-foot-asks')).toBeNull()
    expect(scroll.contains(slot)).toBe(false)
    // A later saved reply still goes last, even while supporting material is present.
    const last = view.chat[view.chat.length - 1]!
    act(() => useViewStore.setState({ view: { ...view, turn: null, chat: [...view.chat, { ...last, id: last.id + 1000, said: 'A later message' }] } }))
    expect(turns.lastElementChild).toBe(q(c, 'view-chat-latest'))
    expect(scroll.firstElementChild!.lastElementChild).toBe(block)
  })
})
