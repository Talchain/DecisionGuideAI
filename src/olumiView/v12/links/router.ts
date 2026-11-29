import { railOf, railSlots, RAIL_GAP, RAIL_STEP } from '../../../canvas/edges/linkRail'
import { resolveSameRowRoute, SAME_ROW_MIN_OVERLAP } from '../../../canvas/edges/sameRowRoute'

export { RAIL_GAP, RAIL_STEP }
export const CLEARANCE = 10
export const CURVE_MARGIN = 0.25
export const TRACK = 12
export const APPROACH = 16
export const PORT_INSET = 8

export type Point = { x: number; y: number }
export type Port = Point & { side: 'top' | 'bottom' | 'left' | 'right' }
export type Box = Point & { id: string; w: number; h: number }
export type EdgeIn = {
  id: string
  viewIndex: number
  type: string
  from: string | null
  to: string | null
  kind: string | null
  role: string | null
  effect: boolean
  sizes: { from: string; to: string } | null
  source: Port
  target: Port
}
export type BoardInput = { cards: Box[]; labels: Box[]; edges: EdgeIn[] }
export type Route = {
  kind: 'rail' | 'same-row' | 'bezier' | 'skip' | 'outer' | 'wire'
  path: string
  /** Consecutive vertices, including the endpoints. Curves are sampled here. */
  segments: Point[]
  anchor: Point
  track: number
}
export type Blocked = { kind: 'blocked'; reason: 'no-route' | 'missing' | 'ambiguous' | 'effect-blocked' }

type Bounds = { left: number; right: number; top: number; bottom: number }
type Interval = [number, number]
type Side = Port['side']
type Ends = { edge: EdgeIn; from: Box; to?: Box }
type Segment = { a: Point; b: Point; start: number; end: number }

const EPS = 1e-7
const PARALLEL_GAP = 24
const bounds = (box: Box, pad = 0): Bounds => ({
  left: box.x - pad, right: box.x + box.w + pad,
  top: box.y - pad, bottom: box.y + box.h + pad,
})
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
})
const vertical = (side: Side) => side === 'top' || side === 'bottom'
const positive = (side: Side) => side === 'bottom' || side === 'right'
const facesColumn = (port: Port, x: number) => vertical(port.side)
  || (x - port.x) * (positive(port.side) ? 1 : -1) > EPS
const midpoint = (box: Box) => box.x + box.w / 2
const last = <T>(items: T[]) => items[items.length - 1]
const numberOrder = (a: number, b: number) => a - b
const idOrder = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
const blocked = (reason: Blocked['reason']): Blocked => ({ kind: 'blocked', reason })

function portOn(box: Box, side: Side): Port {
  const { left, right, top, bottom } = bounds(box)
  return vertical(side)
    ? { side, x: midpoint(box), y: positive(side) ? bottom : top }
    : { side, x: positive(side) ? right : left, y: (top + bottom) / 2 }
}

const lateralAxis = (side: Side) => vertical(side) ? 'x' : 'y'
const portSpacing = (port: Port, other: Port) => port[lateralAxis(port.side)] - other[lateralAxis(port.side)]

function faceSpan(box: Box, side: Side): Interval {
  const axis = lateralAxis(side)
  return [box[axis] + PORT_INSET, box[axis] + (axis === 'x' ? box.w : box.h) - PORT_INSET]
}

function shiftPort(box: Box, port: Port, offset: number): Port | undefined {
  const axis = lateralAxis(port.side)
  const [min, max] = faceSpan(box, port.side)
  const position = port[axis] + offset
  return position >= min && position <= max ? { ...port, [axis]: position } : undefined
}

function faceSlots(box: Box, port: Port, count: number): Port[] {
  const axis = lateralAxis(port.side)
  const [min, max] = faceSpan(box, port.side)
  const capacity = Math.max(0, Math.floor((max - min) / PARALLEL_GAP) + 1)
  const length = Math.min(count, capacity)
  const span = (length - 1) * PARALLEL_GAP
  const first = Math.max(min, Math.min(port[axis] - span / 2, max - span))
  return Array.from({ length }, (_, i) => ({ ...port, [axis]: first + i * PARALLEL_GAP }))
}

function boxAtPort(cards: Box[], port: Port): Box | undefined {
  const axis = vertical(port.side) ? 'x' : 'y'
  return cards.filter((box) => {
    const start = box[axis]
    return port[axis] >= start - EPS && port[axis] <= start + (axis === 'x' ? box.w : box.h) + EPS
  }).sort((a, b) => distance(port, { ...portOn(a, port.side), [axis]: port[axis] })
    - distance(port, { ...portOn(b, port.side), [axis]: port[axis] }) || idOrder(a, b))[0]
}

type Obstacle = { box: Box; area: Bounds; end: boolean }

class IntervalIndex {
  private readonly items: Obstacle[]
  private readonly furthest: number[] = []

