import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useCanvasStore } from '../../../../canvas/store'
import { CoreCompareTab } from '../../../../olumiCore/compare'
import { setTeamFetch } from '../../../../olumiCore/team/api'
import { laneTipOf } from '../../../__tests__/tipHelpers'
import type { View, ViewModel, ViewRow } from '../../../client'
import { optionCards } from '../../../layout'
import { pressCard, ringFrom } from '../../../reasoning/tabRing'
import { useViewStore } from '../../../store'
import { optionLetters } from '../../cards/letters'
import { optionPathOf } from '../../lenses/layers'
import { COMPARE_OPTIONS_CHROME as CHROME, CompareOptions } from '../CompareOptions'
import { useCompareSelection } from '../compareSelection'
import { installCanvasFocus } from '../../../focus/canvas'
import { useStoredFocusSubject } from '../../../focus/state'
import { useViewChat } from '../../../ViewChat'
import { CHECK_WORDS } from '../../../check/words'

vi.mock('../../../reasoning/tabRing', () => ({ ringFrom: vi.fn(), pressCard: vi.fn() }))

const readView = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as View
const studio = readView('src/olumiView/fixtures/cardface/studio.view3.json')
const model = studio.model!
const [evening, weekend, carryOn] = optionCards(model)
const takings = evening!.rows.find((row) => row.kind === 'chance') as Extract<ViewRow, { kind: 'chance' }>
const miss = weekend!.rows.find((row) => row.kind === 'chance') as typeof takings
const members = evening!.rows.find((row) => row.kind === 'none') as Extract<ViewRow, { kind: 'none' }>
const membersAim = model.cards.find((card) => card.id === members.aim_id)!
const picker = () => screen.getByRole('group', { name: CHROME.picker })
const chip = (card: { id: string; heading: string }) => within(picker()).getByRole('button', {
  name: `${optionLetters(model).get(card.id)} ${card.heading}`,
})
const press = (card: { id: string; heading: string }) => fireEvent.click(chip(card))
const pressed = () => within(picker()).getAllByRole('button', { pressed: true })
const tool = () => screen.getByRole('region', { name: CHROME.title })
const tableOf = (aim: string) => within(tool()).getByRole('table', { name: aim })
const rowsOf = (table: HTMLElement) => within(table).getAllByRole('row')
const rowOf = (table: HTMLElement, heading: string) => within(table).getByRole('button', { name: heading }).closest<HTMLElement>('[role="row"]')!
const readingCell = (row: HTMLElement) => within(row).getAllByRole('cell')[2]!
const resultLine = (row: HTMLElement) => readingCell(row).firstElementChild as HTMLElement
const rowLetters = (row: HTMLElement) => [...row.querySelectorAll('[data-letter-chip]')].map((letter) => letter.textContent)
const aimSection = (table: HTMLElement) => table.closest<HTMLElement>('[data-ds="panel-section"]')!
const foldOf = (table: HTMLElement) => within(aimSection(table)).getByRole('button', { name: CHROME.more })
const foldBody = (fold: HTMLElement) => document.getElementById(fold.getAttribute('aria-controls')!)!
const dots = (row: HTMLElement) => row.querySelectorAll('[data-chance-dot]')
const filledDots = (row: HTMLElement) => row.querySelectorAll('[data-chance-dot="filled"]').length
const withRows = (rows: Partial<Record<string, ViewRow[]>>): ViewModel => ({
  ...model,
  cards: model.cards.map((card) => rows[card.id] === undefined ? card : { ...card, rows: rows[card.id]! }),
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  setTeamFetch(null)
  useCompareSelection.setState({ byScenario: new Map() })
  useViewStore.setState({ sid: null, view: null, at: null, stale: false, error: null })
  useViewChat.setState({ asked: undefined, text: '' })
})

