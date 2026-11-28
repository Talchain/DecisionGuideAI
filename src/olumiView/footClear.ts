/**
 * DL 07:48Z (3), by layout, not masking: the board at rest never puts a card's label or figure under the foot controls (the zoom column and
 * its "N more cards below" chip). A card near the foot is either read whole down to its figure line above its foot line, or wholly below the
 * fold (the chip counts it). The resting camera moves the least it must to make that so, never past its anchor: the board's top under the head
 * band at rest, or (after the first approval, DL / PL-1040) the primary aim wholly in view, with no card left half under the top chrome.
 * P4 (Paul, 28 Nov): the cue lives in the zoom column, so the foot gutter applies only to cards under that column; every other card's foot
 * line is the pane's foot (fit-sweep 28 Nov: 17/20 → 20/20 read whole at 2000, no loss at 1232).
 */
import type { Node, Viewport } from '@xyflow/react'
import { REGION_GAP, type Rect } from './regions'

/** Foot clearance in pane pixels under the viewport controls. */
export const FOOT_GUTTER = 96
/** The label and figure line, in flow pixels. */
export const LABEL_FIGURE_H = 96

type Column = Pick<Rect, 'left' | 'right'>

function footLine(node: Node, v: Viewport, paneH: number, column?: Column): number {
  const left = node.position.x * v.zoom + v.x
  const width = node.measured?.width ?? node.width ?? 0
  const right = left + width * v.zoom
  return column && left < column.right + REGION_GAP && right > column.left - REGION_GAP
    ? paneH - FOOT_GUTTER
    : paneH
}

type Card = { id: string; top: number; lf: number; h: number; foot: number }

/**
 * `v` moved down or up by the least amount for which every card is either wholly below the fold or has its label and figure line above
 * its foot line, while the anchor holds: with no `anchor`, the board's top stays at or below `freeTop`; with one, that card is wholly between
 * `freeTop` and its foot line. Where no such move exists, `v` is returned (or, with an anchor, the least move that shows the anchor).
 */
export function restClearOfFoot(v: Viewport, nodes: readonly Node[], paneH: number, freeTop: number, column?: Column, anchor?: string | null): Viewport {
  if (nodes.length === 0 || paneH <= 0) return v
  const z = v.zoom
  const cards: Card[] = nodes.map((n) => {
    const h = n.measured?.height ?? n.height ?? 0
    return { id: n.id, top: n.position.y * z + v.y, lf: Math.min(h, LABEL_FIGURE_H) * z, h: h * z, foot: footLine(n, v, paneH, column) }
  })
  const a = anchor == null ? null : cards.find((c) => c.id === anchor) ?? null
  const topmost = Math.min(...cards.map((c) => c.top))
  const clear = (dy: number) => cards.every((c) => c.top + dy >= paneH - 0.5 || c.top + dy + c.lf <= c.foot + 0.5)
  // At rest never a big move: at most the gutter and one card's label and figure, and the board's top card stays read (label above the
  // gutter). The first-approval anchor may move further: bringing the aim into view is the point.
  const most = FOOT_GUTTER + LABEL_FIGURE_H * z
  let top = cards[0]!
  for (const c of cards) if (c.top < top.top) top = c
  const held = (dy: number) => (a === null
    ? Math.abs(dy) <= most && topmost + dy >= freeTop - 0.5 && top.top + dy + top.lf <= top.foot + 0.5
    : a.top + dy >= freeTop - 0.5 && a.top + dy + a.h <= a.foot + 0.5)
  // THE FREE REGION'S TOP (Codex 019a, funding at 1232, 19 Nov: bringing the aim into view lifted the top row's options partly behind the workspace
  // toolbar): every card is wholly in the free region or wholly above its top, never half under the top chrome. (With no anchor the board's top
  // never leaves the free region, so this holds already.)
  const whole = (dy: number) => cards.every((c) => c.top + dy >= freeTop - 0.5 || c.top + dy + c.h <= freeTop + 0.5)
  const moves = [0, ...cards.flatMap((c) => [paneH - c.top, c.foot - (c.top + c.lf), ...(a === null ? [] : [freeTop - (c.top + c.h)])]), ...(a === null ? [] : [a.foot - (a.top + a.h), freeTop - a.top])]
  // The smallest move that qualifies (the first listed where two are as small), by size and unrounded: a fractional card top must not leave
  // a pushed row half a pixel above the fold.
  const nearest = (ok: (d: number) => boolean): number | undefined => {
    let b: number | undefined
    for (const d of moves) if (ok(d) && (b === undefined || Math.abs(d) < Math.abs(b))) b = d
    return b
  }
  // The aim in view comes first after the first approval (PL-1040); where it and a whole top row cannot both hold, the aim wins.
  const best = nearest((d) => held(d) && whole(d) && clear(d)) ?? nearest((d) => held(d) && clear(d)) ?? (a === null ? 0 : nearest((d) => held(d) && whole(d)) ?? nearest(held) ?? 0)
  // (where no bounded move clears the foot, the frame is left as the fit made it: nothing is ever pushed out of view to pass the rule)
  return best === 0 ? v : { ...v, y: v.y + Math.ceil(best) }
}

/**
 * V12 Simple, the foot is never a card's cover: search DOWNWARD from `zoom` to `minZoom` for the largest zoom at which no card is cut by its
 * foot line (the column gutter under the zoom column, the pane's foot elsewhere). It never zooms in: a larger zoom made a board that fitted
 * across wider than the canvas, with cards under the panel (first drafts at 1232 x 704 and 1128 x 680, 17 Nov). Fitting whole, every card
 * ends before its foot line; an overflowing Simple board may also leave cards wholly below the fold (the chip counts them).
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
