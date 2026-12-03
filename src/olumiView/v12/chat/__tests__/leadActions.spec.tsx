/** The compact reply shows one executable action and preserves the other typed actions in Full answer. */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render } from '@testing-library/react'
vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
vi.mock('../../../reasoning/tabRing', async (orig) => ({ ...(await orig<typeof import('../../../reasoning/tabRing')>()), pressCard: vi.fn() }))
import { setPagePerson } from '../../../../olumiCore/team/api'
import { useMe } from '../../../../olumiCore/me'
import type { View, ViewTurn } from '../../../client'
import { useViewStore } from '../../../store'
import { useUIStore } from '../../../../stores/uiStore'
import { ViewChat, useViewChat } from '../../../ViewChat'
import { leadOf } from '../../../early'
import { pressCard } from '../../../reasoning/tabRing'
import { tipOf } from '../../../__tests__/tipHelpers'
import { ReplyLead } from '../ReplyLead'

const golden = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/golden', `${n}.view.json`), 'utf8'))
type Answer = NonNullable<ViewTurn['answer']>
const withTurn = (v: View, i: number, a: Partial<Answer>): View =>
  ({ ...v, chat: v.chat.map((t, j) => (j === i && t.answer !== null ? { ...t, answer: { ...t.answer, ...a } } : t)) })
const show = (view: View) => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  return render(<ViewChat />).container
}
const q = (c: ParentNode, id: string) => c.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

const FULL = 'A later reply in two paragraphs.\n\nIts second paragraph.'
const LEAD = { opening: 'Sunday opening pays only if about thirty more covers come in. Nobody has counted them yet.', points: ['Count turned-away walkers for four Sundays.', 'Ask the two staff which day suits them.'] }
const AT = 'chat.0.answer.lead.actions'

let base: View, card: string
beforeEach(() => {
  base = golden('proposal')
  card = base.model!.cards[0]!.id
  useUIStore.setState({ activeOutputTab: 'olumi' } as never)
  setPagePerson(null); useMe.setState({ me: { id: '7', name: 'Ada' } } as never)
  vi.mocked(pressCard).mockClear()
})
afterEach(() => {
  cleanup(); setPagePerson(null); useMe.setState({ me: null } as never)
  useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null, stale: false, at: null })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, gone: null })
})
const turn = (actions: unknown, lead: Record<string, unknown> = LEAD) => show(withTurn(base, 0, { answer: [{ text: FULL }], lead: { ...lead, ...(actions === undefined ? {} : { actions }) } } as Partial<Answer>)).querySelector<HTMLElement>('[data-view-turn="chat.0"]')!
const act = (text: string, on: unknown, basis = 'Because it was said.') => ({ text, on, basis })

