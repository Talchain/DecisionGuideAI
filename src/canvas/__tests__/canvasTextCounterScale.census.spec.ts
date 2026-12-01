/**
 * DERIVED CENSUS — every font size rendered INSIDE the React Flow viewport
 * transform must carry the canvas label counter-scale.
 *
 * WHY THIS EXISTS (browser-measured, Chromium, tip `dd089a50`, 3 shipped
 * starters x 2 laptop viewports, hermetic visual harness).
 * ---------------------------------------------------------------------------
 * `#758` and its geometry follow-up gave canvas label text a counter-scale
 * (`--canvas-label-scale`, see `utils/zoomLegibility.ts`) so a label renders at
 * its DECLARED size instead of `declared x zoom`. Measured at the zoom a
 * post-draft auto-fit actually parks at (0.5000, scale 2.00):
 *
 *   node title   declared 26px -> RENDERED 13.00px   (the counter-scale works)
 *   edge pill    declared 10px -> RENDERED  5.00px   (it does not)
 *
 * The counter-scale reaches text through the four canvas tokens in
 * `typography.ts` and ONLY through them. Sites written as raw utilities or
 * inline styles instead — `text-[10px]`, `style={{ fontSize: 11 }}` — never see
 * it, and render at HALF their declared size on the first view of every model.
 *
 * That is the same defect Design System v5 Sec 2.4 already forbids in prose:
 * "No raw typography utilities... Always use semantic tokens from
 * typography.ts", and "Panel and canvas contexts use 10-12px for information
 * density, always via tokens, never raw classes." The DS rule and the
 * legibility rule are the same rule — a raw utility is precisely the thing the
 * counter-scale cannot reach. This census is that prose, executable.
 *
 * ⭐ WHY THE SCOPE IS DERIVED, AND WHAT #770 GOT WRONG (17-18 Aug 2026).
 * ---------------------------------------------------------------------------
 * The first version of this census stated the rule above — "every font size
 * rendered INSIDE the viewport transform" — and then searched exactly one
 * hand-written directory, `src/canvas/nodes`. **The rule as written and the
 * artefact actually searched were different things**, and a green census reads
 * as covering the rule. It did not: `src/canvas/edges/StyledEdge.tsx` renders
 * four `<EdgeLabelRenderer>` blocks with inline `fontSize`, one of them on the
 * DEFAULT lens, so the direction glyph a new user sees on first view was
 * rendering at 8.0px against a declared 16. The census was green throughout.
 * That is CLAUDE.md trap 20 in a test file: **a probe proves what it was
 * pointed at**, and a hand-listed scope silently decides what it is pointed at.
 *
 * So the scope is no longer written down. It is DERIVED from the only thing
 * that actually decides whether a component renders inside the transform: the
 * React Flow registration sites. `deriveScope()` reads `nodeTypes` out of
 * `nodes/registry.ts` and `edgeTypes` out of `ReactFlowGraph.tsx`, resolves
 * every registered component to a file, and censuses the directories those
 * files live in. Register a node or edge type from a new directory and the
 * scope widens on its own; register nothing and the derivation is a hard ERROR
 * rather than an empty, cheerfully-green walk.
 *
 * ⭐ THE THREE OTHER DOORS INTO THE TRANSFORM, and how each is held shut.
 * ---------------------------------------------------------------------------
 * Derived at the bytes of the installed renderer (`@xyflow/react` 12.10.2,
 * `dist/esm/index.js`, the `GraphViewComponent` return): `<Viewport>` has
 * EXACTLY five children —
 *
 *   1. <EdgeRenderer/>                            -> edgeTypes      (derived scope)
 *   2. <ConnectionLineWrapper/>                   -> connectionLineComponent
 *   3. <div class="react-flow__edgelabel-renderer"/> -> EdgeLabelRenderer portal
 *   4. <NodeRenderer/>                            -> nodeTypes      (derived scope)
 *   5. <div class="react-flow__viewport-portal"/>  -> <ViewportPortal>
 *
 * (3) portals out of an edge component, so it is already inside the derived
 * scope — that is the very defect above. (2) and (5) are the two doors the
 * derivation cannot see, because neither goes through a type registry, so they
 * are asserted ABSENT below with a contrast control. (1) and (4) are derived.
 * There is no sixth door: `<ReactFlow>`'s own `children` render OUTSIDE
 * `<Viewport>`, which is why `<Panel>`, `LodSync` and `CanvasLabelScaleSync`
 * itself are not in scope.
 *
 * ⭐ THE ONE THING THIS CENSUS STILL CANNOT DERIVE — stated, not hidden.
 * ---------------------------------------------------------------------------
 * A component defined OUTSIDE the scope directories but RENDERED from inside
 * one is in the transform, and walking directories cannot see it. Following the
 * whole import graph instead is not the fix: importing a module is not
 * rendering it (a node imports `useShowToastSafe` from `ToastContext.tsx`,
 * whose toast UI renders at app level, far outside any transform), so a
 * module-graph scope OVER-approximates and would demand a counter-scale on text
 * that is not scaled. Measured: 33 `.tsx` in the canvas-bounded import closure
 * against 4 components genuinely rendered across the boundary.
 *
 * So this one is a MIRROR, and it is made fail-loud in both directions rather
 * than pretended away: `FOREIGN_RENDERED` below is DERIVED per run (which
 * imported component identifiers actually appear as JSX inside the scope) and
 * asserted EXACTLY equal to a pinned set. A new cross-boundary render REDs; a
 * removed one REDs too. What it does not do is census those files' own sizes —
 * they are other lanes' surfaces, and their rendered sizes are recorded in the
 * pin so the gap is visible rather than invisible.
 *
 * ⚠ WHAT THIS CENSUS IS AND IS NOT. It proves that every declared size in
 * scope is routed through a counter-scaled token. It CANNOT prove a rendered
 * size — jsdom has no layout and this spec never renders anything (CLAUDE.md
 * trap 3). The rendered-pixel claim is browser-only and lives in
 * `e2e/visual/nodeTextLegibility.visual.spec.ts`. Neither supersedes the
 * other: this one stops a new raw utility being added, that one proves the
 * pixels. Ship both.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import path from 'node:path'
import { stripComments } from '../../../tests/helpers/stripSourceComments'

const ROOT = path.resolve(__dirname, '../../..')
const TYPOGRAPHY = path.join(ROOT, 'src/styles/typography.ts')

/** The two React Flow type registries. Read, never mirrored. */
const NODE_REGISTRY = path.join(ROOT, 'src/canvas/nodes/registry.ts')
const EDGE_REGISTRY = path.join(ROOT, 'src/canvas/ReactFlowGraph.tsx')

