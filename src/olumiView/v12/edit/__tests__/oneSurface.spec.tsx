/**
 * SURFACES STEP 2 (18 Nov): one thing open at a time. On the mounted lane canvas (the real ViewCanvas, its right-click menu,
 * edit form, details panel and add form; since step 5 the card's figure editor is the details panel's Value row), at most one is open in every state; Escape closes the open one (from the focused field,
 * as a person presses it) and only after that cancels a waiting challenge; a press on empty canvas closes whatever is open; the card's hover
 * pop-up is never up while one is. Each is bound by the test ids the components render.
 */
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ViewCanvas } from '../../../ViewCanvas'
import { ViewComposer, useViewChat } from '../../../ViewChat'
import { currentModel, useViewStore } from '../../../store'
import { useCanvasStore } from '../../../../canvas/store'
import { drawViewCanvas } from '../../../canvas'
import { causalPlaces, drawKindOf } from '../../../layout'
import { connectionsOf } from '../../inspect/connections'
import { canvasChromeMenuBoundary, menuLook } from '../../../look/menu'
import { LENSES_TESTID } from '../../lenses/LensesMenu'
import { HOVER_CARD_OPEN_DELAY_MS } from '../../../../canvas/components/hoverCard/hoverCardPlacement'
import { useLaneInspector } from '../inspectorStore'
import { useLaneEditor } from '../editorStore'
import { useFrameStage } from '../../frame/useFrameStage'
import { anchorOf, FORM_MIN_SHOWN, freeCanvas, placeBeside } from '../placeBeside'
import { HOVER_CARD_GAP } from '../../../../canvas/components/hoverCard/hoverCardPlacement'
import { setTeamFetch } from '../../../../olumiCore/team/api'
import type { View } from '../../../client'
import { approved, install, SID, uninstall } from './harness'
import { restsOn, worthChecking } from './boardNoteFixtures'
import type { ReactNode } from 'react'
import { WorkedSteps } from '../../../look/WorkedSteps'
import { HoverButton } from '../../../look/Hover'
import { TIP_DELAY } from '../../../look/Tip'

vi.mock('../../../../canvas/components/OutputsDock', () => ({ OutputsDock: () => null }))
// Use the attention note's board shell without depending on its placement measurements.
const attention = vi.hoisted(() => ({ visible: false }))
vi.mock('../../../../canvas/components/OlumiAttentionCard', () => ({
  OlumiAttentionCard: () => attention.visible ? <div className="ok-float" role="complementary" aria-label="Olumi on the board" /> : null,
}))
const lane = vi.hoisted(() => ({ on: true }))
vi.mock('../../../../olumiCore/lane', async (real) => ({ ...(await real<object>()), isOlumiCoreLane: () => lane.on }))
vi.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: 'u1', accessToken: null }), supabase: {} }))
vi.mock('../../../../canvas/nodes/shared/savedGraph', () => ({ useSavedGraphRead: () => ({ status: 'none' }), useSavedGraph: () => null }))

beforeAll(() => { ;(window as unknown as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly ??= class { m22 = 1 } })
afterEach(() => { lane.on = true; attention.visible = false; cleanup(); useLaneInspector.getState().close(); vi.useRealTimers(); uninstall(); useViewChat.setState({ armed: null, text: '' }); useCanvasStore.setState({ nodes: [], edges: [] }) })

const FIG = 'starting_customers', FIG2 = 'customer_target', OPT = 'broader_entry', OTHER = 'single_country_test'
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)) })
let root: HTMLElement
async function board(withComposer = false, view: View = approved(), extra?: ReactNode) {
  const stub = install(view)
  const model = currentModel({ view, error: null, stale: false })!
  const places = await causalPlaces(model, new Map())
  act(() => { drawViewCanvas(model, places) })
  root = render(<div style={{ width: 1232, height: 704 }}><ViewCanvas />{withComposer ? <ViewComposer /> : null}{extra}</div>).container
  await settle()
  return stub
}
const node = (id: string) => root.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!
const pane = () => root.querySelector<HTMLElement>('.react-flow__pane')!

// The surfaces, each by what it renders. (Surfaces step 5: the card's figure editor is not one of them on the lane any more: its pencil opens the details, whose Value row is the
// one place a figure is changed; the older look's pop-over is covered by ONE-13 and oneFigureEditor.spec.tsx.)
const SEEN = {
  form: () => document.querySelector('[data-testid="lane-edit-form"]:not([data-kind="figure-add"])'),
  details: () => document.querySelector('[data-testid="lane-inspector"]'),
  menu: () => document.querySelector('[role="menu"][aria-label="Canvas context menu"]'),
  add: () => document.querySelector('[data-testid="lane-edit-form"][data-kind="figure-add"]'),
}
type Name = keyof typeof SEEN
const open = (): Name[] => (Object.keys(SEEN) as Name[]).filter((k) => SEEN[k]() !== null)
const row = (label: string) => within(document.querySelector('[role="menu"][aria-label="Canvas context menu"]') as HTMLElement).getByText(label)

const OPENERS: Record<Name, () => Promise<void>> = {
  details: async () => { fireEvent.click(node(OPT)); await settle() },
  menu: async () => { fireEvent.contextMenu(node(OTHER)); await settle() },
  form: async () => { fireEvent.contextMenu(node(OTHER)); await settle(); fireEvent.click(row('Add a claim about this')); await settle() },
  add: async () => { fireEvent.click(screen.getByTestId('canvas-add-to-model')); fireEvent.click(screen.getByRole('menuitem', { name: 'Figure' })); await settle() },
}
// The field a person is typing in when they press Escape, for each surface that has one.
const FIELD: Partial<Record<Name, () => HTMLElement>> = {
  form: () => screen.getByTestId('lane-edit-text'),
  add: () => screen.getByTestId('lane-edit-label'),
}

it.each(['working', 'details'] as const)('PH P1 opens %s over the other surface', async (next) => {
  const fixture = approved()
  const view = { ...fixture, model: { ...fixture.model!, cards: fixture.model!.cards.map((card) => card.id === FIG
    ? { ...card, worked: { form: 'sum' as const, steps: [] } } : card) } }
  await board(false, fixture, <WorkedSteps view={view} id={FIG} floating />)
  const working = root.querySelector<HTMLDetailsElement>(`details[data-view="${FIG}.worked"]`)!
  const surfaces = () => document.querySelectorAll(`[data-testid="lane-inspector"], details[data-view="${FIG}.worked"][open]`)
  const openWorking = async () => {
    fireEvent.click(working.querySelector('summary')!)
    await settle()
  }
  if (next === 'working') {
    await OPENERS.details()
    expect(SEEN.details()).toBeInTheDocument()
    await openWorking()
    expect(working.open).toBe(true)
    expect(SEEN.details()).toBeNull()
  } else {
    await openWorking()
    expect(working.open).toBe(true)
    await OPENERS.details()
    expect(working.open).toBe(false)
    expect(SEEN.details()).toBeInTheDocument()
  }
  expect(surfaces()).toHaveLength(1)
})

it('PH P3 clears an open board Tip on pinning and blocks new board Tips until details close; CONTRAST: a control tip off the board still shows', async () => {
  await board(false, approved(), <>
    <div className="react-flow__node"><HoverButton words="A control’s explanation">Hover here</HoverButton></div>
    <HoverButton words="A chrome control’s explanation">Chrome control</HoverButton>
  </>)
  const trigger = screen.getByRole('button', { name: 'Hover here' })
  vi.useFakeTimers()
  const hover = () => {
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' })
    act(() => { vi.advanceTimersByTime(TIP_DELAY) })
  }
  hover()
  expect(screen.getByTestId('lane-tip')).toHaveTextContent('A control’s explanation')
  fireEvent.click(node(OPT))
  expect(SEEN.details()).toBeInTheDocument()
  expect(screen.queryByTestId('lane-tip')).toBeNull()
  fireEvent.pointerLeave(trigger)
  hover()
  expect(screen.queryByTestId('lane-tip')).toBeNull()
  fireEvent.pointerLeave(trigger)
  // CONTRAST: a tip whose control is not on the board (s2: only board notes are silenced) still shows while the sheet is open.
  const chrome = screen.getByRole('button', { name: 'Chrome control' })
  fireEvent.pointerEnter(chrome, { pointerType: 'mouse' })
  act(() => { vi.advanceTimersByTime(TIP_DELAY) })
  expect(screen.getByTestId('lane-tip')).toHaveTextContent('A chrome control’s explanation')
  fireEvent.pointerLeave(chrome)
  fireEvent.click(screen.getByRole('button', { name: 'Close details' }))
  expect(screen.queryByTestId('lane-tip')).toBeNull()
  fireEvent.pointerLeave(trigger)
  hover()
  expect(screen.getByTestId('lane-tip')).toHaveTextContent('A control’s explanation')
})

it('a card’s More actions button reaches the same focused rename heading as right-click', async () => {
  await board()
  fireEvent.click(node(OPT))
  await settle()
  const more = node(OPT).querySelector('[data-card-menu-opener]')!
  fireEvent.click(more)
  await settle()
  fireEvent.click(row('Rename'))
  expect(screen.getByTestId('lane-inspector-name')).toHaveFocus()
  expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-box-card', OPT)
})

it.each(['goal', 'limit'] as const)('Frame Edit on a %s closes the stage and focuses the backing figure', async (family) => {
  const view = approved(), model = view.model!
  const aim = model.cards.find((card) => card.family === family)!
  const measure = model.links.find((link) => link.to === aim.id && link.title === (family === 'goal' ? 'target' : 'bound'))!
  const source = model.cards.find((card) => card.id === FIG)!
  model.cards = model.cards.map((card) => card.id === measure.from || card.id === aim.id ? { ...card, figure: source.figure } : card)
  await board(false, view)
  act(() => useFrameStage.getState().show())
  expect(screen.getByTestId('frame-stage')).toBeInTheDocument()
  const bound = aim.bound ?? source.figure!
  fireEvent.click(screen.getByRole('button', { name: `Edit: ${aim.heading} · ${bound.text}` }))
  expect(screen.queryByTestId('frame-stage')).toBeNull()
  expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-box-card', measure.from)
  expect(screen.getByTestId('inspector-figure-typed')).toHaveFocus()
})

