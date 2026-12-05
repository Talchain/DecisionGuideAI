/**
 * DL 07:48Z (3), by layout: at rest no card's label or figure line is under the foot controls; (camera) after the first approval the
 * primary aim is in view. Boxes are the served twin's (engine 4352bfa3, cut13, approved) as drawn at 1232x704 (14 Nov): cards 248 x 180 in
 * rows 285 px apart. The zoom column keeps a gutter within its horizontal span.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Node } from '@xyflow/react'
import { FOOT_GUTTER, LABEL_FIGURE_H, restClearOfFoot, zoomClearOfFoot } from '../footClear'
import { aimAfterFirstApproval, boardSeenOf, frameFor, primaryAimOf } from '../ViewCanvas'
import type { View } from '../client'

const box = (id: string, x: number, y: number, h = 180): Node => ({ id, position: { x, y }, data: {}, measured: { width: 248, height: h } })
const H = 704, TOP = 104, G = H - FOOT_GUTTER
const column = { left: 13, right: 53 }
const board = [box('page:question', 0, 0, 90), ...[0, 1, 2, 3].map((i) => box(`opt${i}`, i * 300, 150)), ...[0, 1, 2, 3].map((i) => box(`fig${i}`, i * 300, 435)), ...[0, 1, 2, 3].map((i) => box(`low${i}`, i * 300, 720)), box('aim', 300, 1005)]
const drawn = (v: { y: number; zoom: number }) => board.map((n) => ({ id: n.id, top: n.position.y * v.zoom + v.y, lf: Math.min(n.measured!.height!, LABEL_FIGURE_H) * v.zoom, h: n.measured!.height! * v.zoom, foot: n.position.x === 0 ? G : H }))
const clearOfGutter = (v: { y: number; zoom: number }) => drawn(v).every((c) => c.top >= H || c.top + c.lf <= c.foot)

describe('at rest the board keeps every card\'s label and figure clear of the foot controls', () => {
  it('FC1 a row whose label and figure would fall in the gutter moves the least it must (here: wholly below the fold), the board\'s top kept', () => {
    const v0 = { x: 0, y: TOP, zoom: 1 }
    expect(clearOfGutter(v0), 'precondition: the "fig" row\'s labels sit in the gutter at rest').toBe(false)
    const v = restClearOfFoot(v0, board, H, TOP, column)
    expect([clearOfGutter(v), v.y >= TOP]).toEqual([true, true])
    expect(v.y - TOP).toBe(H - (435 + TOP)) // the fig row pushed just below the fold: 165 px
  })
  it('FC1 CONTRAST: a board with nothing near the foot (the question and the options) does not move', () => {
    const top = board.slice(0, 5)
    expect(restClearOfFoot({ x: 0, y: TOP, zoom: 1 }, top, H, TOP, column)).toEqual({ x: 0, y: TOP, zoom: 1 })
  })
  it('FC2 after the first approval the anchor (the primary aim) is wholly in view, and the rest still clear', () => {
    const v = restClearOfFoot({ x: 0, y: TOP, zoom: 1 }, board, H, TOP, column, 'aim')
    const a = drawn(v).find((c) => c.id === 'aim')!
    expect([a.top >= TOP, a.top + a.h <= H, clearOfGutter(v)]).toEqual([true, true, true])
  })
})

describe('the free region\'s top: no card is left half under the top chrome (Codex 019a, funding at 1232: top-row options partly behind the workspace toolbar)', () => {
  // The board taller than FC2's: the aim at 900, so bringing it wholly into view lifts the "fig" row up to the free region's top.
  const tall = [...board.filter((n) => n.id !== 'aim'), box('aim', 300, 900)]
  const at = (v: { y: number; zoom: number }) => tall.map((n) => ({ id: n.id, foot: n.position.x === 0 ? G : H, top: n.position.y * v.zoom + v.y, bottom: (n.position.y + n.measured!.height!) * v.zoom + v.y }))
  const half = (v: { y: number; zoom: number }) => at(v).filter((c) => c.top < TOP - 0.5 && c.bottom > TOP + 0.5).map((c) => c.id)
  it('FC8 after the first approval the aim is brought into view and every card is wholly in the free region or wholly above its top, never half under the toolbar', () => {
    const v = restClearOfFoot({ x: 0, y: TOP, zoom: 1 }, tall, H, TOP, column, 'aim')
    const a = at(v).find((c) => c.id === 'aim')!
    expect(half(v), `cards half under the top chrome at y ${v.y}`).toEqual([])
    expect([a.top >= TOP, a.bottom <= H], 'the aim wholly in view').toEqual([true, true])
    expect(at(v).every((c) => c.top >= H || c.top + Math.min(c.bottom - c.top, LABEL_FIGURE_H) <= c.foot), 'and nothing\'s label in the foot gutter').toBe(true)
  })
  it('FC8 CONTRAST: with no anchor the board\'s top stays at the free region\'s top, so nothing is above it at all', () => {
    const v = restClearOfFoot({ x: 0, y: TOP, zoom: 1 }, tall, H, TOP, column)
    expect([half(v), Math.min(...at(v).map((c) => c.top)) >= TOP - 0.5]).toEqual([[], true])
  })
})

describe('V12 Simple: no card is cut by the foot gutter (R1 priority 1, 16 Nov: controls never cover card text)', () => {
  const cards = [box('top', 0, 0, 100), box('mid', 0, 150, 300), box('cut', 0, 560, 100), box('low', 0, 800, 200)]
  const atZoom = (zoom: number) => ({ x: 0, y: TOP, zoom })
  const search = (nodes: Node[], zoom: number, floor: number) => zoomClearOfFoot(nodes, atZoom, H, zoom, floor, column)
  const cutBy = (z: number) => cards.filter((c) => {
    const top = TOP + c.position.y * z
    return top < H - 0.5 && top + c.measured!.height! * z > G + 0.5
  })
  it('FC7 searches down to the floor for the nearest zoom that clears every card', () => {
    expect(cutBy(0.8)).toHaveLength(1)
    const z = search(cards, 0.8, 0.6)!
    expect([cutBy(z).length, z < 0.8, z >= 0.6]).toEqual([0, true, true])
    expect(search(cards, z, 0.6)).toBe(z)
    expect(search([box('wall', 0, 0, 10000)], 0.6, 0.5)).toBeNull()
    expect(search([], 0.6, 0.5)).toBe(0.6)
    expect(search(cards, 0.8, 0.8)).toBeNull()
  })

  it('rechecks horizontal overlap at each candidate zoom', () => {
    const card = box('low', 0, 560, 100)
    const frame = (zoom: number) => ({ x: 1000 * (1 - zoom), y: TOP, zoom })
    expect(zoomClearOfFoot([card], frame, H, 0.885, 0.8, { left: 110, right: 150 })).toBeCloseTo(0.835)
  })
})

describe('foot clearance follows the measured column', () => {
  const v = { x: 0, y: TOP, zoom: 1 }
  const low = (x: number) => [box('low', x, H - TOP - 96, 96)]
  const head = box('head', 300, 0, 90)
  it('lets a card outside the column end at the pane foot in both views', () => {
    expect(restClearOfFoot(v, [head, ...low(300)], H, TOP, column)).toBe(v)
    expect(zoomClearOfFoot(low(300), () => v, H, 1, 1, column)).toBe(1)
    expect(frameFor([head, ...low(300)], { width: 1000, height: H },
      { left: 0, top: TOP, bottom: 0, right: 0 })?.zoom).toBe(1)
  })

  it('keeps the gutter where a card overlaps the column or its gap', () => {
    const overlap = low(column.right + 1)
    expect(restClearOfFoot(v, [head, ...overlap], H, TOP, column).y).toBe(TOP + 96)
    expect(zoomClearOfFoot(overlap, () => v, H, 1, 1, column)).toBeNull()
  })

  it('checks the foot line after the move across brings the rail into the zoom column', () => {
    const v = { x: 120, y: TOP, zoom: 0.75 }
    const paneH = 680
    const free = { left: 45, right: 811, bottom: 654 }
    const target = box('target', 160, 580, 90)
    const rail = { card: target.id, left: 0, right: 1008, top: 580, bottom: 720 }
    expect(rail.left * v.zoom + v.x).toBeGreaterThan(column.right)
    expect(rail.bottom * v.zoom + v.y).toBeLessThan(free.bottom)
    const after = restClearOfFoot(v, [box('head', 300, 0, 60), target], paneH, TOP, column, rail, free)
    expect(after.x).toBeCloseTo(55)
    expect(after.zoom).toBe(v.zoom)
    expect(rail.right * after.zoom + after.x).toBeCloseTo(free.right)
    expect(rail.bottom * after.zoom + after.y).toBeCloseTo(paneH - FOOT_GUTTER)
  })

  it('a target-plus-rail box exactly as wide as the free canvas lands on its left edge, the target card inside', () => {
    const v = { x: 80, y: TOP, zoom: 1 }
    const free = { left: 45, right: 811, bottom: 654 }
    const target = box('target', 0, 10)
    const rail = { card: target.id, left: 0, right: free.right - free.left, top: 10, bottom: 300 }
    const after = restClearOfFoot(v, [target], H, TOP, column, rail, free)
    expect(after.x).toBe(free.left)
    expect([rail.left * after.zoom + after.x, rail.right * after.zoom + after.x]).toEqual([free.left, free.right])
    // One pixel wider is impossible to fit: the unanchored frame is kept (cameraFaces' too-wide row holds it through cameraFrame).
    expect(restClearOfFoot(v, [target], H, TOP, column, { ...rail, right: rail.right + 1 }, free)).toEqual(v)
  })
})

describe('the primary aim is the goal the options are read against', () => {
  const V = JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures/live-4352bfa3-twin-cut13-v1.view.json'), 'utf8')) as View
  it('FC3 on the served twin it is the aim the options\' headlines name (core\'s aim_id), a goal card', () => {
    const id = primaryAimOf(V)
    const named = V.model!.cards.filter((c) => c.family === 'option').map((c) => c.headline?.aim_id).filter(Boolean)
    expect([V.model!.cards.find((c) => c.id === id)?.family, named.includes(id!)]).toEqual(['goal', true])
  })
})

describe('a fractional card top (zoom 0.92, as at 1232 after an edit, 14 Nov) still lets the row go wholly below the fold', () => {
  it('FC6 the row at 567.6 px is pushed to the fold, not half a pixel short of it', () => {
    const z = 0.920507, rows = [box('q', 0, 0, 98), ...[0, 1, 2, 3].map((i) => box(`o${i}`, i * 223, 162, 267)), ...[0, 1, 2, 3].map((i) => box(`f${i}}`, i * 223, 493.6, 177))]
    const v = restClearOfFoot({ x: 0, y: 113.2, zoom: z }, rows, H, TOP, column)
    expect(rows.every((n) => n.position.y * z + v.y >= H - 0.5 || n.position.y * z + v.y + Math.min(n.measured!.height!, LABEL_FIGURE_H) * z <= (n.position.x === 0 ? G : H) + 0.5)).toBe(true)
    expect(v.y).toBeGreaterThan(113.2)
  })
})

describe('at rest nothing is pushed out of view to pass the rule', () => {
  it('FC5 where only a big move would clear the foot, the frame is left as the fit made it; the board never empties', () => {
    // A board whose rows are 60 px apart: every move that clears one row puts the next in the gutter, until all are below the fold.
    const dense = Array.from({ length: 12 }, (_, i) => box(`r${i}`, 0, i * 60, 180))
    const v0 = { x: 0, y: TOP, zoom: 1 }
    const v = restClearOfFoot(v0, dense, H, TOP, column)
    expect(Math.abs(v.y - v0.y)).toBeLessThanOrEqual(FOOT_GUTTER + LABEL_FIGURE_H)
    expect(dense.some((n) => n.position.y + v.y < G)).toBe(true)
  })
})

describe('(camera, PL-1040) only the first approval brings the aim into view', () => {
  const V0 = JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures/live-4352bfa3-twin-cut13-v1.view.json'), 'utf8')) as View
  const at = (n: number | null, held: boolean) => ({ ...V0, version: n === null ? null : { ...(V0.version ?? {}), n }, proposal: held ? ({ id: 1 } as never) : null }) as View
  it('FC4 a held first model, then version 1 with nothing held: the primary aim', () => {
    expect(aimAfterFirstApproval(boardSeenOf(at(null, true)), at(1, false))).toBe(primaryAimOf(V0))
  })
  it('FC4 CONTRAST: on version 1 the camera framing again (a badge opened or closed re-keys it) does not bring the aim back', () => {
    expect(aimAfterFirstApproval(boardSeenOf(at(1, false)), at(1, false))).toBeNull()
  })
  it('FC4 CONTRAST: a later approval, a reload (nothing seen before) and a first model still held bring nothing', () => {
    expect([aimAfterFirstApproval(boardSeenOf(at(1, true)), at(2, false)), aimAfterFirstApproval(null, at(1, false)), aimAfterFirstApproval(boardSeenOf(at(null, true)), at(null, true))]).toEqual([null, null, null])
  })
})