/**
 * Rendered OUTSIDE the viewport transform, so the counter-scale must NOT apply
 * — `createPortal` to `document.body` escapes the transformed subtree, and a
 * counter-scaled token there would render at 2x. Excluded BY MECHANISM (the
 * file portals), not by preference; the assertion below re-derives that the
 * exclusion is still earned. Paths are relative to `src/canvas`.
 */
// Empty since 27 Sep 2026: the card popover (`nodes/shared/NodePopover.tsx`), the one
// portalled node surface, is retired and renders nothing, so it is censused like any file.
const PORTALLED: string[] = []

/**
 * Sizes inside the transform that are NOT yet counter-scaled, pinned EXACTLY.
 *
 * These are an honest, visible gap rather than an invisible one: each declares
 * a size that is not in the DS v5 §2.3 canvas scale (13/11/10), so routing it
 * through a canvas token would silently RESIZE the element rather than merely
 * counter-scale it — a visual-design decision a legibility lane is not entitled
 * to take on its own. They are recorded here so the suite is green for the right
 * reason, and REDs if the set GROWS (a new raw size arrived) or SHRINKS (one
 * was fixed and this pin went stale).
 *
 * Rendered size at the 0.50 auto-fit floor, for whoever picks these up:
 *
 *   ⭐⭐ RESOLVED 1 Sep 2026 AND REMOVED FROM THE SET BELOW —
 *   `nodes/BaseNode.tsx: text-lg` (the low-zoom LOD title boost). It is worth
 *   recording WHY, because the caution stated here was reasonable and the
 *   measurement overturned it. This entry read "18px -> varies with zoom", and
 *   the paragraph above declined to route it through a canvas token on the
 *   grounds that doing so would RESIZE the element (18 -> 12 declared), which
 *   is a visual-design decision a legibility lane may not take alone.
 *
 *   What that reasoning never computed is the SIGN. `text-lg` carries no
 *   counter-scale, so it renders at `18 x zoom`; an ordinary card's title
 *   renders at `12 x labelCounterScale(zoom) x zoom`, which below the
 *   legibility floor is `24 x zoom`. And `lodBoostTitle` is only ever true
 *   BELOW that floor. So the boost was smaller than an ordinary title on 100%
 *   of the cards it touched, 100% of the time — measured in a real browser
 *   (`e2e/geometry/zoomLadder.measure.ts`, five committed starter drafts x two
 *   laptop viewports): 4.67px on the goal and decision cards against 6.23px on
 *   every other card. The two cards this product singles out as always-legible
 *   were the smallest text on the canvas.
 *
 *   The "resize" was therefore the fix, not its cost: the anchor now uses the
 *   same `nodeTitle` token as every other card and takes its emphasis from
 *   weight and colour, which removes a non-scale size AND renders +33.0% to
 *   +33.3% larger (ratio exactly 24/18; the spread is the whole-model fit
 *   shifting <= 0.25% as the anchor cards' rendered height changed).
 *   Pinned by `nodes/__tests__/BaseNode.lodTitleLegibility.spec.tsx`.
 *
 *   ⭐ THE TRANSFERABLE LESSON, because four entries below are held by the same
 *   argument: "routing this through a canvas token would resize it" is a reason
 *   to MEASURE the resize, not a reason to stop. Compute what the site renders
 *   at against what its neighbours render at, in a browser, before concluding
 *   that leaving it alone is the conservative choice. Here it was the opposite.
 *
 *   nodes/EvidenceGapBadge.tsx      7px  -> 3.5px  (also below the DS v5 §2.4
 *                                   10px canvas floor at zoom 1, so it needs a
 *                                   size ruling, not a counter-scale)
 *   nodes/shared/NodeCoachingMarker 12px (typography.caption) -> 6.0px
 *
 *   edges/EdgeEditPopover.tsx       panelHeader 14px -> 7.0px, panelMeta 11px
 *                                   -> 5.5px. PANEL tokens on a component that
 *                                   renders inside the transform (StyledEdge
 *                                   returns it as a sibling of the edge path).
 *                                   panelMeta is the same 11px as the canvas
 *                                   `nodeLabel`, so that half is a like-for-like
 *                                   swap; panelHeader's 14px is not in the
 *                                   canvas scale and needs the same ruling as
 *                                   the glyph above. ⚠ Separately worth a look:
 *                                   the popover is `position: fixed` with
 *                                   viewport coordinates INSIDE a transformed
 *                                   ancestor, which makes the transform its
 *                                   containing block — a positioning question,
 *                                   not a typography one, and out of scope here.
 */
