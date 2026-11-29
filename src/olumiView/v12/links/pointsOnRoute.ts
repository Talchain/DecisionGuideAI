import type { Point, Route } from './router'

export function pointsAlong(points: readonly [Point, ...Point[]]): (fraction: number) => Point {
  let length = 0
  const segments = points.slice(1).flatMap((end, i) => {
    const start = points[i]!
    const span = Math.hypot(end.x - start.x, end.y - start.y)
    if (span === 0) return []
    length += span
    return [{ start, end, span, distance: length }]
  })
  return (fraction) => {
    const at = Math.max(0, Math.min(1, fraction)) * length
    const segment = segments.find(({ distance }) => distance >= at)
    if (!segment) return points[0]
    const { start, end, span, distance } = segment
    const t = 1 - (distance - at) / span
    return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
  }
}

export function pointsOnRoute(route: Route): (fraction: number) => Point {
  const [start, ...rest] = route.segments
  return pointsAlong([start ?? route.anchor, ...rest])
}
