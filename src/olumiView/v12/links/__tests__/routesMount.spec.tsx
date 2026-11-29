import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { useContext, useLayoutEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getBezierPath, Position, type ReactFlowProps, type useStoreApi } from '@xyflow/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useCanvasStore } from '../../../../canvas/store'
import { boardOf, drawViewCanvas, GROUP_LINK, ROOT_LINK } from '../../../canvas'
import type { View, ViewLink } from '../../../client'
import { REVEAL_MS, ViewCanvas, cameraFrame } from '../../../ViewCanvas'
import { notesCount } from '../../bands/BandNodes'
import { useBandLabelBoxes } from '../../bands/bandLabelBoxes'
import { useFocusPath } from '../../bands/focusPath'
import { install, uninstall } from '../../edit/__tests__/harness'
import { useLaneInspector } from '../../edit/inspectorStore'
import { setDefaultLevel } from '../../simpleStore'
import { BoardRoutesContext, type BoardRoutes } from '../BoardRoutesContext'
import { routeBoard, type Blocked, type BoardInput, type Box, type EdgeIn, type Point } from '../router'
import { effectMidpoint } from '../geometry'
import { drawLinkEdge } from './drawEdge'

let flow: ReturnType<typeof useStoreApi>
let routes: BoardRoutes | null

// Keep the real React Flow and ViewFlow. Read the context and supply browser measurements to their store.
vi.mock('@xyflow/react', async (importOriginal) => {
  const real = await importOriginal<typeof import('@xyflow/react')>()
  function Probe() {
    const store = real.useStoreApi()
    const value = useContext(BoardRoutesContext)
    useLayoutEffect(() => { flow = store; routes = value ?? null }, [store, value])
    return null
  }
  return {
    ...real,
    ReactFlow: ({ children, ...props }: ReactFlowProps) => <real.ReactFlow {...props}>{children}<Probe /></real.ReactFlow>,
  }
})
vi.mock('../../../../canvas/components/OutputsDock', () => ({ OutputsDock: () => null }))
vi.mock('../../../../canvas/components/OlumiAttentionCard', () => ({ OlumiAttentionCard: () => null }))
vi.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: 'u1', accessToken: null }), supabase: {} }))
vi.mock('../../../../canvas/nodes/shared/savedGraph', () => ({ useSavedGraphRead: () => ({ status: 'none' }), useSavedGraph: () => null }))
const forcedBlocked = vi.hoisted(() => new Map<string, Blocked['reason']>())
vi.mock('../router', async (importOriginal) => {
  const real = await importOriginal<typeof import('../router')>()
  return { ...real, routeBoard: (input: BoardInput) => {
    const result = real.routeBoard(input)
    for (const [id, reason] of forcedBlocked) if (result.has(id)) result.set(id, { kind: 'blocked', reason })
    return result
  } }
})

const view: View = JSON.parse(readFileSync('src/olumiView/v12/__tests__/fixtures/issue7-e499eff6-app-launch.view3.json', 'utf8'))
type RecordedBoard = {
  cards: Box[]
  labels: Box[]
  edges: (Omit<EdgeIn, 'source' | 'target' | 'effect'> & { source: Point; target: Point; causal: boolean; d: string })[]
}
const recordedBoard = (width: 2000 | 1232): RecordedBoard => JSON.parse(readFileSync(
  `src/olumiView/v12/links/__tests__/fixtures/base2-96197556-issue7-e499eff6-app-launch-simple-${width}.board.json`, 'utf8',
))
const wide = recordedBoard(2000)

