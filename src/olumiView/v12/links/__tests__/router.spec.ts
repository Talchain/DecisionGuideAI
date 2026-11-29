import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { getBezierPath as SystemBezier } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { railOf, railSlots } from '../../../../canvas/edges/linkRail'
import { resolveSameRowRoute } from '../../../../canvas/edges/sameRowRoute'
import { APPROACH, CLEARANCE, routeBoard } from '../router'
import type { BoardInput, Box, EdgeIn, Point, Port, Route } from '../router'

// The repo exposes system under React Flow's pnpm dependency tree.
const require = createRequire(import.meta.url)
const { getBezierPath }: { getBezierPath: typeof SystemBezier } =
  createRequire(require.resolve('@xyflow/react'))('@xyflow/system')
type BezierParams = Parameters<typeof getBezierPath>[0]

const box = (id: string, x: number, y: number, w = 100, h = 60): Box => ({ id, x, y, w, h })
const port = (box: Box, side: Port['side']): Port => ({
  side,
  x: side === 'left' ? box.x : side === 'right' ? box.x + box.w : box.x + box.w / 2,
  y: side === 'top' ? box.y : side === 'bottom' ? box.y + box.h : box.y + box.h / 2,
})
const link = (from: Box, to: Box, overrides: Partial<EdgeIn> = {}): EdgeIn => ({
  id: `${from.id}->${to.id}`, type: 'viewLink', viewIndex: 0, from: from.id, to: to.id,
  kind: 'plain', role: 'reason', effect: false, sizes: null,
  source: port(from, 'bottom'), target: port(to, 'top'), ...overrides,
})
const board = (cards: Box[], edges: EdgeIn[], labels: Box[] = []): BoardInput => ({ cards, edges, labels })
const xyBezier = (source: Port, target: Port) => getBezierPath({
  sourceX: source.x, sourceY: source.y, sourcePosition: source.side as BezierParams['sourcePosition'],
  targetX: target.x, targetY: target.y, targetPosition: target.side as BezierParams['targetPosition'],
})
const last = <T>(items: T[]) => items[items.length - 1]!
const rowBox = (box: Box) => ({ ...box, width: box.w, height: box.h })

function routed(input: BoardInput, edge = input.edges[0]!): Route {
  const result = routeBoard(input).get(edge.id)
  if (!result || result.kind === 'blocked') throw new Error(`${edge.id} failed to route (${result?.reason})`)
  return result
}

/** Audit the emitted SVG path independently of the router's segment list. */
function sampledPath(path: string): Point[] {
  const [a, b, c, d, ...tail] = Array.from(
    path.matchAll(/(-?[\d.]+(?:e[+-]?\d+)?),(-?[\d.]+(?:e[+-]?\d+)?)/gi),
    ([, x, y]) => ({ x: Number(x), y: Number(y) }),
  )
  if (!path.includes('C')) return [a, b, c, d, ...tail].filter((point): point is Point => !!point)
  const n = Math.max(128, Math.ceil(3 * Math.max(
    Math.hypot(b!.x - a!.x, b!.y - a!.y),
    Math.hypot(c!.x - b!.x, c!.y - b!.y),
    Math.hypot(d!.x - c!.x, d!.y - c!.y),
  )))
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t
    return {
      x: u ** 3 * a!.x + 3 * u ** 2 * t * b!.x + 3 * u * t ** 2 * c!.x + t ** 3 * d!.x,
      y: u ** 3 * a!.y + 3 * u ** 2 * t * b!.y + 3 * u * t ** 2 * c!.y + t ** 3 * d!.y,
    }
  })
}

const interpolate = (a: Point, b: Point, t: number) => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })

function hits(a: Point, b: Point, box: Box, padding: number): boolean {
  const left = box.x - padding, right = box.x + box.w + padding
  const top = box.y - padding, bottom = box.y + box.h + padding
  const cuts = [0, 1, (left - a.x) / (b.x - a.x), (right - a.x) / (b.x - a.x),
    (top - a.y) / (b.y - a.y), (bottom - a.y) / (b.y - a.y)]
    .filter((t) => t >= 0 && t <= 1).sort((x, y) => x - y)
  return cuts.slice(1).some((t, i) => {
    const { x, y } = interpolate(a, b, (t + cuts[i]!) / 2)
    return x > left + 1e-6 && x < right - 1e-6 && y > top + 1e-6 && y < bottom - 1e-6
  })
}

function collisions(input: BoardInput, edge: EdgeIn, path: string): string[] {
  const points = sampledPath(path)
  let length = 0
  const pieces = points.slice(1).map((b, i) => {
    const a = points[i]!
    const start = length
    length += Math.hypot(b.x - a.x, b.y - a.y)
    return { a, b, start, end: length }
  })
  return [...input.cards, ...input.labels].flatMap((box) => {
    const terminal = input.cards.includes(box)
    const source = terminal && box.id === edge.from
    const target = terminal && box.id === edge.to && edge.sizes === null
    const first = source ? APPROACH : 0
    const final = target ? length - APPROACH : length
    return pieces.some(({ a, b, start, end }) => {
      if ((source || target) && hits(a, b, box, 0)) return true
      const lo = Math.max(start, first), hi = Math.min(end, final)
      return lo < hi && hits(interpolate(a, b, (lo - start) / (end - start)),
        interpolate(a, b, (hi - start) / (end - start)), box, CLEARANCE)
    }) ? [box.id] : []
  })
}