  constructor(items: Obstacle[], private readonly start: keyof Bounds, private readonly end: keyof Bounds) {
    this.items = [...items].sort((a, b) => a.area[start] - b.area[start] || idOrder(a.box, b.box))
    let high = -Infinity
    for (const { area } of this.items) {
      high = Math.max(high, area[end])
      this.furthest.push(high)
    }
  }

  *overlap(start: number, end: number) {
    let lo = 0
    let hi = this.items.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (this.furthest[mid]! < start) lo = mid + 1
      else hi = mid
    }
    for (let i = lo; i < this.items.length; i++) {
      const item = this.items[i]!
      if (item.area[this.start] > end) break
      if (item.area[this.end] >= start) yield item
    }
  }
}

/** The clearance query starts with a binary search in the x-sorted snapshot. */
class Obstacles {
  readonly items: Obstacle[]
  private readonly x: IntervalIndex
  private readonly y: IntervalIndex

  constructor(cards: Box[], labels: Box[]) {
    this.items = [...cards.map((box) => ({ box, end: true })), ...labels.map((box) => ({ box, end: false }))]
      .map((item) => ({ ...item, area: bounds(item.box, CLEARANCE) }))
    this.x = new IntervalIndex(this.items, 'left', 'right')
    this.y = new IntervalIndex(this.items, 'top', 'bottom')
  }

  atX(left: number, right: number) {
    return this.x.overlap(left, right)
  }

  columnCandidates(lo: number, hi: number, top: number, bottom: number): number[] {
    const blocks: Interval[] = []
    if (top < bottom) for (const { area } of this.y.overlap(top, bottom)) {
      if (area.top + EPS < bottom && area.bottom - EPS > top) blocks.push([area.left, area.right])
    }
    return gapTracks(blocks, lo, hi)
  }

  /** The index of x in its bounded corridor, measured from its left wall. */
  columnTrack(x: number, startY: number, endY: number): number | undefined {
    if (Math.abs(startY - endY) < EPS) return 0
    const top = Math.min(startY, endY)
    const bottom = Math.max(startY, endY)
    let leftWall = -Infinity
    let rightWall = Infinity
    for (const { area } of this.y.overlap(top, bottom)) {
      if (area.top >= bottom - EPS || area.bottom <= top + EPS) continue
      if (area.right <= x + EPS) leftWall = Math.max(leftWall, area.right)
      if (area.left >= x - EPS) rightWall = Math.min(rightWall, area.left)
    }
    if (!Number.isFinite(leftWall) || !Number.isFinite(rightWall)) return 0
    const index = Math.round((x - leftWall) / TRACK)
    return Math.abs(x - (leftWall + index * TRACK)) < EPS ? index : undefined
  }
}

/** Open interior: a track exactly CLEARANCE away is admissible. */
function crosses(a: Point, b: Point, area: Bounds): boolean {
  let lo = 0
  let hi = 1
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, area.left + EPS, area.right - EPS],
    [a.y, b.y - a.y, area.top + EPS, area.bottom - EPS],
  ] as const) {
    if (Math.abs(delta) < EPS) {
      if (start <= min || start >= max) return false
    } else {
      const enter = (min - start) / delta
      const exit = (max - start) / delta
      lo = Math.max(lo, Math.min(enter, exit))
      hi = Math.min(hi, Math.max(enter, exit))
    }
  }
  return lo < hi
}

function measure(points: Point[]): Segment[] {
  let offset = 0
  return points.slice(1).flatMap((b, i) => {
    const a = points[i]!
    const length = distance(a, b)
    if (length < EPS) return []
    const start = offset
    offset += length
    return [{ a, b, start, end: offset }]
  })
}

function clip(segment: Segment, lo: number, hi: number): [Point, Point] | undefined {
  const { a, b, start, end } = segment
  if (hi <= start || lo >= end || hi <= lo) return undefined
  return [lo <= start ? a : lerp(a, b, (lo - start) / (end - start)), hi >= end ? b : lerp(a, b, (hi - start) / (end - start))]
}

function clears(segments: Segment[], obstacles: Obstacles, from: Box, to: Box | undefined, margin: number): boolean {
  const length = last(segments)?.end ?? 0
  if (length < EPS) return false
  for (const segment of segments) {
    const { a, b } = segment
    for (const { box, area: indexedArea, end } of obstacles.atX(Math.min(a.x, b.x) - margin, Math.max(a.x, b.x) + margin)) {
      const area = margin ? bounds(box, CLEARANCE + margin) : indexedArea
      if (!crosses(a, b, area)) continue
      const ownSource = end && box === from
      const ownTarget = end && box === to
      if ((ownSource || ownTarget) && crosses(a, b, bounds(box))) return false
      const part = clip(segment, ownSource ? APPROACH : 0, ownTarget ? length - APPROACH : length)
      if (part && crosses(...part, area)) return false
    }
  }
  return true
}

function cubic(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t
  return {
    x: u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t ** 3 * d.x,
    y: u ** 3 * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t ** 3 * d.y,
  }
}