beforeEach(() => {
  routes = null
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  window.DOMMatrixReadOnly ??= class { m22 = 1 } as typeof DOMMatrixReadOnly
})
afterEach(() => {
  cleanup()
  forcedBlocked.clear()
  useLaneInspector.getState().dismiss(false)
  uninstall()
  useCanvasStore.setState({ nodes: [], edges: [] })
  setDefaultLevel('working')
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const pathOf = (id: string) => screen.getByTestId(`rf__edge-${id}`).querySelector('.react-flow__edge-path')?.getAttribute('d')
function showLaunch(simple: boolean, dump = wide, scenario = view) {
  const boxById = new Map(dump.cards.map((box) => [box.id, box]))
  const dumpEdgeById = new Map(dump.edges.map((edge) => [edge.id, edge]))
  install(scenario)
  setDefaultLevel(simple ? 'simple' : 'working')
  const board = boardOf(scenario.model!)
  const measured = new Map(dump.cards.map(({ id, x, y, w }) => [id, { x, y, w }]))
  // Detailed includes the group members themselves. Give them their own row.
  board.model.cards.filter(({ id }) => !measured.has(id)).forEach(({ id }, i) => {
    measured.set(id, { x: i * 320, y: 1000, w: 296 })
  })
  drawViewCanvas(board.model, measured, board.extras, board.links, scenario.model!)
  const { nodes, edges } = useCanvasStore.getState()
  const cards = nodes.map(({ id, position }) => {
    const { w, h } = boxById.get(id) ?? { w: 296, h: 120 }
    return { id, ...position, w, h }
  })
  const input: BoardInput = {
    cards,
    labels: simple ? dump.labels : [],
    edges: edges.map(({ id, type, source: from, target: to, data }): EdgeIn => {
      const recorded = dumpEdgeById.get(id)
      const a = cards.find((box) => box.id === from)!, b = cards.find((box) => box.id === to)!
      const i = (data?.i as number | undefined) ?? -1
      const link = scenario.model!.links[i]
      return {
        id, type: type!, from, to,
        viewIndex: i, kind: link?.kind ?? null, role: link?.role ?? null,
        sizes: link?.sizes ?? null, effect: link?.causal != null || link?.role === 'effect',
        source: { side: 'bottom', ...(simple && recorded ? recorded.source : { x: a.x + a.w / 2, y: a.y + a.h }) },
        target: { side: 'top', ...(simple && recorded ? recorded.target : { x: b.x + b.w / 2, y: b.y }) },
      }
    }),
  }
  if (simple) expect(input.edges.map(({ id }) => id).sort()).toEqual(dump.edges.map(({ id }) => id).sort())
  useCanvasStore.setState({
    nodes: nodes.map((node) => {
      const box = cards.find(({ id }) => id === node.id)!
      const source = input.edges.find(({ from }) => from === node.id)?.source
      const target = input.edges.find(({ to }) => to === node.id)?.target
      return {
        ...node,
        measured: { width: box.w, height: box.h },
        handles: [
          ...(source ? [{ id: 'out', type: 'source' as const, position: Position.Bottom, x: source.x - box.x - 3, y: source.y - box.y - 6, width: 6, height: 6 }] : []),
          ...(target ? [{ id: 'in', type: 'target' as const, position: Position.Top, x: target.x - box.x - 3, y: target.y - box.y, width: 6, height: 6 }] : []),
        ],
      }
    }),
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const id = this.hasAttribute('data-band-label') ? `label:${this.getAttribute('data-band-label')}` : `unlinked:${this.getAttribute('data-not-linked')}`
    const box = input.labels.find((box) => box.id === id)
    return box ? new DOMRect(box.x, box.y, box.w, box.h) : new DOMRect()
  })
  render(<ViewCanvas />)
  // Reveal consideration links without changing the routing geometry.
  act(() => useFocusPath.setState({ path: new Set(cards.map(({ id }) => id)) }))
  return input
}

it('draws every Simple app-launch View and group path from the board router, including with a culled band obstacle', () => {
  const input = showLaunch(true)
  expect(document.querySelector('[data-band-label="points"]')).toHaveClass('invisible')
  expect(useBandLabelBoxes.getState().boxes).toEqual(expect.arrayContaining(input.labels))
  const expected = routeBoard(input)
  expect(routes).toEqual(expected)
  for (const { id } of input.edges) {
    const route = expected.get(id)!
    expect(route.kind, id).not.toBe('blocked')
    expect(pathOf(id), id).toBe(route.kind === 'blocked' ? undefined : route.path)
  }
  expect(input.edges.some(({ type }) => type === GROUP_LINK)).toBe(true)

  const before = routes
  const labels = useBandLabelBoxes.getState().boxes
  act(() => flow.setState({ height: 1000 }))
  expect(document.querySelector('[data-band-label="points"]')).not.toHaveClass('invisible')
  expect(useBandLabelBoxes.getState().boxes).toBe(labels)
  expect(routes).toBe(before)
})

it('renders the 1232 Simple witness routes against the recorded baseline board', () => {
  const baseline = recordedBoard(1232)
  const input = showLaunch(true, baseline)
  const expected = routeBoard(input)
  expect(routes).toEqual(expected)
  for (const { id } of baseline.edges) {
    const route = expected.get(id)!
    expect(route.kind, id).not.toBe('blocked')
    expect(pathOf(id), id).toBe(route.kind === 'blocked' ? undefined : route.path)
  }
  expect(baseline.edges.some(({ id, d }) => pathOf(id) !== d)).toBe(true)
})

const sizeWireId = 'repair_duration->readiness_margin:through'
const effectEnds = { from: 'option_isolate', to: 'protect_user_trust' }
const cardHeading = (id: string | null) => view.model!.cards.find((card) => card.id === id)!.heading
const markersOf = (id: string) => document.querySelectorAll<HTMLButtonElement>(`[data-link-blocked-end][data-link-id="${id}"]`)
const nodeOf = (id: string) => screen.getByTestId(`rf__node-${id}`)

function showSizeWire(sizes = effectEnds) {
  const model = view.model!
  const links = model.links.map((link, i): ViewLink => i === 0 ? { ...link, role: 'size', alert: true, sizes } : link)
  return showLaunch(true, wide, { ...view, model: { ...model, links } })
}

it.each(['group', 'root'] as const)('gives both ends of a blocked %s connector markers that inspect the opposite end', (kind) => {
  const group = kind === 'group'
  const from = group ? 'group:notes:points' : 'page:question'
  const to = 'option_isolate'
  const id = `${kind}:${group ? `${from}->` : ''}${to}`
  forcedBlocked.set(id, 'no-route')
  showLaunch(group)
  const fromHeading = group
    ? notesCount(Number(within(nodeOf(from)).getByTestId('view-group-card').getAttribute('data-group-count')))
    : view.model!.question.text
  expect(pathOf(id)).toBeUndefined()
  expect(markersOf(id)).toHaveLength(2)
  for (const [end, name, other, heading] of [
    [from, `${fromHeading} · ${cardHeading(to)}`, to, cardHeading(to)],
    [to, fromHeading, from, fromHeading],
  ] as const) {
    const marker = within(nodeOf(end)).getByRole('button', { name })
    expect(marker).toHaveAttribute('data-link-id', id)
    fireEvent.click(marker)
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'card', id: other } })
    expect(screen.getByTestId('lane-inspector-title')).toHaveTextContent(heading)
  }
})