describe('a pending reply lead\'s status', () => {
  const STATUS = 'Two staffing changes are ready for your review.'
  const STATUS_LEAD = { opening: 'The proposal changes the specialist’s timing and contribution.', points: [] }
  const statusLines = (container: ParentNode) => container.querySelectorAll('[data-testid="view-lead-status"]')
  const pending = (lead: Record<string, unknown> = { ...STATUS_LEAD, status: STATUS }) => {
    const i = base.chat.findIndex((t) => t.id === base.proposal!.id)
    const answer = base.chat[i]!.answer!
    const container = show(withTurn(base, i, { answer: [...answer.answer, { text: '\n\n' }, { text: STATUS }], lead } as Partial<Answer>))
    const at = `chat.${i}`
    const turn = container.querySelector<HTMLElement>(`[data-view-turn="${at}"]`)!
    return { container, turn, at }
  }

  it('draws Core’s status first in the closed lead and keeps Review inside Full answer', () => {
    const { container, turn, at } = pending()
    const lines = statusLines(container)
    expect(lines).toHaveLength(1)
    const line = lines[0]!
    expect(line.textContent).toBe(STATUS)
    expect(line).toHaveAttribute('data-view', `${at}.answer.lead.status`)
    expect(q(turn, 'view-reply-lead')!.firstElementChild).toBe(line)
    expect(line.nextElementSibling).toHaveAttribute('data-reply-opening')
    expect(q(turn, 'view-reply-full')?.querySelector('button[aria-expanded]')).toHaveAttribute('aria-expanded', 'false')
    expect(q(turn, 'view-chat-reply-review')).not.toBeVisible() // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    cleanup()

    for (const status of [undefined, null, '', 7]) {
      const lead = status === undefined ? STATUS_LEAD : { ...STATUS_LEAD, status }
      expect(statusLines(pending(lead).container)).toHaveLength(0)
      const parsed = leadOf({ lead })
      expect(parsed).toMatchObject(STATUS_LEAD)
      expect(parsed).not.toHaveProperty('status')
      cleanup()
    }
  })

  it('removes the promoted status on open, restores it first on close, and exposes Review while Full answer is open', () => {
    const { container, turn } = pending()
    expect(statusLines(container)).toHaveLength(1)
    expect(q(turn, 'view-chat-reply-review')).not.toBeVisible() // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const detail = q(turn, 'view-reply-full')!
    const toggle = detail.querySelector('button[aria-expanded]')!

    fireEvent.click(toggle)
    expect(statusLines(container)).toHaveLength(0)
    expect(q(detail, 'view-reply-full-body')).toHaveTextContent(STATUS)
    expect(q(turn, 'view-chat-reply-review')).toBeVisible()

    fireEvent.click(toggle)
    const lines = statusLines(container)
    expect(lines).toHaveLength(1)
    expect(lines[0]!.textContent).toBe(STATUS)
    expect(q(turn, 'view-reply-lead')!.firstElementChild).toBe(lines[0])
    expect(q(turn, 'view-chat-reply-review')).not.toBeVisible() // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  })

  it('promotes only with fold content and explicit opt-in', () => {
    expect(statusLines(pending().container)).toHaveLength(1)
    cleanup()

    const { container, turn } = pending({
      opening: 'I have changed when the specialist starts and what they add.',
      points: [STATUS],
      status: STATUS,
    })
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(statusLines(container)).toHaveLength(1)
    expect(q(turn, 'view-reply-lead')).toHaveTextContent('I have changed when the specialist starts and what they add.')
    expect(q(turn, 'view-reply-full')).not.toBeNull()
    expect(q(turn, 'view-chat-answer')).toHaveTextContent(STATUS)
    cleanup()

    const lead = { ...STATUS_LEAD, status: STATUS }
    const empty = render(<ReplyLead lead={lead} at="chat.0.answer" promote />).container
    expect(statusLines(empty)).toHaveLength(0)
    expect(q(empty, 'view-reply-full')).toBeNull()
    cleanup()

    const folded = render(<ReplyLead lead={lead} at="chat.0.answer"><p>{STATUS}</p></ReplyLead>).container
    expect(statusLines(folded)).toHaveLength(0)
    expect(q(folded, 'view-reply-full')).not.toBeNull()
  })
})

describe('K1 lead.not_held (core c918fe31)', () => {
  const NH = 'Not in your model: 210 pupils, 120 seats.'
  it('keeps the original not-held line in Full answer', () => {
    const t = turn([act('Count the walkers.', { record: card })], { ...LEAD, not_held: NH })
    const line = q(t, 'view-lead-not-held')!
    expect([line.textContent, line.classList.contains('text-text-light'), t.querySelectorAll('[data-testid="view-lead-not-held"]').length]).toEqual([NH, true, 1])
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(q(t, 'view-reply-full-body')).toContainElement(line)
    expect(q(t, 'view-reply-lead-points')).not.toHaveTextContent(NH)
  })
  it('a lead that says the whole answer still includes Core’s not-held line once; CONTRAST: absent or empty, nothing', () => {
    const same = show(withTurn(base, 0, { answer: [{ text: LEAD.opening as string }, ...((LEAD.points as string[]).map((p) => ({ text: p })))], lead: { ...LEAD, not_held: NH } } as Partial<Answer>))
    expect([...same.querySelectorAll('[data-testid="view-lead-not-held"]')].map((e) => e.textContent)).toEqual([NH])
    cleanup()
    for (const nh of [undefined, '', '  ']) { const t = turn(undefined, { ...LEAD, ...(nh === undefined ? {} : { not_held: nh }) }); expect(q(t, 'view-lead-not-held')).toBeNull(); cleanup() }
  })
})

describe('a reply lead\'s actions', () => {
  it('draws one linked action after Full answer and retains the other action’s Core words inside', () => {
    const t = turn([act('Count the walkers.', { record: card }), act('Ask the staff.', { world: true })])
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const order = [t.querySelector('[data-reply-opening]')!, q(t, 'view-reply-lead-points')!, q(t, 'view-reply-full')!, t.querySelector('[data-lead-action-card]')!]
    for (let k = 0; k + 1 < order.length; k++) expect(before(order[k]!, order[k + 1]!), `order ${k}`).toBe(true)
    expect([0, 1].map((i) => t.querySelector(`[data-view="${AT}.${i}.text"]`)?.textContent)).toEqual(['Count the walkers.', 'Ask the staff.'])
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(q(t, 'view-reply-full-body')).toContainElement(t.querySelector('[data-lead-action="world"]'))
    expect(q(t, 'view-reply-full-body')).not.toContainElement(t.querySelector('[data-lead-action-card]'))
    expect(t.querySelector('[data-view="chat.0.answer.lead.opening"]')?.textContent).toBe(LEAD.opening)
    expect(t.querySelector('[data-view="chat.0.answer.lead.points.1"]')?.textContent).toBe(LEAD.points[1])
  })

  it('draws at most three, in core\'s order', () => {
    const t = turn([1, 2, 3, 4, 5].map((n) => act(`Step ${n}.`, { record: card })))
    expect([0, 1, 2, 3].map((i) => t.querySelector(`[data-view="${AT}.${i}.text"]`)?.textContent ?? null)).toEqual(['Step 1.', 'Step 2.', 'Step 3.', null])
  })

  it('drops a malformed item: an `on` that is none of the three shapes, two shapes at once, a world that is not true, missing words or basis; the well-formed rest stay in order', () => {
    const t = turn([
      act('No shape.', {}), act('Two shapes.', { record: card, world: true }), act('World is false.', { world: false }), act('Empty record.', { record: '' }),
      { text: 'No basis.', on: { world: true } }, { on: { world: true }, basis: 'x' }, act('', { world: true }), 'text', null,
      act('Good one.', { finding: card }), act('Good two.', { world: true }),
    ])
    expect([0, 1, 2].map((i) => t.querySelector(`[data-view="${AT}.${i}.text"]`)?.textContent ?? null)).toEqual(['Good one.', 'Good two.', null])
    expect(leadOf({ lead: { ...LEAD, actions: [act('Only.', { world: true })] } })?.actions).toEqual([act('Only.', { world: true })])
  })

  it('a record action selects its card by the chat\'s one existing mechanism (pressCard); a finding action reaches the card it rests on the same way. CONTRAST: a world action has no link', () => {
    const t = turn([act('Count the walkers.', { record: card }), act('Read the finding.', { finding: card }), act('Ask the staff.', { world: true })])
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const lines = [0, 1, 2].map((i) => t.querySelector<HTMLElement>(`[data-view="${AT}.${i}.text"]`)!.closest<HTMLElement>('[data-lead-action]')!)
    expect(lines.map((l) => l.getAttribute('data-lead-action'))).toEqual(['card', 'card', 'world'])
    const buttons = lines.slice(0, 2).map((line) => line.querySelector<HTMLButtonElement>('[data-lead-action-card]')!)
    expect(buttons.map((b) => b.tagName)).toEqual(['BUTTON', 'BUTTON'])
    fireEvent.click(buttons[0]!)
    expect(vi.mocked(pressCard).mock.calls).toEqual([[card]])
    fireEvent.click(q(t, 'view-reply-full')!.querySelector('button')!) // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    fireEvent.click(buttons[1]!)
    expect(vi.mocked(pressCard).mock.calls).toEqual([[card], [card]])
    expect([lines[2]!.querySelector('button, a'), lines[2]!.querySelector('[data-lead-action-card]')]).toEqual([null, null])
    fireEvent.click(lines[2]!.querySelector('[data-view]')!)
    expect(vi.mocked(pressCard)).toHaveBeenCalledTimes(2)
  })

  it('a finding action whose id matches no card is plain words with the basis Tip, never a link to another finding\'s figure. CONTRAST: one that matches a card is a button', async () => {
    const t = turn([act('Read the finding.', { finding: 'no-such-card' }, 'It rests on nothing drawn.'), act('Read the other.', { finding: card })])
    const [lost, found] = [...t.querySelectorAll<HTMLElement>('[data-lead-action]')]
    expect([lost!.getAttribute('data-lead-action'), lost!.querySelector('[data-lead-action-card]'), lost!.querySelector('button')]).toEqual(['plain', null, null])
    fireEvent.click(q(t, 'view-reply-full')!.querySelector('button')!) // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(await tipOf(lost!.querySelector<HTMLElement>('[data-view]')!)).toBe('It rests on nothing drawn.')
    expect(found!.getAttribute('data-lead-action')).toBe('card')
    fireEvent.click(lost!.querySelector('[data-view]')!)
    expect(vi.mocked(pressCard)).not.toHaveBeenCalled()
  })

  // CHANGED BY DESIGN (DL 20 Nov, slice-3 proof at 1232): the world action's basis is read at rest, a quiet line under its words, so the mark beside it is decorative.
  it('a world action keeps Olumi’s mark and Core’s basis in Full answer; a linked one keeps its basis in the Tip', () => {
    // Core's own basis (slice 3 on trial28: "Olumi's general suggestion, not from this model."), never the UI's.
    const BASIS = 'Olumi’s general suggestion, not from this model.'
    const t = turn([act('Count the walkers.', { record: card }), act('Ask the staff.', { world: true }, BASIS)])
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const linked = t.querySelector<HTMLElement>('[data-lead-action="card"]')!
    const world = t.querySelector<HTMLElement>('[data-lead-action="world"]')!
    const line = world!.querySelector<HTMLElement>('[data-view$=".basis"]')
    expect([line?.textContent, line?.classList.contains('text-text-light'), world!.querySelector('svg') !== null]).toEqual([BASIS, true, true])
    expect(linked!.querySelector('[data-view$=".basis"]')).toBeNull()
  })

  // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  it('uses a grey registry icon and an unadorned focusable action link', () => {
    const t = turn([act('Count the walkers.', { record: card })])
    const button = t.querySelector('[data-lead-action-card]')!
    expect(button).toHaveClass('text-text-light', 'no-underline', 'focus-visible:outline')
    const mark = button.querySelector('[aria-hidden="true"]')
    expect(mark?.querySelector('svg.lucide-locate-fixed')).toBeInTheDocument()
    expect(button.textContent).toBe('Count the walkers.')
  })

  it('a linked line\'s basis is the one Tip on its words; a world line’s is said once; never a native title', async () => {
    const t = turn([act('Count the walkers.', { record: card }, 'It rests on the walker count.'), act('Ask the staff.', { world: true }, 'General practice, not from the model.')])
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    const linked = t.querySelector<HTMLElement>('[data-lead-action="card"]')!
    const world = t.querySelector<HTMLElement>('[data-lead-action="world"]')!
    expect(await tipOf(linked!.querySelector<HTMLElement>('[data-lead-action-card]')!)).toBe('It rests on the walker count.')
    expect(world!.textContent!.split('General practice, not from the model.').length - 1, 'said once').toBe(1)
    expect(t.querySelectorAll('[data-lead-action] [title], [data-lead-action][title]')).toHaveLength(0)
  })

  it('nothing is drawn for actions when absent or empty, and the reply is as before (points, opening, closed fold)', () => {
    for (const actions of [undefined, [], 'nope', [act('Bad.', {})]]) {
      const t = turn(actions)
      expect([q(t, 'view-reply-lead-actions'), t.querySelector('[data-lead-action]'), t.querySelector('[data-view*="lead.actions"]')], String(JSON.stringify(actions))).toEqual([null, null, null])
      expect([q(t, 'view-reply-lead-points') !== null, t.querySelector('[data-reply-opening]')?.textContent, q(t, 'view-reply-full') !== null]).toEqual([true, LEAD.opening, true])
      expect(leadOf({ lead: { ...LEAD, ...(actions === undefined ? {} : { actions }) } })).toEqual(LEAD)
      cleanup()
    }
  })
})
