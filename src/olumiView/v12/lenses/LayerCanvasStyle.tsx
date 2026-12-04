/**
 * V12 LAYERS ON THE CANVAS: renders nothing but a `<style>` that sets back the cards and links a layer is not about, and tags a card with the layer's
 * note on it (an option's name on a sensitive figure; the evidence state on a figure), on a row inside the card. It reaches the nodes and edges by React Flow's own
 * `data-id` (card id; edge id `from->to:kind`, as `canvas.ts` names them), so no canvas file changes and R24's lens bar (`lens.ts`) is untouched.
 * Mount once inside the canvas: `{hasModel ? <LayerCanvasStyle /> : null}`. The words are the View's (option headings) or the three basis names.
 */
import { useMemo } from 'react'
import { linkIdOf } from '../../layout'
import { useViewStore } from '../../store'
import { BASIS_LABEL } from './layers'
import { useLayerMarks } from './store'

const q = (s: string): string => `"${s.replace(/[\\"]/g, '\\$&').replace(/\n/g, ' ')}"`

export function layerCss(
  model: { cards: { id: string }[]; links: { from: string; to: string; kind: string }[] },
  m: { on: ReadonlySet<string>; links: ReadonlySet<number>; tags: ReadonlyMap<string, string>; basis: ReadonlyMap<string, keyof typeof BASIS_LABEL>; dim: boolean },
): string {
  const out: string[] = []
  const node = (id: string) => `.react-flow__node[data-id=${q(id)}]`
  const edge = (i: number) => model.links[i] === undefined ? null : `.react-flow__edge[data-id=${q(linkIdOf(model, i))}]`
  if (m.dim) {
    for (const c of model.cards) if (!m.on.has(c.id)) out.push(`${node(c.id)}{opacity:.55;transition:opacity .2s}`)
    model.links.forEach((_, i) => { const e = edge(i); if (e !== null && !m.links.has(i)) out.push(`${e}{opacity:.4;transition:opacity .2s}`) })
  }
  // The note sits INSIDE the card, on a row of its own at its foot (Codex 006d #1: drawn below the card it ran across the next row, whose
  // owner was then unclear). The row is padding the card measures, so the layout leaves room for it (canvas.ts lays out at drawn heights).
  // The node id makes this reservation more specific than the face defaults in olumiLook.css.
  const card = (id: string) => `.olumi-look ${node(id)} .ok-card-frame`
  const tag = (id: string, text: string, info: boolean) => out.push(
    `${card(id)}{padding-bottom:22px;position:relative}`,
    `${card(id)}::after{content:${q(text)};position:absolute;left:12px;right:12px;bottom:5px;font-size:var(--type-meta-size);line-height:var(--type-meta-line);font-weight:var(--type-meta-weight);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${info ? 'var(--info)' : 'var(--o-body)'};pointer-events:none}`,
  )
  for (const [id, text] of m.tags) tag(id, text, false)
  for (const [id, b] of m.basis) tag(id, BASIS_LABEL[b], b === 'assumed')
  return out.join('\n')
}

export function LayerCanvasStyle(): JSX.Element | null {
  const m = useLayerMarks()
  const model = useViewStore((s) => s.view?.model ?? null)
  const css = useMemo(() => (m === null || model === null ? '' : layerCss(model, m)), [m, model])
  return css === '' ? null : <style data-testid="v12-layers-style">{css}</style>
}