it('draws a size wire to its legacy effect midpoint while measurements are unavailable or a card is dragged', () => {
  const input = showSizeWire()
  const wire = input.edges.find(({ id }) => id === sizeWireId)!
  const boxOf = (id: string) => input.cards.find((box) => box.id === id)!
  const midpoint = effectMidpoint(boxOf(effectEnds.from), boxOf(effectEnds.to))
  const legacy = [wire.source.x, wire.source.y, midpoint.x, midpoint.y]
  const { w, h } = boxOf('page:question')
  const changeQuestion = (change: { measured?: { width?: number; height?: number }; dragging?: boolean }) => {
    act(() => useCanvasStore.setState((s) => ({
      nodes: s.nodes.map((node) => node.id === 'page:question' ? { ...node, ...change } : node),
    })))
  }
  const measuredPath = pathOf(sizeWireId)
  expect(routes).not.toBeNull()
  for (const [unavailable, restored] of [
    [{ measured: { width: w } }, { measured: { width: w, height: h } }],
    [{ dragging: true }, { dragging: false }],
  ] as const) {
    changeQuestion(unavailable)
    expect(routes).toBeNull()
    const path = pathOf(sizeWireId)
    expect(path).toMatch(/^M [^ ]+ L [^ ]+$/)
    const coordinates = path!.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
    legacy.forEach((value, index) => expect(coordinates[index]).toBeCloseTo(value, 8))
    expect(markersOf(sizeWireId)).toHaveLength(0)
    changeQuestion(restored)
    expect(routes).not.toBeNull()
    expect(pathOf(sizeWireId)).toBe(measuredPath)
  }
})

