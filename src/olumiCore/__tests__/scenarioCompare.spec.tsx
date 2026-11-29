/**
 * Compare with another scenario (olumi-core API.md v1.15, `GET /api/compare?a=&b=`, `olumi.compare/1`): the person picks one of their other
 * scenarios (`GET /api/me` `scenarios[]`) and the page draws core's side-by-side verbatim. The fixture has the shape and the words of
 * `compareScenarios` (core src/app/compare-scenarios.ts at 5cdae21f): a comparable aim, a different target, a not-comparable aim, an aim
 * only one side has, an option only one side has, a cell resting on Olumi's proposals, and a side with no saved results.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { chooseFrom } from '../../test/panelSelect'
import { ScenarioComparisonView, SideBySide, WhatIfSave, type ScenarioComparison } from '../scenarioCompare'
import { setTeamFetch } from '../team/api'
import { useViewStore } from '../../olumiView/store'
import { tipOf, tipOnFocus } from '../../olumiView/__tests__/tipHelpers'

const MARK = { glyph: '◆', title: 'Rests on Olumi’s proposals' }
const LEAD = "If Olumi's estimates hold"
const cell = (value: string, over: Record<string, unknown> = {}) => ({ value, title: `the Run's sentence for ${value}`, olumi: null, lead: null, condition: null, ...over })
const A_NOTE = '‘Rota B’ has no saved results yet: its latest model was not analysed.'
const DIFF = "Both measure ‘Reach 100 a week’; Rota A aims for at least 100 tickets/week, Rota B for at least 120 tickets/week, so these chances answer different questions."
const NOTCOMP = 'Not comparable: Rota A measures ‘Spend’ in pounds, Rota B in thousands of pounds.'
const FIG = 'Not comparable: Rota A has ‘Absence’ in tickets/week, Rota B in days.'
const CMP: ScenarioComparison = {
  schema: 'olumi.compare/1',
  a: { id: 's_a', title: 'Rota', name: 'Rota (first)', note: null } as never,
  b: { id: 's_b', title: 'Rota', name: 'Rota (second)', note: A_NOTE } as never,
  aims: [
    { label: 'Reach 100 a week', kind: 'aim', status: 'comparable', limitation: null, only_in: null, only_in_text: null,
      a: { id: 'g', label: 'Reach 100 a week', measure: 'tickets/week (tickets/week), at the end over 12 weeks', target: 'at least 100 tickets/week' },
      b: { id: 'g', label: 'Reach 100 a week', measure: 'tickets/week (tickets/week), at the end over 12 weeks', target: 'at least 100 tickets/week' },
      options: [{ label: 'Add one specialist', only_in: null, only_in_text: null, a: { status: 'live', cells: [cell('about 61% chance', { olumi: MARK, lead: LEAD })] }, b: { status: 'live', cells: [cell('about 58% chance')] } },
        { label: 'Hire two', only_in: 'a', only_in_text: 'Only in ‘Rota (first)’', a: { status: 'live', cells: [cell('about 75% chance')] }, b: null }] },
    { label: 'Reach 120 a week', kind: 'aim', status: 'different_target', limitation: DIFF, only_in: null, only_in_text: null,
      a: { id: 'h', label: 'Reach 120 a week', measure: 'M-a', target: 'at least 100 tickets/week' }, b: { id: 'h', label: 'Reach 120 a week', measure: 'M-b', target: 'at least 120 tickets/week' },
      options: [{ label: 'Add one specialist', only_in: null, only_in_text: null, a: { status: 'live', cells: [cell('about 61% chance')] }, b: { status: 'live', cells: [cell('about 30% chance')] } }] },
    { label: 'Spend', kind: 'limit', status: 'not_comparable', limitation: NOTCOMP, only_in: null, only_in_text: null,
      a: { id: 'l', label: 'Spend', measure: 'Budget (pounds), added up', target: null }, b: { id: 'l', label: 'Spend', measure: 'Budget (thousands of pounds), added up', target: null },
      options: [{ label: 'Add one specialist', only_in: 'a', only_in_text: 'Only in ‘Rota (first)’', a: { status: 'live', cells: [cell('always within in this model')] }, b: null },
        { label: 'Add one specialist', only_in: 'b', only_in_text: 'Only in ‘Rota (second)’', a: null, b: { status: 'live', cells: [cell('within in 80% of draws')] } }] },
    { label: 'Morale', kind: 'aim', status: 'only_b', limitation: null, only_in: 'b', only_in_text: 'Only in ‘Rota (second)’', a: null, b: { id: 'm', label: 'Morale', measure: 'Morale score, on average', target: 'at least 7' }, options: [] },
    { label: 'Mystery', kind: 'aim', status: 'a_status_from_later', limitation: 'A line core says about it', only_in: null, only_in_text: null, a: { id: 'x', label: 'Mystery', measure: 'MX-a', target: 'T-a' }, b: { id: 'x', label: 'Mystery', measure: 'MX-b', target: 'T-b' },
      options: [{ label: 'Add one specialist', only_in: null, only_in_text: null, a: { status: 'live', cells: [cell('V-a')] }, b: { status: 'live', cells: [cell('V-b')] } }] },
  ] as never,
  differences: { options: [{ label: 'Add one specialist', status: 'both', only_in_text: null }, { label: 'Hire two', status: 'only_a', only_in_text: 'Only in ‘Rota (first)’' }, { label: 'Pause hiring', status: 'only_b', only_in_text: 'Only in ‘Rota (second)’' }],
    figures: [{ label: 'Absence', status: 'differs', a: { text: '2 to 10 tickets/week', olumi: MARK }, b: { text: '3 days', olumi: null }, only_in: null, only_in_text: null, limitation: FIG },
      { label: 'Per specialist', status: 'same', a: { text: '5', olumi: null }, b: { text: '5', olumi: null }, only_in: null, only_in_text: null, limitation: null }] },
  limits: [A_NOTE, NOTCOMP, DIFF, FIG, 'A limit only the list carries'],
} as never

let paths: string[] = []
let compareAnswer: { status: number; body: unknown } = { status: 200, body: CMP }
beforeEach(() => {
  paths = []; compareAnswer = { status: 200, body: CMP }
  setTeamFetch((async (u: unknown) => {
    const p = String(u); paths.push(p)
    if (p === '/api/me') return new Response(JSON.stringify({ me: { id: 'p_1', name: 'Ada' }, scenarios: [{ id: 's_a', title: 'Rota' }, { id: 's_b', title: 'Rota' }, { id: 's_c', title: 'Launch' }] }), { status: 200 })
    return new Response(JSON.stringify(compareAnswer.body), { status: compareAnswer.status })
  }) as unknown as typeof fetch)
})
afterEach(() => { cleanup(); setTeamFetch(null) })
const aim = (c: HTMLElement, label: string) => [...c.querySelectorAll<HTMLElement>('[data-compare-aim]')].find((e) => e.getAttribute('aria-label') === label)!

describe('compare with another scenario: the request (the one picker is the tab\'s, compareTab.spec)', () => {
  it('reads core\'s comparison by both ids at once, and again when the second side changes', async () => {
    const { rerender } = render(<SideBySide a="s_a" b="s_c" />)
    await screen.findByTestId('scenario-compare-out')
    expect(paths.filter((p) => p.startsWith('/api/compare'))).toEqual(['/api/compare?a=s_a&b=s_c'])
    rerender(<SideBySide a="s_a@1" b="s_b" />)
    await waitFor(() => expect(paths.filter((p) => p.startsWith('/api/compare')).at(-1)).toBe('/api/compare?a=s_a%401&b=s_b'))
  })
  it('a refusal is core\'s own words', async () => {
    compareAnswer = { status: 404, body: { error: 'no such scenario' } }
    render(<SideBySide a="s_a" b="s_c" />)
    await waitFor(() => expect(screen.getByTestId('scenario-compare-error').textContent).toBe('no such scenario'))
    expect(screen.queryByTestId('scenario-compare-out')).toBeNull()
  })
})

describe('compare with another scenario: core\'s words, drawn as given', () => {
  it('the two names head the columns once, with a side\'s note under it; a limitation core says on an aim or a figure is not said again in the notes', () => {
    const { container } = render(<ScenarioComparisonView c={CMP} />)
    expect([...container.querySelectorAll('[data-compare-name]')].map((e) => e.textContent)).toEqual(['Rota (first)', 'Rota (second)'])
    expect(container.querySelector('[data-compare-side="b"] [data-compare-note]')?.textContent).toBe(A_NOTE)
    for (const l of [A_NOTE, DIFF, NOTCOMP, FIG]) expect(container.textContent!.split(l).length - 1, l).toBe(1)
    expect([...screen.getByTestId('scenario-compare-notes').querySelectorAll('li')].map((e) => e.textContent)).toEqual(['A limit only the list carries'])
  })
  it('comparable: each side\'s measure, option rows from each side\'s cells with the mark and lead only where core marks it; no target (the same on both)', async () => {
    const { container } = render(<ScenarioComparisonView c={CMP} />)
    const a = aim(container, 'Reach 100 a week')
    expect(a.getAttribute('data-compare-aim')).toBe('comparable')
    expect([...a.querySelectorAll('[data-compare-measure]')].map((e) => e.textContent)).toEqual([CMP.aims[0]!.a!.measure, CMP.aims[0]!.b!.measure])
    expect(a.querySelector('[data-compare-target]')).toBeNull()
    const rows = [...a.querySelectorAll('[data-compare-option]')]
    const [first, second] = rows.map((r) => [...r.querySelectorAll('[data-compare-cell]')].map((c) => c.textContent!.trim()))
    // Core's ◆ is the registry's Olumi mark: the words read as before, and the mark is an image named in core's words, told on keyboard focus too.
    expect(first).toEqual([`about 61% chance${LEAD}`, 'about 58% chance'])
    expect(second).toEqual(['about 75% chance'])
    const mark = rows[0]!.querySelector<HTMLElement>('[data-compare-cell] [role="img"]')!
    expect([mark.getAttribute('aria-label'), await tipOnFocus(mark), rows[0]!.querySelectorAll('[data-compare-cell] [role="img"]').length]).toEqual([MARK.title, MARK.title, 1])
    expect(rows[1]!.textContent).toContain('Only in ‘Rota (first)’')
    expect(rows[0]!.querySelectorAll('[data-compare-lead]')).toHaveLength(1)
    const value = rows[0]!.querySelector<HTMLElement>('[data-compare-cell] [data-compare-value]')!
    expect([rows[0]!.querySelector('[data-compare-cell]')!.getAttribute('title'), await tipOf(value), await tipOnFocus(value)]).toEqual([null, "the Run's sentence for about 61% chance", "the Run's sentence for about 61% chance"])
  })
  it('different target: both targets in each side\'s own column with core\'s limitation line; not comparable: the limitation and unpaired options', () => {
    const { container } = render(<ScenarioComparisonView c={CMP} />)
    const d = aim(container, 'Reach 120 a week')
    expect([...d.querySelectorAll('[data-compare-target]')].map((e) => e.textContent)).toEqual(['at least 100 tickets/week', 'at least 120 tickets/week'])
    expect(d.querySelector('[data-compare-limitation]')?.textContent).toBe(DIFF)
    const n = aim(container, 'Spend')
    expect(n.querySelector('[data-compare-limitation]')?.textContent).toBe(NOTCOMP)
    expect(n.querySelector('[data-compare-target]')).toBeNull()
    expect([...n.querySelectorAll('[data-compare-option]')].map((r) => r.getAttribute('data-compare-option'))).toEqual(['alone', 'alone'])
    expect([...n.querySelectorAll('[data-compare-only-in]')].map((e) => e.textContent)).toEqual(['Only in ‘Rota (first)’', 'Only in ‘Rota (second)’'])
  })
  it('an aim only one side has is named with core\'s only-in words and its own measure, in its own column; a status it does not know draws no targets', () => {
    const { container } = render(<ScenarioComparisonView c={CMP} />)
    const m = aim(container, 'Morale')
    expect(m.getAttribute('data-compare-aim')).toBe('only_b')
    expect(m.querySelector('[data-compare-only-in]')?.textContent).toBe('Only in ‘Rota (second)’')
    const sides = m.querySelectorAll('[data-compare-aim-side]')
    expect(sides[0]!.textContent).toBe('')
    expect(sides[1]!.textContent).toBe('Morale score, on average')
    const u = aim(container, 'Mystery')
    expect(u.querySelector('[data-compare-limitation]')?.textContent).toBe('A line core says about it')
    expect(u.querySelector('[data-compare-target]')).toBeNull() // targets only for a different target
    expect(u.getAttribute('data-compare-aim')).toBe('a_status_from_later')
  })
  it('differences: an option only one side has that no aim lists, and each figure that differs with core\'s limitation; a same figure and a shared option are not listed; nothing ranks', () => {
    const { container } = render(<ScenarioComparisonView c={CMP} />)
    const d = screen.getByTestId('scenario-compare-differences')
    expect([...d.querySelectorAll('[data-compare-diff-option]')].map((e) => e.textContent!.trim())).toEqual(['Pause hiring  Only in ‘Rota (second)’'])
    const f = d.querySelector('[data-compare-figure="differs"]')!
    expect(f.textContent).toContain('2 to 10 tickets/week')
    expect(f.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(MARK.title)
    expect(f.textContent).toContain('3 days')
    expect(f.querySelector('[data-compare-limitation]')?.textContent).toBe(FIG)
    expect(d.querySelector('[data-compare-figure="same"]')).toBeNull()
    expect(container.textContent).not.toMatch(/\b(best|winner|recommend|better|worse|ahead|leads)\b/i)
    expect(within(d).queryByText('Per specialist')).toBeNull()
  })
})

// ── wip/compare (7 Nov): any two sides, saved what-ifs, and each option's driver and uncertainty (core src/app/compare-pair.ts) ──────────
const WHATIF = { id: 'w_7', name: 'Busier week', by: 'Ada', at: '2026-11-07T15:00:00Z', version: 2, edits: [{ quantity: 'today', label: 'today', words: 'Set "today" to 90 tickets/week.' }], about: 'What-if on version 2 of ‘Rota’, saved by Ada: Set "today" to 90 tickets/week.' }
const PAIR: ScenarioComparison = {
  schema: 'olumi.compare/1',
  a: { id: 's_a', title: 'Rota', name: 'Rota', note: null, kind: 'scenario', about: null } as never,
  b: { id: 'w_7', title: 'Busier week', name: 'Busier week (what-if)', note: null, kind: 'whatif', about: WHATIF.about } as never,
  aims: [{ label: 'Reach 100 a week', kind: 'aim', status: 'comparable', limitation: null, only_in: null, only_in_text: null,
    a: { id: 'g', label: 'Reach 100 a week', measure: 'M', target: 'at least 100 tickets/week' }, b: { id: 'g', label: 'Reach 100 a week', measure: 'M', target: 'at least 100 tickets/week' },
    most_likely: { a: cell("'Add one specialist' is the option most likely to achieve 'Reach 100 a week'"), b: cell("'Add one specialist' is the option most likely to achieve 'Reach 100 a week'") },
    options: [{ label: 'Add one specialist', only_in: null, only_in_text: null,
      a: { status: 'live', cells: [cell('about 50%')], uncertainty: { text: 'between 90 and 110 tickets/week (middle 100)', title: 'U-a' }, driver: { text: "about 10% if 'per specialist' is low, about 90% if it is high", title: 'D-a', figure: 'per_specialist', label: 'per specialist' } },
      b: { status: 'live', cells: [cell('about 90%')], uncertainty: { text: 'between 100 and 120 tickets/week (middle 110)', title: 'U-b' }, driver: { text: "about 70% if 'per specialist' is low, about 100% if it is high", title: 'D-b', figure: 'per_specialist', label: 'per specialist' } } }] }] as never,
  differences: { options: [], figures: [{ label: 'today', status: 'differs', a: { text: '80 tickets/week', olumi: null, by: 'Ada' }, b: { text: '90 tickets/week', olumi: null, by: 'Ada, in this what-if' }, only_in: null, only_in_text: null, limitation: null }] },
  limits: [],
} as never
const routed = (over: Record<string, unknown> = {}) => setTeamFetch((async (u: unknown, init?: { method?: string; body?: string }) => {
  const p = String(u); paths.push(init?.method === 'POST' ? `POST ${p} ${init.body}` : p)
  const body = p === '/api/me' ? { scenarios: [{ id: 's_a', title: 'Rota' }, { id: 's_c', title: 'Launch' }] }
    : p === '/api/scenarios/s_a/whatifs' ? (init?.method === 'POST' ? { whatif: 'w_8', name: 'Quieter week', version: 2 } : { whatifs: [WHATIF] })
    : p === '/api/scenarios/s_a/versions' ? { versions: [{ n: 1 }, { n: 2 }] } : PAIR
  return new Response(JSON.stringify(over[p] ?? body), { status: init?.method === 'POST' ? 201 : 200 })
}) as unknown as typeof fetch)

describe('compare side by side, and saving a what-if to compare', () => {
  it("each option's chance with core's uncertainty and main driver under it, each aim's most-likely line, and who brought each differing figure in: all verbatim, nothing ranked", async () => {
    const { container } = render(<ScenarioComparisonView c={PAIR} />)
    expect([...container.querySelectorAll('[data-compare-side]')].map((e) => e.getAttribute('data-compare-kind'))).toEqual(['scenario', 'whatif'])
    expect(container.querySelector('[data-compare-side="b"] [data-compare-about]')!.textContent).toBe(WHATIF.about)
    const row = container.querySelector('[data-compare-option="paired"]')!
    const sides = [...row.querySelectorAll('[data-compare-cells]')]
    expect(sides.map((s) => [s.querySelector('[data-compare-value]')!.textContent, s.querySelector('[data-compare-uncertainty]')!.textContent, s.querySelector('[data-compare-driver]')!.textContent]))
      .toEqual([['about 50%', 'between 90 and 110 tickets/week (middle 100)', "about 10% if 'per specialist' is low, about 90% if it is high"], ['about 90%', 'between 100 and 120 tickets/week (middle 110)', "about 70% if 'per specialist' is low, about 100% if it is high"]])
    const driver = sides[0]!.querySelector<HTMLElement>('[data-compare-driver]')!
    expect([driver.getAttribute('data-compare-driver'), driver.getAttribute('title'), await tipOf(driver), await tipOnFocus(driver)]).toEqual(['per_specialist', null, 'D-a', 'D-a'])
    expect([...container.querySelectorAll('[data-compare-most-likely]')].map((e) => e.textContent)).toEqual(Array(2).fill("'Add one specialist' is the option most likely to achieve 'Reach 100 a week'"))
    expect([...container.querySelectorAll('[data-compare-figure="differs"] [data-compare-by]')].map((e) => e.textContent)).toEqual(['Ada', 'Ada, in this what-if'])
    expect(container.textContent).not.toMatch(/\b(best|winner|recommend|better|worse|ahead|leads)\b/i)
  })
  it('save a what-if: a figure core lets the person set, typed as they type it, and a name; posted on the version shown with an op, then handed back by its id', async () => {
    routed()
    const saved = vi.fn()
    useViewStore.setState({ sid: 's_a', at: null, error: null, stale: false, view: { proposal: null, version: { id: 41, n: 2, label: 'v2', changed: [] },
      model: { cards: [{ id: 'today', heading: 'today', figure: { text: '80 tickets/week', title: 'T', edit: { prompt: 'Tickets a week today', ask: 'Type a number of tickets a week' } } },
        { id: 'aim', heading: 'Reach 100', figure: null }] } } as never })
    render(<WhatIfSave sid="s_a" onSaved={saved} />)
    const form = await screen.findByTestId('whatif-save')
    const figure = within(form).getByTestId('whatif-save-figure')
    fireEvent.click(figure)
    expect(screen.getAllByRole('menuitemradio').map((o) => o.getAttribute('data-menu-row'))).toEqual(['today'])
    fireEvent.click(figure)
    // An option cannot hold a hover: the chosen figure's own words are the select's one Tip (pointer and keyboard focus), the prompt's ask is the prompt's; Save is the green action.
    expect([await tipOf(within(form).getByTestId('whatif-save-figure')), await tipOnFocus(within(form).getByTestId('whatif-save-figure')), await tipOf(within(form).getByText('Tickets a week today'))]).toEqual(['T', 'T', 'Type a number of tickets a week'])
    expect(within(form).getByTestId('whatif-save-go').className).toContain('bg-success')
    fireEvent.change(within(form).getByTestId('whatif-save-typed'), { target: { value: '70' } })
    fireEvent.change(within(form).getByTestId('whatif-save-name'), { target: { value: 'Quieter week' } })
    fireEvent.click(within(form).getByTestId('whatif-save-go'))
    await waitFor(() => expect(saved).toHaveBeenCalledWith('w_8'))
    const posted = paths.find((p) => p.startsWith('POST /api/scenarios/s_a/whatifs'))!
    const body = JSON.parse(posted.slice('POST /api/scenarios/s_a/whatifs '.length)) as { base: number; name: string; edits: unknown; op: string }
    expect([body.base, body.name, body.edits]).toEqual([41, 'Quieter week', [{ quantity: 'today', typed: '70' }]])
    expect(body.op).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    useViewStore.setState({ view: null, sid: null })
  })
  it('while a change waits for approval no card offers its figure, so the form says why it is not there instead of vanishing', async () => {
    routed()
    useViewStore.setState({ sid: 's_a', at: null, error: null, stale: false, view: { proposal: { id: 9 }, version: { id: 41, n: 2, label: 'v2', changed: [] },
      model: { cards: [{ id: 'today', heading: 'today', figure: { text: '80 tickets/week', title: 'T', edit: null } }] } } as never })
    render(<WhatIfSave sid="s_a" onSaved={() => {}} />)
    expect((await screen.findByTestId('whatif-save-waiting')).textContent).toBe('Approve or set aside the waiting change to save a what-if here.')
    expect(screen.queryByTestId('whatif-save')).toBeNull()
    useViewStore.setState({ view: null, sid: null })
  })
})

describe('a what-if of several figures, and the change that moves each chance most', () => {
  const twoFigures = () => useViewStore.setState({ sid: 's_a', at: null, error: null, stale: false, view: { proposal: null, version: { id: 41, n: 2, label: 'v2', changed: [] },
    model: { cards: [{ id: 'today', heading: 'today', figure: { text: '80 tickets/week', title: 'T', edit: { prompt: 'Tickets a week today', ask: 'A' } } },
      { id: 'target', heading: 'target', figure: { text: '100 tickets/week', title: 'T', edit: { prompt: 'The target', ask: 'A' } } }] } } as never })
  it('"Add another figure" takes the next figure; both are posted as typed, in order, with one op', async () => {
    routed(); twoFigures()
    render(<WhatIfSave sid="s_a" onSaved={() => {}} />)
    const form = await screen.findByTestId('whatif-save')
    fireEvent.click(within(form).getByTestId('whatif-save-more'))
    const [f1, f2] = within(form).getAllByTestId('whatif-save-figure')
    expect(f1).toHaveAccessibleDescription('today')
    expect(f2).toHaveAccessibleDescription('target')
    const [t1, t2] = within(form).getAllByTestId('whatif-save-typed')
    fireEvent.change(t1!, { target: { value: '95' } }); fireEvent.change(t2!, { target: { value: '110' } })
    fireEvent.change(within(form).getByTestId('whatif-save-name'), { target: { value: 'Busier and higher' } })
    fireEvent.click(within(form).getByTestId('whatif-save-go'))
    await waitFor(() => expect(paths.some((p) => p.startsWith('POST /api/scenarios/s_a/whatifs'))).toBe(true))
    const body = JSON.parse(paths.find((p) => p.startsWith('POST /api/scenarios/s_a/whatifs'))!.slice('POST /api/scenarios/s_a/whatifs '.length)) as { edits: unknown }
    expect(body.edits).toEqual([{ quantity: 'today', typed: '95' }, { quantity: 'target', typed: '110' }])
    useViewStore.setState({ view: null, sid: null })
  })
  it('the same figure twice is said and cannot be saved', async () => {
    routed(); twoFigures()
    render(<WhatIfSave sid="s_a" onSaved={() => {}} />)
    const form = await screen.findByTestId('whatif-save')
    fireEvent.click(within(form).getByTestId('whatif-save-more'))
    chooseFrom(within(form).getAllByTestId('whatif-save-figure')[1]!, 'today')
    for (const t of within(form).getAllByTestId('whatif-save-typed')) fireEvent.change(t, { target: { value: '90' } })
    fireEvent.change(within(form).getByTestId('whatif-save-name'), { target: { value: 'Twice' } })
    expect(within(form).getByTestId('whatif-save-twice').textContent).toBe('Each figure once in a what-if.')
    expect((within(form).getByTestId('whatif-save-go') as HTMLButtonElement).disabled).toBe(true)
    useViewStore.setState({ view: null, sid: null })
  })
  it("the what-if's side says, in core's words, which of its changes moves this chance most on its own", async () => {
    const c = JSON.parse(JSON.stringify(PAIR)) as ScenarioComparison
    const row = (c.aims[0]!.options as unknown as { b: Record<string, unknown> }[])[0]!
    row.b = { ...row.b, moves_most: { text: 'On its own, ‘today’ takes this chance from about 50% to about 97%, more than any other change in this what-if.', title: 'Set "today" to 95.', figure: 'today' } }
    const { container } = render(<ScenarioComparisonView c={c} />)
    const line = container.querySelector<HTMLElement>('[data-compare-moves]')!
    expect([line.textContent, await tipOf(line), line.getAttribute('data-compare-moves')]).toEqual(['On its own, ‘today’ takes this chance from about 50% to about 97%, more than any other change in this what-if.', 'Set "today" to 95.', 'today'])
  })
})

describe('Codex review-ui items 2 and 4: a compare and a what-if draft stay with the scenario and version they started on', () => {
  it('a new pair clears the result shown and drops an answer still on its way for the pair left', async () => {
    let land: (r: Response) => void = () => {}
    setTeamFetch((async (u: unknown) => {
      const p = String(u); paths.push(p)
      if (p === '/api/compare?a=s_a&b=w_7') return new Promise<Response>((r) => { land = r })
      return new Response(JSON.stringify(PAIR), { status: 200 })
    }) as unknown as typeof fetch)
    const { rerender } = render(<SideBySide a="s_a" b="w_7" />)
    await waitFor(() => expect(paths).toContain('/api/compare?a=s_a&b=w_7'))
    rerender(<SideBySide a="s_c" b="s_a" />)
    await screen.findByTestId('scenario-compare-out')
    // The left pair's answer lands late: the drawn comparison stays the new pair's, and nothing is said.
    land(new Response(JSON.stringify({ ...PAIR, a: { ...PAIR.a, name: 'LATE' } }), { status: 200 }))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText('LATE')).toBeNull()
    expect(screen.queryByTestId('scenario-compare-error')).toBeNull()
  })

  const two = (over: Record<string, unknown> = {}) => useViewStore.setState({ sid: 's_a', at: null, error: null, stale: false, view: { proposal: null, version: { id: 41, n: 2, label: 'v2', changed: [] },
    model: { cards: [{ id: 'today', heading: 'today', figure: { text: '80 tickets/week', title: 'T', edit: { prompt: 'Tickets a week today', ask: 'A' } } },
      { id: 'target', heading: 'target', figure: { text: '100 tickets/week', title: 'T', edit: { prompt: 'The target', ask: 'A' } } }] }, ...over } as never })
  /** Start a draft of today = 95 named 'Busier', then let `change` happen, then press Save: what is said, and what was posted. */
  async function drafted(change: () => void) {
    routed(); two()
    render(<WhatIfSave sid="s_a" onSaved={() => {}} />)
    const form = await screen.findByTestId('whatif-save')
    fireEvent.change(within(form).getByTestId('whatif-save-typed'), { target: { value: '95' } })
    fireEvent.change(within(form).getByTestId('whatif-save-name'), { target: { value: 'Busier' } })
    act(() => change())
    const go = screen.queryByTestId('whatif-save-go')
    if (go) fireEvent.click(go)
    await new Promise((r) => setTimeout(r, 20))
    const said = screen.queryByTestId('whatif-save-stale')?.textContent ?? null
    const posted = paths.filter((p) => p.startsWith('POST '))
    useViewStore.setState({ view: null, sid: null })
    return { said, posted }
  }
  it('the version changes while the draft is open (2 to 3): it says so, names both versions, and sends nothing', async () => {
    const { said, posted } = await drafted(() => two({ version: { id: 42, n: 3, label: 'v3', changed: [] } }))
    expect([said, posted]).toEqual(['This what-if was started on version 2; version 3 is shown now, so it is not saved. Start again to try it on version 3.', []])
  })
  it('the figure it sets is no longer one the person can set: it names that figure and sends nothing (never another figure)', async () => {
    const { said, posted } = await drafted(() => useViewStore.setState((s) => ({ view: { ...s.view!, model: { cards: (s.view!.model as { cards: unknown[] }).cards.slice(1) } } as never })))
    expect([said, posted]).toEqual(['‘today’ is no longer a figure you can set here, so this what-if is not saved. Start again to choose another figure.', []])
  })
  it("the page now shows another scenario's model under this form: it says so and sends nothing", async () => {
    const { said, posted } = await drafted(() => useViewStore.setState({ sid: 's_c' }))
    expect([said, posted]).toEqual(['This what-if was started on another scenario, so it is not saved here. Start again to try figures on this one.', []])
  })
  it('Start again clears the draft, and a what-if then saves on the version shown', async () => {
    routed(); two()
    render(<WhatIfSave sid="s_a" onSaved={() => {}} />)
    let form = await screen.findByTestId('whatif-save')
    fireEvent.change(within(form).getByTestId('whatif-save-typed'), { target: { value: '95' } })
    act(() => two({ version: { id: 42, n: 3, label: 'v3', changed: [] } }))
    fireEvent.click(await screen.findByTestId('whatif-save-again'))
    form = await screen.findByTestId('whatif-save')
    fireEvent.change(within(form).getByTestId('whatif-save-typed'), { target: { value: '96' } })
    fireEvent.change(within(form).getByTestId('whatif-save-name'), { target: { value: 'Busier' } })
    fireEvent.click(within(form).getByTestId('whatif-save-go'))
    await waitFor(() => expect(paths.some((p) => p.startsWith('POST /api/scenarios/s_a/whatifs'))).toBe(true))
    const body = JSON.parse(paths.find((p) => p.startsWith('POST /api/scenarios/s_a/whatifs'))!.slice('POST /api/scenarios/s_a/whatifs '.length)) as { base: number; edits: unknown }
    expect([body.base, body.edits]).toEqual([42, [{ quantity: 'today', typed: '96' }]])
    useViewStore.setState({ view: null, sid: null })
  })
})