const KNOWN_FIXED = [
  // ⭐ `nodes/EvidenceGapBadge.tsx:inline-7` WAS HERE AND IS NOW FIXED, in the
  // direction this file's own header prescribed: the note said it *"needs a
  // size ruling, not a counter-scale"* because 7px is below the DS v5 §2.4 10px
  // canvas floor even at zoom 1. It got both — the raw inline `fontSize: '7px'`
  // became `typography.edgeLabel` (10px, and one of the three counter-scaled
  // canvas tokens), so the "?" goes from a rendered 3.5px to 10px. Removing the
  // pin here is the point of asserting this set exactly.
  // ⭐ `nodes/shared/NodeCoachingMarker.tsx:typography.caption` WAS HERE AND IS
  // NOW FIXED (24 Sep 2026, contract v3.1 delta PILL-07): the marker's "+N"
  // count moved to `typography.edgeLabel`, a counter-scaled canvas token, so it
  // renders 11px at every zoom instead of 12px x zoom (7.8px at the 65% landing).
  'edges/EdgeEditPopover.tsx:typography.panelHeader',
  'edges/EdgeEditPopover.tsx:typography.panelMeta',
] as const

/**
 * Components defined outside the derived scope but RENDERED from inside it.
 * This directory walk cannot see their sizes or whether their content portals
 * out of the transform; the distinction is recorded for each entry below.
 * Derived per run and asserted EXACTLY — see the header. Declared sizes and
 * what they render at the 0.50 floor, so the gap is costed and not merely named:
 *
 *   canvas/ui/shared/DataBar.tsx        typography.nodeLabel 11px (counter-scaled
 *                                       ✓) AND typography.panelBody 12px -> 6.0px
 *                                       — the numeric readout beside every
 *                                       stability / influence bar on Goal and
 *                                       Factor nodes.
 *   canvas/components/CoachingCard.tsx  typography.nodeLabel 11px — already
 *                                       counter-scaled ✓.
 *   canvas/components/UnknownKindWarning typography.caption 12px -> 6.0px.
 *
 *   components/Tooltip.tsx            declares `text-xs` 12px on its BUBBLE —
 *                                       which is inside `<FloatingPortal>`, so
 *                                       it renders at a true 12px and is NOT
 *                                       scaled to 6.0px. Only the reference
 *                                       wrapper `<div>` stays in the transform,
 *                                       and it declares no size. Shared
 *                                       app-wide, so its size is not a canvas
 *                                       decision either way.
 *
 * ⚠ THE `Tooltip` ENTRY'S HISTORY, KEPT IN FULL BECAUSE BOTH HALVES OF ITS
 * ORIGINAL JUSTIFICATION TURNED OUT TO BE FALSE, IN SEPARATE ROUNDS.
 *
 * Round 1 (staging #1277, 7 Sep 2026), recorded as measured at that tip:
 *   "`components/Tooltip.tsx` WAS THE FOURTH ENTRY AND IS GONE — REMOVED
 *   BECAUSE THE DERIVATION STOPPED REACHING IT, WHICH IS THIS GUARD WORKING,
 *   NOT A RELAXATION. It was listed as 'renders un-portalled inside BaseNode
 *   and OlumiSparkle'. `OlumiSparkle` is deleted (it had zero JSX render
 *   sites), and it was the LAST importer of `Tooltip` anywhere under the
 *   derived scope (`nodes/` + `edges/`) — so the walk no longer crosses the
 *   boundary to it and the exact assertion RED'd, correctly."
 *   And: "`BaseNode.tsx` imports no Tooltip at all ... the pin stayed green on
 *   a reason that had already expired, because only ONE of its two named
 *   renderers had to survive for the derived entry to persist. A hand-written
 *   justification beside a derived list can rot without the list ever going
 *   red."
 * That measurement stands for that tip and is not edited.
 *
 * Round 2 (this merge, PR #1264, 8 Sep 2026) — THE ENTRY IS RESTORED, because
 * the crossing genuinely exists again. `nodes/shared/BriefIcon.tsx:21` and
 * `nodes/shared/NodeProvenanceMark.tsx:8` now both carry
 * `import Tooltip from '../../../components/Tooltip'` and render `<Tooltip ...>`
 * — the same import path and JSX shape `OlumiSparkle` had, in the same
 * directory. That is TWO importers where round 1 measured zero, so the derived
 * set legitimately grows back to four. This is the guard working in the other
 * direction, not a relaxation, and restoring the pin is a forced consequence of
 * the merge rather than a judgement about it.
 *
 * ⚠ AND THE SECOND HALF OF THE ORIGINAL JUSTIFICATION IS FALSE TOO, which
 * round 1 had no reason to check once the entry was leaving. "Un-portalled" was
 * wrong: `src/components/Tooltip.tsx` wraps its bubble in `<FloatingPortal>`
 * (line 85), so the sized element was never inside the transform — the costed
 * "12px -> 6.0px" it carried for its whole life was measuring a scaling that
 * does not happen. Portalling is precisely why PR #1264 chose this primitive
 * over the same-named `canvas/components/Tooltip`. So the entry is restored on
 * the STRUCTURAL ground the derivation actually tests (an out-of-scope
 * component appearing as JSX inside the scope), and its size annotation now
 * says what is true instead of inheriting the figure.
 *
 * ℹ REPORTED, NOT TAKEN: the derivation is import+JSX structural and models no
 * portalling, so a portalled component must be pinned here to keep the exact
 * assertion green even though its size is out of the transform. Making the
 * census portal-aware is a redesign of the guard and a separate call.
 *
 * `Tooltip` also renders in ~26 other canvas files (panels, inspectors,
 * pre-analysis). Those are outside the viewport transform, which is the only
 * scope this census governs — so their size is out of this census's remit, not
 * unexamined.
 *   components/Tooltip.tsx             NodeQuickActions now renders this with
 *                                       asChild. The reference button remains
 *                                       inside the transform; all tooltip text
 *                                       renders through FloatingPortal outside
 *                                       it. Its text-xs size must NOT receive
 *                                       the canvas counter-scale.
 *
 * Tooltip previously left this inventory when OlumiSparkle, its last scoped
 * caller, was deleted. NodeQuickActions is a new scoped caller, so the exact
 * derivation requires the entry again; this is not an un-portalled text gap.
 */