it('puts a resolved but unroutable wire marker only on its figure and opens the size link', () => {
  forcedBlocked.set(sizeWireId, 'no-route')
  showSizeWire()
  expect(routes?.get('option_isolate->protect_user_trust:plain')?.kind).not.toBe('blocked')
  const title = view.model!.links[0]!.title
  const name = `${title} · ${cardHeading(effectEnds.from)} · ${cardHeading(effectEnds.to)}`
  expect(pathOf(sizeWireId)).toBeUndefined()
  expect(markersOf(sizeWireId)).toHaveLength(1)
  const marker = within(nodeOf('repair_duration')).getByRole('button', { name })
  expect(marker).toHaveAttribute('data-link-blocked-end', 'out')
  fireEvent.click(marker)
  expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'link', id: sizeWireId } })
  expect(screen.getByTestId('lane-inspector-title')).toHaveTextContent(title)
})

it.each(['missing', 'ambiguous', 'effect-blocked'] as const)('draws no line, halo, hit path or marker for a %s size wire', (reason) => {
  if (reason === 'missing') showSizeWire({ from: 'negative_reviews', to: 'option_delay' })
  else {
    forcedBlocked.set(sizeWireId, reason)
    showSizeWire()
  }
  expect(routes?.get(sizeWireId)).toEqual({ kind: 'blocked', reason })
  const wrapper = screen.getByTestId(`rf__edge-${sizeWireId}`)
  expect(wrapper.querySelector('.react-flow__edge-path, .react-flow__edge-interaction, [data-link-halo-path]')).toBeNull()
  expect(markersOf(sizeWireId)).toHaveLength(0)
})

it('shows the marker’s words through the lane Tip with no native title', async () => {
  const id = 'option_isolate->protect_user_trust:plain'
  forcedBlocked.set(id, 'no-route')
  showLaunch(true)
  const marker = markersOf(id)[0]!
  expect(marker).not.toHaveAttribute('title')
  fireEvent.pointerEnter(marker)
  await waitFor(() => {
    const tip = document.getElementById(marker.getAttribute('aria-describedby') ?? '')
    expect(tip).toHaveAttribute('role', 'tooltip')
    expect(tip).toHaveTextContent(marker.getAttribute('aria-label')!)
  })
})

it('renders the grouped authorship mark and a blocked marker together on the Detailed card', () => {
  const id = 'option_isolate->protect_user_trust:plain'
  forcedBlocked.set(id, 'no-route')
  showLaunch(false)
  const node = nodeOf('option_isolate')
  expect(node.querySelectorAll('.ok-dt-foot [data-card-author-mark]')).toHaveLength(1)
  expect(node.querySelector(`[data-link-blocked-end="out"][data-link-id="${id}"]`)).toBeInTheDocument()
})