it.each(['goal', 'limit'] as const)('Frame Details on a %s in words opens its own heading in details', async (family) => {
  const view = approved(), model = view.model!
  const aim = model.cards.find((card) => card.family === family)!
  model.cards = model.cards.map((card) => card.id === aim.id ? { ...card, figure: null, bound: null } : card)
  model.links = model.links.filter((link) => link.to !== aim.id)
  await board(false, view)
  act(() => useFrameStage.getState().show())
  fireEvent.click(screen.getByRole('button', { name: `Details: ${aim.heading}` }))
  expect(screen.queryByTestId('frame-stage')).toBeNull()
  expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-box-card', aim.id)
  expect(screen.getByTestId('lane-inspector-title')).toHaveTextContent(aim.heading)
})

// CHANGED BY DESIGN (one word: option, Paul 3 Dec)
it('Frame Add an option closes the stage and opens the lane option form', async () => {
  const view = approved()
  const core = await board(false, view)
  act(() => useFrameStage.getState().show())
  const addRoute = within(screen.getByTestId('frame-stage')).getByRole('button', { name: 'Add an option' })
  expect(addRoute).not.toHaveAttribute('aria-disabled')
  fireEvent.click(addRoute)
  expect(screen.queryByTestId('frame-stage')).toBeNull()
  expect(useLaneInspector.getState().current).toMatchObject({
    kind: 'form',
    spec: { kind: 'item', sid: SID, base: view.model!.edit_base, item: 'choice', concerns: [], about: null, pickFigure: null },
  })
  const form = screen.getByRole('dialog', { name: 'Add an option' })
  expect(form).toHaveAttribute('data-kind', 'item')
  expect(within(form).getByRole('textbox', { name: 'Option' })).toHaveFocus()
  expect(core.posts()).toEqual([])
})

describe('a Frame route hands off to the pinned Sheet', () => {
  const fixture: View = JSON.parse(readFileSync('src/olumiView/fixtures/r5/effects.view3.json', 'utf8'))
  const routeId = 'opt_a'
  const testText = 'One missing input: an answer to ‘How long does training take?’'
  const openRoute = async (content: 'premise' | 'next-test') => {
    const model = fixture.model!
    const base = model.cards.find((card) => card.family === 'goal')!
    const route = {
      ...base, id: routeId, family: 'option', heading: 'Carry on as now', bound: null, author: null, rests_on: [], figure: null,
      olumi: { glyph: '◆', title: 'Proposed by Olumi' },
      premises: content === 'premise' ? [{ id: 'p1', text: 'Training takes time' }] : [],
      rows: content === 'next-test' ? [{ kind: 'none', aim_id: 'aim_mine', text: 'Not calculated', title: 'Not calculated', next_test: testText }] : [],
    } as unknown as typeof base
    await board(false, { ...fixture, id: SID, model: { ...model, cards: [route] } })
    act(() => useFrameStage.getState().show())
    fireEvent.click(screen.getByTestId(`frame-route-${routeId}`))
    await settle()
    return screen.getByTestId('lane-inspector')
  }

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): opening closes the Frame, focuses the Sheet and Escape returns to the board card.
  it('closes the Frame on handoff and closes the Sheet on Escape', async () => {
    const sheet = await openRoute('premise')
    expect(screen.queryByTestId('frame-stage')).toBeNull()
    expect(sheet).toHaveAttribute('data-box-card', routeId)
    expect(sheet).toContainElement(document.activeElement as HTMLElement)
    expect(within(sheet).getByRole('button', { name: 'To check' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(sheet).getByText('Training takes time', { exact: true })).toBeVisible()
    expect(within(sheet).queryByRole('dialog', { name: 'To check' })).toBeNull()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByTestId('lane-inspector')).toBeNull()
    expect(node(routeId)).toHaveFocus()
    expect(screen.queryByTestId('frame-stage')).toBeNull()
  })

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): an inside press preserves the Sheet, and a canvas press dismisses it.
  it('stays open for an inside press and dismisses on the empty canvas', async () => {
    const sheet = await openRoute('next-test')
    fireEvent.pointerDown(within(sheet).getByText(testText, { exact: true }))
    expect(sheet).toBeInTheDocument()
    fireEvent.click(pane())
    expect(sheet).not.toBeInTheDocument()
  })

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): scrolling and resizing keep To check with the Sheet.
  it('keeps the first fold open through Sheet scroll and window resize', async () => {
    const sheet = await openRoute('next-test')
    const checks = within(sheet).getByTestId('lane-inspector-to-check')
    fireEvent.scroll(checks.parentElement!)
    fireEvent(window, new Event('resize'))
    await settle()
    expect(screen.getByTestId('lane-inspector')).toBe(sheet)
    expect(within(checks).getByRole('button', { name: 'To check' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(checks).getByText(testText, { exact: true })).toBeVisible()
  })
})

