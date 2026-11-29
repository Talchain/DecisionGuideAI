/** The small SVG pieces of a V12 link: the end of a line (arrowhead or filled dot), Olumi's mark on a line, the not-settled badge and a size wire's label. */
import { OlumiAiIcon } from '../../../components/results/analysisNew/OlumiAiIcon'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { linkWordsAt } from '../../../canvas/edges/linkWordsPlace'
import type { Point, Box } from './router'
import { type LineEnd } from './styles'

/** The marker for a line's end, or null for none. Referenced as `url(#id)`. Its fill is the link's tone (`--link-tone`, set by the `<g>`'s tone class), never a colour written here. */
export function EndMarker({ id, end }: { id: string; end: LineEnd }): JSX.Element | null {
  if (end === 'none') return null
  return end === 'arrow'
    ? <marker id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" className="ok-link-end" /></marker>
    : <marker id={id} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.5" className="ok-link-end" /></marker>
}

/** Olumi's mark (the board's circle, square and triangle) on the line of a link Olumi proposed: its author, in place of a dash. */
export function OlumiLineMark({ i, x, y, name }: { i: number; x: number; y: number; name?: string }): JSX.Element {
  return (
    <g data-view-link-olumi-mark={`links.${i}`} transform={`translate(${x - 6},${y - 6})`} role="img" aria-label={name ?? "Olumi's estimate"}>
      <rect x="-1" y="-1" width="14" height="14" rx="3" fill="var(--bg-canvas)" />
      <OlumiAiIcon size={12} strokeWidth={2.4} aria-label="Olumi's estimate" />
    </g>
  )
}

/** A size wire's word, set on the wire. */
export function SizeLabel({ i, x, y, text, route }: {
  i: number; x: number; y: number; text: string
  route?: { path: string; sample: (fraction: number) => Point; obstacles: readonly Box[]; near: boolean }
}): JSX.Element {
  const ref = useRef<SVGTextElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const { path, sample, obstacles, near } = route ?? {}
  useLayoutEffect(() => {
    if (!sample || typeof ref.current?.getBBox !== 'function') return
    const { width, height } = ref.current.getBBox()
    if (width > 0 && height > 0) setSize({ w: width + 4, h: height + 4 })
  }, [sample, text])
  const placed = useMemo(() => sample && obstacles && path && size
    ? linkWordsAt(path, obstacles, size, { x, y }, sample) : null, [sample, obstacles, path, size, x, y])
  const hidden = sample !== undefined && (placed === null || (placed.far === true && !near))
  return <>
    {!hidden && placed?.leaderTo ? <path d={`M ${placed.x},${placed.y} L ${placed.leaderTo.x},${placed.leaderTo.y}`} className="ok-link-leader" /> : null}
    <text ref={ref} data-view-link-size-label={`links.${i}`} x={placed?.x ?? x} y={sample ? placed?.y ?? y : y - 4}
      dominantBaseline={sample ? 'central' : undefined} textAnchor="middle" fontSize="12" fontWeight="400"
      className={hidden ? 'ok-link-size-label ok-link-hidden' : 'ok-link-size-label'}>{text}</text>
  </>
}