describe('board router', () => {
  it('keeps the PL six-link fan on inset card faces or explicitly blocks it', () => {
    const source = box('source', 0, 0)
    const targets = Array.from({ length: 6 }, (_, i) => box(`target-${i}`, -500 + 200 * i, 220))
    const links = targets.map((target, viewIndex) => link(source, target, { viewIndex }))
    const routes = routeBoard(board([source, ...targets], links))
    const bottom: number[] = []
    const occupied = new Set<string>()
    for (const [i, edge] of links.entries()) {
      const route = routes.get(edge.id)!
      if (route.kind === 'blocked') continue
      const points = sampledPath(route.path)
      const [start] = points
      const target = targets[i]!
      const onInsetFace = ({ x, y }: Point, card: Box) =>
        ((y === card.y || y === card.y + card.h) && x >= card.x + 8 && x <= card.x + card.w - 8)
        || ((x === card.x || x === card.x + card.w) && y >= card.y + 8 && y <= card.y + card.h - 8)
      expect(onInsetFace(start!, source), edge.id).toBe(true)
      expect(onInsetFace(last(points), target), edge.id).toBe(true)
      const slot = `${start!.x},${start!.y}`
      expect(occupied.has(slot), edge.id).toBe(false)
      occupied.add(slot)
      if (start!.y === 60) bottom.push(start!.x)
    }
    expect(bottom).toEqual([14, 38, 62, 86])
  })

  it('spills parallel arrivals when the target face holds fewer slots than the source', () => {
    const source = box('source', 0, 0, 160), target = box('target', 180, 220, 40)
    const links = Array.from({ length: 3 }, (_, viewIndex) => link(source, target, { id: `parallel-${viewIndex}`, viewIndex }))
    const routes = routeBoard(board([source, target], links))
    expect(links.slice(0, 2).map(({ id }) => {
      const route = routes.get(id)!
      return route.kind === 'blocked' ? route : last(sampledPath(route.path))
    })).toEqual([{ x: 188, y: 220 }, { x: 212, y: 220 }])
    const overflow = routes.get(links[2]!.id)!
    if (overflow.kind !== 'blocked') {
      const { x, y } = last(sampledPath(overflow.path))
      expect((y === 280 && x >= 188 && x <= 212) || ((x === 180 || x === 220) && y >= 228 && y <= 272)).toBe(true)
    }
  })

  it('keeps the adjacent Bézier byte-equal to @xyflow/system', () => {
    const a = box('a', 4, 0), b = box('b', 75, 150)
    const edge = link(a, b, { source: { x: 59.125, y: 65.25, side: 'bottom' }, target: { x: 127.25, y: 144.5, side: 'top' } })
    const route = routed(board([a, b], [edge]))
    const [path, x, y] = xyBezier(edge.source, edge.target)
    expect(route).toMatchObject({ kind: 'bezier', path, anchor: { x, y } })
    expect(route.segments.slice(1).every((p, i) => Math.hypot(p.x - route.segments[i]!.x, p.y - route.segments[i]!.y) <= 4)).toBe(true)
  })

  it('keeps the head rail byte-equal to railOf, including when adjacent', () => {
    const head = box('head', 0, 0), flank = box('flank', 140, 0), a = box('a', 140, 160)
    const cards = [head, flank, a]
    const edge = link(a, flank)
    const slot = railSlots([{ id: edge.id, from: a, to: flank }], cards).get(edge.id)!
    expect(routed(board(cards, [edge]))).toMatchObject({ kind: 'rail', path: railOf(a, flank, cards, slot)!.path, track: slot })
  })

  it('keeps the same-row route byte-equal to resolveSameRowRoute', () => {
    const a = box('a', 0, 0), b = box('b', 150, 0)
    const same = resolveSameRowRoute(rowBox(a), rowBox(b), [])!
    expect(routed(board([a, b], [link(a, b)]))).toMatchObject({ kind: 'same-row', path: same.path })
    const c = box('c', 300, 0)
    const under = resolveSameRowRoute(rowBox(a), rowBox(c), [rowBox(b)])!
    expect(under.kind).toBe('under')
    expect(routed(board([a, b, c], [link(a, c)]))).toMatchObject({ kind: 'same-row', path: under.path })
  })

  it('keeps top-to-bottom ports for an upward non-head link', () => {
    const a = box('a', 20, 240), b = box('b', 0, 120), head = box('head', 0, 0)
    const route = routed(board([head, a, b], [link(a, b)]))
    expect(route).toMatchObject({ kind: 'bezier', path: xyBezier(port(a, 'top'), port(b, 'bottom'))[0] })
  })

  it('refuses a preferred curve that re-enters its own endpoint', () => {
    const a = box('a', 0, 0, 67, 16), b = box('b', 41, 17, 60, 49)
    const edge = link(a, b, {
      source: { x: 67, y: 14.4, side: 'right' },
      target: { x: 65, y: 17, side: 'top' },
    })
    const input = board([a, b], [edge])
    const [preferred] = xyBezier(edge.source, edge.target)
    // The curve leaves the right face and re-enters within the source approach.
    expect(collisions(input, edge, preferred)).toEqual([a.id])
    const route = routed(input)
    expect(route.kind).not.toBe('bezier')
    expect(collisions(input, edge, route.path)).toEqual([])
  })

  it('tries an alternate source exit when the preferred exit is sealed', () => {
    const a = box('a', 0, 0), b = box('b', 180, 190), below = box('below', 0, 65)
    const edge = link(a, b, { source: { ...port(a, 'bottom'), x: 55 } })
    const input = board([a, below, b], [edge])
    const route = routed(input)
    expect(route.segments[0]!.x).toBe(a.x + a.w)
    expect(collisions(input, input.edges[0]!, route.path)).toEqual([])
  })

  it('falls through when the preferred adjacent curve hits a label', () => {
    const a = box('a', 0, 0), b = box('b', 160, 150)
    const edge = link(a, b)
    const input = board([a, b], [edge], [box('title', 115, 95, 30, 20)])
    expect(collisions(input, edge, xyBezier(edge.source, edge.target)[0])).toEqual(['title'])
    const route = routed(input)
    expect(route.kind).not.toBe('bezier')
    expect(collisions(input, edge, route.path)).toEqual([])
  })

  it('rejects a curve that enters label clearance between samples', () => {
    const a = box('a', 0, 0), b = box('b', 160, 150)
    const edge = link(a, b)
    expect(routed(board([a, b], [edge])).path).toBe('M50,60 C50,105 210,105 210,150')
    const input = board([a, b], [edge], [box('title', 219, 114.034, 30, 20)])
    const route = routed(input)
    expect(route.kind).not.toBe('bezier')
    expect(collisions(input, edge, route.path)).toEqual([])
  })

  it('falls through when a head rail hits a label', () => {
    const a = box('a', 0, 150), head = box('head', 0, 0), flank = box('flank', 140, 0)
    const edge = link(a, head)
    const input = board([head, a, flank], [edge], [box('title', -30, 70, 14, 40)])
    expect(collisions(input, edge, railOf(a, head, input.cards)!.path)).toEqual(['title'])
    const route = routed(input)
    expect(route.kind).not.toBe('rail')
    expect(collisions(input, edge, route.path)).toEqual([])
  })

  it('bypasses a 5-unit gap between two intervening cards', () => {
    const a = box('a', 52, 0), b = box('b', 52, 240)
    const input = board([a, b, box('left', 0, 100), box('right', 105, 100)], [link(a, b)])
    const route = routed(input)
    expect(collisions(input, input.edges[0]!, route.path)).toEqual([])
    expect(route.segments.some(({ x }) => x <= -CLEARANCE || x >= 205 + CLEARANCE)).toBe(true)
  })

  it('uses the farther outer side when the nearer side is blocked', () => {
    const a = box('a', 0, 0), b = box('b', 0, 170)
    const edge = link(a, b, { source: { ...port(a, 'bottom'), x: 10 }, target: { ...port(b, 'top'), x: 10 } })
    const input = board([a, b, box('below', -60, 65, 160), box('above', 0, -60, 100, 55)], [edge], [
      box('left-wall', -60, -60, 55, 185),
    ])
    const route = routed(input)
    expect(route.kind).toBe('outer')
    expect(route.segments.some(({ x }) => x > 100)).toBe(true)
    expect(collisions(input, edge, route.path)).toEqual([])
  })

  it('returns a pathless Blocked when all ports are blocked', () => {
    const a = box('a', 0, 0), b = box('b', 0, 180)
    const edge = link(a, b)
    expect(routeBoard(board([a, b], [edge], [box('seal', -15, -15, 130, 90)])).get(edge.id))
      .toEqual({ kind: 'blocked', reason: 'no-route' })
  })

  const narrowCorridor = () => [box('a', 62, 0), box('b', 62, 240), box('left', 0, 100), box('right', 124, 100)] as const
  const corridorColumn = (route: Route) => route.segments.find(({ x, y }, i) => {
    const next = route.segments[i + 1]
    return next?.x === x && Math.min(y, next.y) <= 100 && Math.max(y, next.y) >= 160
  })?.x

  it('uses the one legal track in a 24-unit gap', () => {
    const cards = narrowCorridor()
    const route = routed(board([...cards], [link(cards[0], cards[1])]))
    expect(route.kind).toBe('skip')
    expect(route.track).toBe(0)
    expect(corridorColumn(route)).toBe(110)
  })

  it('spills overflow out of a full corridor', () => {
    const cards = narrowCorridor()
    const first = link(cards[0], cards[1])
    const second = link(cards[0], cards[1], { id: 'second', viewIndex: 1 })
    const input = board([...cards], [first, second])
    const routes = routeBoard(input)
    const a = routes.get(first.id)!, b = routes.get(second.id)!
    expect(a.kind).not.toBe('blocked')
    expect(b.kind).not.toBe('blocked')
    if (a.kind === 'blocked' || b.kind === 'blocked') return
    expect(corridorColumn(a)).toBe(110)
    expect(corridorColumn(b)).not.toBe(110)
    expect(collisions(input, second, b.path)).toEqual([])
  })

  it('fans out on adjacent tracks in View order', () => {
    const a = box('a', 60, 0), left = box('left', 0, 160), right = box('right', 160, 160)
    const first = link(a, right), second = link(a, left, { viewIndex: 1 })
    const routes = routeBoard(board([a, left, right], [second, first]))
    const p = routes.get(first.id)!, q = routes.get(second.id)!
    expect(p.kind).toBe('bezier')
    expect(q.kind).toBe('bezier')
    if (p.kind === 'blocked' || q.kind === 'blocked') return
    expect(q.segments[0]!.x - p.segments[0]!.x).toBe(24)
  })

  it('assigns distinct View-ordered source slots to a parallel pair and a third link', () => {
    const a = box('a', 0, 0), b = box('b', 0, 220), c = box('c', 300, 220)
    const first = link(a, b), second = link(a, b, { id: 'second', viewIndex: 1 })
    const third = link(a, c, { viewIndex: 2 })
    const routes = routeBoard(board([a, b, c], [third, second, first]))
    const ordered = [first, second, third].map(({ id }) => {
      const route = routes.get(id)
      if (!route || route.kind !== 'bezier') throw new Error(`Expected a Bézier for ${id}`)
      return route
    })
    expect(ordered.map(({ segments }) => segments[0]!.x)).toEqual([26, 50, 74])
    expect(ordered.map(({ segments }) => last(segments).x)).toEqual([38, 62, 350])
  })

  it('keeps an isolated parallel pair byte-equal to the P3 Béziers', () => {
    const a = box('a', 0, 0), b = box('b', 0, 220)
    const first = link(a, b), second = link(a, b, { id: 'second', viewIndex: 1 })
    const routes = routeBoard(board([a, b], [first, second]))
    for (const [edge, x] of [[first, 38], [second, 62]] as const) {
      const [path] = xyBezier({ ...edge.source, x }, { ...edge.target, x })
      expect(routes.get(edge.id)).toMatchObject({ kind: 'bezier', path })
    }
  })

  it('returns identical Map entries and parallel paths after shuffling all inputs', () => {
    const a = box('a', 0, 0), b = box('b', 100, 150)
    const edges = [link(a, b), link(a, b, { id: 'second', viewIndex: 1 }), link(a, b, { id: 'third', viewIndex: 2 })]
    const input = board([a, b], edges, [box('l', 500, 0), box('r', 500, 300)])
    const routes = routeBoard(input)
    expect(routed(input, edges[0]!).path).toBe(xyBezier({ ...edges[0]!.source, x: 26 }, { ...edges[0]!.target, x: 126 })[0])
    expect([...routeBoard(board([b, a], [edges[2]!, edges[0]!, edges[1]!], [...input.labels].reverse()))]).toEqual([...routes])
  })

  const wireBoard = () => {
    const a = box('a', 0, 0), b = box('b', 0, 180), figure = box('figure', 190, 0)
    const relation = link(a, b, { role: 'effect' })
    const wire = link(figure, b, { id: 'wire', role: 'size', sizes: { from: a.id, to: b.id } })
    return { a, b, cards: [a, b, figure], relation, wire }
  }

  it('reports missing for a wire with zero directed effects', () => {
    const { a, b, cards, relation, wire } = wireBoard()
    const edges = [wire, { ...relation, role: 'reason' }, link(b, a, { role: 'effect' })]
    expect(routeBoard(board(cards, edges)).get(wire.id)).toEqual({ kind: 'blocked', reason: 'missing' })
  })

  it('reports ambiguous for a wire with two directed effects', () => {
    const { cards, relation, wire } = wireBoard()
    const typed = { ...relation, id: 'typed', role: 'reason', effect: true }
    expect(routeBoard(board(cards, [wire, relation, typed])).get(wire.id)).toEqual({ kind: 'blocked', reason: 'ambiguous' })
  })

  it('reports effect-blocked for a wire whose directed effect is blocked', () => {
    const { cards, relation, wire } = wireBoard()
    const routes = routeBoard(board(cards, [wire, relation], [box('seal', -15, -15, 130, 90)]))
    expect(routes.get(relation.id)).toEqual({ kind: 'blocked', reason: 'no-route' })
    expect(routes.get(wire.id)).toEqual({ kind: 'blocked', reason: 'effect-blocked' })
  })

  it('terminates a resolved wire at the directed effect’s final anchor', () => {
    const { cards, relation, wire } = wireBoard()
    const input = board(cards, [wire, relation], [box('blocking the preferred curve', 40, 108, 20, 24)])
    const routes = routeBoard(input)
    const effect = routes.get(relation.id)!, result = routes.get(wire.id)!
    expect(effect.kind).not.toBe('bezier')
    expect(result.kind).toBe('wire')
    if (effect.kind === 'blocked' || result.kind === 'blocked') throw new Error('Expected both routes')
    expect(last(result.segments)).toEqual(effect.anchor)
    expect(last(sampledPath(result.path))).toEqual(effect.anchor)
    expect(collisions(input, wire, result.path)).toEqual([])
  })
})