describe('surfaces step 2: one thing open at a time', () => {
  it('ONE-1 opening any one closes whatever else was open: after each opening, exactly that one is open (every kind opened after every other)', async () => {
    await board()
    const order: Name[] = ['add', 'details', 'menu', 'details', 'form', 'add', 'menu', 'form', 'menu', 'details', 'add', 'form', 'details']
    for (const k of order) { await OPENERS[k](); expect(open(), `after opening ${k}`).toEqual([k]) }
  })

  it.each(['form', 'add', 'details', 'menu'] as Name[])('ONE-2a Escape closes the open %s, pressed where a person presses it: in its field when it has one, else on the board', async (k) => {
    await board()
    await OPENERS[k]()
    expect(open()).toEqual([k])
    fireEvent.keyDown(FIELD[k]?.() ?? document.body, { key: 'Escape' })
    await settle()
    expect(open(), `Escape with ${k} open`).toEqual([])
  })

  it.each(['form', 'add'] as Name[])('ONE-2b Escape closes the open %s from anywhere, not only from inside it (focus on the board)', async (k) => {
    await board()
    await OPENERS[k]()
    expect(open()).toEqual([k])
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await settle()
    expect(open(), `Escape on the board with ${k} open`).toEqual([])
  })

  it.each(['form', 'add', 'details', 'menu'] as Name[])('ONE-3 a press on empty canvas closes the open %s', async (k) => {
    await board()
    await OPENERS[k]()
    expect(open()).toEqual([k])
    fireEvent.click(pane())
    await settle()
    expect(open(), `empty-canvas press with ${k} open`).toEqual([])
  })

  it('ONE-4 lane card hover opens neither note nor old pop-up, with or without another surface open', async () => {
    const view = approved()
    view.model!.cards = view.model!.cards.map((c) => c.id === FIG2 ? { ...c, rests_on: [{ id: FIG, label: 'Current demand', whose: 'theirs' as const }] } : c)
    await board(false, view)
    const hover = (id: string): { peek: string | null; old: boolean } => {
      vi.useFakeTimers()
      fireEvent.mouseEnter(node(id).querySelector('[role="group"]')!)
      act(() => { vi.advanceTimersByTime(HOVER_CARD_OPEN_DELAY_MS + 50) })
      const seen = { peek: document.querySelector('[data-testid="board-note"]')?.getAttribute('data-note-for') ?? null, old: document.querySelector('[data-testid="node-hover-card"]') !== null }
      fireEvent.mouseLeave(node(id).querySelector('[role="group"]')!)
      act(() => { vi.advanceTimersByTime(500) })
      vi.useRealTimers()
      return seen
    }
    expect(open()).toEqual([])
    // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): entry and leave keep the board note absent, even with no competing surface.
    expect(hover(FIG2), 'no surface open and no pointer note').toEqual({ peek: null, old: false })
    expect(document.querySelector('[data-testid="board-note"]'), 'no note after pointer leave').toBeNull()
    for (const k of ['details', 'menu', 'add'] as Name[]) {
      await OPENERS[k]()
      expect(open()).toEqual([k])
      // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): the pointer note stays absent while each surface is open.
      expect(hover(FIG2), `no pointer note while ${k} is open`).toEqual({ peek: null, old: false })
      expect(open(), `the hover changed nothing while ${k} is open`).toEqual([k])
    }
  })

  it.each(['add', 'menu'] as Name[])('ONE-5 Escape order with a waiting challenge: the first press closes the open %s and leaves the challenge waiting; the next press cancels it', async (k) => {
    await board(true)
    act(() => { useFrameStage.getState().hide(); useViewChat.setState({ armed: 'opposite' }) }) // the Frame page is its own layer (it stands over a fresh board): shut here, so the order under test is surface, then wait
    // The menu on the empty board: right-clicking a card selects it, and a waiting challenge goes to the selected card.
    if (k === 'menu') { fireEvent.contextMenu(pane()); await settle() } else await OPENERS[k]()
    expect(open()).toEqual([k])
    fireEvent.keyDown(FIELD[k]?.() ?? document.body, { key: 'Escape' })
    await settle()
    expect(open(), 'first Escape closes the canvas surface').toEqual([])
    expect(useViewChat.getState().armed, 'first Escape leaves the challenge waiting').toBe('opposite')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(useViewChat.getState().armed, 'second Escape cancels it').toBeNull()
  })

  it('ONE-7 Escape typed in another text field that takes it for its own (an on-card rename stops the key) is that field\'s own: the open surface stays; a field with no Escape of its own leaves it to the top layer', async () => {
    await board()
    await OPENERS.details()
    const other = document.body.appendChild(document.createElement('input'))
    const own = (e: KeyboardEvent) => { e.stopPropagation() }
    other.addEventListener('keydown', own)
    other.focus()
    fireEvent.keyDown(other, { key: 'Escape' })
    await settle()
    expect(open()).toEqual(['details'])
    other.removeEventListener('keydown', own)
    fireEvent.keyDown(other, { key: 'Escape' })
    await settle()
    expect(open(), 'a field with no Escape of its own: the top layer takes the press').toEqual([])
    other.remove()
  })

  it('ONE-8 a "Your figure" save in flight holds the details panel open: empty-canvas press, Escape and another surface leave it; core\'s refusal then lands in it', async () => {
    await board()
    await OPENERS.details()
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: FIG }) })
    let release: (r: Response) => void = () => {}
    const held = new Promise<Response>((r) => { release = r })
    // Hold only core's POST; everything else answers as the harness stub does.
    const calls: string[] = []
    setTeamFetch((async (u: unknown, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${String(u)}`)
      if (method === 'POST') return held
      return new Response(JSON.stringify(useViewStore.getState().view), { status: 200 })
    }) as unknown as typeof fetch)
    fireEvent.change(screen.getByTestId('inspector-figure-typed'), { target: { value: '1200' } })
    fireEvent.click(screen.getByTestId('inspector-figure-set'))
    await settle()
    expect(calls.some((c) => c.startsWith('POST')), 'the save is in flight').toBe(true)
    fireEvent.click(pane()); await settle()
    expect(open(), 'empty-canvas press while saving').toEqual(['details'])
    fireEvent.keyDown(document.body, { key: 'Escape' }); await settle()
    expect(open(), 'Escape while saving').toEqual(['details'])
    fireEvent.contextMenu(node(OTHER)); await settle()
    expect(open(), 'right-click while saving').toEqual(['details'])
    fireEvent.click(screen.getByTestId('canvas-add-to-model')); await settle()
    expect(screen.queryByRole('menuitem', { name: 'Figure' })).toBeNull()
    expect(open(), 'opening another surface while saving').toEqual(['details'])
    await act(async () => { release(new Response(JSON.stringify({ error: 'That figure is outside what the model allows.' }), { status: 409 })); await new Promise((r) => setTimeout(r, 60)) })
    expect(screen.getByTestId('inspector-figure-note'), 'core\'s refusal is shown in the panel').toHaveTextContent('That figure is outside what the model allows.')
    expect(open()).toEqual(['details'])
  })

  it('ONE-9 Escape in the message box with a canvas surface open closes the surface and leaves the waiting challenge waiting (S4 press: it used to leave the surface open); the next Escape, with none open, cancels the challenge', async () => {
    await board(true)
    act(() => { useViewChat.setState({ armed: 'opposite' }) })
    // Opened from the store: pressing a card would pick it for the waiting challenge.
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: OPT }) }); await settle()
    expect(open()).toEqual(['details'])
    const field = document.getElementById('view-chat-text') as HTMLElement
    field.focus()
    fireEvent.keyDown(field, { key: 'Escape' }); await settle()
    expect(useViewChat.getState().armed, 'surface was open: the challenge keeps waiting').toBe('opposite')
    expect(open(), 'the surface is closed by the first press').toEqual([])
    fireEvent.keyDown(field, { key: 'Escape' }); await settle()
    expect(useViewChat.getState().armed, 'contrast: nothing open, Escape cancels it').toBeNull()
  })

  it('ONE-10 a press on an option card\'s pencil opens its details with the Value row\'s field focused, and the press is the control\'s own (the card\'s "open details" does not run a second time over it)', async () => {
    const base = approved()
    const quantity = base.model!.cards.find((c) => c.id === FIG)!
    const view = { ...base, model: { ...base.model!, cards: base.model!.cards.map((c) => (c.id === OPT ? { ...c, figure: quantity.figure } : c)) } } as View
    await board(false, view)
    fireEvent.click(screen.getByTestId(`view-figure-edit-${OPT}`)); await settle()
    expect(open(), 'the details are open, and no pop-over under the card').toEqual(['details'])
    expect(useLaneInspector.getState().current, 'asked for the figure, not just opened').toMatchObject({ kind: 'details', edit: 'value', target: { kind: 'card', id: OPT } })
    expect(document.activeElement).toBe(screen.getByTestId('inspector-figure-typed'))
  })

  it('ONE-11 / PH P7 a risk card\'s pencil focuses the chance field, which gets Escape before the sheet or waiting challenge', async () => {
    await board(true)
    const pencil = () => within(node('slow_ramp')).getByTestId('view-figure-edit-slow_ramp')
    fireEvent.click(pencil()); await settle()
    expect(open(), 'the pencil opens the details, never the small form').toEqual(['details'])
    expect(document.activeElement).toBe(screen.getByTestId('inspector-figure-chance'))
    expect(useLaneEditor.getState().active, 'the pencil starts the chance edit').not.toBeNull()
    fireEvent.keyDown(screen.getByTestId('inspector-figure-chance'), { key: 'Escape' }); await settle()
    expect(open(), 'Escape cancels the edit and leaves details open').toEqual(['details'])
    // The chance field is the sheet's Value row and stays drawn; the first Escape releases its edit (escapeSurface).
    expect(useLaneEditor.getState().active, 'the first Escape released the edit').toBeNull()
    fireEvent.click(pencil()); await settle()
    expect(open()).toEqual(['details'])
    act(() => { useViewChat.setState({ armed: 'opposite' }) })
    fireEvent.keyDown(document.body, { key: 'Escape' }); await settle()
    expect(open()).toEqual(['details'])
    expect(useViewChat.getState().armed, 'the first Escape cancelled the edit and left the challenge waiting').toBe('opposite')
  })

  it('ONE-12 "Your figure" is per card: selecting another card without starting an edit preserves the draft for the original card', async () => {
    await board()
    const calls: string[] = []
    setTeamFetch((async (u: unknown, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${String(u)} ${String(init?.body ?? '')}`)
      return new Response(JSON.stringify(useViewStore.getState().view), { status: 200 })
    }) as unknown as typeof fetch)
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: FIG }) }); await settle()
    fireEvent.change(screen.getByTestId('inspector-figure-typed'), { target: { value: '777' } })
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: FIG2 }) }); await settle()
    expect((screen.getByTestId('inspector-figure-typed') as HTMLInputElement).value, 'card B starts from its own draft').toBe('')
    expect(screen.queryByTestId('inspector-figure-set'), 'B\'s empty field has no Set to press (S4 details)').toBeNull()
    fireEvent.submit(screen.getByTestId('inspector-your-figure')); await settle()
    expect(calls.filter((c) => c.startsWith('POST')), 'nothing of A\'s is posted for B').toEqual([])
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: FIG }) }); await settle()
    expect((screen.getByTestId('inspector-figure-typed') as HTMLInputElement).value, 'back on A: A\'s words').toBe('777')
  })

  it('ONE-13 the older look is unchanged: where the core lane is off, a press on a card\'s own control still reaches "open details" (the exclusion list is the lane\'s)', async () => {
    const base = approved()
    const quantity = base.model!.cards.find((c) => c.id === FIG)!
    const view = { ...base, model: { ...base.model!, cards: base.model!.cards.map((c) => (c.id === OPT ? { ...c, figure: quantity.figure } : c)) } } as View
    await board(false, view)
    lane.on = false
    fireEvent.click(screen.getByTestId(`view-figure-edit-${OPT}`)); await settle()
    expect(open(), 'older look: the press on the pencil also opens the details, as before').toEqual(['details'])
    lane.on = true
    fireEvent.click(pane()); await settle()
    fireEvent.click(screen.getByTestId(`view-figure-edit-${OPT}`)); await settle()
    expect(open(), 'contrast, lane on: the pencil asks for the figure in the details (the one place), no pop-over').toEqual(['details'])
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', edit: 'value' })
  })

  it('ONE-6 (kept as today) words typed in the edit form survive another surface opening, and are there when it is opened again', async () => {
    await board()
    await OPENERS.form()
    fireEvent.change(screen.getByTestId('lane-edit-text'), { target: { value: 'My own claim' } })
    fireEvent.click(screen.getByTestId(`view-figure-edit-${FIG}`)); await settle()
    expect(open()).toEqual(['details'])
    await OPENERS.form()
    expect((screen.getByTestId('lane-edit-text') as HTMLInputElement).value).toBe('My own claim')
  })
})