function sampleCubic(a: Point, b: Point, c: Point, d: Point): Point[] {
  const longest = Math.max(distance(a, b), distance(b, c), distance(c, d))
  // The first derivative is bounded by 3L and the second by 12L.
  // Cap chord length at 4 and interpolation error at 12L / (8 * count²).
  const count = Math.max(2, Math.ceil(3 * longest / 4), Math.ceil(Math.sqrt(12 * longest / (8 * CURVE_MARGIN))))
  return [
    { x: a.x, y: a.y },
    ...Array.from({ length: count - 1 }, (_, i) => cubic(a, b, c, d, (i + 1) / count)),
    { x: d.x, y: d.y },
  ]
}

function bezier(source: Port, target: Port): Route {
  const control = (a: Port, b: Port): Point => {
    const axis = vertical(a.side) ? 'y' : 'x'
    const direction = positive(a.side) ? 1 : -1
    const gap = direction * (b[axis] - a[axis])
    const offset = gap >= 0 ? 0.5 * gap : 0.25 * 25 * Math.sqrt(-gap)
    return { x: a.x, y: a.y, [axis]: a[axis] + direction * offset }
  }
  const a = control(source, target)
  const b = control(target, source)
  const anchor = {
    x: source.x * 0.125 + a.x * 0.375 + b.x * 0.375 + target.x * 0.125,
    y: source.y * 0.125 + a.y * 0.375 + b.y * 0.375 + target.y * 0.125,
  }
  return {
    kind: 'bezier', path: `M${source.x},${source.y} C${a.x},${a.y} ${b.x},${b.y} ${target.x},${target.y}`,
    segments: sampleCubic(source, a, b, target), anchor, track: 0,
  }
}

function pathPoints(path: string): Point[] {
  const points = Array.from(path.matchAll(/(-?[\d.]+(?:e[+-]?\d+)?),(-?[\d.]+(?:e[+-]?\d+)?)/gi),
    ([, x, y]) => ({ x: Number(x), y: Number(y) }))
  return path.includes('C') ? sampleCubic(points[0]!, points[1]!, points[2]!, points[3]!) : points
}

function halfLength(points: Point[]): Point {
  const segments = measure(points)
  const length = last(segments)?.end ?? 0
  const segment = segments.find(({ end }) => end >= length / 2)
  return segment ? lerp(segment.a, segment.b, (length / 2 - segment.start) / (segment.end - segment.start)) : points[0]!
}

function polyline(kind: Route['kind'], points: Point[], track: number): Route {
  const segments = points.filter((point, i) => i === 0 || distance(point, points[i - 1]!) > EPS)
    .map(({ x, y }) => ({ x, y }))
  return {
    kind, segments, track, anchor: halfLength(segments),
    path: segments.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'} ${x},${y}`).join(' '),
  }
}

function tracksIn(lo: number, hi: number): number[] {
  return Array.from({ length: Math.max(0, Math.floor((hi - lo + EPS) / TRACK) + 1) }, (_, k) => lo + k * TRACK)
}

/** Free track centres across a span, with the clearance already folded into each obstacle. */
function gapTracks(blocks: Interval[], lo: number, hi: number): number[] {
  const tracks: number[] = []
  for (const [start, end] of blocks.sort((a, b) => a[0] - b[0])) {
    if (end <= lo || start >= hi) continue
    if (start >= lo) tracks.push(...tracksIn(lo, start))
    lo = Math.max(lo, end)
    if (lo > hi) return tracks
  }
  return [...tracks, ...tracksIn(lo, hi)]
}

function leads(port: Port, own: Box | undefined, column: number, obstacles: Obstacles, minY: number, maxY: number): number[] {
  if (minY > maxY) return []
  for (const { box, area } of obstacles.atX(port.x, port.x)) {
    if (box !== own && port.x > area.left + EPS && port.x < area.right - EPS
      && port.y > area.top + EPS && port.y < area.bottom - EPS) return []
  }
  if (!vertical(port.side)) return [port.y]
  if (Math.abs(port.x - column) < EPS) return [port.y]

  const down = positive(port.side)
  const terminal = own ? bounds(own, CLEARANCE) : undefined
  let lo = down ? Math.max(port.y, terminal?.bottom ?? port.y) : minY
  let hi = down ? maxY : Math.min(port.y, terminal?.top ?? port.y)
  const blocks: Interval[] = []
  for (const { area } of obstacles.atX(Math.min(port.x, column), Math.max(port.x, column))) {
    if (area.right <= Math.min(port.x, column) + EPS || area.left >= Math.max(port.x, column) - EPS) continue
    blocks.push([area.top, area.bottom])
    if (port.x > area.left + EPS && port.x < area.right - EPS) {
      if (down && area.top >= port.y - EPS) hi = Math.min(hi, area.top)
      if (!down && area.bottom <= port.y + EPS) lo = Math.max(lo, area.bottom)
    }
  }
  if (lo > hi + EPS) return []
  return gapTracks(blocks, lo, hi).sort((a, b) => Math.abs(a - port.y) - Math.abs(b - port.y) || a - b)
}

