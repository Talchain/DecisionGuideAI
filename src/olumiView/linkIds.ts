/**
 * A View link's drawing id (`from->to:kind`, `#n` for an exact repeat) and its resolution back to the View index. A LEAF: no app imports, so the
 * inspector store and any other low-level module can resolve a link without importing layout.ts (whose imports reach the panels, which
 * import those stores back: the L49 import cycles).
 */
export type LinkKey = { readonly from: string; readonly to: string; readonly kind: string }
export const sameDirectedLinkKey = (a: LinkKey, b: LinkKey): boolean => a.kind === b.kind && a.from === b.from && a.to === b.to
const linkIdBase = ({ from, to, kind }: LinkKey): string => `${from}->${to}:${kind}`

// P3: View-local IDs keep the original triple and count any earlier exact repeats.
export function linkIdOf(model: { readonly links: readonly LinkKey[] }, i: number): string {
  const link = model.links[i]!
  let repeat = 0
  for (let j = 0; j < i; j++) {
    if (sameDirectedLinkKey(model.links[j]!, link)) repeat++
  }
  return `${linkIdBase(link)}${repeat === 0 ? '' : `#${repeat}`}`
}

// P3 (S4 read): a link's View index by object identity (an equal re-read can hand an edge an earlier copy of its link).
export function linkIndexOf(model: { readonly links: readonly LinkKey[] }, link: LinkKey): number {
  return model.links.indexOf(link)
}

// P3: resolve the drawing ID to the exact View index and its Core edit bodies.
export function linkAtId<L extends LinkKey>(model: { readonly links: readonly L[] }, id: string): { link: L; i: number } | null {
  const i = model.links.findIndex((link, index) => {
    const base = linkIdBase(link)
    return (id === base || id.startsWith(`${base}#`)) && linkIdOf(model, index) === id
  })
  return i === -1 ? null : { link: model.links[i]!, i }
}
