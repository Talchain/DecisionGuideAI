import { lookType } from '../../../styles/typography'
/** The small SVG pieces of a V12 link: the end of a line (arrowhead or filled dot), the not-settled badge and a size wire's label. */
import { type LineEnd } from './styles'

/** The marker for a line's end, or null for none. Referenced as `url(#id)`. Its fill is the link's tone (`--link-tone`, set by the `<g>`'s tone class), never a colour written here. */
export function EndMarker({ id, end }: { id: string; end: LineEnd }): JSX.Element | null {
  if (end === 'none') return null
  return end === 'arrow'
    ? <marker id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" className="ok-link-end" /></marker>
    : <marker id={id} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.5" className="ok-link-end" /></marker>
}

/** A size wire's word, set on the wire. */
export function SizeLabel({ i, x, y, text, newLook = false }: { i: number; x: number; y: number; text: string; newLook?: boolean }): JSX.Element {
  if (!newLook) /* @look-type-older */ return <text data-view-link-size-label={`links.${i}`} x={x} y={y - 4} textAnchor="middle" fontSize="12" fontWeight="400" className="ok-link-size-label">{text}</text>
  return <text data-view-link-size-label={`links.${i}`} x={x} y={y - 4} textAnchor="middle" className={`ok-link-size-label ${lookType.meta}`}>{text}</text>
}
