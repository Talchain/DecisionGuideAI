/** The compact reply keeps Core’s lead, supporting words and complete folded answer. */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import { setPagePerson } from '../../../../olumiCore/team/api'
import { useMe } from '../../../../olumiCore/me'
import type { View, ViewTurn } from '../../../client'
import { useViewStore } from '../../../store'
import { useUIStore } from '../../../../stores/uiStore'
import { ViewChat, useViewChat } from '../../../ViewChat'
import { floorOf, leadOf } from '../../../early'
import { FULL_ANSWER, ReplyLead } from '../ReplyLead'
import { lookType } from '../../../../styles/typography'

it('opens the full answer by its button and keeps the fold and body hooks', () => {
  const { getByTestId } = render(
    <ReplyLead lead={{ opening: 'The short answer.', points: [] }} at="chat.0.answer">
      The full reply.
    </ReplyLead>,
  )
  const fold = getByTestId('view-reply-full')
  const body = getByTestId('view-reply-full-body')
  const toggle = within(fold).getByRole('button', { name: FULL_ANSWER })

  expect(fold).toContainElement(body)
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(body).not.toBeVisible()

  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(getByTestId('view-reply-full')).toBe(fold)
  expect(getByTestId('view-reply-full-body')).toBe(body)
  expect(body).toBeVisible()
  expect(body).toHaveTextContent('The full reply.')
})

const golden = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/golden', `${n}.view.json`), 'utf8'))
type Answer = NonNullable<ViewTurn['answer']>
const withTurn = (v: View, i: number, a: Partial<Answer>, over: Record<string, unknown> = {}): View =>
  ({ ...v, chat: v.chat.map((t, j) => (j === i && t.answer !== null ? { ...t, ...over, answer: { ...t.answer, ...a } } : t)) })
const show = (view: View) => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  return render(<ViewChat />).container
}
const q = (c: ParentNode, id: string) => c.querySelector<HTMLElement>(`[data-testid="${id}"]`)

// A first draft in core's shape (core's label line, the answer, core's check heading, the check), as panel.spec draws it today.
const LABEL = 'A first answer from your brief and general knowledge, written before the model. Not checked against the model.'
const HEADING = 'Olumi’s check against the model'
const MIDDLE = 'What each side rests on:'
const CHECK = 'The model holds the staff cost but not the extra covers, so it cannot yet say which way it falls.'
const FIRST = [LABEL, '', 'The tea room can open on Sundays if thirty more covers a day pay for the staff.', '', MIDDLE, '', '- Sunday walkers leave when the room is full.', '- Two of the staff want one free weekend day.', '', HEADING, '', CHECK].join('\n')
const KEPT_FIRST = 'Open on Sundays only if the extra covers pay for the staff.'
const LEAD = { opening: 'Sunday opening pays only if about thirty more covers come in. Nobody has counted them yet.', points: ['Count turned-away walkers for four Sundays.', 'Ask the two staff which day suits them.'] }

let base: View
beforeEach(() => {
  base = golden('proposal')
  useUIStore.setState({ activeOutputTab: 'olumi' } as never)
  setPagePerson(null); useMe.setState({ me: { id: '7', name: 'Ada' } } as never)
})
afterEach(() => {
  cleanup(); setPagePerson(null); useMe.setState({ me: null } as never)
  useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null, stale: false, at: null })
  useViewChat.setState({ text: '', ops: new Map(), busy: false, said: null, held: null, gone: null })
})

