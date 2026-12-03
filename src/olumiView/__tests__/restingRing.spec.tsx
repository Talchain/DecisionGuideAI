/**
 * Coaching on its card (track 4 step 2, DL 7 Nov: "when a coaching move names a record, highlight that card, so Olumi and the canvas act
 * as one partner"): the newest reply's next step keeps the cards it names lit at rest (ring.ts), with no new words and no second Olumi
 * badge. Fixture: core's s_ce285b3617bb golden, whose newest reply names three of its cards and whose earlier reply names records that are
 * not cards. Every expectation is read from the View and bound by card id, never a count alone.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { View } from '../client'
import { useViewStore } from '../store'
import { useCanvasStore } from '../../canvas/store'
import { ViewComposer, ViewConversation, ViewChat } from '../ViewChat'
import { endRing, restRing } from '../ring'
import { nextCardsOf } from '../layout'

const golden: View = JSON.parse(readFileSync(path.resolve('src/olumiView/golden/s_ce285b3617bb.view.json'), 'utf8'))
const LAST = golden.chat.length - 1
const NAMED: readonly string[] = golden.chat[LAST]!.answer!.next.about
const OTHER = 'not_named_card'

const nodeEl = (id: string) => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!
const lit = () => Array.from(document.querySelectorAll('.react-flow__node.v10-lit'), (e) => e.getAttribute('data-id') ?? '').sort()
const sorted = (a: readonly string[]) => [...a].sort()
/** The golden's chat with its newest (and, optionally, earliest) reply naming other records; nothing else changes. */
function chatWith(newest: readonly string[] | null, earliest: readonly string[] | null = null): View['chat'] {
  const c = structuredClone(golden.chat)
  if (newest !== null) c[LAST]!.answer!.next.about = [...newest]
  if (earliest !== null) c[0]!.answer!.next.about = [...earliest]
  return c
}

beforeEach(() => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: 's_000000000001', view: golden, error: null, status: 'ready' })
  for (const id of [...NAMED, OTHER]) document.body.insertAdjacentHTML('beforeend', `<div class="react-flow__node" data-id="${id}"></div>`)
})
afterEach(() => {
  cleanup()
  restRing([]); endRing()
  useViewStore.setState({ uuid: null, sid: null, view: null, error: null, status: 'none' })
  useCanvasStore.setState({ olumiAttention: null } as never)
  document.body.innerHTML = ''
})