// SURFACES STEP 3 (18 Nov): the details open beside their card. Boxes are mocked as the hover-card specs do (jsdom lays nothing out): each card's box
// from a table, the panel's from where it was placed (its two position properties; the old fixed corner, 76 x 112, where it set none).
describe('surfaces step 3: details beside their card', () => {
  type Box = { left: number; top: number; width: number; height: number }
  const cards: Record<string, Box> = {}
  const PANEL = { width: 280, height: 300 }
  const rectOf = (b: Box) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => ({}) }) as DOMRect
  // The panel's box from where it was placed and the height it was capped to (its two position properties and its cap; the old fixed corner, 76 x 112, where it set none).
  const panelBox = (el: Element): Box => {
    const s = (el as HTMLElement).style
    return { left: parseFloat(s.getPropertyValue('--lane-details-x')) || 76, top: parseFloat(s.getPropertyValue('--lane-details-y')) || 112, width: PANEL.width, height: Math.min(PANEL.height, parseFloat(s.getPropertyValue('--lane-details-h')) || PANEL.height) }
  }
  const FORM_HEIGHT = 420
  const formBox = (el: Element): Box => {
    const s = (el as HTMLElement).style
    return { left: parseFloat(s.getPropertyValue('--lane-form-x')) || parseFloat(s.left) || 8, top: parseFloat(s.getPropertyValue('--lane-form-y')) || parseFloat(s.top) || 8, width: 280, height: Math.min(formHeight.now, parseFloat(s.getPropertyValue('--lane-form-h')) || formHeight.now) }
  }
  const formHeight = { now: PANEL.height }
  // The window's chrome, as boxes by selector (the left rail, the top bar, the outputs dock), for a small free canvas.
  const chrome: Array<[string, Box]> = []
  const extras: HTMLElement[] = []
  const withChrome = (): void => {
    for (const [tag, label, role] of [['nav', 'Canvas tools', null], ['aside', 'Outputs dock', null], ['div', null, 'banner']] as const) {
      const el = document.createElement(tag); if (label !== null) el.setAttribute('aria-label', label); if (role !== null) el.setAttribute('role', role)
      document.body.appendChild(el); extras.push(el)
    }
    chrome.push(['nav[aria-label="Canvas tools"]', { left: 0, top: 112, width: 76, height: 400 }], ['aside[aria-label="Outputs dock"]', { left: 536, top: 112, width: 24, height: 400 }], ['[role="banner"]', { left: 0, top: 0, width: 560, height: 112 }])
  }
  const mockBoxes = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const node = this.closest('.react-flow__node')
    if (node !== null) return rectOf(cards[node.getAttribute('data-id') ?? ''] ?? { left: 0, top: 0, width: 0, height: 0 })
    if (this.matches('[data-testid="lane-inspector"]')) return rectOf(panelBox(this))
    if (this.matches('[data-testid="lane-edit-form"]')) return rectOf(formBox(this))
    for (const [sel, box] of chrome) if (this.matches(sel)) return rectOf(box)
    return rectOf({ left: 0, top: 0, width: 0, height: 0 })
  })
  const area = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  const inspector = () => document.querySelector<HTMLElement>('[data-testid="lane-inspector"]')!
  const win = { w: window.innerWidth, h: window.innerHeight }
  afterEach(() => { vi.restoreAllMocks(); for (const k of Object.keys(cards)) delete cards[k]; chrome.length = 0; for (const e of extras.splice(0)) e.remove(); formHeight.now = PANEL.height; Object.assign(window, { innerWidth: win.w, innerHeight: win.h }); lane.on = true })

  it('S3-a the panel stands beside its own card and never over it, wherever the card is (on the old corner, mid-board, near the dock), and follows when the board moves; no fixed corner', async () => {
    mockBoxes()
    await board()
    for (const [label, box] of [['on the old corner', { left: 100, top: 130, width: 220, height: 120 }], ['mid-board', { left: 400, top: 300, width: 220, height: 120 }], ['near the dock', { left: 760, top: 300, width: 220, height: 120 }]] as const) {
      cards[OPT] = box
      act(() => { useLaneInspector.getState().close() })
      fireEvent.click(node(OPT)); await settle()
      const mine = rectOf(box), panel = rectOf(panelBox(inspector()))
      expect(area(panel, mine), `${label}: the panel's box over its own card`).toBe(0)
      expect(panel.left, `${label}: inside the window`).toBeGreaterThanOrEqual(0)
      expect(panel.right, `${label}: inside the window`).toBeLessThanOrEqual(window.innerWidth)
      expect(inspector().className, 'no fixed corner').not.toMatch(/left-\[76px\]|top-\[112px\]/)
    }
    // It follows: the card moves (a pan), the panel is placed again beside the card's new place.
    cards[OPT] = { left: 300, top: 400, width: 220, height: 120 }; await settle()
    expect(area(rectOf(panelBox(inspector())), rectOf(cards[OPT])), 'after the board moved').toBe(0)
    expect(panelBox(inspector()).left, 'it moved with the card').toBeGreaterThan(300)
  })

  it('S3-b a press on a card that is not an option (a quantity card) opens its details on the lane, the card\'s own pencil does not, and the older look opens them for an option only', async () => {
    await board()
    fireEvent.click(node(FIG)); await settle()
    expect(open()).toEqual(['details'])
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: FIG } })
    act(() => { useLaneInspector.getState().close() })
    fireEvent.click(screen.getByTestId(`view-figure-edit-${FIG}`)); await settle()
    expect(open(), 'the pencil opens the details too, for the figure').toEqual(['details'])
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', edit: 'value', target: { kind: 'card', id: FIG } })
    act(() => { useLaneInspector.getState().dismiss(true) })
    lane.on = false
    fireEvent.click(node(FIG)); await settle()
    expect(open(), 'older look: a quantity card still opens nothing').toEqual([])
    fireEvent.click(node(OPT)); await settle()
    expect(open(), 'contrast, older look: an option still opens its details').toEqual(['details'])
  })

  it('S3-c the panel holds, drawn open, the card\'s own authorship and, for an option with a result, its headline basis sentence; each by its card, none of another\'s', async () => {
    const base = approved()
    const BASIS = 'In this model, on current information, the chance of meeting your goal rests on Olumi’s assumption that each link might not hold.'
    const view = { ...base, model: { ...base.model!, cards: base.model!.cards.map((c) => (c.id === OPT
      ? { ...c, author: { text: 'Your option', by: 'you', title: 'You wrote this' }, headline: { ...(c.headline ?? {}), title: BASIS } }
      : c.id === OTHER ? { ...c, author: { text: 'Olumi’s estimate', by: 'olumi', title: 'Olumi estimated this' } } : c)) } } as unknown as View
    await board(false, view)
    fireEvent.click(node(OPT)); await settle()
    expect(screen.getByTestId('lane-inspector-author')).toHaveTextContent('Your option')
    expect(screen.getByTestId('lane-inspector-basis')).toHaveTextContent(BASIS)
    fireEvent.click(node(OTHER)); await settle()
    expect(screen.getByTestId('lane-inspector-author'), 'the other card\'s own authorship').toHaveTextContent('Olumi’s estimate')
    expect(screen.getByTestId('lane-inspector-author').className, 'Olumi\'s in Olumi\'s blue').toMatch(/text-info/)
    expect(screen.queryByTestId('lane-inspector-basis'), 'no result, no basis sentence').toBeNull()
  })

  it('S3-d the one form opened from the panel takes the panel\'s place: at the panel\'s own position, not a fixed corner', async () => {
    mockBoxes()
    await board()
    cards[FIG] = { left: 500, top: 350, width: 220, height: 120 }
    fireEvent.click(node(FIG)); await settle()
    const at = { x: parseFloat(inspector().style.getPropertyValue('--lane-details-x')), y: parseFloat(inspector().style.getPropertyValue('--lane-details-y')) }
    expect(at.x, 'the panel is not on the old corner').not.toBe(76)
    const button = OPEN_EDIT()
    fireEvent.click(button); await settle()
    expect(open(), 'the form replaced the panel').toEqual(['form'])
    const form = document.querySelector<HTMLElement>('[data-testid="lane-edit-form"]')!
    expect({ x: parseFloat(form.style.getPropertyValue('--lane-form-x')), y: parseFloat(form.style.getPropertyValue('--lane-form-y')) }, 'the form stands where the panel stood').toEqual(at)
  })

  const ownCard = (id: string) => rectOf(cards[id]!)
  // Step A: the box's edit rows (Rename, add a risk, …) open from its "More" press; the first one core offers is pressed here.
  const OPEN_EDIT = () => {
    if (document.querySelector('[data-testid="lane-inspector"] [role="group"][aria-label="Edit"]') === null) fireEvent.click(screen.getByTestId('lane-inspector-more'))
    return document.querySelector<HTMLElement>('[data-testid="lane-inspector"] [role="group"][aria-label="Edit"] [data-testid="lane-inspector-add-claim"]')!
  }

  it('S3-e a card where no side holds the whole panel: the panel is cut to the room on the roomiest side (its body scrolls, its header and close stay), never over its own card, and inside the free canvas', async () => {
    mockBoxes(); withChrome()
    Object.assign(window, { innerWidth: 560, innerHeight: 512 })      // free canvas: 76..536 x 112..512, 460 x 400, with the rail and the dock
    await board()
    cards[OPT] = { left: 230, top: 270, width: 220, height: 120 }      // mid-board: 154 left, 86 right, 126 below, 142 above: no side holds 280 x 300
    fireEvent.click(node(OPT)); await settle()
    const panel = rectOf(panelBox(inspector())), mine = ownCard(OPT)
    expect(area(panel, mine), 'the panel over its own card').toBe(0)
    expect(panel.left, 'inside the free canvas').toBeGreaterThanOrEqual(76); expect(panel.right).toBeLessThanOrEqual(536)
    expect(panel.top).toBeGreaterThanOrEqual(112); expect(panel.bottom).toBeLessThanOrEqual(512)
    expect(inspector().style.getPropertyValue('--lane-details-h'), 'cut to the roomiest side (above: 142)').toBe('142px')
    expect(inspector().querySelector('[data-testid="lane-inspector-title"]'), 'the header is outside the scrolling body').not.toBeNull()
    expect(inspector().querySelector('.overflow-y-auto [data-testid="lane-inspector-title"]')).toBeNull()
    expect(screen.getByLabelText('Close details').closest('.overflow-y-auto'), 'the close stays').toBeNull()
  })

  it('S3-f the older look keeps the fixed corner, no new lines and the old form anchor (372, 112)', async () => {
    const base = approved()
    const view = { ...base, model: { ...base.model!, cards: base.model!.cards.map((c) => (c.id === OPT ? { ...c, author: { text: 'Your option', by: 'you', title: 'You wrote this' }, headline: { ...(c.headline ?? {}), title: 'Basis sentence' } } : c)) } } as unknown as View
    lane.on = false
    await board(false, view)
    fireEvent.click(node(OPT)); await settle()
    expect(inspector().className).toMatch(/left-\[76px\]/); expect(inspector().className).toMatch(/top-\[112px\]/)
    expect(inspector().style.getPropertyValue('--lane-details-x'), 'no placement written').toBe('')
    expect(screen.queryByTestId('lane-inspector-author')).toBeNull(); expect(screen.queryByTestId('lane-inspector-basis')).toBeNull()
    fireEvent.click(OPEN_EDIT()); await settle()
    const form = document.querySelector<HTMLElement>('[data-testid="lane-edit-form"]')!
    expect({ x: form.style.left, y: form.style.top }, 'the old anchor').toEqual({ x: '372px', y: '112px' })
  })

  it('S3-g the form opened from a panel that stands above its card: taller than the panel, it still never covers the card (same rule, same card), inside the free canvas', async () => {
    mockBoxes()
    await board()
    cards[FIG] = { left: 40, top: 560, width: 940, height: 120 }   // no side but above holds a panel
    fireEvent.click(node(FIG)); await settle()
    expect(parseFloat(inspector().style.getPropertyValue('--lane-details-y')), 'the panel is above its card').toBeLessThan(560)
    formHeight.now = FORM_HEIGHT
    fireEvent.click(OPEN_EDIT()); await settle()
    const form = document.querySelector<HTMLElement>('[data-testid="lane-edit-form"]')!
    const box = rectOf(formBox(form))
    expect(area(box, ownCard(FIG)), 'the form over its own card').toBe(0)
    expect(box.top).toBeGreaterThanOrEqual(0); expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
  })

  it('S3-h a link\'s anchor is the middle of its drawn line, not of its box; the box middle where the line cannot be measured', () => {
    const ID = 'a->b:causal'
    const edge = document.createElement('div'); edge.className = 'react-flow__edge'; edge.setAttribute('data-id', ID)
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('class', 'react-flow__edge-path'); edge.appendChild(path)
    edge.getBoundingClientRect = () => rectOf({ left: 0, top: 0, width: 200, height: 200 })
    document.body.appendChild(edge); extras.push(edge)
    expect(anchorOf({ kind: 'link', id: ID }).anchor, 'no line to measure: the box middle').toEqual({ left: 100, top: 100, right: 100, bottom: 100 })
    Object.assign(path, { getTotalLength: () => 100, getPointAtLength: (l: number) => ({ x: l, y: 0 }), getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 10, f: 20 }) })
    expect(anchorOf({ kind: 'link', id: ID }).anchor, 'half way along the line, on screen').toEqual({ left: 60, top: 20, right: 60, bottom: 20 })
  })

  it('S3-i a card panned off the free canvas: the panel stays visible and focusable, inside the free canvas, and a press on Escape closes it as a normal visible surface', async () => {
    mockBoxes()
    await board()
    cards[OPT] = { left: 400, top: 300, width: 220, height: 120 }
    fireEvent.click(node(OPT)); await settle()
    const shown = inspector()
    cards[OPT] = { left: -2000, top: 300, width: 220, height: 120 }; await settle()
    expect(inspector(), 'the same panel, still mounted').toBe(shown)
    expect(shown.getAttribute('aria-hidden')).toBeNull(); expect(shown.hasAttribute('inert')).toBe(false); expect(shown.hasAttribute('data-off')).toBe(false)
    const close = screen.getByLabelText('Close details'); close.focus()
    expect(document.activeElement, 'focusable').toBe(close)
    const box = rectOf(panelBox(shown))
    expect(box.left).toBeGreaterThanOrEqual(0); expect(box.right).toBeLessThanOrEqual(window.innerWidth)
    expect(box.top).toBeGreaterThanOrEqual(0); expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
    expect(shown.style.getPropertyValue('--lane-details-x'), 'placed, not left hidden').not.toBe('')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(open(), 'Escape closes it').toEqual([])
  })

  it('S3-j capped to 120px, the form keeps Save, Cancel and its error line outside the scrolling element, visible', async () => {
    mockBoxes(); withChrome()
    Object.assign(window, { innerWidth: 560, innerHeight: 512 })
    await board()
    cards[OPT] = { left: 230, top: 270, width: 220, height: 120 }
    fireEvent.click(node(OPT)); await settle()
    formHeight.now = FORM_HEIGHT
    fireEvent.click(OPEN_EDIT()); await settle()
    const form = document.querySelector<HTMLElement>('[data-testid="lane-edit-form"]')!
    form.style.setProperty('--lane-form-h', '120px')
    for (const id of ['lane-edit-go', 'lane-edit-cancel']) {
      const b = screen.getByTestId(id)
      expect(form.contains(b), id).toBe(true)
      expect(b.closest('.overflow-y-auto'), `${id} outside the scrolling element`).toBeNull()
    }
    expect(form.querySelector('.overflow-y-auto [data-testid="lane-edit-text"]'), 'the fields scroll').not.toBeNull()
    expect(form.getAttribute('aria-hidden')).toBeNull(); expect(form.hasAttribute('inert')).toBe(false)
  })

  it('S3-k with nothing moving, a further frame performs no style write on a capped panel', async () => {
    mockBoxes(); withChrome()
    Object.assign(window, { innerWidth: 560, innerHeight: 512 })
    await board()
    cards[OPT] = { left: 230, top: 270, width: 220, height: 120 }
    fireEvent.click(node(OPT)); await settle()
    const el = inspector()
    expect(el.style.getPropertyValue('--lane-details-h'), 'capped').not.toBe('')
    const writes: string[] = []
    const set = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, k: string) { if (this === el.style) writes.push(`set ${k}`) })
    const rem = vi.spyOn(CSSStyleDeclaration.prototype, 'removeProperty').mockImplementation(function (this: CSSStyleDeclaration, k: string) { if (this === el.style) writes.push(`remove ${k}`); return '' })
    await settle()
    set.mockRestore(); rem.mockRestore()
    expect(writes).toEqual([])
  })

  it('S3-l a target with no drawn card: the panel and the form stand at the free canvas top-left fallback, not the previous card\'s place and not 8, 8', async () => {
    mockBoxes()
    await board()
    cards[OPT] = { left: 500, top: 350, width: 220, height: 120 }; cards[OTHER] = { left: 100, top: 400, width: 220, height: 120 }
    fireEvent.click(node(OPT)); await settle()
    const prev = { x: inspector().style.getPropertyValue('--lane-details-x'), y: inspector().style.getPropertyValue('--lane-details-y') }
    expect(prev.x).not.toBe('')
    node(OTHER).setAttribute('data-id', 'undrawn')      // OTHER's card is in the model, but not drawn on the canvas
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: OTHER }) }); await settle()
    const at = { x: inspector().style.getPropertyValue('--lane-details-x'), y: inspector().style.getPropertyValue('--lane-details-y') }
    expect(at, 'not the previous card\'s place').not.toEqual(prev)
    const free = freeCanvas()
    expect(at, 'exactly the free canvas top-left, one gap in').toEqual({ x: `${free.left + HOVER_CARD_GAP}px`, y: `${free.top + HOVER_CARD_GAP}px` })
    fireEvent.click(OPEN_EDIT()); await settle()
    const form = document.querySelector<HTMLElement>('[data-testid="lane-edit-form"]')!
    expect({ x: form.style.getPropertyValue('--lane-form-x'), y: form.style.getPropertyValue('--lane-form-y') }, 'the form uses the same fallback').toEqual(at)
  })

  it('S3-n a target with no drawn card and a form taller than the free canvas: the form is capped to the free canvas\'s height (Save stays reachable), never left to run below the window (Codex 008 item 4)', async () => {
    mockBoxes()
    await board()
    cards[OPT] = { left: 500, top: 350, width: 220, height: 120 }; cards[OTHER] = { left: 100, top: 400, width: 220, height: 120 }
    node(OTHER).setAttribute('data-id', 'undrawn')
    act(() => { useLaneInspector.getState().open({ kind: 'card', id: OTHER }) }); await settle()
    formHeight.now = freeCanvas().bottom - freeCanvas().top + 300   // taller than the free canvas, whatever this window is
    fireEvent.click(OPEN_EDIT()); await settle(); await settle()
    const form = document.querySelector<HTMLElement>('[data-testid="lane-edit-form"]')!
    const free = freeCanvas(), cap = parseFloat(form.style.getPropertyValue('--lane-form-h'))
    expect(Number.isFinite(cap), 'the form carries a height cap').toBe(true)
    expect(parseFloat(form.style.getPropertyValue('--lane-form-y')) + cap).toBeLessThanOrEqual(free.bottom)
    expect(form.querySelector('[data-testid="lane-edit-save"], button[type="submit"]'), 'Save is drawn').not.toBeNull()
  })

  it('S3-o the panel never covers a foot control (the viewport column): it takes a clear alignment and keeps its height', () => {
    const free = { left: 0, top: 0, right: 900, bottom: 700 }, card = { left: 100, top: 300, right: 320, bottom: 420 }
    const cueBox = { left: 340, top: 620, right: 520, bottom: 656 }
    const without = placeBeside(card, null, { width: 280, height: 360 }, free)
    const cue = document.createElement('nav'); cue.setAttribute('aria-label', 'Viewport controls'); document.body.appendChild(cue)
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (this === cue ? { ...cueBox, x: cueBox.left, y: cueBox.top, width: 180, height: 36, toJSON: () => ({}) } : { left: 0, top: 0, right: 0, bottom: 0, x: 0, y: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect
    })
    try {
      const p = placeBeside(card, null, { width: 280, height: 360 }, free)
      const bottom = p.top + (p.maxHeight ?? 360)
      const coversCue = p.left < cueBox.right && p.left + 280 > cueBox.left && p.top < cueBox.bottom && bottom > cueBox.top
      expect(coversCue, `panel ${p.left},${p.top} h ${p.maxHeight}`).toBe(false)
      expect(p.top).toBeLessThan(without.top)
      expect(p.maxHeight).toBeNull()
      expect(p.left + 280 <= card.left || p.left >= card.right || bottom <= card.top || p.top >= card.bottom, 'still clear of its own card').toBe(true)
    } finally { spy.mockRestore(); cue.remove() }
    expect(without.top).toBe(card.top)
  })

  it('S3-p (Codex 30422 hold) lifting the panel off a foot control never puts it on its own card: with a clear place above the card, that place is chosen', () => {
    const free = { left: 0, top: 0, right: 600, bottom: 400 }, card = { left: 180, top: 80, right: 420, bottom: 300 }
    const cueBox = { left: 190, top: 340, right: 470, bottom: 376 }
    const cue = document.createElement('nav'); cue.setAttribute('aria-label', 'Viewport controls'); document.body.appendChild(cue)
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (this === cue ? { ...cueBox, x: cueBox.left, y: cueBox.top, width: 280, height: 36, toJSON: () => ({}) } : { left: 0, top: 0, right: 0, bottom: 0, x: 0, y: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect
    })
    try {
      const p = placeBeside(card, null, { width: 280, height: 360 }, free)
      const box = { left: p.left, top: p.top, right: p.left + 280, bottom: p.top + (p.maxHeight ?? 360) }
      const ov = (b: { left: number; top: number; right: number; bottom: number }, c: { left: number; top: number; right: number; bottom: number }) => Math.max(0, Math.min(b.right, c.right) - Math.max(b.left, c.left)) * Math.max(0, Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top))
      expect(ov(box, card), `own card, panel ${p.left},${p.top} h ${p.maxHeight}`).toBe(0)
      expect(ov(box, cueBox), 'foot cue').toBe(0)
      expect(box.bottom <= card.top, 'the clear place above the card').toBe(true)
    } finally { spy.mockRestore(); cue.remove() }
  })

  function neighbourCards(boxes: Box[]): void {
    for (const [i, box] of boxes.entries()) {
      const id = `neighbour${i}`
      const node = document.createElement('div')
      node.className = 'react-flow__node'
      node.setAttribute('data-id', id)
      cards[id] = box
      document.body.appendChild(node)
      extras.push(node)
    }
  }

  function whatIfBox(box: Box): DOMRect {
    const lens = document.createElement('section')
    lens.setAttribute('data-testid', 'view-whatif-key')
    document.body.appendChild(lens)
    extras.push(lens)
    chrome.push(['[data-testid="view-whatif-key"]', box])
    return rectOf(box)
  }

  it('S3-r the box takes a nearby gap clear of every card when the usual sides cover neighbouring cards', () => {
    mockBoxes()
    const free = { left: 0, top: 70, right: 900, bottom: 300 }
    const card = { left: 330, top: 100, right: 550, bottom: 280 }
    const neighbours = [
      { left: 42, top: 70, width: 280, height: 230 },
      { left: 558, top: 70, width: 26, height: 230 },
    ]
    neighbourCards(neighbours)
    const p = placeBeside(card, null, { width: 280, height: 130 }, free)
    expect(p).toMatchObject({ left: 584, near: true })
    const box = rectOf({ ...p, width: 280, height: p.maxHeight ?? 130 })
    expect(neighbours.every((n) => area(box, rectOf(n)) === 0)).toBe(true)
    expect(p.left - card.right).toBeLessThanOrEqual(48)
  })

  it('S3-s when every nearby side covers another card, the box uses the nearby side covering the least card area', () => {
    mockBoxes()
    const free = { left: 0, top: 70, right: 900, bottom: 300 }
    const card = { left: 330, top: 100, right: 550, bottom: 280 }
    neighbourCards([
      { left: 0, top: 70, width: 220, height: 230 },
      { left: 558, top: 70, width: 342, height: 230 },
    ])
    const p = placeBeside(card, null, { width: 280, height: 130 }, free)
    expect(p).toEqual({ left: 42, top: 100, near: true, maxHeight: null })
  })

  it('S3-t a tall box shrinks to a usable height when that leaves it beside a wide card', () => {
    const free = { left: 0, top: 0, right: 900, bottom: 400 }
    const card = { left: 20, top: 130, right: 880, bottom: 270 }
    const p = placeBeside(card, null, { width: 280, height: 300 }, free)
    expect(p).toEqual({ left: 20, top: 278, maxHeight: 114, near: true })
  })

  it('S3-u when the lens blocks every nearby side, the box stays visible at the nearest clear place inside the free canvas', () => {
    mockBoxes()
    const lens = whatIfBox({ left: 0, top: 0, width: 600, height: 700 })
    const free = { left: 0, top: 0, right: 1100, bottom: 700 }
    const card = { left: 100, top: 400, right: 300, bottom: 520 }
    const p = placeBeside(card, null, { width: 280, height: 150 }, free)
    const box = rectOf({ ...p, width: 280, height: p.maxHeight ?? 150 })
    expect(p).toMatchObject({ left: lens.right, near: false })
    expect(area(box, lens)).toBe(0)
    expect(area(box, rectOf({ left: card.left, top: card.top, width: 200, height: 120 }))).toBe(0)
    expect(box.right).toBeLessThanOrEqual(free.right)
    expect(box.top).toBeGreaterThanOrEqual(free.top)
    expect(box.bottom).toBeLessThanOrEqual(free.bottom)
    expect(placeBeside(card, null, { width: 280, height: 300 }, free, undefined, p)).toEqual(p)
  })

  it('D2 the details box moves to a side clear of the open what-if panel beside its card', async () => {
    mockBoxes()
    Object.assign(window, { innerWidth: 1100, innerHeight: 700 })
    await board()
    cards[FIG] = { left: 400, top: 220, width: 220, height: 120 }
    fireEvent.click(node(FIG)); await settle()
    expect(panelBox(inspector()).left).toBe(628)
    const lens = whatIfBox({ left: 628, top: 0, width: 320, height: 700 })
    await settle()
    const box = rectOf(panelBox(inspector()))
    expect(box.right).toBeLessThanOrEqual(cards[FIG]!.left)
    expect(area(box, lens)).toBe(0)
    expect(area(box, ownCard(FIG))).toBe(0)
  })

  it('D2 the edit form follows its card and keeps clear of the open what-if panel', async () => {
    mockBoxes()
    Object.assign(window, { innerWidth: 1100, innerHeight: 700 })
    await board()
    const lens = whatIfBox({ left: 628, top: 0, width: 320, height: 700 })
    cards[FIG] = { left: 400, top: 220, width: 220, height: 120 }
    fireEvent.click(node(FIG)); await settle()
    formHeight.now = FORM_HEIGHT
    fireEvent.click(OPEN_EDIT()); await settle()
    const form = screen.getByTestId('lane-edit-form')
    const box = rectOf(formBox(form))
    expect(box.right).toBeLessThanOrEqual(cards[FIG]!.left)
    expect(area(box, lens)).toBe(0)
    expect(area(box, ownCard(FIG))).toBe(0)
    cards[FIG]!.left += 25
    await settle()
    expect(formBox(form).left).toBe(box.left + 25)
  })

  it('D2 the lens menu boundary uses the canvas region above the visible lens and foot controls', async () => {
    mockBoxes(); withChrome()
    Object.assign(window, { innerWidth: 560, innerHeight: 512 })
    await board()
    const lens = whatIfBox({ left: 90, top: 330, width: 320, height: 120 })
    const foot = document.createElement('div')
    foot.setAttribute('data-foot-zoom', '')
    document.body.appendChild(foot)
    extras.push(foot)
    const footTop = 460
    chrome.push(['[data-foot-zoom]', { left: 90, top: footTop, width: 100, height: 40 }])
    expect(canvasChromeMenuBoundary.rect()).toEqual({ x: 76, y: 112, width: 460, height: lens.top - 112 })
    extras.find((el) => el.matches('[data-testid="view-whatif-key"]'))!.style.visibility = 'hidden'
    expect(canvasChromeMenuBoundary.rect().height).toBe(footTop - 112)
  })

  it('S3-m a capped form is never cut below its least useful height (Save stays whole): with 100 px of room on every side a form keeps FORM_MIN_SHOWN; CONTRAST a panel may be cut lower', () => {
    const free = { left: 0, top: 0, right: 600, bottom: 340 }, card = { left: 180, top: 110, right: 420, bottom: 230 }
    const form = placeBeside(card, null, { width: 280, height: 420 }, free, FORM_MIN_SHOWN)
    expect(form.maxHeight === null || form.maxHeight >= FORM_MIN_SHOWN, `form cap ${form.maxHeight}`).toBe(true)
    const panel = placeBeside(card, null, { width: 280, height: 420 }, free)
    expect(panel.maxHeight).not.toBeNull()
    expect(panel.maxHeight!).toBeLessThan(FORM_MIN_SHOWN)
  })
})