describe('a reply with core\'s lead: the lead first, the whole answer folded under one "Full answer", closed at rest', () => {
  // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  it('keeps the latest lead and supporting points open and unfolds the complete first answer and check together', () => {
    const latestIndex = base.chat.length - 1
    const view = withTurn(base, latestIndex, { answer: [{ text: FIRST }], first_answer: { label: LABEL, heading: HEADING }, lead: LEAD } as Partial<Answer>, { early: { text: KEPT_FIRST } })
    const turn = q(show(view), 'view-chat-latest')!
    const fold = q(turn, 'view-reply-full')!
    const toggle = within(fold).getByRole('button', { name: FULL_ANSWER })
    const body = q(fold, 'view-reply-full-body')!
    expect(turn).toBeVisible()
    const opening = turn.querySelector('[data-view$=".answer.lead.opening"]')
    expect(opening).toBeVisible()
    expect(opening).toHaveTextContent(LEAD.opening)
    expect(opening).toHaveClass(...lookType.body.split(' ')) // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
    expect([...q(turn, 'view-reply-lead-points')!.children].map((item) => item.textContent)).toEqual(LEAD.points)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(body).not.toBeVisible()
    expect(q(turn, 'view-reply-fold')).toBeNull()

    fireEvent.click(toggle)
    expect(body).toBeVisible()
    expect(body.querySelector('[data-reply-label]')?.textContent).toBe(LABEL)
    expect(body.querySelector('[data-reply-heading]')?.textContent).toBe(HEADING)
    expect([...body.querySelectorAll('[data-reply-para], [data-reply-list] > li')].map((el) => el.textContent)).toEqual([
      KEPT_FIRST,
      'The tea room can open on Sundays if thirty more covers a day pay for the staff.',
      MIDDLE,
      'Sunday walkers leave when the room is full.',
      'Two of the staff want one free weekend day.',
      CHECK,
    ])
    expect(q(body, 'view-chat-next')).toBeVisible()
  })

  // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  it('keeps the original first-answer status in the folded prose', () => {
    const STATUS = 'The changes to Sunday opening are ready for review.'
    const answer = [{ text: `${LABEL}\n\n${STATUS}${FIRST.slice(LABEL.length)}` }]
    const turn = q(show(withTurn(base, base.chat.length - 1, { answer, first_answer: { label: LABEL, heading: HEADING }, lead: { ...LEAD, status: STATUS } })), 'view-chat-latest')!
    const detail = q(turn, 'view-reply-full')!
    expect(within(detail).getByRole('button', { name: FULL_ANSWER })).toHaveAttribute('aria-expanded', 'false')
    expect(q(turn, 'view-lead-status')).toBeNull()
    expect(turn.textContent!.split(STATUS).length - 1).toBe(1)
    expect(detail).toHaveTextContent(STATUS)
    expect(q(detail, 'view-reply-full-body')).not.toBeVisible()
  })

  // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
  it('uses the current check as the fallback lead and reveals earlier wording on open', () => {
    const OVER = 'Open on Sundays only if thirty more covers a day pay for the staff.'
    const text = [LABEL, '', OVER, '', HEADING, '', CHECK].join('\n')
    const newest = base.chat.length - 1
    const turn = q(show(withTurn(base, newest, { lead: undefined, answer: [{ text }], first_answer: { label: LABEL, heading: HEADING } }, { early: { text: KEPT_FIRST } })), 'view-chat-latest')!
    const detail = q(turn, 'view-reply-full')!
    const body = q(detail, 'view-reply-full-body')!
    expect(q(turn, 'view-reply-lead')).toBeNull()
    expect(turn.querySelector('[data-reply-para]')).toBeVisible()
    expect(turn.querySelector('[data-reply-para]')?.textContent).toBe(CHECK)
    expect(body).not.toBeVisible()
    fireEvent.click(within(detail).getByRole('button', { name: FULL_ANSWER }))
    expect(body).toBeVisible()
    expect(body.querySelector('[data-reply-label]')?.textContent).toBe(LABEL)
    expect(body.querySelector('[data-reply-para][data-reply-opening]')?.textContent).toBe(OVER)
    expect(body.querySelector('[data-reply-heading]')?.textContent).toBe(HEADING)
    expect(body).toHaveTextContent(CHECK)
    expect(q(body, 'view-chat-early')).toHaveTextContent(KEPT_FIRST)
  })

  it('a floor reply keeps a single Keep chooser with a lead and inline Keep in Full answer without a lead', () => {
    const TEXT = 'A mechanic before a lease.\n\nAsk the two part-time mechanics about more hours.\n\nThen price a small unit near the station.'
    const floor = { job: 21, at: '2026-11-17T11:00:00.000Z', by: 'Ada', by_id: '7', said: 'What would the second workshop need first?', text: TEXT, prose: TEXT.split('\n\n') }
    const words = (over: Record<string, unknown>) => ({ ...base, you_id: '7', you: 'Ada', start: 'words', draft: null, version: null, proposal: null, model: null, chat: [], turn: null, floor: [{ ...floor, ...over }] } as unknown as View)
    const c = show(words({ lead: { opening: 'Hire before you rent.', points: ['Ask the two mechanics first.'] } }))
    const row = c.querySelector<HTMLElement>('[data-testid="view-floor-turn"][data-floor-job="21"]')!
    expect(row.querySelector('[data-view="floor.21.lead.opening"]')?.textContent).toBe('Hire before you rent.')
    expect(row.querySelector('[data-view="floor.21.lead.points.0"]')?.textContent).toBe('Ask the two mechanics first.')
    const full = q(row, 'view-reply-full')!
    expect(within(full).getByRole('button', { name: FULL_ANSWER })).toHaveAttribute('aria-expanded', 'false')
    expect(full.contains(q(row, 'view-floor-reply-text'))).toBe(true)
    expect(full.querySelectorAll('[data-testid="view-keep-idea-button"]')).toHaveLength(0)
    expect(full.contains(q(row, 'view-keep-choose'))).toBe(false)
    expect(q(row, 'view-keep-choose')).not.toBeNull()
    expect(q(row, 'view-floor-reply')!.hasAttribute('data-latest-floor')).toBe(true) // the thread still rests on Olumi's reply
    cleanup()
    const d = show(words({}))
    const r2 = d.querySelector<HTMLElement>('[data-testid="view-floor-turn"][data-floor-job="21"]')!
    expect(q(r2, 'view-reply-full-body')).not.toBeVisible() // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    fireEvent.click(q(r2, 'view-reply-full')!.querySelector('button')!) // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(q(r2, 'view-floor-reply-text')).toBeVisible()
    expect(r2.querySelectorAll('[data-testid="view-keep-idea-button"]')).toHaveLength(3)
  })

  it('a floor reply keeps the original not-held line in Full answer', () => {
    const NH = 'Not in your model: 210 pupils, 120 seats.'
    const TEXT = 'Hire before you rent.\n\nAsk the two mechanics first.'
    const floor = { job: 21, at: '2026-11-17T11:00:00.000Z', by: 'Ada', by_id: '7', said: 'What first?', text: TEXT, prose: TEXT.split('\n\n') }
    const words = (lead: Record<string, unknown>) => ({ ...base, you_id: '7', you: 'Ada', start: 'words', draft: null, version: null, proposal: null, model: null, chat: [], turn: null, floor: [{ ...floor, lead }] } as unknown as View)
    const lines = (c: HTMLElement) => [...c.querySelectorAll('[data-floor-job="21"] [data-testid="view-lead-not-held"]')].map((e) => e.textContent)
    expect(lines(show(words({ opening: 'Hire first.', points: ['Ask them.'], not_held: NH })))).toEqual([NH])
    cleanup()
    const same = show(words({ opening: 'Hire before you rent.', points: ['Ask the two mechanics first.'], not_held: NH }))
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(lines(same)).toEqual([NH])
    expect(same.querySelector('[data-view="floor.21.lead.opening"]')?.textContent).toBe('Hire before you rent.')
    expect(q(same, 'view-reply-full-body')).toContainElement(q(same, 'view-lead-not-held'))
    cleanup()
    expect(lines(show(words({ opening: 'Hire before you rent.', points: ['Ask the two mechanics first.'] })))).toEqual([])
  })
  it('readers: a malformed lead is none; a floorOf reads a well-formed lead independently of the full answer', () => {
    const full = 'Hire before you rent.\n\n- Ask the two mechanics first.'
    expect(leadOf({ lead: { opening: 'Hire before you rent.', points: ['Ask first.'] } })).toEqual({ opening: 'Hire before you rent.', points: ['Ask first.'] })
    // CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
    expect(leadOf({ lead: { opening: 'Hire before you rent.', points: ['Ask the two mechanics first.'] } })).toEqual({ opening: 'Hire before you rent.', points: ['Ask the two mechanics first.'] })
    expect(leadOf({ lead: { opening: ' ', points: [] } })).toBeNull()
    expect(leadOf({ lead: { opening: 'Hire.', points: ['ok', 3] } })).toBeNull()
    expect(leadOf({ lead: { opening: 'Hire.', points: [''] } })).toBeNull()
    expect(leadOf({ lead: { opening: 'Hire.' } })).toBeNull()
    expect(leadOf({})).toBeNull()
    expect(leadOf({ lead: { opening: 'Hire.', points: [] } })).toEqual({ opening: 'Hire.', points: [] })
    const row = { job: 3, at: 'x', by: 'Ada', by_id: '7', said: 'Q?', text: full }
    expect(floorOf({ floor: [{ ...row, lead: { opening: 'Hire.', points: [] } }] })[0]?.lead).toEqual({ opening: 'Hire.', points: [] })
    expect(floorOf({ floor: [{ ...row, lead: { opening: 'Hire.', points: [7] } }] })[0]?.lead).toBeUndefined()
  })
})