/*
 * `ui/inspector-v2/shared/EditableLabel.tsx` (E1c, #2318, 29 Sep 2026): `BaseNode` renders the inspector's title
 *   editor IN the card while a title is renamed on the card. Its sized text is host-supplied at this crossing: the
 *   field takes the card's own counter-scaled title token (`typography.nodeTitle` / `nodeTitleWide`), and the
 *   near-limit counter takes `counterClassName={typography.nodeLabel}` (counter-scaled, 11px) instead of its
 *   inspector default `panelMeta` (fixed 11px, which would shrink with zoom). The only fixed-size thing it draws
 *   in the card is the 12px pencil ICON of its non-editing trigger, which is not text.
 */
/**
 * ⭐ FILES THAT MOUNT INTO THE TRANSFORMED SUBTREE VIA `<ViewportPortal>`.
 *
 * React Flow's node/edge registries cannot see these, so the scope derivation
 * cannot either — they are declared here and then REQUIRED to sit inside a
 * censused directory, so the declaration is an entry in the census rather than
 * an exemption from it.
 */
// `ProposalGhostLayer` (suggestion preview, DL 5941839936): the ghost of a proposed node/link lives in graph space for
// the same reason the tier bands do; its text goes through `typography.nodeTitle` / `nodeLabel` / `edgeLabel` only.
const VIEWPORT_PORTALLED = ['src/canvas/nodes/DirectionNeededLayer.tsx', 'src/canvas/nodes/EditNoteAnchor.tsx', 'src/canvas/nodes/ProposalGhostLayer.tsx', 'src/canvas/nodes/WhatIfMarkLayer.tsx'] as const

const FOREIGN_RENDERED = [
  // 4 Nov 2026 (v10 on the canvas, #3087/#3098/#3100; the integration lead's R1 row): three v10 presentation parts BaseNode and
  // OptionNode render on a card. V10OptionBand's end labels and V10StoryNumbers' failure discs are `typography.edgeLabel`, counter-scaled
  // by `--canvas-label-scale`; V10ChangeLens draws only an icon on the card (box sizes, no text), its words in a Tooltip that portals to
  // `document.body` at screen size.
  'src/presentation/V10ChangeLens.tsx',
  'src/presentation/V10OptionBand.tsx',
  'src/presentation/V10StoryNumbers.tsx',
  // 23 Oct 2026 (vision spec §3, one Olumi mark): the brand mark is a text-free SVG glyph. On the canvas it is sized
  // only by the caller's counter-scaled class (`CANVAS_GLYPH_SIZE_CLASSES` in ScienceIcon's "Discuss with AI"), so it
  // carries no size of its own to census.
  'src/components/results/analysisNew/OlumiAiIcon.tsx',
  // 18 Oct 2026 (Lenses on the model): the "Rests on" number on a card and on a link's line. It is drawn inside the
  // transform and counter-scales with the text: `typography.edgeLabel` and box sizes in `--canvas-label-scale`.
  'src/canvas/artefacts/RestsOnMarker.tsx',
  // The shared inspector/canvas note uses panel tokens. EditNoteAnchor counter-scales the entire
  // overlay by 1/zoom, keeping both its text and 280px width at screen size, outside measured cards.
  'src/canvas/editNotes/EditNote.tsx',
  'src/canvas/components/CoachingCard.tsx',
  'src/canvas/components/UnknownKindWarning.tsx',
  // 8 Oct 2026 (Canvas #2659, GOAL-REACH row 28): the goal card's "Target not captured" mark opens the shared target
  // editor in a popover that portals to `document.body` (outside the transform), panel tokens at screen size, like
  // NodeHoverCard below. It renders SuccessTargetLine (divider off).
  'src/canvas/components/GoalTargetPopover.tsx',
  // 29 Sep 2026 (Paul: bring the hover pop-ups back): the card pop-up portals to
  // `document.body` (outside the transform); the link pop-up renders in
  // `EdgeLabelRenderer` and counter-scales ITSELF (`scale(1/zoom)`), like the
  // one-line tooltip it replaced. Both use panel tokens at screen size.
  'src/canvas/components/hoverCard/LinkHoverCard.tsx',
  'src/canvas/components/hoverCard/NodeHoverCard.tsx',
  // 30 Sep 2026 (CANVAS, row E — the Changes view, #2370): the card's change word ("Changed" / "Result moved") is the
  // canvas state-word pill (`typography.edgeLabel` + `STATE_WORD_STYLE`, the SAME counter-scaled geometry as
  // `StatusPill`'s "Not analysed"), rendered by BaseNode from `graphChanges/`.
  'src/canvas/graphChanges/RunChangeBadge.tsx',
  'src/canvas/ui/inspector-v2/shared/EditableLabel.tsx',
  'src/canvas/ui/shared/DataBar.tsx',
  // 30 Sep 2026 (Paul: "the canvas card should use the Olumi icon"; DS v5 §9.8): the card's Ask Olumi / coaching glyph
  // is the ONE Olumi AI mark. An svg with no text; the card sizes it with the rail's counter-scaled glyph classes.
  // `OlumiAiIcon` left the canvas on 1 Oct 2026: the card's Ask Olumi door draws the full-colour brand mark <img>.
  'src/components/Tooltip.tsx',
  // 4 Nov 2026 (core lane, R1): the View card's two controls. The fold badge has no size of its own: it inherits the View card's
  // counter-scaled body (`text-[length:calc(12px*var(--canvas-label-scale,1))]`, ViewCardNode). The figure's ✎ editor sizes every word
  // with `typography.nodeLabel` (11px × --canvas-label-scale). Both are drawn inside the transform and counter-scale with the card.
  'src/olumiView/Badge.tsx',
  'src/olumiView/FigureEdit.tsx',
  // The inline name editor runs inside the card transform with counter-scaled `typography.viewTitle` and `typography.viewLabel`.
  'src/olumiView/v12/edit/RenameHeading.tsx',
] as const

