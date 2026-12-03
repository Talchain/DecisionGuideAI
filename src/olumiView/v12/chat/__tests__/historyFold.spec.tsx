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

const golden = (n: string): View => JSON.parse(readFileSync(path.resolve('src/olumiView/golden', `${n}.view.json`), 'utf8'))
type Answer = NonNullable<ViewTurn['answer']>
const withTurn = (v: View, i: number, a: Partial<Answer>, over: Record<string, unknown> = {}): View =>
  ({ ...v, chat: v.chat.map((t, j) => (j === i && t.answer !== null ? { ...t, ...over, answer: { ...t.answer, ...a } } : t)) })
const show = (view: View) => {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  return render(<ViewChat />).container
}
const q = (c: ParentNode, id: string) => c.querySelector<HTMLElement>(`[data-testid="${id}"]`)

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

// CHANGED BY DESIGN (AI panel P1, Paul 3 Dec)
const showTurn = (view: View) => {
  const turn = show(view).querySelector<HTMLElement>('[data-view-turn="chat.1"]')!
  fireEvent.click(turn.querySelector('[data-testid="view-reply-full"] > button')!)
  return turn
}
const withHistory = (lines = ['L one', 'L two']) => withTurn(base, 1, { history: { heading: 'H words', lines } } as Partial<Answer> & { history: { heading: string; lines: string[] } })

describe('proposal history', () => {
  it('puts one collapsed history icon in the reply’s facts row', () => {
    const turn = showTurn(withHistory())
    const row = q(turn, 'view-reply-tools')!
    // CHANGED BY DESIGN (P0): the icon is in the facts row and the history list is absent at rest.
    const toggle = within(row).getByRole('button', { name: 'H words' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle.querySelector('svg')).not.toBeNull()
    expect(toggle.textContent).toBe('')
    expect(q(turn, 'view-chat-history')).toBeNull()
  })

  it('opens and closes when the toggle is clicked', () => {
    const turn = showTurn(withHistory())
    const row = q(turn, 'view-reply-tools')!
    const toggle = within(row).getByRole('button', { name: 'H words' })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    // CHANGED BY DESIGN (P0): opening mounts one list directly below the icon row.
    const list = q(turn, 'view-chat-history')!
    expect(row.nextElementSibling).toBe(list)
    expect(list.tagName).toBe('UL')
    expect(list).toHaveAttribute('data-view', 'chat.1.answer.history')
    expect([...list.querySelectorAll('li')].map((line) => [line.getAttribute('data-view'), line.textContent])).toEqual([
      ['chat.1.answer.history.lines.0', 'L one'],
      ['chat.1.answer.history.lines.1', 'L two'],
    ])
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(q(turn, 'view-chat-history')).toBeNull()
  })

  it('omits the history control when history is absent or empty', () => {
    // CHANGED BY DESIGN (P0): check the trigger, since a closed list is always absent.
    const trigger = (turn: HTMLElement) => within(q(turn, 'view-reply-tools')!).queryByRole('button', { name: 'H words' })
    expect(trigger(showTurn(base))).toBeNull()
    cleanup()
    expect(trigger(showTurn(withHistory([])))).toBeNull()
  })

  it('draws the same answer text with and without history', () => {
    const without = q(showTurn(base), 'view-chat-answer')!.textContent
    cleanup()
    expect(q(showTurn(withHistory()), 'view-chat-answer')!.textContent).toBe(without)
  })
})
