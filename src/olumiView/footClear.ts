/**
 * By layout, not masking: the board at rest never puts a card's label or figure under the foot controls (the zoom column and its
 * "N more cards below" chip). A card near the foot is either read whole down to its figure line above its foot line, or wholly below the
 * fold (the chip counts it). The resting camera moves the least it must to make that so, never past its anchor: the board's top under the head
 * band at rest, the primary aim wholly in view after the first approval, or the action's target and rail in the free canvas on the first frame,
 * with no card left half under the top chrome. The foot gutter applies only to cards under the zoom column; every other card's foot line is the pane's foot.
 */
import type { Node, Viewport } from '@xyflow/react'
import { REGION_GAP, type Rect } from './regions'

/** Foot clearance in pane pixels under the viewport controls. */
export const FOOT_GUTTER = 96
/** The label and figure line, in flow pixels. */
export const LABEL_FIGURE_H = 96

type Column = Pick<Rect, 'left' | 'right'>
export type RailRect = Rect & { readonly card: string }

export function footLine(box: Node | Rect, v: Viewport, paneH: number, column?: Column): number {
  const left = ('position' in box ? box.position.x : box.left) * v.zoom + v.x
  const right = 'position' in box ? left + (box.measured?.width ?? box.width ?? 0) * v.zoom : box.right * v.zoom + v.x
  return column && left < column.right + REGION_GAP && right > column.left - REGION_GAP
    ? paneH - FOOT_GUTTER
    : paneH
}

type Card = { id: string; top: number; lf: number; h: number; foot: number }

function clearRailAcross(v: Viewport, rail: RailRect, cardLeft: number, free: Column): Viewport {
  const left = (free.left - v.x) / v.zoom, right = (free.right - v.x) / v.zoom
  const dx = rail.right > right ? right - rail.right : Math.max(0, left - rail.left)
  const move = Math.max(dx, left - cardLeft)
  return move === 0 ? v : { ...v, x: v.x + move * v.zoom }
}

/**
 * `v` moved down or up by the least amount for which every card is either wholly below the fold or has its label and figure line above
 * its foot line, while the anchor holds: with no `anchor`, the board's top stays at or below `freeTop`; with a card id, that card is wholly between
 * `freeTop` and its foot line; with a rail box (the action's target and rail, flow units), x is settled FIRST (clear of the dock, the target's left
 * kept inside the free left) because moving across changes which foot line applies, then the box is held wholly between `freeTop` and its foot line.
 * A box taller than that room returns `v` unchanged on both axes: a move that cannot make the action reachable is never made.
 * Where no such move exists, `v` is returned (or, with an anchor, the least move that shows the anchor).
 */