describe('Compare options', () => {
  it('uses one picker in letter order and swaps the pair without changing any table row', () => {
    render(<CompareOptions model={model} />)
    const options = optionCards(model)
    expect(picker()).toHaveAttribute('data-ds', 'panel-picker')
    expect(within(picker()).getAllByRole('button')).toEqual(options.map(chip))
    expect(options.map((card) => rowLetters(chip(card)))).toEqual([['A'], ['B'], ['C']])
    expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
    const table = tableOf(takings.aim)
    const rows = rowsOf(table)
    expect(rows).toEqual(options.map((card) => rowOf(table, card.heading)))

    press(carryOn!)
    expect(pressed()).toEqual([chip(evening!), chip(carryOn!)])
    const ask = within(tool()).getByRole('button', { name: CHECK_WORDS.ask })
    fireEvent.click(ask)
    expect(useViewChat.getState()).toMatchObject({ text: '', asked: { about: null } })
    press(carryOn!)
    expect(useCompareSelection.getState().byScenario.get(null)).toEqual([evening!.id, carryOn!.id])
    press(evening!)
    expect(useCompareSelection.getState().byScenario.get(null)).toEqual([carryOn!.id, evening!.id])
    expect(rowsOf(table)).toEqual(rows)
    rowsOf(table).forEach((row, index) => expect(row).toBe(rows[index]))
  })

  it('retargets the second pick from an outside canvas option and leaves focus in the tool', () => {
    // The canvas mounts the shared focus subject in the app (ViewCanvas); this spec mounts it the same way.
    useStoredFocusSubject.setState({ subject: null })
    const uninstallFocus = installCanvasFocus()
    onTestFinished(uninstallFocus)
    const previous = useCanvasStore.getState().selection
    // The focus subject (lane B's signature) belongs to the open scenario and its shown model.
    useViewStore.setState({ sid: studio.id, view: studio, at: null, stale: false, error: null })
    try {
      render(<><button type="button">Canvas</button><CompareOptions model={model} /></>)
      const canvas = screen.getByRole('button', { name: 'Canvas' })
      const select = (id: string) => act(() => useCanvasStore.setState({ selection: { ...previous, nodeIds: new Set([id]) } }))
      canvas.focus()
      select(carryOn!.id)
      expect(pressed()).toEqual([chip(evening!), chip(carryOn!)])
      expect(chip(carryOn!)).toHaveFocus()
      expect(pressCard).not.toHaveBeenCalled()
      const ask = within(tool()).getByRole('button', { name: CHECK_WORDS.ask })
      fireEvent.click(ask)
      expect(useViewChat.getState()).toMatchObject({ text: '', asked: { about: carryOn!.id } })

      chip(evening!).focus()
      select(weekend!.id)
      expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
      expect(chip(evening!)).toHaveFocus()
      select(membersAim.id)
      expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
      fireEvent.click(ask)
      expect(useViewChat.getState().asked?.about).toBeNull()
    } finally {
      cleanup()
      useCanvasStore.setState({ selection: previous })
    }
  })

  it('returns to the default pair when a chosen option goes away and stays there if the option returns', () => {
    const { rerender } = render(<CompareOptions model={model} />)
    press(carryOn!)
    rerender(<CompareOptions model={{ ...model, cards: model.cards.filter((card) => card.id !== carryOn!.id) }} />)
    expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
    rerender(<CompareOptions model={model} />)
    expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
  })

  it('shows served chance words, dots and provenance together in the reading cell', () => {
    render(<CompareOptions model={model} />)
    const table = tableOf(takings.aim)
    const shown = readingCell(rowOf(table, evening!.heading))
    const fixedMiss = readingCell(rowOf(table, weekend!.heading))
    expect(within(shown).getByText(takings.value)).toBeVisible()
    expect(dots(shown)).toHaveLength(10)
    const likely = within(shown).getByRole('img', { name: takings.likely!.title })
    expect(likely).toHaveClass('text-text-header')
    expect(laneTipOf(likely, 'focus')).toBe(takings.likely!.title)
    expect(within(fixedMiss).getByText(miss.value)).toBeVisible()
    expect(dots(fixedMiss)).toHaveLength(0)
    const olumi = within(fixedMiss).getByRole('img', { name: miss.olumi!.title })
    expect(olumi).toHaveClass('text-info')
    expect(laneTipOf(olumi)).toBe(miss.olumi!.title)
    expect(laneTipOf(resultLine(rowOf(table, evening!.heading)))).toBe(takings.title)
    expect(laneTipOf(within(table).getByRole('button', { name: evening!.heading }))).toBeNull()
  })

  it('shows a clamped none reason and exposes all its served words on hover and focus', () => {
    const approved = readView('src/olumiView/fixtures/break-even/break-even-approved.view3.json')
    const card = optionCards(approved.model!).find((card) => card.id === 'opt_dispatch')!
    const reason = card.rows.find((row) => row.kind === 'none')!
    const aim = approved.model!.cards.find((card) => card.id === reason.aim_id)!
    render(<CompareOptions model={approved.model!} />)
    const result = resultLine(rowOf(tableOf(aim.heading), card.heading))
    expect(result).toHaveAttribute('data-ds', 'panel-empty')
    expect(result).toHaveClass('line-clamp-2')
    expect(result.textContent).toBe(reason.text)
    expect(result).toHaveAttribute('tabindex', '0')
    expect(laneTipOf(result)).toBe(reason.text)
    expect(laneTipOf(result, 'focus')).toBe(reason.text)
  })

  it('fills the dots from each option’s own shown chance, even after swapping the sides', () => {
    // Studio serves a fixed miss for Weekend. A typed variant gives the second option a different shown chance.
    const weekendChance = { ...miss, chance: 0.42, fixed: false, state: 'shown' as const, value: 'about 42% chance' }
    render(<CompareOptions model={withRows({ [weekend!.id]: [weekendChance] })} />)
    const expected = [takings, weekendChance].map((row) => Math.round(row.chance! * 10))
    expect(expected[0]).not.toBe(expected[1])
    const table = tableOf(takings.aim)
    expect(rowsOf(table).map((row) => dots(row).length)).toEqual([10, 10, 0])
    expect(rowsOf(table).map(filledDots)).toEqual([...expected, 0])
    press(evening!)
    expect(rowsOf(table).map(filledDots)).toEqual([...expected, 0])
  })

  it('orders chart aims first, then other aims from all options, and leaves absent readings blank', () => {
    const unselectedOnly = { ...takings, aim_id: 'unselected', aim: 'Another measured aim' }
    const limit: ViewRow = { kind: 'limit', aim_id: 'limit', aim: 'Keep costs in range', value: 'Within the limit', title: 'Limit details', olumi: null, estimate: null }
    const unresolved = { ...members, aim_id: 'unresolved' }
    const tested = withRows({
      [evening!.id]: [members, limit, takings, unresolved],
      [weekend!.id]: [miss],
      [carryOn!.id]: [unselectedOnly],
    })
    render(<CompareOptions model={tested} />)
    const tables = within(tool()).getAllByRole('table')
    expect(tables).toEqual([tableOf(takings.aim), tableOf(unselectedOnly.aim), tableOf(membersAim.heading), tableOf(limit.aim), tableOf('')])
    const limitTable = tableOf(limit.aim)
    const limitRow = rowOf(limitTable, evening!.heading)
    const absent = rowOf(limitTable, weekend!.heading)
    expect(within(limitRow).getByText(limit.value)).toBeVisible()
    expect(dots(limitRow)).toHaveLength(0)
    expect(laneTipOf(resultLine(limitRow))).toBe(limit.title)
    expect(readingCell(absent)).toBeEmptyDOMElement()
    expect(rowLetters(absent)).toEqual(['B'])
    expect(within(aimSection(limitTable)).queryByRole('button', { name: CHROME.more })).toBeNull()
    expect(foldOf(tableOf(''))).toHaveAttribute('aria-expanded', 'false')
  })

  it.each([false, true])('shows the approved Carry on as now value at rest with only that option present: %s', (onlyOption) => {
    const approved = readView('src/olumiView/fixtures/break-even/break-even-approved.view3.json').model!
    const card = optionCards(approved).find((option) => option.id === 'opt_now')!
    const chance = card.rows.find((row) => row.kind === 'chance')!
    const tested = onlyOption
      ? { ...approved, cards: approved.cards.filter((option) => option.family !== 'option' || option.id === card.id) }
      : approved
    render(<CompareOptions model={tested} />)
    expect(useCompareSelection.getState().byScenario.size).toBe(0)
    const table = tableOf(chance.aim)
    const row = rowOf(table, 'Carry on as now')
    expect(within(readingCell(row)).getByText(chance.value)).toBeVisible()
    expect(rowsOf(table)).toHaveLength(onlyOption ? 1 : optionCards(approved).length)
    // The fixture serves a deterministic miss, which dotsOf excludes.
    expect(dots(row)).toHaveLength(0)
  })

  it('shows the title when none text is empty and merges only matching displayed reasons', () => {
    const first = { ...members, text: '', title: 'Membership was not modelled for Evening' }
    const second = { ...members, text: '', title: 'Membership was not modelled for Weekend' }
    render(<CompareOptions model={withRows({
      [evening!.id]: [first],
      [weekend!.id]: [second],
      [carryOn!.id]: [{ ...members, text: first.title }],
    })} />)

    const table = tableOf(membersAim.heading)
    const eveningRow = rowOf(table, evening!.heading)
    const weekendRow = rowOf(table, weekend!.heading)
    expect(within(readingCell(eveningRow)).getByText(first.title)).toBeVisible()
    expect(within(readingCell(weekendRow)).getByText(second.title)).toBeVisible()
    expect(rowOf(table, carryOn!.heading)).toBe(eveningRow)
  })

  it('merges only exact none text within an aim and shows every option once per table', () => {
    const workshop = readView('src/olumiView/port/__tests__/fixtures/ui9-a10-workshop.view3.json').model!
    const options = optionCards(workshop)
    const spendId = 'extra_spend_no_more_than_1_500_a_month'
    const spend = workshop.cards.find((card) => card.id === spendId)!
    const reason = options[0]!.rows.find((row) => row.aim_id === spendId)
    if (reason?.kind !== 'none') throw new Error('Expected a served none row for the spending aim')
    const wait = options[0]!.rows.find((row) => row.kind === 'chance')!
    render(<CompareOptions model={workshop} />)

    const spendTable = tableOf(spend.heading)
    const [shared] = rowsOf(spendTable)
    expect(rowsOf(spendTable)).toHaveLength(1)
    expect(within(spendTable).getAllByText(reason.text)).toHaveLength(1)
    expect(rowLetters(shared!)).toEqual(['A', 'B', 'C', 'D'])
    const waitTable = tableOf(wait.aim)
    expect(rowsOf(waitTable)).toEqual(options.map((option) => rowOf(waitTable, option.heading)))
    for (const option of options) {
      const row = option.rows.find((row) => row.aim_id === wait.aim_id)
      if (row?.kind === 'none') {
        expect(within(readingCell(rowOf(waitTable, option.heading))).getByText(row.text)).toBeVisible()
      }
    }
    for (const table of within(tool()).getAllByRole('table')) {
      expect(rowsOf(table).flatMap(rowLetters)).toEqual(['A', 'B', 'C', 'D'])
      expect(within(table).getAllByRole('button').map((button) => button.textContent)).toEqual(options.map((card) => card.heading))
    }
    expect(screen.getByTestId('tool-compare-options').querySelector('.ok-face-mark-track')).toBeNull()
    for (const option of options) {
      fireEvent.click(within(shared!).getByRole('button', { name: option.heading }))
      expect(pressCard).toHaveBeenLastCalledWith(option.id)
    }
  })

  it.each([
    { row: { ...takings, state: 'withheld' as const }, headline: evening!.headline },
    { row: { ...takings, state: 'not_computable' as const }, headline: evening!.headline },
    { row: takings, headline: { ...weekend!.headline!, state: 'none' as const } },
    { row: { ...miss, fixed: false }, headline: weekend!.headline },
  ])('keeps the served words and omits dots when the row or its same-aim headline rules them out', ({ row, headline }) => {
    const changed = withRows({ [evening!.id]: [row] })
    render(<CompareOptions model={{ ...changed, cards: changed.cards.map((card) => card.id === evening!.id ? { ...card, headline } : card) }} />)
    const result = rowOf(tableOf(row.aim), evening!.heading)
    expect(within(result!).getByText(row.value)).toBeInTheDocument()
    expect(dots(result!)).toHaveLength(0)
    expect(result?.querySelector('.ok-face-mark-track')).toBeNull()
  })

  it('keeps the outcome, tail and row driver one press away for their own aim and option', () => {
    const driver = model.cards.find((card) => card.id === 'class_fee')!
    const tail = { text: 'Worst tenth: £2,560/month', mean: 2560, unit: 'GBP/month', share: 0.1 }
    const tested = withRows({ [evening!.id]: [members, { ...takings, tail, driver: { figure: driver.id, low: 0.5, high: 0.9 } }] })
    render(<CompareOptions model={tested} />)
    const fold = foldOf(tableOf(takings.aim))
    const details = foldBody(fold)
    const outcome = within(details).getByText(takings.outcome!.text)
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(outcome).not.toBeVisible()
    fireEvent.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    expect(outcome).toBeVisible()
    expect(laneTipOf(outcome)).toBe(takings.outcome!.title)
    expect(within(details).getByText(tail.text)).toBeVisible()
    const figure = within(details).getByText(driver.heading)
    expect(figure).toBeVisible()
    expect(figure.previousElementSibling?.querySelector('svg.lucide-waypoints')).toBeInTheDocument()
    expect(within(details).getByText(miss.outcome!.text)).toBeVisible()
  })

  it('renders exactly the served strings, letters, and chrome after changing the pair and opening all folds', () => {
    render(<CompareOptions model={model} />)
    press(carryOn!)
    press(evening!)
    expect(pressed()).toEqual([chip(evening!), chip(carryOn!)])
    const options = optionCards(model)
    const letters = optionLetters(model)
    const picks = options.map((card) => `${letters.get(card.id)}${card.heading}`).join('')
    const chanceTable = tableOf(takings.aim)
    const gapTable = tableOf(membersAim.heading)
    const chanceRows = options.map((card) => {
      const row = card.rows.find((row) => row.kind === 'chance')!
      const marks = [row.likely, row.olumi, row.if_approved].filter((mark) => mark != null)
      return `${letters.get(card.id)}${card.heading}${marks.map((mark) => `${mark.glyph} `).join('')}${row.value}`
    })
    expect(rowsOf(chanceTable).map((row) => row.textContent)).toEqual(chanceRows)
    expect(rowsOf(gapTable).map((row) => row.textContent)).toEqual([`ABC${options.map((card) => card.heading).join('')}${members.text}`])
    const chanceFold = foldOf(chanceTable)
    const gapFold = foldOf(gapTable)
    expect(chanceFold).toHaveAccessibleDescription(takings.aim)
    expect(gapFold).toHaveAccessibleDescription(membersAim.heading)
    fireEvent.click(chanceFold)
    fireEvent.click(gapFold)
    expect(foldBody(chanceFold).textContent).toBe(options.map((card) => {
      const row = card.rows.find((row) => row.kind === 'chance')!
      return `${letters.get(card.id)}${row.outcome!.text}`
    }).join(''))
    expect(foldBody(gapFold).textContent).toBe(options.map((card) => {
      const row = card.rows.find((row) => row.kind === 'none')!
      return `${letters.get(card.id)}${row.title}`
    }).join(''))
    expect(tool().textContent).toBe([
      picks, takings.aim, takings.aim, ...chanceRows, CHROME.more, foldBody(chanceFold).textContent,
      membersAim.heading, membersAim.heading, ...rowsOf(gapTable).map((row) => row.textContent),
      CHROME.more, foldBody(gapFold).textContent, CHECK_WORDS.ask,
    ].join(''))
    expect(tool()).toHaveAttribute('data-paired', 'false')
  })

  it('rings both card paths, updates the ring on a choice, and clears it on unmount', () => {
    const { unmount } = render(<CompareOptions model={model} />)
    const path = (id: string) => [...optionPathOf(model, id).cards]
    expect(ringFrom).toHaveBeenLastCalledWith('tool-compare-options', [...path(evening!.id), ...path(weekend!.id)])
    press(carryOn!)
    expect(ringFrom).toHaveBeenLastCalledWith('tool-compare-options', [...path(evening!.id), ...path(carryOn!.id)])
    fireEvent.click(within(tableOf(takings.aim)).getByRole('button', { name: carryOn!.heading }))
    expect(pressCard).toHaveBeenCalledWith(carryOn!.id)
    unmount()
    expect(ringFrom).toHaveBeenLastCalledWith('tool-compare-options', [])
  })

  it('shows one option chip and all of its served readings', () => {
    render(<CompareOptions model={{ ...model, cards: model.cards.filter((card) => card.family !== 'option' || card.id === evening!.id) }} />)
    expect(within(picker()).getAllByRole('button')).toEqual([chip(evening!)])
    expect(chip(evening!)).toHaveAttribute('aria-pressed', 'true')
    press(evening!)
    expect(within(tableOf(takings.aim)).getByText(takings.value)).toBeVisible()
    const table = tableOf(membersAim.heading)
    expect(rowsOf(table)).toHaveLength(1)
    expect(within(readingCell(rowOf(table, evening!.heading))).getByText(members.text)).toBeVisible()
    expect(foldOf(table)).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('Compare tab integration', () => {
  beforeEach(() => {
    const reads = vi.fn(async (url: Parameters<typeof fetch>[0]) => {
      const path = String(url)
      if (path === '/api/me') return Response.json({ scenarios: [] })
      if (path.endsWith('/whatifs')) return Response.json({ whatifs: [] })
      if (path.endsWith('/versions')) return Response.json({ versions: [] })
      if (path.includes('/compare?')) return Response.json({ versions: [], changes: [], results: [] })
      throw new Error(`Unexpected request: ${path}`)
    })
    setTeamFetch(reads)
    vi.stubGlobal('fetch', reads)
  })

  it.each([null, 1, 2])('puts the options ahead of the legacy section with approved version %s', async (n) => {
    useViewStore.setState({ sid: studio.id, view: { ...studio, version: n === null ? null : { ...studio.version!, n } }, at: null })
    render(<CoreCompareTab />)
    const legacy = screen.getByRole('heading', { name: CHROME.versions })
    expect(tool().parentElement).toHaveAttribute('data-ds', 'panel-tool')
    expect(tool().compareDocumentPosition(legacy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await screen.findByTestId(n === null ? 'core-compare-none' : n === 1 ? 'core-compare-one' : 'core-compare-out')
    expect(screen.getByRole('button', { name: CHECK_WORDS.ask })).toBe(within(tool()).getByRole('button', { name: CHECK_WORDS.ask }))
  })

  it('shows the option comparison when the first model is held for approval', () => {
    const held = readView('src/olumiView/fixtures/break-even/break-even-pending.view3.json')
    useViewStore.setState({ sid: held.id, view: held, at: null })
    render(<CoreCompareTab />)
    const legacy = screen.getByTestId('core-compare-none')
    expect(tool().compareDocumentPosition(legacy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(pressed().map((button) => button.textContent))
      .toEqual(optionCards(held.model!).slice(0, 2).map((card) => `${optionLetters(held.model).get(card.id)}${card.heading}`))
  })

  it('shows Core’s if-approved glyph and tip beside its held chance value', () => {
    const held = readView('src/olumiView/fixtures/break-even/break-even-pending.view3.json')
    const card = optionCards(held.model!).find((option) => option.id === 'opt_now')!
    const chance = card.rows.find((row) => row.kind === 'chance')!
    const mark = chance.if_approved!
    useViewStore.setState({ sid: held.id, view: held, at: null })
    render(<CoreCompareTab />)
    const result = readingCell(rowOf(tableOf(chance.aim), card.heading))
    expect(within(result).getByText(chance.value)).toBeVisible()
    const glyph = within(result).getByRole('img', { name: mark.title })
    expect(glyph.textContent).toBe(mark.glyph)
    expect(laneTipOf(glyph, 'focus')).toBe(mark.title)
  })

  it('restores both choices when the same scenario refreshes and the options are still present', () => {
    const view = { ...studio, version: null }
    useViewStore.setState({ sid: studio.id, view, at: null })
    render(<CoreCompareTab />)
    press(carryOn!)
    press(evening!)

    act(() => useViewStore.setState({ stale: true }))
    expect(screen.queryByTestId('tool-compare-options')).not.toBeInTheDocument()
    act(() => useViewStore.setState({ stale: false, view: { ...view, model: { ...model } } }))

    expect(pressed()).toEqual([chip(evening!), chip(carryOn!)])
    expect(useCompareSelection.getState().byScenario.get(studio.id)).toEqual([carryOn!.id, evening!.id])
    const table = tableOf(takings.aim)
    expect(rowsOf(table)).toEqual(optionCards(model).map((card) => rowOf(table, card.heading)))
  })

  it.each([
    { stale: true, error: null },
    { stale: false, error: 'Refresh failed' },
  ])('removes the tool and clears its rings if the model becomes stale or the refresh fails', async (unavailable) => {
    useViewStore.setState({ sid: studio.id, view: { ...studio, version: null }, at: null, ...unavailable })
    render(<CoreCompareTab />)
    expect(screen.queryByTestId('tool-compare-options')).not.toBeInTheDocument()
    expect(ringFrom).not.toHaveBeenCalled()

    act(() => useViewStore.setState({ stale: false, error: null }))
    expect(tool()).toBeVisible()
    expect(ringFrom).toHaveBeenLastCalledWith('tool-compare-options', expect.arrayContaining([evening!.id, weekend!.id]))

    act(() => useViewStore.setState(unavailable))
    expect(screen.queryByTestId('tool-compare-options')).not.toBeInTheDocument()
    expect(ringFrom).toHaveBeenLastCalledWith('tool-compare-options', [])
  })

  it('shows options while the versions are still loading and starts with the default pair on another scenario', async () => {
    useViewStore.setState({ sid: studio.id, view: studio, at: 1 })
    render(<CoreCompareTab />)
    expect(screen.getByTestId('core-compare-loading')).toHaveTextContent('Reading the versions…')
    expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
    press(carryOn!)
    expect(pressed()).toEqual([chip(evening!), chip(carryOn!)])
    await screen.findByTestId('core-compare-none')

    const next = 's_000000000003'
    act(() => useViewStore.setState({ sid: next, view: { ...studio, id: next, version: null }, at: null }))
    expect(pressed()).toEqual([chip(evening!), chip(weekend!)])
  })
})