describe('Graph editing step A', () => {
  const rest = (id: string): void => {
    fireEvent.mouseEnter(node(id).querySelector('[role="group"]')!)
    act(() => { vi.advanceTimersByTime(HOVER_CARD_OPEN_DELAY_MS) })
  }
  const box = () => document.querySelector<HTMLElement>('[data-box-card]')

  it('A-3 (pinned): title and authorship precede change, Value and its editor, workings, connections and source', async () => {
    const view = approved()
    view.model!.cards = view.model!.cards.map((card) => {
      if (card.id === OPT) return { ...card, driver: { figure: FIG, text: 'Moves with the customer base', title: 'Customer base', low: 0.2, high: 0.4 } }
      if (card.id !== FIG) return card
      return {
        ...card,
        author: { by: 'person', text: 'Ana’s figure', title: 'Set by Ana' },
        olumi: { glyph: '◆', title: 'Olumi’s estimate' },
        status: 'Unconfirmed',
        change: { kind: 'changed', glyph: '↻', title: 'Held change' },
        rests_on: restsOn('mixed'),
        worth_checking: worthChecking,
        values: [{ option: OPT, text: '440 customers', p10: 420, p50: 440, p90: 460, if_absent: [], olumi: true,
          if_approved: { glyph: '↻', title: 'If approved' } }],
      }
    })
    await board(false, view)
    fireEvent.click(node(FIG))
    await settle()

    const sheet = screen.getByTestId('lane-inspector')
    // GRAPH-EDITING-v2.md:52 — “the sheet drops its repeated header lines but keeps its authorship marks”.
    expect(within(sheet).queryByTestId('lane-inspector-kind')).toBeNull()
    const expected = [
      'lane-inspector-title', 'lane-inspector-authorship', 'lane-inspector-olumi', 'lane-inspector-author',
      'lane-inspector-value-source', 'lane-inspector-status', 'lane-inspector-change', 'lane-inspector-value',
      'inspector-your-figure', 'inspector-moves', 'lane-inspector-connections',
      'lane-inspector-rests-on', 'lane-inspector-to-check',
      'lane-inspector-from', 'lane-inspector-actions',
    ]
    const orderedIds = [...expected, 'lane-inspector-add', 'lane-inspector-committed', 'lane-differ']
    const selectors = orderedIds.map((id) => `[data-testid="${id}"]`).join(', ')
    // CHANGED BY DESIGN (one box per card, S1a): the note's assumptions and checks belong after connections and before provenance.
    expect([...sheet.querySelectorAll(selectors)].map((part) => part.getAttribute('data-testid'))).toEqual(expected)

    const body = sheet.querySelector('.overflow-y-auto')
    const details = within(sheet)
    expect(details.getByTestId('lane-inspector-value')).toContainElement(details.getByTestId('lane-inspector-figure'))
    expect(body).toContainElement(details.getByTestId('lane-inspector-value'))
    expect(body).not.toContainElement(details.getByTestId('lane-inspector-title'))
    expect(body).not.toContainElement(details.getByTestId('lane-inspector-actions'))
    expect(details.getByTestId('lane-inspector-from').querySelector('button')).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows a read-only card note on keyboard focus while Olumi’s attention note is on the board, and a single click pins the Sheet', async () => {
    attention.visible = true
    const view = approved()
    view.model!.cards = view.model!.cards.map((c) => c.id === FIG2 ? { ...c, rests_on: [{ id: FIG, label: 'Current demand', whose: 'theirs' as const }] } : c)
    await board(false, view)
    expect(screen.getByRole('complementary', { name: 'Olumi on the board' })).toBeVisible()
    vi.useFakeTimers()
    fireEvent.mouseEnter(node(FIG2).querySelector('[role="group"]')!)
    act(() => { vi.advanceTimersByTime(399) })
    // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): the pointer note stays absent at 399 ms, at 400 ms and on leave.
    expect(screen.queryByTestId('board-note')).toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(screen.queryByTestId('board-note')).toBeNull()
    expect(box()).toBeNull()
    fireEvent.mouseLeave(node(FIG2).querySelector('[role="group"]')!)
    expect(screen.queryByTestId('board-note')).toBeNull()
    // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): keyboard focus opens the same read-only content immediately.
    act(() => node(FIG2).focus())
    const note = screen.getByTestId('board-note')
    expect(note).toHaveAttribute('data-note-for', FIG2)
    expect(note).toHaveTextContent('Current demand')
    expect(within(note).queryByText(view.model!.cards.find((c) => c.id === FIG2)!.heading, { exact: true })).toBeNull()
    expect(note.querySelector('button, input, [tabindex]')).toBeNull()
    vi.useRealTimers()
    fireEvent.click(node(FIG2))
    expect(box()).toHaveAttribute('data-box-card', FIG2)
    expect(screen.queryByTestId('board-note')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }))
    expect(screen.queryByTestId('board-note')).toBeNull()
  })

  it('edits the card figure in the Sheet and suppresses the note while editing', async () => {
    const view = approved()
    view.model!.cards = view.model!.cards.map((c) => c.id === FIG2 ? { ...c, rests_on: [{ id: FIG, label: 'Current demand', whose: 'theirs' as const }] } : c)
    const stub = await board(false, view)
    const opener = screen.getByTestId(`face-value-${FIG}`)
    fireEvent.click(opener)
    expect(opener).toHaveClass('text-text-header', 'no-underline')
    const input = screen.getByTestId('inspector-figure-typed')
    expect(box()).toContainElement(input)
    expect(node(FIG)).not.toContainElement(input)
    expect(input).toHaveFocus()
    vi.useFakeTimers()
    rest(FIG2)
    // CHANGED BY DESIGN (hover = the lit path only, Paul 3 Dec; the rows are in the Sheet, S1a): mouse entry on another card opens no note while the figure editor is active.
    expect(screen.queryByTestId('board-note')).toBeNull()
    vi.useRealTimers()
    fireEvent.change(input, { target: { value: '450' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await settle()
    expect(stub.posts().map((post) => post.body)).toEqual([expect.objectContaining({ base: view.model!.edit_base, quantity: FIG, typed: '450' })])
    expect(screen.getByTestId('inspector-figure-note')).toHaveTextContent('Saved.')
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }))
    expect(opener).toHaveFocus()
  })

  it('cancels a figure edit, returns focus and restores the same draft when reopened', async () => {
    const stub = await board()
    const opener = screen.getByTestId(`face-value-${FIG}`)
    fireEvent.click(opener)
    const typed = () => screen.getByTestId('inspector-figure-typed')
    fireEvent.change(typed(), { target: { value: '460' } })
    fireEvent.keyDown(typed(), { key: 'Escape' })
    await settle()
    expect(opener).toHaveFocus()
    expect(useLaneEditor.getState().active).toBeNull()
    expect(screen.getByTestId('inspector-figure-set')).toBeDisabled()
    fireEvent.keyDown(opener, { key: 'Escape' })
    expect(box()).toBeNull()
    fireEvent.click(opener)
    expect(typed()).toHaveValue('460')
    expect(stub.posts()).toEqual([])
    fireEvent.change(typed(), { target: { value: '470' } })
    act(() => { useLaneInspector.getState().openFigure({ kind: 'card', id: FIG }) })
    expect(typed()).toHaveValue('470')
    expect(typed()).toHaveFocus()
    expect(box()).toContainElement(typed())
  })

  it('opens rename with F2 or a title double-click and Escape keeps the draft without saving', async () => {
    const stub = await board()
    const host = node(FIG)
    act(() => host.focus())
    fireEvent.keyDown(host, { key: 'F2' })
    const input = screen.getByTestId('face-name')
    expect(input).toHaveFocus()
    fireEvent.change(input, { target: { value: 'Unsaved name' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    await settle()
    expect(host).toHaveFocus()
    expect(screen.queryByTestId('face-name')).toBeNull()
    const title = within(host).getByTestId('node-title')
    fireEvent.click(title, { detail: 1 })
    fireEvent.click(title, { detail: 2 })
    fireEvent.doubleClick(title)
    expect(screen.getByTestId('face-name')).toHaveValue('Unsaved name')
    expect(stub.posts()).toEqual([])
    expect(box()).toBeNull()
  })

  it('A-4 what a card is connected to comes from the links the board draws, by core\'s names and each card\'s own drawn shape: an option "Changes" what its links lead to; a factor "Affects" and is "Driven by" non-option cards only; a reason link lists nothing; three names, then the count', async () => {
    // CHANGED BY DESIGN (one box per card, S1a): verify the drawn-link cap and filters with no note effects to extend the groups.
    const view = approved()
    view.model!.links = view.model!.links.map((link) => ({ ...link, causal: null }))
    await board(false, view)
    const model = currentModel({ view, error: null, stale: false })!
    const bears = useCanvasStore.getState().edges.filter((e) => (e.data as { link?: { kind?: string } } | undefined)?.link?.kind !== 'reason')
    const card = (id: string) => model.cards.find((c) => c.id === id)
    const name = (id: string) => card(id)!.heading
    const notOption = (id: string) => card(id) !== undefined && card(id)!.family !== 'option'
    // (A card that feeds itself, drawn as a loop, is not listed as its own driver or effect.)
    const out = (id: string) => [...new Set(bears.filter((e) => e.source === id).map((e) => e.target))].filter((t) => t !== id && notOption(t))
    const into = (id: string) => [...new Set(bears.filter((e) => e.target === id).map((e) => e.source))].filter((t) => t !== id && notOption(t))
    // CHANGED BY DESIGN (one box per card, S1a): query the name within a connection row, which can also contain causal wording.
    const groups = () => [...box()!.querySelectorAll('[data-connections]')].map((g) => ({ heading: g.getAttribute('data-connections'), names: [...g.querySelectorAll('[data-connected-name]')].map((e) => e.textContent), kinds: [...g.querySelectorAll('[data-connected]')].map((e) => e.getAttribute('data-connected-kind')), more: Number(g.querySelector('[data-connections-more]')?.getAttribute('data-connections-more') ?? 0) }))
    const want = (heading: string, ids: string[]) => ({ heading, names: ids.slice(0, 3).map(name), kinds: ids.slice(0, 3).map((id) => drawKindOf(card(id)!, model)), more: Math.max(0, ids.length - 3) })
    expect(out(OPT).length, 'precondition: the option has drawn links').toBeGreaterThan(0)
    fireEvent.click(node(OPT)); await settle()
    expect(groups(), 'an option: "Changes" alone').toEqual([want('Changes', out(OPT))])
    const wanted = (id: string) => [...(out(id).length > 0 ? [want('Affects', out(id))] : []), ...(into(id).length > 0 ? [want('Driven by', into(id))] : [])]
    // A factor an option leads into: the option is not one of its drivers. And a factor with drivers of its own: they are listed, after what it affects.
    const fed = model.cards.find((c) => c.family !== 'option' && bears.some((e) => e.target === c.id && card(e.source)?.family === 'option'))!
    const driven = model.cards.find((c) => c.family !== 'option' && into(c.id).length > 0 && root.querySelector(`.react-flow__node[data-id="${c.id}"]`) !== null)!
    expect([fed, driven].map((c) => c !== undefined), 'precondition: both kinds of factor are in the fixture').toEqual([true, true])
    for (const c of [fed, driven]) {
      fireEvent.click(node(c.id)); await settle()
      expect(box()!.getAttribute('data-box-card')).toBe(c.id)
      expect(groups(), c.id).toEqual(wanted(c.id))
      expect(groups().flatMap((x) => x.names).some((n) => model.cards.some((o) => o.family === 'option' && o.heading === n)), `${c.id}: no option is listed`).toBe(false)
    }
    expect(wanted(driven.id).some((x) => x.heading === 'Driven by'), 'the drivers were really asserted').toBe(true)
    // The cap and the count, and a reason link, on a model built for them (the same function the box calls).
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ ...fed, id, heading: `Card ${id}` }))
    const m2 = { ...model, cards: [fed, ...many] } as typeof model
    const g = connectionsOf(m2, fed, [...many.map((c) => ({ source: fed.id, target: c.id, data: { link: { kind: 'influence' } } })), { source: 'e', target: fed.id, data: { link: { kind: 'reason' } } }])
    expect(g.map((x) => [x.heading, x.items.map((i) => i.name), x.remaining.map((i) => i.name)])).toEqual([['Affects', ['Card a', 'Card b', 'Card c'], ['Card d', 'Card e']]])
  })

  it('A-5 a box that only changed size (a preview pinned, a fold opened) keeps its corner, cut to the room below. CONTRAST: placed afresh the taller box moves; and a kept corner that would sit on its own card is not kept', () => {
    const free = { left: 0, top: 0, right: 900, bottom: 700 }, card = { left: 100, top: 400, right: 320, bottom: 520 }
    const small = placeBeside(card, null, { width: 280, height: 160 }, free)
    const afresh = placeBeside(card, null, { width: 280, height: 420 }, free)
    expect([afresh.left, afresh.top], 'CONTRAST: without its place the taller box moves').not.toEqual([small.left, small.top])
    const kept = placeBeside(card, null, { width: 280, height: 420 }, free, undefined, { left: small.left, top: small.top })
    expect([kept.left, kept.top]).toEqual([small.left, small.top])
    expect(kept.top + (kept.maxHeight ?? 420), 'inside the free canvas').toBeLessThanOrEqual(free.bottom)
    const onCard = placeBeside(card, null, { width: 280, height: 420 }, free, undefined, { left: card.left + 8, top: card.top - 40 })
    const b = { left: onCard.left, top: onCard.top, right: onCard.left + 280, bottom: onCard.top + (onCard.maxHeight ?? 420) }
    expect(b.left >= card.right || b.right <= card.left || b.top >= card.bottom || b.bottom <= card.top, `never on its own card: ${JSON.stringify(b)}`).toBe(true)
  })

  it('D2 A-5 a box that only changes size keeps its corner and shrinks to the available height; a corner on its own card is rejected', () => {
    const free = { left: 0, top: 0, right: 900, bottom: 700 }, card = { left: 100, top: 400, right: 320, bottom: 520 }
    const small = placeBeside(card, null, { width: 280, height: 160 }, free)
    const kept = placeBeside(card, null, { width: 280, height: 420 }, free, undefined, { left: small.left, top: small.top })
    expect([kept.left, kept.top]).toEqual([small.left, small.top])
    expect(kept.maxHeight).toBe(free.bottom - 8 - kept.top)
    const onCard = placeBeside(card, null, { width: 280, height: 420 }, free, undefined, { left: card.left + 8, top: card.top - 40 })
    const b = { left: onCard.left, top: onCard.top, right: onCard.left + 280, bottom: onCard.top + (onCard.maxHeight ?? 420) }
    expect(b.left >= card.right || b.right <= card.left || b.top >= card.bottom || b.bottom <= card.top, `never on its own card: ${JSON.stringify(b)}`).toBe(true)
  })

  it('A-6 the older look is unchanged: off the lane the same hover draws the old pop-up, names no preview and the box is not drawn', async () => {
    lane.on = false
    await board()
    vi.useFakeTimers(); rest(FIG2)
    expect(document.querySelector('[data-testid="node-hover-card"]'), 'the hover did open: the older look\'s pop-up').not.toBeNull()
    vi.useRealTimers()
    expect(screen.queryByTestId('board-note')).toBeNull()
    expect(box()).toBeNull()
  })

  it('A-9 the board lifts a pressed card clear of the foot controls (27 px on Detailed at 1232): the box moves WITH its card by the same 27 px, and is not placed afresh. CONTRAST: a far move of the card places it afresh, beside the card\'s new place', async () => {
    const CARD = { left: 100, top: 400, width: 220, height: 120 }, H = { pinned: 420 }
    const shift = { y: 0, far: false }
    const cardNow = () => (shift.far ? { left: 500, top: 150, width: 220, height: 120 } : { ...CARD, top: CARD.top + shift.y })
    const rectOf = (b: { left: number; top: number; width: number; height: number }) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => ({}) }) as DOMRect
    const at = (el: HTMLElement) => [parseFloat(el.style.getPropertyValue('--lane-details-x')), parseFloat(el.style.getPropertyValue('--lane-details-y'))]
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.closest('.react-flow__node')?.getAttribute('data-id') === FIG2) return rectOf(cardNow())
      if (this.matches('[data-box-card]')) { const el = this as HTMLElement, full = H.pinned, cap = parseFloat(el.style.getPropertyValue('--lane-details-h')); const [x, y] = at(el); return rectOf({ left: x || 0, top: y || 0, width: 280, height: Number.isNaN(cap) ? full : Math.min(full, cap) }) }
      return rectOf({ left: 0, top: 0, width: 0, height: 0 })
    })
    const win = { w: window.innerWidth, h: window.innerHeight }; Object.assign(window, { innerWidth: 900, innerHeight: 700 })
    try {
      await board()
      fireEvent.click(node(FIG2)); await settle()
      const pinned = at(box()!)
      shift.y = -27
      await settle()
      expect(at(box()!)).toEqual([pinned[0], pinned[1]! - 27])
      // A MOVE ALONE NEVER SHORTENS THE BOX: the card pans towards the window's foot in small steps (each one near enough to carry the box). Carried, its
      // corner would have less room below and the box would be cut shorter each step; it is placed afresh instead and shows no less than before.
      const shown = () => { const cap = parseFloat(box()!.style.getPropertyValue('--lane-details-h')); return Number.isNaN(cap) ? H.pinned : Math.min(H.pinned, cap) }
      const before = shown()
      for (const y of [13, 53, 93, 133]) { shift.y = y; await settle(); expect(shown(), `card ${y - -27} px lower than at the press: the box shows no less`).toBeGreaterThanOrEqual(before) }
      const b = at(box()!), cNow = cardNow()
      expect(b[0]! >= cNow.left + cNow.width || b[0]! + 280 <= cNow.left || b[1]! >= cNow.top + cNow.height || b[1]! + shown() <= cNow.top, `still beside its card, not on it: ${b}`).toBe(true)
      shift.far = true; await settle()
      const far = at(box()!), c = cardNow()
      expect(Math.abs(far[0]! - b[0]!) + Math.abs(far[1]! - b[1]!), `a far move: placed afresh (was ${b}, now ${far})`).toBeGreaterThan(64)
      expect(far[0]! >= c.left + c.width || far[0]! + 280 <= c.left || far[1]! >= c.top + c.height, `beside the card's new place, not on it: ${far}`).toBe(true)
    } finally { vi.restoreAllMocks(); Object.assign(window, { innerWidth: win.w, innerHeight: win.h }) }
  })

})