type Witness = Omit<BoardInput, 'edges'> & {
  edges: (Omit<EdgeIn, 'effect' | 'source' | 'target'> & { causal: boolean; source: Point; target: Point })[]
}

function fixture(name: string): BoardInput {
  const file = path.resolve(`src/olumiView/v12/links/__tests__/fixtures/base2-96197556-${name}.board.json`)
  return witnessInput(JSON.parse(readFileSync(file, 'utf8')) as Witness)
}

function witnessInput(data: Witness): BoardInput {
  const portAt = (point: Point, id: string | null) => {
    const matches = data.cards.flatMap((card) => {
      if (id !== null && card.id !== id) return []
      const { x, y } = point
      const candidates: { side: Port['side']; gap: number }[] = []
      if (x >= card.x && x <= card.x + card.w) {
        candidates.push({ side: 'top', gap: Math.abs(y - card.y) }, { side: 'bottom', gap: Math.abs(y - card.y - card.h) })
      }
      if (y >= card.y && y <= card.y + card.h) {
        candidates.push({ side: 'left', gap: Math.abs(x - card.x) }, { side: 'right', gap: Math.abs(x - card.x - card.w) })
      }
      return candidates.map(({ side, gap }) => ({ id: card.id, port: { ...point, side }, gap }))
    }).sort((a, b) => a.gap - b.gap)
    if (!matches[0]) throw new Error(`No card for port ${JSON.stringify(point)} (${id})`)
    return matches[0]
  }
  return {
    cards: data.cards, labels: data.labels,
    edges: data.edges.map((edge) => {
      const a = portAt(edge.source, edge.from), b = portAt(edge.target, edge.to)
      return { ...edge, effect: edge.causal, from: a.id, to: b.id, source: a.port, target: b.port }
    }),
  }
}

describe('Simple witness boards', () => {
  it('routes app-launch at 2000 in under 250 ms', () => {
    const input = fixture('issue7-e499eff6-app-launch-simple-2000')
    const start = performance.now()
    routeBoard(input)
    expect(performance.now() - start).toBeLessThan(250)
  })

  for (const name of ['issue7-e499eff6-app-launch', 'cafe-waits']) for (const width of [2000, 1232]) {
    it(`${name} at ${width} has 0 clearance crossings and 0 blocked edges`, () => {
      const input = fixture(`${name}-simple-${width}`)
      const result = routeBoard(input)
      const blocked: string[] = []
      const crossings: string[] = []
      for (const edge of input.edges) {
        const route = result.get(edge.id)
        if (!route || route.kind === 'blocked') {
          blocked.push(`${edge.id} (${route?.reason ?? 'no result'})`)
          continue
        }
        const boxes = collisions(input, edge, route.path)
        if (boxes.length) crossings.push(`${edge.id} (${boxes.join(', ')})`)
      }
      expect.soft(crossings, 'Links within the clearance of a card or label').toEqual([])
      expect(blocked, 'Blocked links').toEqual([])
    })
  }
})
