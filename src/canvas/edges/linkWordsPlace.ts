/**
 * WHERE A LINK'S WORDS SIT (R5, the design lead's R3 look check item 3; github-3c approved the fix, 5 Nov). The words ("!", "◇", a sign, a
 * strength) are in React Flow's label layer, above resting cards (R3: "a card never cuts them"), so at the path's midpoint they were drawn
 * over any card lying there. They sit at the nearest point along the link's own path (its cubic Bézier, as React Flow drew it) whose box
 * touches no card (nor, as its caller gives them, a chip on a card's rail: TM-04 gate, 8 Nov). Where no point of the path is clear, they sit at the clear point nearest the LINK (never at the midpoint over a card:
 * DL 7 Nov, Paul's "ent!prise"); farther than NEAR from it, a short leader joins them to the link so they never lose it (PL 7 Nov).
 * Pure geometry in flow units; nothing about the words changes.
 */
import { pointsAlong } from '../../olumiView/v12/links/pointsOnRoute'

type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
type Point = { x: number; y: number }

/** The points of React Flow's Bézier path `M sx,sy C c1x,c1y c2x,c2y tx,ty`; null for any other shape. */
function cubicOf(path: string): [Point, Point, Point, Point] | null {
  const n = '(-?[\\d.]+(?:e-?\\d+)?)'
  const m = new RegExp(`^M\\s*${n}[ ,]${n}\\s*C\\s*${n}[ ,]${n}\\s+${n}[ ,]${n}\\s+${n}[ ,]${n}\\s*$`).exec(path.trim())
  if (m === null) return null
  const v = m.slice(1).map(Number)
  return [{ x: v[0]!, y: v[1]! }, { x: v[2]!, y: v[3]! }, { x: v[4]!, y: v[5]! }, { x: v[6]!, y: v[7]! }]
}

const at = ([a, b, c, d]: [Point, Point, Point, Point], t: number): Point => {
  const u = 1 - t
  return { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y }
}

function polylineOf(path: string): ((fraction: number) => Point) | null {
  const number = '[-+]?(?:\\d*\\.\\d+|\\d+\\.?\\d*)(?:[eE][-+]?\\d+)?'
  const pair = `(${number})[ ,]+(${number})`
  const input = path.trim()
  if (!new RegExp(`^M\\s*${pair}(?:\\s*L\\s*${pair})+$`).test(input)) return null
  const [first, ...rest] = Array.from(input.matchAll(new RegExp(`[ML]\\s*${pair}`, 'g')),
    ([, x, y]) => ({ x: Number(x), y: Number(y) }))
  return first ? pointsAlong([first, ...rest]) : null
}

/** The steps tried, nearest the middle first: 0.5, then 0.45 and 0.55, … out to 0.05 and 0.95. */
const STEPS = [0.5, ...Array.from({ length: 9 }, (_, k) => [0.5 - 0.05 * (k + 1), 0.5 + 0.05 * (k + 1)]).flat()]

/** Then finer steps, for a gap between two rows narrower than a 0.05 step (Paul's board: 32 units between the rows). */
const FINE = Array.from({ length: 49 }, (_, k) => [0.5 - 0.01 * (k + 1), 0.5 + 0.01 * (k + 1)]).flat()
/** Off the path: rings round points along it (nearest the middle first), 16 points a ring, rings RING_STEP apart, out to REACH. */
const RING_STEP = 8, RING_POINTS = 16, ROOM = 4
/** Words within NEAR of their link read as its words; from NEAR out to REACH a leader joins them to it. Past REACH (out to FAR_OUT, in
    coarser rings) they are far: still at the clear point nearest their own link, with a leader, shown only while the link is near. */
export const NEAR = 24, REACH = 96, FAR_OUT = 480
const FAR_STEP = 16
/** The path's points the off-path search rings round, nearest the middle first. */
const ALONG = Array.from({ length: 51 }, (_, k) => (k + 1) / 52).sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5))

/** Where the words sit, and (when they sit off their link, farther than NEAR) the point of the link a leader joins them to. */
export type Placed = Point & { readonly leaderTo?: Point; readonly far?: true }

export function linkWordsAt(path: string, cards: readonly Box[], size: { readonly w: number; readonly h: number }, mid: Readonly<Point>, sample?: ((fraction: number) => Point) | null): Placed {
  const clear = (p: Point) => cards.every((c) => !(p.x - size.w / 2 < c.x + c.w && p.x + size.w / 2 > c.x && p.y - size.h / 2 < c.y + c.h && p.y + size.h / 2 > c.y))
  const curve = cubicOf(path)
  const pointAt = curve !== null ? (fraction: number) => at(curve, fraction)
    : sample === null ? null : sample ?? polylineOf(path)
  const middle = curve !== null && !sample ? mid : pointAt?.(0.5) ?? mid
  if (pointAt !== null) {
    for (const t of STEPS) { const p = pointAt(t); if (clear(p)) return t === 0.5 ? { x: middle.x, y: middle.y } : p }
    for (const t of FINE) { const p = pointAt(t); if (clear(p)) return p }
  } else if (clear(mid)) return { x: mid.x, y: mid.y }
  const along = pointAt === null ? [{ x: mid.x, y: mid.y }] : ALONG.map(pointAt)
  for (let r = RING_STEP; r <= REACH; r += RING_STEP) {
    for (const q of along) for (let k = 0; k < RING_POINTS; k++) {
      const a = (2 * Math.PI * k) / RING_POINTS, p = { x: q.x + r * Math.cos(a), y: q.y + r * Math.sin(a) }
      if (clear(p)) return r > NEAR ? { ...p, leaderTo: q } : p
    }
  }
  // None within reach: far. Still the clear point nearest this link (so two far links' words sit by their own links, not in one pile),
  // in coarser rings; the edge shows them only while the link is near (focused, selected or an end card active), never detached at rest.
  const coarse = along.filter((_, k) => k % 2 === 0)
  for (let r = REACH + FAR_STEP; r <= FAR_OUT; r += FAR_STEP) {
    for (const q of coarse) for (let k = 0; k < RING_POINTS; k++) {
      const a = (2 * Math.PI * k) / RING_POINTS, p = { x: q.x + r * Math.cos(a), y: q.y + r * Math.sin(a) }
      if (clear(p)) return { ...p, leaderTo: q, far: true }
    }
  }
  // Nothing clear even there: past the right edge of every card, which touches none of them, with a leader to the link's middle.
  return { x: Math.max(middle.x, ...cards.map((c) => c.x + c.w)) + ROOM + size.w / 2, y: middle.y, leaderTo: { x: middle.x, y: middle.y }, far: true }
}
