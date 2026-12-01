import { placeHost } from './placeHost'
import { placeNear, type Rect } from './placeNear'

export const TIP_GAP = 8

type FloatAnchor = { element: HTMLElement | null; rect: Rect } | { element: HTMLElement }
type FloatVars = { x: string; y: string; height?: string }

export function placeFloat(el: HTMLElement, anchor: FloatAnchor, vars: FloatVars, exclude: 'anchor-container' | 'self') {
  if (vars.height !== undefined) el.style.removeProperty(vars.height)
  const anchorRect = 'rect' in anchor ? anchor.rect : anchor.element.getBoundingClientRect()
  const ownRect = exclude === 'self' ? el.getBoundingClientRect() : null
  const open = placeHost.openBoxes().filter((box) => ownRect === null
    ? !(box.left <= anchorRect.left && box.right >= anchorRect.right &&
        box.top <= anchorRect.top && box.bottom >= anchorRect.bottom)
    : !(box.left === ownRect.left && box.right === ownRect.right &&
        box.top === ownRect.top && box.bottom === ownRect.bottom))
  const { left, top, maxHeight } = placeNear(anchorRect, ownRect ?? el.getBoundingClientRect(), {
    region: placeHost.regionFor(anchor.element),
    open,
    cards: placeHost.cards(anchor.element),
    gap: TIP_GAP,
    limit: TIP_GAP,
  })
  el.style.setProperty(vars.x, `${left}px`)
  el.style.setProperty(vars.y, `${top}px`)
  if (vars.height !== undefined && maxHeight !== null) el.style.setProperty(vars.height, `${maxHeight}px`)
}