const TW_NAMED = new Set(['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl'])

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = path.join(dir, entry)
    if (statSync(p).isDirectory()) {
      if (entry === '__tests__' || entry === '__fixtures__') continue
      walk(p, out)
    } else if (/\.tsx?$/.test(entry) && !/\.spec\.|\.stories\./.test(entry)) {
      out.push(p)
    }
  }
  return out
}

/** Resolve an import specifier the way Vite does, or null for a package import. */
function resolveSpec(fromFile: string, spec: string): string | null {
  let base: string
  if (spec.startsWith('@/')) base = path.join(ROOT, 'src', spec.slice(2))
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec)
  else return null
  for (const c of [base, `${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (existsSync(c) && statSync(c).isFile()) return c
  }
  return null
}

/** Every VALUE import in a file, as `binding -> resolved absolute path`. */
function valueImports(file: string, src: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of src.matchAll(/import\s+(?!type\b)([\s\S]{1,400}?)\s+from\s*['"]([^'"]+)['"]/g)) {
    const clause = m[1]
    const resolved = resolveSpec(file, m[2])
    if (!resolved) continue
    for (const braced of clause.matchAll(/\{([\s\S]*?)\}/g)) {
      for (const part of braced[1].split(',')) {
        const t = part.trim()
        if (!t || t.startsWith('type ')) continue
        const name = (t.split(/\s+as\s+/).pop() ?? '').trim()
        if (name) out.set(name, resolved)
      }
    }
    const def = clause.replace(/\{[\s\S]*?\}/g, '').replace(/(^,)|(,$)/g, '').trim().split(',')[0]?.trim()
    if (def && /^[A-Za-z_$][\w$]*$/.test(def)) out.set(def, resolved)
  }
  return out
}

/**
 * DERIVE the in-transform scope from the two React Flow type registries.
 * Returns the directories, plus the entry files, so the assertions below can
 * prove the derivation actually resolved something.
 */
function deriveScope(): { dirs: string[]; entries: string[]; errors: string[] } {
  const errors: string[] = []
  const entries = new Set<string>()

  const collect = (registryFile: string, objectBody: string | undefined, label: string) => {
    if (objectBody === undefined) {
      errors.push(`could not locate the ${label} registry object in ${path.relative(ROOT, registryFile)}`)
      return
    }
    const src = readFileSync(registryFile, 'utf8')
    const imports = valueImports(registryFile, src)
    // Comments are stripped FIRST. `nodeTypes` carries a 6-line block comment
    // between `action:` and `'ghost-option':`, and `\s*` cannot cross it — so
    // the entry immediately after any comment was silently unparsed. Caught by
    // the entry-count control below, which is the whole reason it exists.
    const body = objectBody.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    // `key: Component` / `key: Component as any` / quoted keys
    const idents = new Set<string>()
    for (const m of body.matchAll(/(?:^|,)\s*(?:'[^']+'|"[^"]+"|[\w-]+)\s*:\s*([A-Za-z_$][\w$]*)/g)) idents.add(m[1])
    if (idents.size === 0) errors.push(`${label} registry parsed to zero components — the parser or the registry shape moved`)
    for (const id of idents) {
      const f = imports.get(id)
      if (!f) { errors.push(`${label} registers '${id}' but no value import resolves it`); continue }
      entries.add(f)
    }
  }

  const nodeSrc = readFileSync(NODE_REGISTRY, 'utf8')
  /*
   * ⚠ `rawNodeTypes`, NOT `nodeTypes`. The exported `nodeTypes` is now DERIVED
   * — every renderer is wrapped in the canvas keyboard scope
   * (`nodes/nodeKeyboardScope.tsx`) — so it is no longer an object literal and
   * this parser cannot read it. `rawNodeTypes` is the literal that still names
   * one component per type, which is exactly what this census needs; the
   * derivation between the two is pinned in both directions by
   * `nodes/__tests__/registry.keyboardScope.spec.tsx`.
   *
   * The entry-count control below is what would have caught this silently
   * returning nothing, and it is the reason this is a corrected parser rather
   * than a census that quietly stopped covering the node renderers.
   */
  collect(NODE_REGISTRY, /export const rawNodeTypes[^{]*\{([\s\S]*?)\n\}/.exec(nodeSrc)?.[1], 'nodeTypes')

  const edgeSrc = readFileSync(EDGE_REGISTRY, 'utf8')
  collect(EDGE_REGISTRY, /edgeTypes\s*=\s*useMemo\(\s*\(\)\s*=>\s*\(\{([\s\S]*?)\}\)/.exec(edgeSrc)?.[1], 'edgeTypes')

  const dirs = [...new Set([...entries].map(f => path.dirname(f)))].sort()
  return { dirs, entries: [...entries].sort(), errors }
}

interface Hit { file: string; line: number; key: string; mechanism: string; counterScaled: boolean }

/** Parse `typography.ts` for every token → its class string. Derived, never mirrored. */
function readTypographyTokens(): Map<string, string> {
  const src = readFileSync(TYPOGRAPHY, 'utf8')
  const body = src.slice(src.indexOf('export const typography'))
  const tokens = new Map<string, string>()
  for (const m of body.matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9]*):\s*'([^']*)'/gm)) tokens.set(m[1], m[2])
  return tokens
}

/**
 * A token carries the counter-scale iff its class string reads one of the CSS variables: the label scale, or (2 Oct
 * 2026, #85 5944575143) the SMALL-TEXT scale `--canvas-small-label-scale` — `smallLabelCounterScale`, written by the
 * same `CanvasLabelScaleSync`, pinned by `measureNodeHeightsAtLabelBound`, declared `1` in `brand.css`
 * (`smallLabelHoldsTheLandingFloor.spec.ts` pins all three). It carries text declared below `nodeLabel` to the same
 * 9px landing floor.
 */
function isCounterScaled(classString: string): boolean {
  return classString.includes('var(--canvas-label-scale') || classString.includes('var(--canvas-small-label-scale,1)')
}

const CANVAS = path.join(ROOT, 'src/canvas')

/**
 * An arbitrary-value `text-[…]` class read as a SIZE: `text-[10px]`, or the
 * explicit `length:` type hint the canvas tokens use.
 *
 * ⚠ A `color:` TYPE HINT IS A COLOUR, NOT A SIZE, and is skipped — Tailwind reads
 * `text-[color:…]` as `color`, never `font-size`. Without the lookahead the card
 * rail's resting tones (`nodeCardRailStyles.ts`, contract `.icon-btn{color:
 * #777B77}`) landed in `errors` as "unresolvable arbitrary text size" (found by
 * an independent verifier on 058c8331). Only the explicit hint is skipped: an
 * UNHINTED `text-[rgb(…)]` is ambiguous to this census and still errors.
 */
const ARBITRARY_TEXT_SIZE = /text-\[(?!color:)(?:length:)?([^\]]+)\]/g

/**
 * A captured arbitrary size, classified. Counter-scaled means `calc(<px> *` one
 * of the canvas's counter-scale variables:
 *   · `var(--canvas-label-scale` — every canvas type token;
 *   · `var(--canvas-small-label-scale,1)` — text declared below `nodeLabel` (2 Oct 2026; see `isCounterScaled`);
 *   · `var(--canvas-far-title-scale, var(--canvas-label-scale` — v3.1 WS1 #25's
 *     far-rung title (`BaseNode` `FAR_TITLE_TYPE`, set by
 *     `CanvasLabelScaleSync` from `farTitleScale`, which IS `labelCounterScale`
 *     at and above the landing floor and holds the contract's 9px chip below
 *     it). Accepted only WITH its label-scale fallback, so an unset far scale
 *     still counter-scales.
 * Anything else is unresolvable to this census and is an error, never a pass.
 */
function classifyArbitrarySize(value: string): 'counterscaled' | 'fixed' | 'unresolvable' {
  if (/^calc\(\s*\d+(?:\.\d+)?px\s*\*\s*var\(--canvas-(?:far-title-scale,\s*var\(--canvas-)?label-scale/.test(value)) return 'counterscaled'
  if (/^calc\(\s*\d+(?:\.\d+)?px\s*\*\s*var\(--canvas-small-label-scale,\s*1\)\)$/.test(value)) return 'counterscaled'
  if (/^\d+(?:\.\d+)?px$/.test(value)) return 'fixed'
  return 'unresolvable'
}

function census() {
  const tokens = readTypographyTokens()
  const { dirs, entries, errors: scopeErrors } = deriveScope()
  const errors = [...scopeErrors]
  const hits: Hit[] = []
  const foreign = new Set<string>()
  const files = dirs.flatMap(d => walk(d))
  const inScope = (f: string) => dirs.some(d => f === d || f.startsWith(d + path.sep))

  for (const file of files) {
    const rel = path.relative(CANVAS, file)
    if (PORTALLED.includes(rel)) continue
    /**
     * ⭐⭐ COMMENTS ARE BLANKED BEFORE THE SCAN, AND THIS GUARD WAS GREEN FOR THE
     * WRONG REASON WITHOUT IT (found 1 Sep 2026, by the change that removed
     * `nodes/BaseNode.tsx:text-lg` from `KNOWN_FIXED`).
     *
     * The size scan below reads the file LINE BY LINE as raw text. `KNOWN_FIXED`
     * is asserted EXACTLY, so its whole value is that it REDs when a pinned site
     * is fixed and the pin goes stale. It did not: the fix removed the last
     * `text-lg` from `BaseNode.tsx`'s CODE and left the string in the doc comment
     * explaining WHY it had gone — and the scan counted the prose. A pin
     * satisfiable by a sentence is not a pin, and the failure mode is silent in
     * both directions: prose can hold a stale pin alive, and prose quoting a
     * banned class can redden CI over text that ships nothing.
     *
     * `deriveScope()` above already strips comments for exactly this reason and
     * says so; the size scan simply never did. Same defect, same file, one
     * function apart — which is why this uses the SHARED stripper rather than a
     * second local regex (CLAUDE.md trap 12: two hand-kept copies of one rule
     * agree on the day they are written).
     *
     * ⛔ `stripComments`, NOT `blankNonCode`. The latter also blanks STRING
     * BODIES, and every class name this census exists to find lives in a string
     * literal — it would return a clean, empty, entirely vacuous census. The
     * stripper keeps string/template/regex literals as code and replaces only
     * comment characters with spaces, newlines intact, so the line numbers this
     * scan reports stay exact.
     */
    const raw = stripComments(readFileSync(file, 'utf8'), file)

    // Cross-boundary renders: an imported component that appears as JSX here is
    // inside the transform even though it lives outside the walked directories.
    for (const [name, target] of valueImports(file, raw)) {
      if (!/^[A-Z]/.test(name)) continue
      if (!new RegExp(`<${name}[\\s/>]`).test(raw)) continue
      if (inScope(target)) continue
      foreign.add(path.relative(ROOT, target))
    }

    raw.split('\n').forEach((text, i) => {
      const line = i + 1
      const push = (key: string, mechanism: string, counterScaled: boolean) =>
        hits.push({ file: rel, line, key: `${rel}:${key}`, mechanism, counterScaled })

      // 1. Arbitrary-value size: text-[10px] or text-[length:calc(...)]
      for (const m of text.matchAll(ARBITRARY_TEXT_SIZE)) {
        const value = m[1]
        // Tailwind's `color:` type hint makes `text-[…]` a COLOUR, not a size
        // (the rail's resting inks, `nodeCardRailStyles`, gap 34): nothing to census.
        if (value.startsWith('color:')) continue
        const kind = classifyArbitrarySize(value)
        if (kind === 'counterscaled') {
          push(`counterscaled-${value.match(/(\d+)px/)?.[1]}`, 'arbitrary', true)
        } else if (kind === 'fixed') {
          push(`text-[${value}]`, 'arbitrary', false)
        } else {
          errors.push(`${rel}:${line} unresolvable arbitrary text size: text-[${value}]`)
        }
      }

      // 2. Named Tailwind size utility
      for (const m of text.matchAll(/\btext-([a-z0-9]+)\b(?!-)/g)) {
        if (TW_NAMED.has(m[1])) push(`text-${m[1]}`, 'tailwind-named', false)
      }

      // 3. typography.X / typo('X') token reference
      for (const m of text.matchAll(/typography\.([a-zA-Z][a-zA-Z0-9]*)|typo\('([a-zA-Z][a-zA-Z0-9]*)'/g)) {
        const name = m[1] ?? m[2]
        const cls = tokens.get(name)
        if (cls === undefined) { errors.push(`${rel}:${line} unknown typography token: ${name}`); continue }
        if (!/text-/.test(cls)) continue // token declares no size
        push(`typography.${name}`, 'token', isCounterScaled(cls))
      }

      // 4. Inline style fontSize. The VALUE is captured first and classified
      // second — a negative lookahead here backtracks over `\s*` and reports a
      // literal as non-literal (caught while writing this census).
      for (const m of text.matchAll(/fontSize:\s*([^,}\n]+)/g)) {
        const rawValue = m[1].trim().replace(/['"]/g, '')
        const px = /^(\d+(?:\.\d+)?)(?:px)?$/.exec(rawValue)
        if (px) push(`inline-${px[1]}`, 'inline', false)
        else errors.push(`${rel}:${line} non-literal inline fontSize: ${rawValue}`)
      }
    })
  }
  return { hits, errors, files: files.length, tokens: tokens.size, dirs, entries, foreign: [...foreign].sort() }
}

describe('canvas text — counter-scale census (DS v5 §2.3/§2.4)', () => {
  const { hits, errors, files, tokens, dirs, entries, foreign } = census()
  const relDirs = dirs.map(d => path.relative(ROOT, d)).sort()

  it('DERIVES its scope from the React Flow type registries, and resolves it', () => {
    expect(errors, errors.join('\n')).toEqual([])
    // Positive control (trap 13): a derivation that resolves nothing satisfies
    // every absence assertion below while measuring nothing at all.
    expect(entries.length, 'no node/edge component resolved from the registries').toBeGreaterThanOrEqual(9)
    expect(relDirs, 'the derived scope is not the two canvas renderer directories')
      .toEqual(['src/canvas/edges', 'src/canvas/nodes'])
    expect(files, 'census walked no files').toBeGreaterThan(10)
    expect(tokens, 'typography.ts parsed no tokens').toBeGreaterThan(20)
    expect(hits.length, 'census found no font sizes at all').toBeGreaterThan(10)
  })

  it('DETECTOR CONTRACT: a `color:` type hint is a colour, a `length:` hint or bare px is a size, an unhinted colour is still read', () => {
    const read = (line: string) => [...line.matchAll(ARBITRARY_TEXT_SIZE)].map(m => m[1])
    expect(read("'text-[color:rgb(var(--rail-icon-rgb))]'")).toEqual([])
    // CONTRAST — the forms the census exists for are still read, on the same line.
    expect(read("'text-[length:calc(14px*var(--canvas-label-scale,1))] text-[color:rgb(var(--rail-icon-rgb))] text-[10px]'"))
      .toEqual(['calc(14px*var(--canvas-label-scale,1))', '10px'])
    // CONTRAST — without the hint the value is still captured (and errors as unresolvable).
    expect(read("'text-[rgb(var(--rail-icon-rgb))]'")).toEqual(['rgb(var(--rail-icon-rgb))'])
  })

  it('CLASSIFIER CONTRACT: the label scale and the far-title scale WITH its label-scale fallback are counter-scales; nothing else is', () => {
    expect(classifyArbitrarySize('calc(14px*var(--canvas-label-scale,1))')).toBe('counterscaled')
    expect(classifyArbitrarySize('calc(14px*var(--canvas-far-title-scale,var(--canvas-label-scale,1)))')).toBe('counterscaled')
    // 2 Oct 2026: the small-text scale (sub-`nodeLabel` text to the 9px landing floor) is a counter-scale.
    expect(classifyArbitrarySize('calc(10px*var(--canvas-small-label-scale,1))')).toBe('counterscaled')
    // CONTRAST — only that exact shape. Both fixtures are DEFINED properties with no drifting fallback (as `--topbar-h`
    // below), so they cannot trip `css-var-resolution.spec`: the GLYPH scale is not a text counter-scale, and the small
    // scale without its `,1` fallback is not the sanctioned shape.
    expect(classifyArbitrarySize('calc(10px*var(--canvas-glyph-scale,1))')).toBe('unresolvable')
    expect(classifyArbitrarySize('calc(10px*var(--canvas-small-label-scale))')).toBe('unresolvable')
    expect(classifyArbitrarySize('10px')).toBe('fixed')
    // CONTRAST — a far scale with no label-scale fallback, or any other variable, is not read as scaled.
    expect(classifyArbitrarySize('calc(14px*var(--canvas-far-title-scale,1))')).toBe('unresolvable')
    // `--topbar-h` is a DEFINED property (TopBar's setProperty) that is not a
    // counter-scale, written with NO fallback — so this fixture cannot itself
    // trip `css-var-resolution.spec` (an invented name read as undefined; a
    // `,1` fallback read as drift from the bar's 51px).
    expect(classifyArbitrarySize('calc(14px*var(--topbar-h))')).toBe('unresolvable')
    expect(classifyArbitrarySize('1.2rem')).toBe('unresolvable')
  })

  it('CONTRAST CONTROL: the census can tell counter-scaled from fixed', () => {
    // Absence claims need a positive AND a contrast control. If the resolver
    // silently classified everything one way, the pin below would pass for the
    // wrong reason.
    expect(hits.some(h => h.counterScaled), 'no counter-scaled hit seen — resolver blind').toBe(true)
    expect(hits.some(h => !h.counterScaled), 'no fixed hit seen — resolver blind').toBe(true)
  })

  it('sees BOTH renderer directories, not just the one #770 searched', () => {
    // Binds by identity, not by a count another directory could satisfy: the
    // hand-listed scope was green precisely because nothing pointed it at edges.
    for (const dir of ['nodes', 'edges']) {
      expect(hits.some(h => h.file.startsWith(dir + '/')), `census saw no font size under src/canvas/${dir}`).toBe(true)
    }
  })

  /**
   * ⚠ FOUR TOKENS NOW, NOT THREE — and this assertion is why the fourth is safe.
   *
   * `nodeValue` was added so the card's own recorded quantity renders at the
   * weight the design anatomy gives it, instead of 12px under a 14px title (11px
   * on the decision card). The census is what makes that a real addition rather
   * than a token that LOOKS scaled: text reached through a token outside this
   * list is not counter-scaled, so it would shrink illegibly as the camera pulls
   * back while every other string held its size.
   *
   * Listing it here is not a formality — it is the assertion that the new token
   * carries the same `calc(<px>*var(--canvas-label-scale,1))` machinery as its
   * three siblings. If someone adds a canvas type token and forgets that, this
   * REDs rather than shipping a string that silently stops counter-scaling.
   */
  it('the counter-scale reaches text ONLY through the five canvas tokens', () => {
    const scaled = new Set(hits.filter(h => h.counterScaled && h.mechanism === 'token')
      .map(h => h.key.split(':').pop()))
    // 26 Sep 2026: + `typography.nodeMark` (v3.1 `.prov`, the card source mark), which
    // carries the same `calc(<px>*var(--canvas-label-scale,1))` machinery as its siblings.
    // 29 Sep 2026: + `typography.nodeTitleWide` (contract `.node.wide h3{font-size:14px}`,
    // the Question and Goal title) — the same machinery, one step up from `nodeTitle`'s 13px.
    // 23 Oct 2026: + `typography.nodeHeadline` (vision spec: the option card's chance headline, 20px semibold) — the same
    // machinery as its siblings.
    // R25 (Paul 7 Nov, three sizes by role): the olumi-core lane's View cards use their own counter-scaled view* tokens (typography.ts).
    expect([...scaled].sort()).toEqual(['typography.edgeLabel', 'typography.nodeHeadline', 'typography.nodeLabel', 'typography.nodeMark', 'typography.nodeTitle', 'typography.nodeTitleWide', 'typography.nodeValue', 'typography.viewHeadline', 'typography.viewLabel', 'typography.viewTitle', 'typography.viewValue'])
  })

  it('every font size inside the viewport transform is counter-scaled, except the pinned set', () => {
    const fixed = [...new Set(hits.filter(h => !h.counterScaled).map(h => h.key))].sort()
    // EXACT, both directions: RED if a raw size is added, RED if one of these
    // is fixed and this pin is not updated with it.
    expect(fixed).toEqual([...KNOWN_FIXED].sort())
  })

  it('the doors into <Viewport> that no registry declares are DECLARED, and inside the censused scope', () => {
    // `<ViewportPortal>` and a custom `connectionLineComponent` mount straight
    // into the transformed subtree without passing through nodeTypes/edgeTypes,
    // so the derivation above is blind to them.
    //
    // ⭐ ONE DOOR IS NOW OPEN, AND "CENSUS IT" IS WHAT THIS ASSERTION SAID TO DO.
    // (23 Oct 2026: `TierLanes`, the first door, is retired with the lane labels;
    // the layers below still portal.) `TierLanes` drew the board's tier bands in graph space, so
    // `<ViewportPortal>` is the right carrier and closing the door again is not
    // available. The replacement obligation is stronger than the old `toBe(0)`,
    // because a waiver that only names a file is a waiver: each declared door
    // must ALSO sit inside a directory the census actually walks, asserted
    // below — otherwise declaring it would buy exemption from the very sweep it
    // is being declared to.
    //
    // ⚠ It caught a real defect the day it opened: `TierLanes` shipped an
    // inline `fontSize: calc(13px * var(--canvas-label-scale, 1))` — correctly
    // counter-scaled, and unresolvable to this census, so it landed in `errors`
    // rather than in `hits`. Now `typography.nodeLabel`, which the census reads.
    const files = walk(path.join(ROOT, 'src'))
    const sweep = files.map(f => ({ rel: path.relative(ROOT, f), src: readFileSync(f, 'utf8') }))
    const matching = (re: RegExp) => sweep.filter(e => re.test(e.src)).map(e => e.rel).sort()

    expect(matching(/<ViewportPortal[\s/>]/), 'an UNDECLARED <ViewportPortal> now renders inside the transform — census it')
      .toEqual([...VIEWPORT_PORTALLED].sort())
    // ⛔ THE HALF THAT MAKES THE DECLARATION MEAN SOMETHING.
    for (const rel of VIEWPORT_PORTALLED) {
      expect(relDirs.some(d => rel.startsWith(d + '/')),
        `${rel} portals into the transform but sits outside the censused scope (${relDirs.join(', ')})`).toBe(true)
    }

    expect(matching(/connectionLineComponent\s*=/).length, 'a custom connection line now renders inside the transform — census it').toBe(0)
    expect(matching(/<EdgeLabelRenderer[\s/>]/).length, 'CONTRAST CONTROL: sweep cannot see a symbol that is present')
      .toBeGreaterThan(0)
  })

  it('every component rendered ACROSS the scope boundary is pinned', () => {
    // The one thing the walk cannot derive (see header). Exact, both directions.
    expect(foreign).toEqual([...FOREIGN_RENDERED].sort())
  })
})