describe('coaching on its card: the newest reply\'s next step keeps the cards it names lit', () => {
  it('draws the next-step outline flush with the card frame', () => {
    const css = readFileSync(path.resolve('src/index.css'), 'utf8')
    const rule = css.match(/\[data-presentation="v10"\] \.react-flow__node\.v10-lit\s*\{([^}]*)\}/)?.[1]
    expect(rule).toMatch(/\boutline-offset:\s*0px\s*;/)
  })

  it('catch: at rest, with no pointer or focus, exactly the cards core\'s newest next step names are lit; the line is core\'s', () => {
    expect(NAMED.length).toBeGreaterThan(1)
    const { container } = render(<><ViewConversation chat={golden.chat} /><ViewComposer /></>)
    expect(lit()).toEqual(sorted(NAMED))
    expect(nodeEl(OTHER).classList.contains('v10-lit')).toBe(false)
    // CHANGED BY DESIGN (panel system P2, round 3): the newest reply's next step is drawn ONCE, at the end of that reply (core's label and words),
    // and there is no Next step card at the top and no "From my last reply" card. Was: one card at the top, not under the reply.
    const next = golden.chat[LAST]!.answer!.next
    expect(container.querySelectorAll(`[data-view-turn="chat.${LAST}"] [data-testid="view-chat-next"]`)).toHaveLength(1)
    expect(container.querySelector('[data-testid="view-last-reply-text"]')).toBeNull()
    cleanup()
    const panel = render(<><ViewChat /><ViewComposer /></>).container
    expect(panel.querySelector('[data-testid="view-next-step"]')).toBeNull()
    const line = panel.querySelector<HTMLElement>('[data-testid="view-chat-latest"] [data-testid="view-chat-next"]')!
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const tap = panel.querySelector<HTMLElement>('[data-testid="view-chat-latest"] [data-testid="view-reply-next-move"]')!
    expect(tap.textContent).toBe(next.label)
    expect(line.textContent).not.toContain(next.label)
    expect(line.textContent).toContain(next.text.map((p) => ('text' in p ? p.text : '')).join('').trim().slice(0, 40))
  })

  it('pointing at an earlier reply\'s next step lights exactly its cards; leaving restores the newest reply\'s, by hover and by keyboard', () => {
    const { container } = render(<ViewConversation chat={chatWith(null, [OTHER])} />)
    // Re-pinned (UI recovery witness row 11, DL 10 Nov): the chat is a thread again. Was: the earlier reply lived inside view-chat-earlier.
    const earlier = container.querySelector<HTMLElement>('[data-view-turn="chat.0"] [data-testid="view-chat-next"]')!
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    fireEvent.click(container.querySelector('[data-testid="view-chat-earlier"] button')!)
    fireEvent.click(earlier.closest('[data-testid="view-reply-full"]')!.querySelector('button')!)
    fireEvent.mouseEnter(earlier)
    expect(lit()).toEqual([OTHER])
    fireEvent.mouseLeave(earlier)
    expect(lit()).toEqual(sorted(NAMED))
    fireEvent.focus(earlier)
    expect(lit()).toEqual([OTHER])
    fireEvent.blur(earlier)
    expect(lit()).toEqual(sorted(NAMED))
  })

  it('a re-render that rewrites a card\'s class (as React Flow does on select or drag) does not lose the ring', async () => {
    render(<ViewConversation chat={golden.chat} />)
    nodeEl(NAMED[0]!).className = 'react-flow__node'
    await waitFor(() => expect(lit()).toEqual(sorted(NAMED)))
  })

  it('one focus per screen: a card the person selects, or the card Olumi\'s note is open on, steps out of the ring; the others stay', async () => {
    render(<ViewConversation chat={golden.chat} />)
    nodeEl(NAMED[1]!).classList.add('selected')
    await waitFor(() => expect(lit()).toEqual(sorted(NAMED.filter((id) => id !== NAMED[1]))))
    nodeEl(NAMED[1]!).classList.remove('selected')
    await waitFor(() => expect(lit()).toEqual(sorted(NAMED)))
    // a V11 view chip open on a card (v11-build marks its node `v11-open`): the open view is the one focus, so the whole resting ring
    // steps out while it is open (UI ruling 7 Nov), and comes back when it closes
    nodeEl(NAMED[0]!).classList.add('v11-open')
    await waitFor(() => expect(lit()).toEqual([]))
    nodeEl(NAMED[0]!).classList.remove('v11-open')
    await waitFor(() => expect(lit()).toEqual(sorted(NAMED)))
    act(() => { useCanvasStore.setState({ olumiAttention: { nodeIds: [NAMED[2]!] } } as never) })
    await waitFor(() => expect(lit()).toEqual(sorted(NAMED.filter((id) => id !== NAMED[2]))))
  })

  it('a new reply replaces the ring; one that names nothing clears it and its line takes no focus; leaving the page clears it', () => {
    const { container, rerender, unmount } = render(<ViewConversation chat={golden.chat} />)
    rerender(<ViewConversation chat={chatWith([OTHER])} />)
    expect(lit()).toEqual([OTHER])
    rerender(<ViewConversation chat={chatWith([])} />)
    expect(lit()).toEqual([])
    // P2: the newest reply's line is drawn under it, and naming nothing it takes no focus.
    const none = container.querySelector('[data-testid="view-chat-latest"] [data-testid="view-chat-next"]')!
    expect(none).not.toBeNull()
    expect(none.hasAttribute('tabindex')).toBe(false)
    rerender(<ViewConversation chat={golden.chat} />)
    expect(lit()).toEqual(sorted(NAMED))
    unmount()
    expect(lit()).toEqual([])
  })

  it('an earlier reply\'s line takes focus exactly when it names cards or records; the newest reply\'s, drawn under it, by the same rule', () => {
    const named = render(<ViewConversation chat={golden.chat} />).container.querySelector('[data-view-turn="chat.0"] [data-testid="view-chat-next"]')!
    expect(golden.chat[0]!.answer!.next.about.length, 'precondition: the earlier reply names records').toBeGreaterThan(0)
    expect(named.getAttribute('tabindex')).toBe('0')
    cleanup()
    const none = render(<ViewConversation chat={chatWith(null, [])} />).container
    expect(none.querySelector('[data-view-turn="chat.0"] [data-testid="view-chat-next"]')!.hasAttribute('tabindex')).toBe(false)
    expect(none.querySelector(`[data-view-turn="chat.${LAST}"] [data-testid="view-chat-next"]`)!.getAttribute('tabindex')).toBe('0')
  })

  it('fails closed: a record that is no card lights nothing and never throws; a card named twice is lit once (the one adapter)', () => {
    render(<ViewConversation chat={chatWith(['no_such_card', NAMED[0]!, NAMED[0]!])} />)
    expect(lit()).toEqual([NAMED[0]])
    expect(nextCardsOf({ about: ['a', 'a', 'b'] })).toEqual(['a', 'b'])
    // the golden's earlier reply names records that are not cards: they light nothing at rest
    expect(golden.chat[0]!.answer!.next.about.every((id) => !NAMED.includes(id))).toBe(true)
  })

  it('no new words: the conversation reads the same with the ring on as with it off, and recommends nothing', () => {
    // V12: the visible "About <card> on the canvas" chip is the one added line (v12/chat/AboutChip); everything else must read the same.
    const words = (c: HTMLElement) => { c.querySelectorAll('[data-testid="view-about-chips"]').forEach((e) => e.remove()); return c.textContent }
    const on = words(render(<ViewConversation chat={golden.chat} />).container)
    cleanup()
    const off = words(render(<ViewConversation chat={chatWith([])} />).container)
    expect(on).toBe(off)
    expect(on).not.toMatch(/\b(best|winner|recommend)/i)
  })
})