type Run = { a: Point; b: Point; tail: boolean }
type OccupiedRun = Run & { target: Point }

function runsOf(segments: Segment[]): Run[] {
  const tail = last(segments)!.end - APPROACH
  return segments.flatMap((segment) => {
    const runs: Run[] = []
    const head = clip(segment, 0, tail)
    const end = clip(segment, Math.max(0, tail), segment.end)
    if (head) runs.push({ a: head[0], b: head[1], tail: false })
    if (end) runs.push({ a: end[0], b: end[1], tail: true })
    return runs
  })
}

/** Crossings are allowed. Runs using the same corridor need their own tracks. */
function sharesTrack(a: Run, b: Run): boolean {
  if (Math.min(a.a.x, a.b.x) > Math.max(b.a.x, b.b.x) + TRACK
    || Math.max(a.a.x, a.b.x) < Math.min(b.a.x, b.b.x) - TRACK
    || Math.min(a.a.y, a.b.y) > Math.max(b.a.y, b.b.y) + TRACK
    || Math.max(a.a.y, a.b.y) < Math.min(b.a.y, b.b.y) - TRACK) return false
  const { x, y } = a.a
  const length = distance(a.a, a.b)
  const dx = (a.b.x - x) / length
  const dy = (a.b.y - y) / length
  const bLength = distance(b.a, b.b)
  const sine = (dx * (b.b.y - b.a.y) - dy * (b.b.x - b.a.x)) / bLength
  if (Math.abs(sine) > EPS) return false
  const start = (b.a.x - x) * dx + (b.a.y - y) * dy
  const end = (b.b.x - x) * dx + (b.b.y - y) * dy
  const overlap = Math.min(length, Math.max(start, end)) - Math.max(0, Math.min(start, end))
  return overlap > EPS && Math.abs((b.a.x - x) * dy - (b.a.y - y) * dx) < TRACK - EPS
}

const pairKey = (a: string, b: string) => JSON.stringify([a, b])
const unorderedPair = (a: string, b: string) => a < b ? pairKey(a, b) : pairKey(b, a)
const faceKey = (id: string, side: Side) => pairKey(id, side)

function addToGroup<K, V>(groups: Map<K, V[]>, key: K, item: V) {
  const group = groups.get(key)
  if (group) group.push(item)
  else groups.set(key, [item])
}