it('puts only the two Core-named controls on a blocked link and opens that link from either with Enter', async () => {
  const id = 'option_isolate->protect_user_trust:plain'
  forcedBlocked.set(id, 'no-route')
  const input = showLaunch(true)
  const { viewIndex, from, to } = input.edges.find((edge) => edge.id === id)!
  const link = view.model!.links[viewIndex]!
  const heading = (card: string | null) => view.model!.cards.find(({ id }) => id === card)!.heading
  const wrapper = screen.getByTestId(`rf__edge-${id}`)
  expect(wrapper).not.toHaveAttribute('tabindex', '0')
  expect(wrapper.querySelector('path, [data-view-link]')).toBeNull()
  const out = screen.getByRole('button', { name: `${link.title} · ${heading(to)}` })
  const incoming = screen.getByRole('button', { name: `${link.title} · ${heading(from)}` })
  for (const [button, direction, card] of [[out, 'out', from], [incoming, 'in', to]] as const) {
    expect(button).toHaveAttribute('data-link-id', id)
    expect(button).toHaveAttribute('data-link-blocked-end', direction)
    expect(button.closest('.react-flow__node')).toHaveAttribute('data-id', card)
    expect(button.textContent).toBe('')
  }
  expect(document.querySelectorAll(`[data-link-blocked-end][data-link-id="${id}"]`)).toHaveLength(2)

  await waitFor(() => expect(screen.getByTestId('view-canvas')).not.toHaveClass('ok-board-unframed'), { timeout: REVEAL_MS + 500 })
  const user = userEvent.setup({ delay: null })
  for (const [button, card] of [[out, from], [incoming, to]] as const) {
    const node = nodeOf(card!)
    act(() => node.focus())
    expect(node).toHaveFocus()
    expect(button).toHaveAttribute('tabindex', '0')
    do {
      await user.tab()
    } while (document.activeElement !== button && node.contains(document.activeElement))
    expect(button).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(useLaneInspector.getState().current).toMatchObject({ kind: 'details', target: { kind: 'link', id } })
    act(() => useLaneInspector.getState().dismiss(false))
  }
})

it('keeps both blocked consideration markers quiet until the consideration is revealed', () => {
  const id = 'option_scheduled->protect_user_trust:reason'
  forcedBlocked.set(id, 'no-route')
  const input = showLaunch(true)
  const edge = input.edges.find((edge) => edge.id === id)!
  const markers = () => document.querySelectorAll(`[data-link-blocked-end][data-link-id="${id}"]`)
  expect(markers()).toHaveLength(2)
  act(() => useFocusPath.setState({ path: null }))
  expect(markers()).toHaveLength(0)
  act(() => { screen.getByTestId(`rf__node-${edge.from}`).focus() })
  expect(markers()).toHaveLength(2)
  expect(pathOf(id)).toBeUndefined()
})

it('uses the routed path for the line, halo and automatic arrow orientation', () => {
  showLaunch(true)
  const id = 'option_isolate->protect_user_trust:plain'
  type CanvasEdge = ReturnType<typeof useCanvasStore.getState>['edges'][number]
  act(() => useCanvasStore.setState((s) => ({ edges: s.edges.map((edge): CanvasEdge => edge.id === id
    ? { ...edge, data: { ...edge.data!, link: { ...(edge.data?.link as ViewLink), alert: true } } } : edge) })))
  const wrapper = screen.getByTestId(`rf__edge-${id}`)
  const line = wrapper.querySelector('.react-flow__edge-path')!
  const route = routes?.get(id)
  expect(route?.kind).not.toBe('blocked')
  expect(line.getAttribute('d')).toBe(route?.kind !== 'blocked' ? route?.path : undefined)
  expect(wrapper.querySelector('[data-link-halo-path="alert"]')).toHaveAttribute('d', line.getAttribute('d'))
  const marker = wrapper.querySelector('marker')!
  expect(line.getAttribute('marker-end')).toBe(`url(#${marker.id})`)
  expect(marker).toHaveAttribute('orient', 'auto-start-reverse')
})

