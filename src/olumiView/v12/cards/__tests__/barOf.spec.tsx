/**
 * Core 79b57973 (`cards[].bar_of`): a figure whose only reader is one aim's target or bound, used once there, is that aim's bar. Url3-2 (Paul, 19 Nov): the bar
 * ("… bar · at least 10%") was drawn as a card of its own AND the aim card said "at least 10%". Simple says it once, on the aim; Detailed draws every card.
 * Hand-built from a stored View (core-38eebca9 bakery): the `budget` figure is the bound of `within_budget`; `bar_of` is set on it as core now sends.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { View, ViewCard, ViewModel } from '../../../client'
import { useViewStore } from '../../../store'
import { boardOf } from '../../../canvas'
import { barsOf } from '../../../layout'
import { SimpleFace } from '../../SimpleFace'
import { useLaneEditor } from '../../edit/editorStore'
import { LaneEditingLayer } from '../../edit/LaneEditingLayer'
import { ToastProvider } from '../../../../canvas/ToastContext'
import { showSimple, showWholeModel } from '../../simpleStore'

const BASE = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/core-38eebca9/bakery-asked.view3.json'), 'utf8')) as View
const AIM = 'within_budget', BAR = 'budget', INPUT = 'oven_price'
const byOlumi = (c: ViewCard): ViewCard => ({ ...c, author: { ...c.author!, by: 'olumi' } }) as unknown as ViewCard
/** The same model with `bar_of` on the bar figure (core 79b57973), or without it (a core before), and an input that feeds the bar. */
const modelOf = (barOf: boolean): ViewModel => {
  const m = BASE.model!
  const cards = m.cards.map((c) => (c.id === BAR ? { ...byOlumi(c), ...(barOf ? { bar_of: AIM } : {}) } : c))
  const feeds = { ...m.links.find((l) => l.from === BAR)!, from: INPUT, to: BAR, title: '' }
  return { ...m, cards, links: [...m.links, feeds] }
}
const WITH = modelOf(true), WITHOUT = modelOf(false)
const ids = (m: ViewModel) => m.cards.map((c) => c.id)
const board = (m: ViewModel, level: 'simple' | 'detailed') => {
  useViewStore.setState({ uuid: 'u', sid: BASE.id, view: { ...BASE, model: m }, status: 'ready' } as never)
  if (level === 'simple') showSimple(BASE.id); else showWholeModel(BASE.id)
  return boardOf(m)
}
afterEach(() => { cleanup(); vi.unstubAllEnvs(); useLaneEditor.setState({ active: null, drafts: {} }); useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none' } as never) })

describe('an aim\'s bar is the aim\'s bound, not a card of its own on Simple', () => {
  it('R1 precondition: core marks the bar figure `bar_of` its aim, and only that one', () => {
    expect([...barsOf(WITH)]).toEqual([[BAR, AIM]])
    expect([...barsOf(WITHOUT)]).toEqual([])
  })
  it('R2 Simple draws no card for the bar; CONTRAST: without `bar_of` it is a card, and Detailed draws it either way', () => {
    expect([ids(board(WITH, 'simple').model).includes(BAR), ids(board(WITHOUT, 'simple').model).includes(BAR)]).toEqual([false, true])
    expect(ids(board(WITH, 'detailed').model).includes(BAR)).toBe(true)
  })
  it('R3 a bar whose aim is not in the model stays a card, so nothing is lost', () => {
    const lone = { ...WITH, cards: WITH.cards.filter((c) => c.id !== AIM) }
    expect(barsOf(lone).size).toBe(0)
  })
  it('R4 links: what fed the bar runs to its aim, the bar\'s own bound line is no second connector; CONTRAST: no bar, no connector; an aim link of its own is not doubled', () => {
    const onAim = (m: ViewModel) => board(m, 'simple').links.filter((l) => l.to === AIM && l.from === INPUT).map((l) => [l.from, l.count])
    expect(onAim(WITH)).toEqual([[INPUT, 1]])
    expect(onAim(WITHOUT)).toEqual([])
    const direct = { ...WITH, links: [...WITH.links, { ...WITH.links[0]!, from: INPUT, to: AIM, title: '' }] }
    expect(onAim(direct)).toEqual([])
  })
})

describe('the aim card and its folded bar', () => {
  const aim = BASE.model!.cards.find((c) => c.id === AIM)!
  const pill = (m: ViewModel) => render(<SimpleFace card={aim} model={m} noted={false} />).container.querySelector<HTMLElement>('.ok-bound')!
  it('R5 the bar figure attribution is in the aim foot while the bound keeps its own words', () => {
    const on = pill(WITH)
    const bar = WITH.cards.find((c) => c.id === BAR)!
    expect(on.textContent).toBe(aim.bound!.text)
    expect(on.querySelector('[data-olumi-mark]')).toBeNull()
    expect(on.closest('[data-simple-card]')?.querySelector('[data-card-author-mark]')?.getAttribute('aria-label')).toContain(bar.author!.text)
    cleanup()
    expect(pill(WITHOUT).closest('[data-simple-card]')?.querySelector('[data-card-author-mark]')?.getAttribute('aria-label')).not.toContain(bar.author!.text)
  })
  it('R6 the bound edits the folded bar’s figure on the aim', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    board(WITH, 'simple')
    render(<ToastProvider><SimpleFace card={aim} model={WITH} noted={false} /><LaneEditingLayer /></ToastProvider>)
    fireEvent.click(screen.getByTestId(`face-value-${AIM}`))
    const panel = screen.getByTestId('lane-inspector')
    const input = screen.getByTestId('inspector-figure-typed')
    expect(panel).toContainElement(input)
    expect(input).toHaveFocus()
    expect(screen.getByTestId('inspector-your-figure')).toHaveAttribute('data-value-row', `card:${BAR}`)
  })
  it('R7 the aim foot keeps both the bound and the bar attribution when Core supplies both', () => {
    const withBoundOlumi = { ...aim, bound: { ...aim.bound!, olumi: { glyph: '◆', title: 'Olumi set this bar' } } }
    const bar = WITH.cards.find((c) => c.id === BAR)!
    const noAuthor = { ...WITH, cards: WITH.cards.map((c) => c.id === BAR ? { ...c, author: null, olumi: null } : c) }
    const label = (model: ViewModel) => render(<SimpleFace card={withBoundOlumi} model={model} noted={false} />).container
      .querySelector('[data-simple-foot] [data-card-author-mark]')?.getAttribute('aria-label')
    const boundOnly = label(noAuthor)
    expect(boundOnly).toContain('Olumi set this bar')
    expect(boundOnly).not.toContain(bar.author!.text)
    const both = label(WITH)
    expect(both).toContain('Olumi set this bar')
    expect(both).toContain(bar.author!.text)
  })
})
