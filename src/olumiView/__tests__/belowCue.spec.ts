/**
 * DL-538 item (1): the goal is reachable without hunting at 1128. Bound to the boxes the served build drew (fixtures/live-v4-face-boxes.json,
 * the full face at 2000 placed in the 1128 pane, see cameraFaces.spec): the cue counts a card cut at its foot, and one press brings the
 * board's foot (its last row: the measure and the goal) wholly into the free canvas when the rest is under one screen.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cardsBelowOf, FREE_TOP, panUpOf, pressUpOf } from '../BelowCue'
import { FOOT_GUTTER } from '../footClear'

const F = JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures/live-v4-face-boxes.json'), 'utf8'))
const boxes = (F.w2000.full.nodes as { y: number; h: number }[]).map((b) => ({ y: b.y, h: b.h }))
const H = 707, ZOOM = 0.917, top = Math.min(...boxes.map((b) => b.y)), TY = FREE_TOP - top * ZOOM
const foot = Math.max(...boxes.map((b) => b.y + b.h))

describe('the "more cards below" cue (DL-538)', () => {
  it('B1 a card cut at the window foot counts as below', () => {
    const cut = { y: (H - 40 - TY) / ZOOM, h: 100 }
    expect(cardsBelowOf([cut], TY, ZOOM, H)).toBe(1)
    expect(cardsBelowOf([{ y: top, h: 10 }], TY, ZOOM, H), 'CONTRAST: a card wholly in view').toBe(0)
  })

  it('B1b counts a card bottom only when it is more than half a pixel past the window foot', () => {
    const at = (offset: number) => [{ y: (H + offset - TY) / ZOOM - 100, h: 100 }]
    expect([-1, 0, 0.4, 1].map((offset) => cardsBelowOf(at(offset), TY, ZOOM, H))).toEqual([0, 0, 0, 1])
  })

  it('B2 one press brings the board\'s foot (its last row: the measure and the goal) wholly into view, however far below it is', () => {
    expect(cardsBelowOf(boxes, TY, ZOOM, H), 'precondition: the served board overflows at 1128').toBeGreaterThan(0)
    const after = TY - panUpOf(boxes, TY, ZOOM, H)
    expect(cardsBelowOf(boxes, after, ZOOM, H)).toBe(0)
    expect(foot * ZOOM + after).toBeCloseTo(H - FOOT_GUTTER)
    expect(panUpOf(boxes, after, ZOOM, H), 'nothing more to bring up once the foot is in view').toBe(0)
    // a board twice as tall: still one press
    const tall = [...boxes, { y: foot + 900, h: 200 }]
    expect(cardsBelowOf(tall, TY - pressUpOf(tall, TY, ZOOM, H), ZOOM, H)).toBe(0)
  })
})

describe('the "more cards to the right" cue (DL 1128 fault 4)', () => {
  // The served 1128 approved board (g18): five options at 140px from x 70 at zoom 0.917, the free canvas ending at x 811 (the dock).
  const row = [0, 1, 2, 3, 4].map((i) => ({ x: i * 164, w: 140 })), TX = 70, Z = 0.917, RIGHT = 811
  it('R1 a card cut by the panel edge counts; one press brings the board\'s right edge into view; CONTRAST: a row that fits counts none', async () => {
    const { cardsRightOf, panLeftOf } = await import('../BelowCue')
    const cut = [...row.slice(0, 4), { x: 740, w: 140 }] // the fifth card cut by the edge: its left inside, its right outside
    expect(cardsRightOf(cut, TX, Z, RIGHT)).toBe(1)
    const after = TX - panLeftOf(cut, TX, Z, RIGHT)
    expect(cardsRightOf(cut, after, Z, RIGHT)).toBe(0)
    expect(cardsRightOf(row, TX, Z, RIGHT), 'CONTRAST').toBe(0)
  })
})