export function routeBoard({ cards: inputCards, labels, edges }: BoardInput): Map<string, Route | Blocked> {
  const cards = [...inputCards].sort((a, b) => a.y - b.y || a.x - b.x || idOrder(a, b))
  const byId = new Map(cards.map((box) => [box.id, box]))
  const obstacles = new Obstacles(cards, labels)
  const rows = [...new Set(cards.map(({ y }) => y))]
  const rowIndex = new Map(rows.map((y, i) => [y, i]))
  const bottoms = new Map<number, number>()
  for (const card of cards) bottoms.set(card.y, Math.max(bottoms.get(card.y) ?? -Infinity, card.y + card.h))
  // Simple's named band label precedes the first row of the band, including wrapped bands.
  const bandLabels = labels.filter(({ id }) => id.startsWith('label:')).map(({ y }) => y).sort(numberOrder)
  let band = 0
  const tier = rows.map((y) => {
    while (band < bandLabels.length && bandLabels[band]! < y) band++
    return band
  })
  const rowBoxes = new Map(cards.map(({ id, x, y, w, h }) => [id, { id, x, y, width: w, height: h }]))
  const ends = edges.map((edge) => ({
    edge,
    from: edge.from === null ? boxAtPort(cards, edge.source) : byId.get(edge.from),
    to: edge.to === null ? boxAtPort(cards, edge.target) : byId.get(edge.to),
  })).sort((a, b) =>
    (a.from?.y ?? a.edge.source.y) - (b.from?.y ?? b.edge.source.y)
    || a.edge.source.x - b.edge.source.x || a.edge.target.x - b.edge.target.x
    || a.edge.viewIndex - b.edge.viewIndex || idOrder(a.edge, b.edge))
  const normal = ends.filter((item): item is Ends & { to: Box } =>
    !!item.from && !!item.to && item.edge.sizes === null && item.edge.role !== 'size')
  // railSlots reads just the board extremes and the head. railOf also reads
  // the source row's lowest card. Supply those same measurements to both.
  const cardLeft = cards.reduce<Box | undefined>((best, box) => !best || box.x < best.x ? box : best, undefined)
  const cardRight = cards.reduce<Box | undefined>((best, box) => !best || box.x + box.w > best.x + best.w ? box : best, undefined)
  const railBoard = new Set(cards.filter(({ y }) => y <= rows[0]! + 1))
  if (cardLeft) railBoard.add(cardLeft)
  if (cardRight) railBoard.add(cardRight)
  const slots = railSlots(normal.map(({ edge, from, to }) => ({ id: edge.id, from, to })), [...railBoard])
  const railRows = new Map<number, Box[]>()
  for (const { edge, from } of normal) {
    if (!slots.has(edge.id)) continue
    if (!railRows.has(from.y)) railRows.set(from.y, [...new Set([...railBoard, ...cards.filter(({ y }) => Math.abs(y - from.y) < 1)])])
  }
  const fan = new Map<string, { edge: EdgeIn; box: Box; port: Port }[]>()
  const parallels = new Map<string, { edge: EdgeIn; box: Box; port: Port }[]>()
  const pairs = new Map<string, EdgeIn[]>()
  const effects = new Map<string, EdgeIn[]>()
  const sourcePorts = new Map<string, Port>()
  const targetPorts = new Map<string, Port>()
  for (const { edge, from, to } of ends) {
    const wire = edge.sizes !== null || edge.role === 'size'
    const up = !wire && from && to && !slots.has(edge.id) && to.y + to.h <= from.y
    const source = up ? portOn(from, 'top') : edge.source
    const target = up ? portOn(to, 'bottom') : edge.target
    sourcePorts.set(edge.id, source)
    targetPorts.set(edge.id, target)
    if (from) addToGroup(fan, faceKey(from.id, source.side), { edge, box: from, port: source })
    if (from && to && !wire && edge.viewIndex >= 0) {
      const pair = unorderedPair(from.id, to.id)
      addToGroup(pairs, pair, edge)
      addToGroup(parallels, pairKey(pair, faceKey(to.id, target.side)), { edge, box: to, port: target })
    }
    if (edge.sizes !== null || edge.role === 'size' || (!edge.effect && edge.role !== 'effect')) continue
    const sourceId = from?.id ?? edge.from
    const targetId = to?.id ?? edge.to
    if (sourceId !== null && targetId !== null) addToGroup(effects, pairKey(sourceId, targetId), edge)
  }
  const viewOrder = (a: EdgeIn, b: EdgeIn) => a.viewIndex - b.viewIndex || idOrder(a, b)
  const parallelOffsets = new Map<string, number>()
  for (const pair of pairs.values()) {
    if (pair.length < 2) continue
    pair.sort(viewOrder).forEach((edge, i) => parallelOffsets.set(edge.id, (i - (pair.length - 1) / 2) * PARALLEL_GAP))
  }
  function allocate(groups: typeof fan): Map<string, Port> {
    const assigned = new Map<string, Port>()
    for (const group of groups.values()) {
      group.sort((a, b) => viewOrder(a.edge, b.edge))
      const { box, port } = group[0]!
      const axis = lateralAxis(port.side)
      const singletonOffset = group.length === 1 ? parallelOffsets.get(group[0]!.edge.id) : undefined
      const singleton = singletonOffset === undefined ? undefined : shiftPort(box, port, singletonOffset)
      const available = singleton ? [singleton] : faceSlots(box, port, group.length)
      available.forEach((slot, i) => {
        const { edge, port: supplied } = group[i]!
        assigned.set(edge.id, { ...supplied, [axis]: slot[axis] })
      })
    }
    return assigned
  }
  const sourceSlots = allocate(fan)
  const targetSlots = allocate(parallels)
  const parallelIds = new Set(parallelOffsets.keys())
  const usedSources = new Map<string, number[]>()
  const usedParallelTargets = new Map<string, number[]>()

  function free(port: Port, box: Box, used: Map<string, number[]>): boolean {
    const position = port[lateralAxis(port.side)]
    return !(used.get(faceKey(box.id, port.side)) ?? []).some((prior) => Math.abs(prior - position) < PARALLEL_GAP - EPS)
  }

  function occupy(port: Port, box: Box, used: Map<string, number[]>) {
    addToGroup(used, faceKey(box.id, port.side), port[lateralAxis(port.side)])
  }

  const occupied: OccupiedRun[] = []
  const horizontalRuns = new Map<number, OccupiedRun[]>()
  const verticalRuns = new Map<number, OccupiedRun[]>()
  const left = Math.min(...obstacles.items.map(({ box }) => box.x))
  const right = Math.max(...obstacles.items.map(({ box }) => box.x + box.w))
  const minY = Math.min(...obstacles.items.map(({ box }) => box.y)) - RAIL_GAP - edges.length * TRACK
  const maxY = Math.max(...obstacles.items.map(({ box }) => box.y + box.h)) + RAIL_GAP + edges.length * TRACK

  function tracksFree(runs: Run[], target: Point): boolean {
    return runs.every((run) => trackFree(run, target))
  }

  function trackFree(run: Run, target: Point): boolean {
    const horizontal = run.a.y === run.b.y
    const vertical = run.a.x === run.b.x
    const sharesApproach = (prior: OccupiedRun) => run.tail && prior.tail && distance(target, prior.target) < EPS
    if (!horizontal && !vertical) return !occupied.some((prior) => !sharesApproach(prior) && sharesTrack(run, prior))
    const index = horizontal ? horizontalRuns : verticalRuns
    const along = horizontal ? 'x' : 'y'
    const across = horizontal ? 'y' : 'x'
    const lo = Math.min(run.a[along], run.b[along])
    const hi = Math.max(run.a[along], run.b[along])
    const bucket = Math.floor(run.a[across] / TRACK)
    for (let i = bucket - 1; i <= bucket + 1; i++) {
      const priors = index.get(i)
      if (!priors) continue
      for (const prior of priors) {
        if (Math.abs(run.a[across] - prior.a[across]) >= TRACK - EPS) continue
        const overlap = Math.min(hi, Math.max(prior.a[along], prior.b[along]))
          - Math.max(lo, Math.min(prior.a[along], prior.b[along]))
        if (overlap > EPS && !sharesApproach(prior)) return false
      }
    }
    return true
  }

  function departureFree(start: Port, x: number, y: number, end: Port): boolean {
    const turn = { x, y }
    // Only runs wholly outside the shared target approach can be rejected here.
    if (distance(turn, end) <= APPROACH) return true
    const elbow = { x: start.x, y }
    return (Math.abs(start.y - y) < EPS || trackFree({ a: start, b: elbow, tail: false }, end))
      && (Math.abs(start.x - x) < EPS || trackFree({ a: elbow, b: turn, tail: false }, end))
  }

  function accept(route: Route, from: Box, to?: Box): Route | undefined {
    const measured = measure(route.segments)
    if (!clears(measured, obstacles, from, to, route.path.includes('C') ? CURVE_MARGIN : 0)) return undefined
    const runs = runsOf(measured)
    const target = last(route.segments)!
    if (!tracksFree(runs, target)) return undefined
    for (const run of runs) {
      const prior = { ...run, target }
      const length = distance(run.a, run.b)
      occupied.push(prior)
      // Match the angular tolerance used by sharesTrack for axis-aligned candidates.
      if (Math.abs(run.a.y - run.b.y) / length <= EPS) {
        addToGroup(horizontalRuns, Math.floor(run.a.y / TRACK), prior)
      }
      if (Math.abs(run.a.x - run.b.x) / length <= EPS) {
        addToGroup(verticalRuns, Math.floor(run.a.x / TRACK), prior)
      }
    }
    return route
  }

  function acceptAtPorts(route: Route, from: Box, source: Port, to: Box | undefined, target: Port, parallel: boolean): Route | undefined {
    if (!shiftPort(from, source, 0) || !free(source, from, usedSources)) return undefined
    if (to && (!shiftPort(to, target, 0) || (parallel && !free(target, to, usedParallelTargets)))) return undefined
    if (!accept(route, from, to)) return undefined
    occupy(source, from, usedSources)
    if (to && parallel) occupy(target, to, usedParallelTargets)
    return route
  }

  function detour({ edge, from, to }: Ends, up: boolean, wire?: Point): Route | Blocked {
    const source = sourcePorts.get(edge.id)!
    const target = wire ? { ...wire, side: 'top' as const } : targetPorts.get(edge.id)!
    const preferredSource = sourceSlots.get(edge.id)
    const preferredTarget = targetSlots.get(edge.id) ?? (!parallelIds.has(edge.id) && to ? shiftPort(to, target, 0) : undefined)
    const parallel = parallelIds.has(edge.id)
    const preferredX = (source.x + (wire?.x ?? target.x)) / 2
    const near = preferredX <= (left + right) / 2 ? 'left' : 'right'
    const far = near === 'left' ? 'right' : 'left'
    function leadWindow(port: Port, own: Box | undefined, outer: boolean): Interval {
      const row = own && !outer ? rowIndex.get(own.y)! : -1
      const previous = rows[row - 1]
      const next = row < 0 ? undefined : rows[row + 1]
      if (port.side === 'top') {
        return [previous === undefined ? minY : Math.min(port.y, bottoms.get(previous)! + CLEARANCE), port.y]
      }
      if (port.side === 'bottom') return [port.y, next === undefined ? maxY : Math.max(port.y, next - CLEARANCE)]
      return [port.y, port.y]
    }
    const leadCache = new Map<Port, Map<number, number[]>>()
    function atColumn(port: Port, own: Box | undefined, column: number, [lo, hi]: Interval) {
      let byColumn = leadCache.get(port)
      if (!byColumn) {
        byColumn = new Map()
        leadCache.set(port, byColumn)
      }
      let positions = byColumn.get(column)
      if (!positions) {
        positions = leads(port, own, column, obstacles, lo, hi)
        byColumn.set(column, positions)
      }
      return positions
    }
    const nearestFirst = (a: number, b: number) => Math.abs(a - preferredX) - Math.abs(b - preferredX) || a - b
    const innerBySpan = new Map<string, number[]>()
    const blocksByColumn = new Map<number, Obstacle[]>()
    function portChoices(box: Box, supplied: Port, preferred: Port | undefined, sides: Side[], outgoing: boolean): Port[][] {
      return sides.map((side) => {
        const originalFace = side === supplied.side
        if (originalFace && preferred === undefined) return []
        const base = originalFace ? supplied : portOn(box, side)
        if (!outgoing && !parallel) return [0, TRACK, -TRACK, 2 * TRACK, -2 * TRACK]
          .flatMap((offset) => shiftPort(box, base, offset) ?? [])
        const proposed = shiftPort(box, base, preferred ? portSpacing(preferred, supplied) : 0)
        const candidates = originalFace ? [preferred!] : faceSlots(box, base, Infinity)
          .filter((port) => !proposed || !preferred || Math.abs(portSpacing(port, proposed)) > EPS)
          .sort((a, b) => Math.abs(portSpacing(a, proposed ?? base)) - Math.abs(portSpacing(b, proposed ?? base)))
        if (!originalFace && proposed && preferred) candidates.unshift(proposed)
        return candidates.filter((port) => free(port, box, outgoing ? usedSources : usedParallelTargets))
      })
    }
    for (const kind of ['skip', 'outer'] as const) for (const side of [near, far] as const) {
      const sources = portChoices(from, source, preferredSource, [...new Set<Side>(up
        ? ['top', side, 'bottom', source.side] : ['bottom', side, 'top', source.side])], true)
      const targets = wire ? [[{ ...wire, side: 'top' as const }, { ...wire, side: 'bottom' as const },
        { ...wire, side: 'left' as const }, { ...wire, side: 'right' as const }]]
        : portChoices(to!, target, preferredTarget, [...new Set<Side>(up
          ? ['bottom', side, 'top', target.side] : ['top', side, 'bottom', target.side])], false)
      const outside = Array.from({ length: edges.length + 1 }, (_, k) => side === 'left' ? left - RAIL_GAP - k * RAIL_STEP : right + RAIL_GAP + k * RAIL_STEP)
      for (const sourcePorts of sources) for (const targetPorts of targets) {
        for (const start of sourcePorts) for (const end of targetPorts) {
          if (kind === 'skip' && side === far && start.side !== far && end.side !== far) continue
          const departure = leadWindow(start, from, kind === 'outer')
          const arrival = leadWindow(end, to, kind === 'outer')
          const betweenTop = Math.min(departure[1], arrival[1])
          const betweenBottom = Math.max(departure[0], arrival[0])
          let candidates = outside
          if (kind === 'skip') {
            // Every pair of lead positions must span the gap between the lead windows.
            const span = betweenTop < betweenBottom ? `${betweenTop}:${betweenBottom}` : ''
            let inner = innerBySpan.get(span)
            if (!inner) {
              inner = obstacles.columnCandidates(left, right - CLEARANCE, betweenTop, betweenBottom)
              innerBySpan.set(span, inner)
            }
            const ports = [start.x, end.x].filter((x) => x >= left && x <= right)
            candidates = [...new Set([...ports, ...inner])].sort(nearestFirst)
          }
          for (const [track, x] of candidates.entries()) {
            if (!facesColumn(start, x) || !facesColumn(end, x)) continue
            const alignedStart = Math.abs(start.x - x) < EPS
            const alignedEnd = Math.abs(end.x - x) < EPS
            let blocks = blocksByColumn.get(x)
            if (!blocks) {
              blocks = kind === 'outer' ? [] : Array.from(obstacles.atX(x, x))
                .filter(({ area }) => x > area.left + EPS && x < area.right - EPS)
              blocksByColumn.set(x, blocks)
            }
            if (alignedStart || alignedEnd) {
              blocks = blocks.filter(({ box }) => !(alignedStart && box === from) && !(alignedEnd && box === to))
            }
            if (betweenTop < betweenBottom && blocks.some(({ area }) =>
              area.top + EPS < betweenBottom && area.bottom - EPS > betweenTop)) continue
            const out = atColumn(start, from, x, departure)
            if (out.length === 0) continue
            const into = atColumn(end, to, x, arrival)
            if (into.length === 0) continue
            const arrivalFree: boolean[] = []
            for (const y1 of out) {
              if (!departureFree(start, x, y1, end)) continue
              if (vertical(end.side) && alignedEnd && (y1 - end.y) * (positive(end.side) ? 1 : -1) <= EPS) continue
              for (const [i, y2] of into.entries()) {
                if (arrivalFree[i] === false) continue
                if (Math.abs(y1 - y2) > EPS &&
                  blocks.some(({ area }) => Math.max(y1, y2) > area.top + EPS && Math.min(y1, y2) < area.bottom - EPS)) continue
                if (vertical(start.side) && alignedStart && (y2 - start.y) * (positive(start.side) ? 1 : -1) <= EPS) continue
                const slot = kind === 'outer' ? track : obstacles.columnTrack(x, y1, y2)
                if (slot === undefined) continue
                if (arrivalFree[i] === undefined) {
                  const path = measure([{ x, y: y2 }, { x: end.x, y: y2 }, end])
                  arrivalFree[i] = path.length === 0 || tracksFree(runsOf(path), end)
                }
                if (!arrivalFree[i]) continue
                const points = [start, { x: start.x, y: y1 }, { x, y: y1 }, { x, y: y2 }, { x: end.x, y: y2 }, end]
                const route = acceptAtPorts(polyline(wire ? 'wire' : kind, points, slot), from, start, to, end, parallel)
                if (route) return route
              }
            }
          }
        }
      }
    }
    return blocked('no-route')
  }

  const overflows = (edge: EdgeIn) => !sourceSlots.has(edge.id) || (parallelIds.has(edge.id) && !targetSlots.has(edge.id))

  function routeLink({ edge, from, to }: Ends & { to: Box }): Route | Blocked {
    const parallel = parallelIds.has(edge.id)
    const rail = slots.has(edge.id) ? railOf(from, to, railRows.get(from.y)!, slots.get(edge.id)) : null
    if (rail && !overflows(edge)) {
      const segments = pathPoints(rail.path)
      const route = acceptAtPorts({
        kind: 'rail', path: rail.path, segments,
        anchor: { x: rail.x, y: rail.y }, track: slots.get(edge.id)!,
      }, from, { ...segments[0]!, side: 'bottom' }, to, { ...last(segments)!, side: rail.onLeft ? 'left' : 'right' }, parallel)
      if (route) return route
    }

    if (!overflows(edge) && Math.min(from.y + from.h, to.y + to.h) - Math.max(from.y, to.y) >= SAME_ROW_MIN_OVERLAP) {
      const others = Array.from(obstacles.atX(Math.min(from.x, to.x), Math.max(from.x + from.w, to.x + to.w)))
        .filter(({ end }) => end).map(({ box }) => rowBoxes.get(box.id)!)
      const same = resolveSameRowRoute(rowBoxes.get(from.id)!, rowBoxes.get(to.id)!, others)
      if (same) {
        const segments = pathPoints(same.path)
        const sourceSide = same.kind !== 'side' ? 'bottom' : from.x < to.x ? 'right' : 'left'
        const targetSide = same.kind !== 'side' ? 'bottom' : from.x < to.x ? 'left' : 'right'
        const route = acceptAtPorts({ kind: 'same-row', path: same.path, segments, anchor: same.labelAnchor ?? halfLength(segments), track: 0 },
          from, { ...segments[0]!, side: sourceSide }, to, { ...last(segments)!, side: targetSide }, parallel)
        if (route) return route
      }
    }

    const up = !rail && to.y + to.h <= from.y
    const source = sourceSlots.get(edge.id)
    const target = targetSlots.get(edge.id) ?? (parallel ? undefined : shiftPort(to, targetPorts.get(edge.id)!, 0))
    const rowA = rowIndex.get(from.y)!
    const rowB = rowIndex.get(to.y)!
    const adjacent = Math.abs(rowA - rowB) === 1 && (bandLabels.length === 0
      || (Math.abs(tier[rowA]! - tier[rowB]!) === 1
        && tier[rowA - 1] !== tier[rowA] && tier[rowA + 1] !== tier[rowA]
        && tier[rowB - 1] !== tier[rowB] && tier[rowB + 1] !== tier[rowB]))
    if (adjacent && source && target && shiftPort(from, sourcePorts.get(edge.id)!, 0)) {
      const route = acceptAtPorts(bezier(source, target), from, source, to, target, parallel)
      if (route) return route
    }
    return detour({ edge, from, to }, up)
  }

  const result = new Map<string, Route | Blocked>()
  // Route the assigned ports before overflow can use an alternate face, then spill in View order.
  const routingOrder = [...ends.filter(({ edge }) => !overflows(edge)),
    ...ends.filter(({ edge }) => overflows(edge)).sort((a, b) => viewOrder(a.edge, b.edge))]
  for (const item of routingOrder) {
    if (item.edge.sizes || item.edge.role === 'size') continue
    result.set(item.edge.id, item.from && item.to ? routeLink({ ...item, from: item.from, to: item.to }) : blocked('no-route'))
  }
  for (const { edge, from } of routingOrder) {
    if (!edge.sizes && edge.role !== 'size') continue
    const matches = edge.sizes ? effects.get(pairKey(edge.sizes.from, edge.sizes.to)) ?? [] : []
    const effect = matches.length === 1 ? result.get(matches[0]!.id) : undefined
    const route = matches.length === 0 ? blocked('missing') : matches.length > 1 ? blocked('ambiguous')
      : effect?.kind === 'blocked' || !effect ? blocked('effect-blocked')
      : from ? detour({ edge, from }, false, effect.anchor)
      : blocked('no-route')
    result.set(edge.id, route)
  }
  return new Map(ends.map(({ edge }) => [edge.id, result.get(edge.id)!]))
}