describe('surfaces step B: one of each', () => {
  const LEGEND = '[role="dialog"][aria-labelledby="keyboard-legend-title"]'
  it('B-1 "?" opens ONE keyboard legend (the canvas mounted a second with its own listener, so two dialogs opened), and Escape closes it', async () => {
    await board()
    expect(document.querySelectorAll(LEGEND).length).toBe(0)
    fireEvent.keyDown(window, { key: '?' }); await settle()
    expect(document.querySelectorAll(LEGEND).length).toBe(1)
    fireEvent.keyDown(window, { key: 'Escape' }); await settle()
    expect(document.querySelectorAll(LEGEND).length).toBe(0)
  })

  it('B-2 every menu over the canvas wears the one shell, and its rows the one row: the right-click menu, the "+" menu and the Lenses menu (bound by each menu\'s own element)', async () => {
    await board()
    const rowCls = menuLook(true).row.split(/\s+/)
    const wears = (el: Element, cls: string[]) => cls.filter((c) => !el.classList.contains(c))
    const seen: Array<[string, Element]> = []
    fireEvent.contextMenu(node(OTHER)); await settle()
    seen.push(['right-click', document.querySelector('[role="menu"][aria-label="Canvas context menu"]')!])
    act(() => { useLaneInspector.getState().dismiss(true) })
    fireEvent.click(screen.getByTestId('canvas-add-to-model')); await settle()
    seen.push(['add', screen.getByRole('menuitem', { name: 'Figure' }).parentElement!])
    fireEvent.keyDown(document.body, { key: 'Escape' }); await settle()
    fireEvent.click(screen.getByTestId(LENSES_TESTID).querySelector('button[aria-haspopup="menu"]')!); await settle()
    seen.push(['lenses', screen.getByTestId(`${LENSES_TESTID}-menu`)])
    for (const [name, el] of seen) {
      expect(el, name).not.toBeNull()
      expect(el, name).toHaveClass('ok-float', 'bg-panel', 'border-panel-border')
      const rows = [...el.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')]
      expect(rows.length, `${name}: has rows`).toBeGreaterThan(0)
      for (const r of rows) expect(wears(r, rowCls), `${name}: a row's classes missing`).toEqual([])
    }
  })
})