export function restClearOfFoot(v: Viewport, nodes: readonly Node[], paneH: number, freeTop: number, column?: Column, anchor?: string | RailRect | null, free?: Pick<Rect, 'left' | 'right' | 'bottom'>): Viewport {
  if (nodes.length === 0 || paneH <= 0) return v
  const unanchored = v
  const rail = typeof anchor === 'object' ? anchor : null
  if (rail !== null && free !== undefined && (rail.right - rail.left) * v.zoom > free.right - free.left) return v
  const railCardIndex = rail === null ? -1 : nodes.findIndex((n) => n.id === rail.card)
  if (rail !== null && free !== undefined) {
    const railCard = nodes[railCardIndex]
    if (railCard === undefined) return v
    v = clearRailAcross(v, rail, railCard.position.x, free)
  }
  const z = v.zoom
  const cards: Card[] = nodes.map((n) => {
    const h = n.measured?.height ?? n.height ?? 0
    return { id: n.id, top: n.position.y * z + v.y, lf: Math.min(h, LABEL_FIGURE_H) * z, h: h * z, foot: footLine(n, v, paneH, column) }
  })
  const a = rail === null ? (anchor == null ? null : cards.find((c) => c.id === anchor) ?? null) : {
    top: rail.top * z + v.y, h: (rail.bottom - rail.top) * z,
    foot: Math.min(footLine(rail, v, paneH, column), cards[railCardIndex]?.foot ?? paneH, free?.bottom ?? paneH),
  }
  const railRange = rail === null || a === null ? null : { min: freeTop - a.top, max: a.foot - (a.top + a.h) }
  if (railRange !== null && railRange.min > railRange.max) return unanchored
  const topmost = Math.min(...cards.map((c) => c.top))
  const clear = (dy: number) => cards.every((c) => c.top + dy >= paneH - 0.5 || c.top + dy + c.lf <= c.foot + 0.5)
  // At rest never a big move: at most the gutter and one card's label and figure, and the board's top card stays read (label above the
  // gutter). The first-approval anchor may move further: bringing the aim into view is the point.
  const most = FOOT_GUTTER + LABEL_FIGURE_H * z
  let top = cards[0]!
  for (const c of cards) if (c.top < top.top) top = c
  const held = (dy: number) => {
    if (a === null) return Math.abs(dy) <= most && topmost + dy >= freeTop - 0.5 && top.top + dy + top.lf <= top.foot + 0.5
    if (railRange !== null) return dy >= railRange.min && dy <= railRange.max
    return a.top + dy >= freeTop - 0.5 && a.top + dy + a.h <= a.foot + 0.5
  }
  // The free region's top: every card is wholly in the free region or wholly above its top, never half under the top chrome. (With no anchor
  // the board's top never leaves the free region, so this holds already.)
  const whole = (dy: number) => cards.every((c) => c.top + dy >= freeTop - 0.5 || c.top + dy + c.h <= freeTop + 0.5)
  const moves = [0, ...cards.flatMap((c) => [paneH - c.top, c.foot - (c.top + c.lf), ...(a === null ? [] : [freeTop - (c.top + c.h)])]), ...(a === null ? [] : [a.foot - (a.top + a.h), freeTop - a.top])]
  // The smallest move that qualifies (the first listed where two are as small), by size and unrounded: a fractional card top must not leave
  // a pushed row half a pixel above the fold.
  const nearest = (ok: (d: number) => boolean): number | undefined => {
    let b: number | undefined
    for (const d of moves) if (ok(d) && (b === undefined || Math.abs(d) < Math.abs(b))) b = d
    return b
  }
  // The anchor comes first; where it and a whole top row cannot both hold, the anchor wins.
  const best = nearest((d) => held(d) && whole(d) && clear(d)) ?? nearest((d) => held(d) && clear(d)) ?? (a === null ? 0 : nearest((d) => held(d) && whole(d)) ?? nearest(held) ?? 0)
  // (where no bounded move clears the foot, the frame is left as the fit made it: nothing is ever pushed out of view to pass the rule)
  return best === 0 ? v : { ...v, y: v.y + (rail === null ? Math.ceil(best) : best) }
}

/**
 * V12 Simple, the foot is never a card's cover: search DOWNWARD from `zoom` to `minZoom` for the largest zoom at which no card is cut by its
 * foot line (the column gutter under the zoom column, the pane's foot elsewhere). It never zooms in: a larger zoom made a board that fitted
 * across wider than the canvas, with cards under the panel. Fitting whole, every card ends before its foot line; an overflowing Simple board
 * may also leave cards wholly below the fold (the chip counts them).
 */
export function zoomClearOfFoot(
  nodes: readonly Node[], frameAt: (zoom: number) => Viewport, paneH: number,
  zoom: number, minZoom: number, column?: Column, whole = false,
): number | null {
  const clear = (z: number): boolean => {
    const v = frameAt(z)
    return nodes.every((n) => {
      const top = n.position.y * z + v.y
      const bottom = top + (n.measured?.height ?? n.height ?? 0) * z
      return (!whole && top >= paneH - 0.5) || bottom <= footLine(n, v, paneH, column) + 0.5
    })
  }
  if (zoom < minZoom) return null
  for (let z = zoom; z > minZoom; z -= 0.005) if (clear(z)) return z
  return clear(minZoom) ? minZoom : null
}