it('draws the Detailed question-to-option edges using the board routes', () => {
  const input = showLaunch(false)
  const expected = routeBoard(input)
  const roots = input.edges.filter(({ type }) => type === ROOT_LINK)
  expect(roots.length).toBeGreaterThan(0)
  for (const { id } of roots) {
    const route = expected.get(id)!
    expect(route.kind, id).not.toBe('blocked')
    expect(pathOf(id), id).toBe(route.kind === 'blocked' ? undefined : route.path)
  }
})

it('defers all routes for a late measurement or an active drag, then restores them', () => {
  const input = showLaunch(true)
  const edge = input.edges.find(({ id }) => id === 'option_isolate->protect_user_trust:plain')!
  const { source, target } = edge
  const legacy = getBezierPath({
    sourceX: source.x, sourceY: source.y, targetX: target.x, targetY: target.y,
    sourcePosition: Position.Bottom, targetPosition: Position.Top,
  })[0]
  const routed = pathOf(edge.id)
  expect(routed).toBeDefined()
  expect(routed).not.toBe(legacy)
  const changeQuestion = (change: { measured?: { width?: number; height?: number }; dragging?: boolean }) => {
    act(() => useCanvasStore.setState((s) => ({
      nodes: s.nodes.map((node) => node.id === 'page:question' ? { ...node, ...change } : node),
    })))
  }
  const question = wide.cards.find(({ id }) => id === 'page:question')!
  changeQuestion({ measured: { width: question.w } })
  expect(routes).toBeNull()
  expect(pathOf(edge.id)).toBe(legacy)
  changeQuestion({ measured: { width: question.w, height: question.h } })
  expect(pathOf(edge.id)).toBe(routed)
  changeQuestion({ dragging: true })
  expect(routes).toBeNull()
  expect(pathOf(edge.id)).toBe(legacy)
  changeQuestion({ dragging: false })
  expect(pathOf(edge.id)).toBe(routed)
})

it('fits the union of the node bounds and the route that extends outside them', () => {
  const nodes = [{ id: 'card', position: { x: 0, y: 0 }, measured: { width: 100, height: 80 }, data: {} }]
  const pane = { width: 640, height: 480 }
  const free = { left: 0, top: 0, right: 0, bottom: 0 }
  const bounds = { x: -50, y: -10, width: 100, height: 100 }
  const fit = (routeBounds?: typeof bounds) => cameraFrame({ full: { nodes, zoom: 1, routeBounds } }, pane, free, null, true)!
  const legacy = fit(), routed = fit(bounds)
  expect(routed.zoom).toBe(legacy.zoom)
  expect(routed.x - legacy.x).toBeCloseTo(25 * routed.zoom)
  expect(routed.y - legacy.y).toBeCloseTo(10 * routed.zoom)
})

it('keeps the non-lane ViewLinkEdge output byte-equal to 18f7e3fff', () => {
  vi.stubEnv('VITE_OLUMI_CORE', '0')
  const link = view.model!.links[0]!
  expect(drawLinkEdge(link).querySelector('[data-view-link]')?.outerHTML).toMatchInlineSnapshot(`"<g data-view-link="links.0" data-kind="through" data-link-role="input" data-link-end="dot" data-link-width="2" class="ok-link ok-link-tone-neutral" role="group" aria-label="worked out through Time to complete repair and validation · Proposed by Olumi: Separates implementing a fix from establishing that it works, subject to the explicit sequencing assumption. · Proposed by Olumi: Arithmetic comparison of available time with repair and validation duration." data-link-tone="neutral"><defs><marker id="view-link-arrow-0" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.5" class="ok-link-end"></circle></marker></defs><path id="e0" class="react-flow__edge-path ok-link-line" marker-end="url(#view-link-arrow-0)" d="M0,0 C0,50 100,50 100,100" fill="none"></path><path d="M0,0 C0,50 100,50 100,100" fill="none" stroke-opacity="0" stroke-width="20" class="react-flow__edge-interaction"></path></g>"`)
})
