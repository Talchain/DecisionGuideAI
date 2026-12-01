/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE RIGHT-HAND WORKSPACE SHELL CONTRACT
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ONE authority for the right-hand dock's layout. `OutputsDock.tsx` is the
 * shell; every tab body under it is a CHILD SURFACE. This module states what
 * the shell owns and what a child may never set — and everything a guard,
 * a spec or a child needs is EXPORTED from here, so nothing has to be
 * hand-copied anywhere else.
 *
 * ── WHY IT EXISTS ─────────────────────────────────────────────────────────
 * The dock lost 35% of its width (416px → 280px) and NOT ONE component
 * noticed: there were zero container queries across ~450 panel files, so
 * every child had baked its own assumptions about how much room it had.
 * The panel degraded and only the founder's eyes caught it. The fix is not
 * "make the children responsive one by one" — it is to give them ONE place
 * that answers "how wide am I, what type scale do I use, where does my
 * content scroll, and who owns the footer".
 *
 * ── WHAT THE SHELL OWNS · WHAT A CHILD MAY NOT DO ─────────────────────────
 *
 *  | The shell owns                        | A child surface may NOT             |
 *  |---------------------------------------|-------------------------------------|
 *  | The width budget (`dockWidth.ts`)     | Set its own width/min-width/max     |
 *  | The tab strip and its controls        | Render a tab, or add a strip control|
 *  | Which element scrolls, and its padding| Create a scroll container unless it |
 *  |                                       |   declared `scroll: 'self'`         |
 *  | The footer region and reserved space  | Use `position: sticky` bottom-anchored
 *  |                                       |   anywhere inside the body          |
 *  | Composer placement                    | Render a conversational composer    |
 *  |                                       |   (form inputs are a different class)|
 *  | Type scale, spacing scale, radius     | Use a raw font/spacing/radius utility|
 *  | Responsive behaviour (PANEL width)    | Use a viewport breakpoint (`sm:`…)  |
 *
 * ── HOW EACH OF THOSE IS ENFORCED (a rule nobody enforces is a comment) ───
 *  - scroll/padding ...... TYPE SYSTEM. `WORKSPACE_SURFACES` is a
 *                          `Record<OutputTab, …>` with REQUIRED `scroll` and
 *                          `padding` fields, so a new tab CANNOT COMPILE
 *                          without declaring both. This replaced a ternary on
 *                          tab id that silently gave every new tab the wrong
 *                          layout model by default.
 *  - width ............... `dockWidth.ts` is the only module that may compute
 *                          one; the conformance guard reds on a px dock-width
 *                          literal anywhere else in shell scope.
 *  - type / spacing /
 *    radius / sticky /
 *    viewport prefixes ... `tests/ci-guards/shell-conformance.spec.ts`, whose
 *                          rules are DERIVED FROM THE TOKENS BELOW — not from
 *                          a hand-listed allowlist. Add a token here and the
 *                          guard's vocabulary changes with it.
 *
 * ── FOR A CHILD-SURFACE LANE ──────────────────────────────────────────────
 * Read `SHELL_CONTENT_BUDGET_PX` and design to it. Read your surface's row in
 * `WORKSPACE_SURFACES` — it tells you whether YOU own scroll and padding or
 * the shell does. Use `usePanelWidth()` (see `usePanelWidth.tsx`) or the
 * `--panel-width` custom property for anything width-conditional; never a
 * `sm:`/`md:` viewport prefix, because the panel's width has almost nothing
 * to do with the viewport's.
 *
 * ── WHAT THIS MODULE DELIBERATELY DOES NOT DO ─────────────────────────────
 * It does not restyle child surfaces. Establishing the authority and
 * conforming the children are separate steps on purpose: a single change that
 * did both would be unreviewable and would land a redesign under cover of a
 * refactor.
 */

import type { OutputTab } from '../../../stores/uiStore'
import { DOCK_MIN_WIDTH, DOCK_RESPONSIVE_MAX_WIDTH } from '../dockWidth'

// ───────────────────────────────────────────────────────────────────────────
// 1. GEOMETRY — the width budget, stated once and derived downstream
// ───────────────────────────────────────────────────────────────────────────

/**
 * The shell's own gutter, in px. Tailwind `px-3`. The shell applies this to
 * whichever element scrolls; a `padding: 'self'` surface applies its own and
 * the shell applies none, so the two can never double up.
 */
export const SHELL_GUTTER_PX = 12

/**
 * The shell's 1px border. Part of the budget, so it is named.
 *
 * ⚠ Since the flush panel (26 Sep 2026) the shell draws ONE rule, on its left
 * edge (contract `.ai-panel{border-left:1px solid #DCD7CF}`); `shellContentBudget`
 * still subtracts it twice. That is 1px conservative, deliberately left alone:
 * changing it moves every derived budget by a pixel for no visible gain.
 */
export const SHELL_BORDER_PX = 1

/**
 * Content width available to a child at a given dock width.
 *
 * DERIVED — never write a content-width number into a child. At the 319px
 * default (the contract's flush panel, 26 Sep 2026; it was 416px → 390px) this
 * is 293px; at the 280px drag floor it is 254px, and every child surface must
 * stay legible there.
 */
export function shellContentBudget(dockWidth: number): number {
  return dockWidth - 2 * SHELL_BORDER_PX - 2 * SHELL_GUTTER_PX
}

/** The budget at the default width (319px) — 293px. */
export const SHELL_CONTENT_BUDGET_PX = shellContentBudget(DOCK_RESPONSIVE_MAX_WIDTH)

/** The budget at the drag floor (280px) — 254px. The legibility target. */
export const SHELL_CONTENT_BUDGET_FLOOR_PX = shellContentBudget(DOCK_MIN_WIDTH)

/**
 * Below this dock width, in px, the tab strip goes compact
 * (design-audit-20260925, gap NARROW-1). At the 280px drag floor, four
 * `px-2` tabs plus VersionsTrigger, the expert-mode toggle and the collapse
 * control do not fit one row and wrap into a 2×2 grid, doubling the header's
 * height. Below this width `WorkspaceShellTabStrip` drops the tabs to
 * `panelMeta` (11px) and folds VersionsTrigger and the expert-mode toggle
 * into a single overflow menu, so both stay keyboard-reachable rather than
 * being silently omitted from the strip.
 *
 * ⭐ 460 SINCE 30 Sep 2026 (Compare re-tabbed, SC-24 v3; CANVAS measured on #2364): FIVE tabs wrap the
 * non-compact strip at 420 (nav 38 → 80px), and sit on one row at 460 and 480. The four-tab control stays
 * on one row at every width. 460 is the measured clean width; the exact break between 420 and 460 is not
 * measured, so do not lower it without measuring.
 *
 * (was) 420 SINCE 27 Sep 2026 (Panel). Served `70a03a22` at the new 360px default: the
 * non-compact strip WRAPPED ("Model" at y76 vs y34), so 320 was not enough headroom.
 * The non-compact strip last fitted at the 416 default; below 420 it goes compact.
 *
 * (was) 320, not a dock-width literal — R1 flags only 280/416/480 as named widths;
 * this is the narrowest width at which four 12px tabs plus three 28px
 * controls fit, plus headroom, per the audit's own measurement. There are five tabs since 30 Sep.
 */
export const SHELL_TABSTRIP_COMPACT_BELOW_PX = 460

/**
 * From this dock width the ⓘ "Inspect this analysis" stays a ROW control in the COMPACT strip;
 * below it, it folds into the overflow menu. #2257 folded it below 420, which hid it behind "…" at
 * the 360 default (served `38cfd9da`, 28 Sep). Compact row arithmetic (`px-1` strip, `gap-1`, 24px
 * controls): the tablist gets W − 8 − 3×4 − 3×24 = W − 92. Four compact labels need 187px (served
 * 280, 26 Sep) plus a 16px stale mark or the Model badge: 203, so W ≥ 295. 320 keeps headroom; the
 * 360 default leaves the tablist 268.
 */
export const SHELL_TABSTRIP_INSPECT_IN_ROW_FROM_PX = 320

/**
 * ⭐ THE CONTRACT'S TAB STRIP GEOMETRY (26 Sep 2026). `.panel-tabs{height:45px}`
 * and, measured by rendering `olumi-canvas-visual-contract.html` at 1280×800,
 * each tab button is 37.9px tall (`padding:10px 8px`, 11px type, a 2px bottom
 * rule) and sits centred in the strip. Heights, not padding, because 10px is
 * off the DS spacing scale this file holds shell scope to; the box the user
 * sees is the same.
 *
 * ⚠ AND THE DEFAULT WIDTH IS NOW BELOW `SHELL_TABSTRIP_COMPACT_BELOW_PX`, so
 * the strip opens compact: VersionsTrigger and the expert-mode toggle sit in
 * the overflow menu, which is the contract's row (the tabs and a close
 * control, nothing else). Version history stays one click away there and in
 * the top bar.
 */
export const SHELL_TABSTRIP_HEIGHT_PX = 45
export const SHELL_TAB_HEIGHT_PX = 38

/**
 * The CSS custom property the shell publishes its LIVE measured width on.
 *
 * Written from the dock's own `getBoundingClientRect()`, the same derive-don't-
 * duplicate pattern as `measureDockInset()`. A child that needs to branch on
 * width reads this (or `usePanelWidth()`), and is therefore correct on drag,
 * on resize and on a width nobody predicted.
 */
export const PANEL_WIDTH_CSS_VAR = '--panel-width'

/**
 * The shell's CSS container name. A child may write
 * `@container workspace-shell (max-width: 320px) { ... }` and it will match —
 * measured, not assumed (see the block at `OutputsDock.tsx`'s `asideStyle`,
 * and the browser assertion in `e2e/visual/shellLayout.visual.spec.ts`).
 *
 * ⚠ Use THIS rather than a viewport breakpoint. The dock is 416px at a 1280px
 * viewport and 416px at 3840px, and 280px on a drag at either — so `sm:`/`md:`
 * answer a question about the window that has almost nothing to do with the
 * panel. The conformance guard REDs on viewport prefixes in shell scope for
 * exactly this reason.
 */
export const SHELL_CONTAINER_NAME = 'workspace-shell'

// ───────────────────────────────────────────────────────────────────────────
// 2. SCALES — type, spacing, radius. The shell owns them; children inherit.
// ───────────────────────────────────────────────────────────────────────────

/**
 * DS v5 §2.2 — side panel UI uses ONLY THREE SIZES. These are keys into
 * `src/styles/typography.ts`, which stays the typography authority; this list
 * is the subset the panel is allowed to use, and it is what the conformance
 * guard treats as legal.
 *
 * DS §2.4 is stricter than it is usually quoted: raw sizes AND raw weights are
 * both banned. `panelBody font-semibold` is a violation — the tokens carry
 * their own weight, and needing semibold at 14px means you wanted
 * `panelHeader`.
 *
 * ⚠ FOUR KEYS, STILL THREE SIZES. `panelTabular` (added 4 Sep 2026) is
 * `panelBody`'s size and weight with `tabular-nums` — 12px either way — so the
 * ONLY-THREE-SIZES rule above is unchanged by it. It is listed here because
 * this list is what the conformance guard names as legal, and omitting a token
 * the panel is meant to use would send the next lane to delete it.
 */
export const SHELL_TYPOGRAPHY_KEYS = [
  'panelHeader',
  'panelBody',
  'panelMeta',
  'panelTabular',
  // ⚠ SAME SIZE AS `panelHeader` (14px), a different NAME for a different
  // weight (500 vs 600) — design-audit-20260925 gap TYPE-2. `panelHeader`'s
  // 18 Sep ruling retired the one token that added a genuine fourth SIZE
  // (`reasoningLead`, 18px); this is not that shape, because deriving the
  // rendered sizes still yields exactly {14, 12, 11}.
  'panelQuestion',
] as const
export type ShellTypographyKey = (typeof SHELL_TYPOGRAPHY_KEYS)[number]

/**
 * ⚠⚠ THE INHERITED BASELINE MOVED. READ THIS BEFORE MEASURING ANYTHING.
 *
 * The dock body used to inherit `typography.caption`; it now inherits
 * `typography.panelBody`. Both are 12px, so this reads like a rename — it is
 * not. `caption` is `leading-normal` (1.5) and `panelBody` is `leading-relaxed`
 * (1.625), and **line-height inherits**, so EVERY descendant that does not set
 * its own `leading-*` moved with it. Measured live in Chromium on all four
 * mounted tabs: `outputs-dock-body` computes **12px / 19.5px** where it
 * previously computed 12px / 18px.
 *
 * Second change in the same family: the tab buttons were
 * `caption font-medium` and are now `panelBody`, i.e. **weight 500 → 400**.
 * Narrower glyphs — which means the tab-strip headroom figures recorded in the
 * shell PR were taken at weight 400, and a child measuring against the older
 * numbers will be measuring a different product.
 *
 * Both are DS v5 §2.2/§2.4 corrections and both are INTENDED. `caption` is not
 * in the panel scale at all, and §2.4 forbids weight overrides on panel tokens.
 * They are written down here because they are baked into the re-blessed visual
 * references, and four child lanes are about to start from that baseline: a
 * lane told "nothing moved" would attribute the extra 1.5px of leading to its
 * own change.
 */
export const SHELL_INHERITED_BODY_TYPOGRAPHY: ShellTypographyKey = 'panelBody'

/**
 * DS v5 §4.1 — the eleven-step spacing scale, in px.
 *
 * ⚠ These are NOT reachable from a Tailwind utility today: `brand.css` defines
 * them as `--space-*` custom properties and `tailwind.config.js` never extends
 * `theme.spacing`, so Tailwind's DEFAULT scale is in force and admits the
 * 2/6/10/14px half-steps this scale excludes. Wiring `theme.spacing` is the
 * WRONG fix — in Tailwind 3 `width`/`height`/`size`/`inset` derive from it, so
 * replacing it silently deletes ~588 sizing utilities including the product's
 * standard 14px icon (`w-3.5`, 179 uses), with no build error. The correct
 * mechanism is replacing the top-level `padding`/`margin`/`gap`/`space` keys.
 * That is a separate, harness-gated change; it is NOT done here.
 *
 * What IS done here: this array is the guard's vocabulary, so shell scope is
 * held to the scale even while the rest of the tree cannot be.
 */
export const SHELL_SPACING_SCALE_PX = [4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64] as const

/**
 * The Tailwind spacing steps that resolve to an on-scale px value
 * (`n × 4px`). DERIVED from `SHELL_SPACING_SCALE_PX`, so it cannot drift from
 * it: `p-3` → 12px → on scale; `p-2.5` → 10px → off scale.
 */
export const SHELL_SPACING_STEPS: readonly string[] = SHELL_SPACING_SCALE_PX.map(px =>
  String(px / 4),
)

/**
 * DS v5 §6.2 border radius, in px, with §6.2's explicit panel override:
 *
 *   - `panelCard`  12px — cards INSIDE a panel. The dock is a panel.
 *   - `standalone` 20px — standalone surfaces: the dock's own outer shell,
 *                         large panels, conversation blocks.
 *
 * The distinction is the whole point and it is routinely lost: a child that
 * reaches for the standalone radius inside the panel makes the dock look like
 * a stack of floating cards rather than one surface with sections in it.
 *
 * Shared `rounded-lg` takes its 14px radius from `styles/brand.css`.
 * The shell uses the surface-specific values below.
 */
export const SHELL_RADIUS_PX = {
  /** Inputs, small buttons. DS `sm`. */
  input: 8,
  /** Cards inside the panel. DS `md`. THIS is the in-panel default. */
  panelCard: 12,
  /** The dock's outer shell and other standalone surfaces. */
  standalone: 20,
  /** Pills and round buttons. DS `pill`. */
  pill: 999,
} as const

// ───────────────────────────────────────────────────────────────────────────
// 3. THE SURFACE REGISTRY — scroll and padding declared IN THE TYPE SYSTEM
// ───────────────────────────────────────────────────────────────────────────

/**
 * Who owns the scroll container for a surface.
 *
 *  - `'shell'` — the shell's body element scrolls. The surface renders plain
 *    content and MUST NOT contain an `overflow-y-auto` of its own; nesting a
 *    scroller inside the shell's scroller doubles the gutter and produces two
 *    scrollbars, which is exactly the defect Journey shipped.
 *  - `'self'`  — the surface owns its scroll. The shell hands it
 *    `flex-1 min-h-0` and NO overflow and NO padding.
 *
 * `'self'` is not a preference, it is a requirement for a surface whose
 * scrolling is a DIFFERENT KIND: Olumi's thread is bottom-anchored with a
 * stick-to-bottom threshold (`useSmartScroll`), while Analysis and Model are
 * top-anchored. A shell that owned scroll uniformly would break Olumi.
 */
export type ShellScrollOwner = 'shell' | 'self'

/** Who applies the gutter. Mirrors `ShellScrollOwner`; they must not double up. */
export type ShellPaddingOwner = 'shell' | 'self'

export interface WorkspaceSurfaceDescriptor {
  /** The tab id. Note `'diagnostics'` is the tab everyone CALLS "Model". */
  readonly id: OutputTab
  /** The user-visible label. */
  readonly label: string
  readonly laneLabel?: string
  /** REQUIRED. See `ShellScrollOwner`. */
  readonly scroll: ShellScrollOwner
  /** REQUIRED. See `ShellPaddingOwner`. */
  readonly padding: ShellPaddingOwner
  /**
   * REQUIRED. Whether this surface is offered as a top-level tab at all.
   *
   * `false` means the capability is not mounted for users — it is NOT a
   * feature flag and must not become one. A surface is hidden here only when
   * showing it would advertise something the product cannot honour.
   */
  readonly presentedAsTab: boolean
  /** Why, in one line, when `presentedAsTab` is false. Empty otherwise. */
  readonly hiddenReason: string
  /**
   * REQUIRED. Which surface-level bar, if any, the SHELL renders into its
   * reserved footer region for this surface.
   *
   * The shell owns the footer region; a surface never pins its own bar with
   * `sticky bottom-0` inside the scrolling body, because that covers whatever
   * the shell rendered below it. But a bar that carries a stale warning and
   * the surface's only re-run control also cannot simply be dropped into the
   * end of a long scrolling list, where it lands several screens below the
   * fold. Declaring it here is how a surface asks the shell to host it.
   *
   * ⭐ THIS FIELD IS THE CANONICAL OWNER OF "WHAT DOES THE SHELL PUT UNDER THIS
   * SURFACE", AND IT IS THE ANSWER TO A RECURRING SHAPE, NOT A ONE-OFF. Both
   * values exist because a control the user needs lives inside
   * `OutputsDock`'s `results` render branch — `{effectiveActiveTab ===
   * 'results' && …}` — and is therefore UNMOUNTED, not merely hidden, on every
   * other surface:
   *
   *   'reanalyse' — the Model surface had no re-run control at all, because
   *                 `AnalysisFooter` mounts on `results` only.
   *   'readiness' — the Olumi surface had no statement of WHY the run is
   *                 blocked, because the pre-analysis footer mounts on
   *                 `results` only. That mattered more than it sounds: the
   *                 blocked footer's own copy says *"Ask in the chat what they
   *                 need"*, and acting on it fronts the Olumi tab, which takes
   *                 the sentence and the Analyse control off screen. The
   *                 instruction destroyed its own context.
   *
   * ⚠ WHY THE FIX IS A FOOTER DECLARATION AND NOT A MOUNT CHANGE. Making the
   * `results` subtree survive a tab switch (as Olumi's does) would preserve its
   * STATE and change nothing a user can see — a CSS-hidden subtree is still
   * invisible. And Olumi's mount is not the anomaly to copy in the other
   * direction: it is deliberate and load-bearing (`OutputsDock.tsx`'s wrapper
   * comment; `OlumiTabBody`'s guidance-store callbacks are registered with no
   * cleanup precisely because it stays mounted). The asymmetry is fine. What
   * was missing was a way for the surface the user is SENT TO to carry the fact
   * they were sent to ask about.
   */
  /*
   *   'reanalyseAfterFirstRun' — `ReanalyseBar`, but ONLY once a run has
   *                 completed (26 Sep 2026, design audit §2 item 6 / register
   *                 row #31). Before the first run the Reasoning surface's own
   *                 body carries the run control ("Run the analysis",
   *                 `analysis-new-status-pre-run-act`, gate-aware and absent
   *                 when the run would be refused), and the bar's never-run
   *                 state ("This model has not been analysed yet." +
   *                 "Analyse") was a SECOND Run button on the same screen —
   *                 served at `853feeb7`: "Run the analysis" at y 238 and a
   *                 footer "Analyse" at y 689. Same bar, same handler, same
   *                 gate after the first run; so still no second run
   *                 authority, only one fewer button before it.
   */
  readonly footerBar: 'none' | 'reanalyse' | 'reanalyseAfterFirstRun' | 'readiness'
  /**
   * OPTIONAL. The surface exists only on the olumi-core lane (`VITE_OLUMI_CORE=1`): the team's panels. It is a row in this Record
   * so the type forces its scroll and padding, but `presentedSurfaces()` (the strip every other build lays out, bounded by
   * `MAX_PRESENTED_SURFACES`) leaves it out; `presentedSurfacesWithLane()` adds it back for the lane, whose strip is bounded
   * after the CEE-only rows are removed (`coreLaneStrip` in shell-conformance).
   */
  readonly laneOnly?: boolean
}

/**
 * Every surface the dock can host.
 *
 * ⭐ THE MECHANISM: this is a `Record` over the `OutputTab` UNION with
 * `scroll` and `padding` REQUIRED. Adding a tab id to `OutputTab` without
 * adding a row here is a TYPE ERROR, and adding a row without declaring how it
 * scrolls is a TYPE ERROR. That is stronger than any guard, and it replaces
 * `effectiveActiveTab === 'results' || effectiveActiveTab === 'olumi' ? … : …`
 * — a ternary on tab id that decided between two incompatible layout models
 * and gave every NEW tab the wrong one silently.
 *
 * ⚠ IDENTITY TRAP, kept from `getOutputTabsForParity`: the tab a user calls
 * "Model" has id `'diagnostics'`. There is no tab whose id is `'model'`. A
 * spec that queries `'model'` binds to nothing and passes vacuously.
 */
export const WORKSPACE_SURFACES: Record<OutputTab, WorkspaceSurfaceDescriptor> = {
  olumi: {
    id: 'olumi',
    label: 'Olumi',
    // `AnalysisReadinessBar` — the pre-run readiness statement, carried to the
    // surface the blocked footer's own copy sends the user to. Renders null
    // unless the Analysis surface would be showing its pre-run panel for the
    // same store state, so it makes no claim Analysis is not already making.
    // After the first Run the dock's `readiness` arm mounts `ReanalyseBar`
    // instead (R3 journey step 5: an Accept here left no Re-run control).
    footerBar: 'readiness',
    // Bottom-anchored conversation with its own stick-to-bottom threshold.
    scroll: 'self',
    padding: 'self',
    presentedAsTab: true,
    hiddenReason: '',
  },
  results: {
    id: 'results',
    label: 'Analysis',
    // The Analysis surface has its own always-visible `AnalysisFooter`, which
    // is already a flex sibling of its scroller and owns stale + Rerun there.
    footerBar: 'none',
    // The Analysis body manages its own scroller so the pre-run readiness
    // layout can be a full-height flex column rather than a scrolling list.
    scroll: 'self',
    padding: 'self',
    presentedAsTab: true,
    hiddenReason: '',
  },
  /**
   * TEMPORARY comparison surface (Paul, 27 Aug 2026) — "Analysis (New)".
   *
   * A SECOND, SEPARATE Analysis tab rendering the SAME analysis run through a
   * reasoning-led IA (Key insights · Strengthen the reasoning · Drivers and
   * dynamics · Uncertainty and gaps), so the existing Analysis surface and this
   * one can be compared directly on one scenario. `results` above is UNCHANGED
   * as a SURFACE; this row was purely additive.
   *
   * ⚠ ITS DEFAULT-TAB CLAUSE IS SUPERSEDED — TWICE. This header used to end
   * *"`results` … stays the default tab"*. Paul's 9 Sep 2026 ruling moved the
   * default to THIS surface (`analysisNew`); the 25 Sep design prototype and
   * Paul's 26 Sep instruction to complete it moved it again, to `olumi` (see
   * `DEFAULT_WORKSPACE_SURFACE`). The sentence is corrected rather than
   * deleted, because a reader who remembers either old rule needs to see that
   * it moved and when.
   *
   * Sits directly after `results` so the two surfaces under comparison are
   * adjacent in the strip — the same placement rule the retired 'Alt view'
   * comparison tab used (PR #673). Unflagged, per the standing no-dark-launch
   * ruling: a flag here would add a second posture to reason about for a
   * surface whose whole purpose is to be looked at.
   *
   * `footerBar: 'reanalyse'` DELIBERATELY. The Rerun control and the stale
   * warning are then rendered BY THE SHELL, from the SAME `handleRunAnalysis`
   * the Model surface uses — so this experiment introduces no second run
   * authority and no second staleness owner. `AnalysisFooter` mounts on the
   * `results` branch only, so without this declaration the surface would have
   * no re-run control at all, which is the exact defect this field exists to
   * fix.
   *
   * `scroll`/`padding: 'self'` because the surface owns a narrower inner
   * content measure than the shell gutter provides (the dock's outer width is
   * unchanged — see the width note in `AnalysisNewTabBody.tsx`).
   */
  analysisNew: {
    id: 'analysisNew',
    label: 'Reasoning',
    laneLabel: 'Check',
    // ONE pre-run Run control on this surface: its body's "Run the analysis".
    // The shell's Rerun bar joins it only after the first run — see
    // `footerBar`'s 'reanalyseAfterFirstRun' note. (Was 'reanalyse' until
    // 26 Sep 2026, which put a second "Analyse" in the footer pre-run.)
    footerBar: 'reanalyseAfterFirstRun',
    scroll: 'self',
    padding: 'self',
    presentedAsTab: true,
    hiddenReason: '',
  },
  compare: {
    id: 'compare',
    label: 'Compare',
    footerBar: 'none',
    scroll: 'shell',
    // `self`: the body takes Reasoning's own measure (px-4, 440px line length), so the two tabs read as one panel.
    padding: 'self',
    // ⭐ RULING (30 Sep 2026, SC-24 v3 — ChatGPT #75 5917800777, DL lease #75 5917856638): Compare is its OWN
    // tab again, as previous Run vs this Run. It supersedes the 18 Aug hide (Fable), whose two reasons no longer
    // hold: the body no longer reads browser history that needs a `userId` (it renders the comparison CEE
    // produced for the analysis on screen, via `displayedRunDeltaView.ts`), and it no longer competes with
    // Analysis for the same question (Analysis ranks options; Compare says what changed between two Runs).
    // Reasoning keeps a one-line receipt that opens it. The old browser-derived body (`CompareTabBody`,
    // `deriveRunPairComparison`, `leaderClaim`, `deriveTransitions`) is off the path; its retirement is separate.
    // 20 Oct 2026: moved into Reasoning for a day, then back (Paul: "This panel is huge … overloading the Reasoning tab").
    // On the olumi-core lane, OutputsDock presents Compare once two approved versions are available.
    presentedAsTab: true,
    hiddenReason: '',
  },
  diagnostics: {
    id: 'diagnostics',
    label: 'Model',
    // `ReanalyseBar` — this surface's ONLY stale warning and ONLY re-run
    // control. `AnalysisFooter` mounts on the `results` branch only, so
    // nothing else here offers a Rerun.
    footerBar: 'reanalyse',
    scroll: 'shell',
    padding: 'self',
    presentedAsTab: true,
    hiddenReason: '',
  },
  /**
   * THE TEAM TAB (olumi-core lane only; design plan TEAM-PANELS-PLAN r2, 1 Nov 2026). The team journey in one place: who is here,
   * your private view, the reveal, where you differ, evidence, the commitment and its outcome. `laneOnly`: no other build has it.
   * A column of panels in the shell's scroller and gutter.
   */
  team: {
    id: 'team',
    label: 'Team',
    footerBar: 'none',
    scroll: 'shell',
    padding: 'shell',
    presentedAsTab: true,
    hiddenReason: '',
    laneOnly: true,
  },
  /**
   * LANE C (S4, 27 Nov): STRESS-TEST (TT-stress, docs/Design/system/s7-faces-and-charts.md). One manipulation: step a figure Core names as a
   * driver between its lower values, as saved and its higher values; only Core's computed readings are drawn (src/olumiView/v12/tools/StressTest.tsx).
   * `laneOnly`: the olumi-core lane's tool; padding `self` like Compare (the body takes the Compare tab's measure).
   */
  stress: {
    id: 'stress',
    label: 'Stress-test',
    footerBar: 'none',
    scroll: 'shell',
    padding: 'self',
    presentedAsTab: true,
    hiddenReason: '',
    laneOnly: true,
  },
  journey: {
    id: 'journey',
    label: 'Journey',
    footerBar: 'none',
    scroll: 'shell',
    padding: 'shell',
    // ⭐ RULING (Paul, 17 Aug 2026): Journey stays hidden until it is a real
    // mounted capability. It was measured DARK end to end — its flag is absent
    // and, under a diagnostic override, the event feed stays empty after a full
    // journey: two independent breaks. A tab that opens onto nothing is the
    // Research-CTA defect in another costume — the product advertising an
    // action that terminates in nothing. It also cost a fifth of the tab strip
    // at the width where the strip is tightest.
    presentedAsTab: false,
    hiddenReason: 'Dark capability — empty event feed even under a flag override (Paul, 17 Aug 2026)',
  },
}

/**
 * Left-to-right order of the tab strip. Olumi leads by product decision.
 *
 * ⚠ THIS IS AN ORDERING HINT, NOT THE MEMBERSHIP LIST — and the distinction is
 * the whole point. It was originally a plain array that `presentedSurfaces()`
 * mapped over, which made it a hand-maintained mirror of the Record's keys
 * inside the file written to abolish hand-maintained mirrors. Proven by
 * mutant: a surface marked `presentedAsTab: true` in the Record but omitted
 * here rendered NOWHERE, with tsc clean and the whole guard suite green, and
 * `MAX_PRESENTED_SURFACES` defeated because the count was taken from this
 * array rather than from the Record.
 *
 * Membership now comes from `WORKSPACE_SURFACES` — the type-checked source of
 * truth — and this only sorts it. An id missing from here still renders, at
 * the end, and the conformance guard REDs on the mismatch so the ordering gets
 * fixed deliberately rather than a surface disappearing silently.
 */
export const WORKSPACE_SURFACE_ORDER: readonly OutputTab[] = [
  'olumi',
  'results',
  // Directly after 'results' so the two surfaces under comparison are adjacent
  // in the strip (Paul, 27 Aug 2026 — the same placement rule the retired
  // 'Alt view' comparison tab used).
  'analysisNew',
  'compare',
  'stress', // lane C (S4, 27 Nov): Stress-test, beside Compare
  'diagnostics',
  'team',
  'journey',
]

/**
 * THE SURFACE A SESSION OPENS ON WHEN NOBODY HAS CHOSEN ONE.
 *
 * ⭐⭐ NOW **OLUMI** (26 Sep 2026) — AND THE RULING IT SUPERSEDES IS KEPT BELOW.
 *
 *  - SUPERSEDED — RULING (Paul, 9 Sep 2026): *"a fresh, unchosen session lands
 *    on Reasoning"*. It previously landed on Analysis — measured on the
 *    deployed build, where `outputs-dock-tab-results` carried
 *    `aria-selected="true"` for a fresh individual — and Analysis is the
 *    surface ruled OUT of scope for this work.
 *  - CURRENT — the 25 Sep 2026 design prototype (the locked canvas visual
 *    contract, `olumi-canvas-visual-contract.html`: `.panel-tabs` opens with
 *    `<button class="active">Olumi</button>`), which Paul on 26 Sep asked us to
 *    complete. The newer, explicit instruction wins. Measured on served
 *    `853feeb7` (design audit 26 Sep, register row #31): the dock opened on
 *    Reasoning with TWO pre-run Run buttons; on Olumi the first screen carries
 *    exactly one ("Analyse first pass", `analysis-readiness-bar-analyse`).
 *
 * Why NOT Analysis still holds: that surface stays out of scope. The 9 Sep
 * ruling's second half — Default ≠ override — is unchanged and is the three
 * NOTs below.
 *
 * ⚠⚠ READ THE THREE THINGS THIS IS NOT, BECAUSE THE DOCK HELD **EIGHT**
 * `'results'` LITERALS AND ONLY SOME OF THEM MEANT "the default".
 *
 *  1. NOT `useUIStore.activeOutputTab`'s initial value (`uiStore.ts`), which is
 *     still `'results'` and is deliberately untouched: it is a GLOBAL consumed
 *     by `FloatingOlumiPanel`'s yield gate and `CompareTabBody`, and neither of
 *     those distinguishes `results` from `analysisNew` — both ask only whether
 *     the tab is `olumi` / `compare`. On a fresh mount the dock therefore paints
 *     the default while that global still reads `results`.
 *     ⚠ RE-DERIVED 26 Sep 2026, because the default is now `olumi` — exactly
 *     the value the yield gate DOES ask about, so "harmless because it cannot
 *     tell results from analysisNew" no longer covers it. The gate reads the
 *     dock's PERSISTED tab first (`readPersistedActiveDockTab`) and the global
 *     only when nothing is persisted; `useDockState` writes the painted tab to
 *     sessionStorage in its first effect, and the dock's close-effect retires
 *     an open floating panel whenever the docked Olumi tab is showing. So the
 *     divergence is bounded to the frames before that first effect, and the
 *     global stays untouched for the same reason as before (it is not the
 *     default; changing it moves every consumer at once). The served-style
 *     measurement in the PR samples the floating panel through landing.
 *  2. NOT `RightPanelMode` (`uiStore.ts:39`), whose `'results'` names the
 *     PERSISTENT RIGHT-SIDE REGION — a different union that has no
 *     `analysisNew` member at all. `openRightPanel('results')` means "the dock
 *     owns the slot", never "front the Analysis tab", and the two calls in
 *     `OutputsDock` that use it are untouched for that reason.
 *  3. NOT an override. A restored tab, an explicit click, a `?tab=` deep link
 *     and a deliberate `forceActivateOutputTab` all outrank this constant.
 *     Default ≠ override — that clause is the ruling's second half.
 *
 * A DECLARATION, NOT A MIRROR: `OutputsDock` imports this rather than repeating
 * a literal, so the sites that genuinely mean "the default" move together and a
 * mutant here bites all of them at once.
 */
export const DEFAULT_WORKSPACE_SURFACE: OutputTab = 'olumi'

/**
 * ⚠ THE UNFLAGGED LANDING — NEEDED THE MOMENT THE DEFAULT BECAME OLUMI.
 *
 * While the default was `analysisNew` it was ALSO the safe fallback, because
 * Reasoning is unflagged by ruling. Olumi is not: it exists only under
 * `aiPanelV2`. Two sites in `OutputsDock` relied on "the default is always
 * showable and is never Olumi", and both broke silently with the new default
 * (caught by the reader set, 26 Sep 2026):
 *   - the one-time flag guard sent a void persisted tab to the default — an
 *     unpresented tab when `aiPanelV2` is off;
 *   - the float-out swap target (`lastNonOlumiTabRef`) started as the default,
 *     so a fresh session's float-out swapped Olumi for Olumi and the floating
 *     panel yielded to it — the user saw nothing
 *     (`OutputsDock.conversationSingleton.spec.tsx`).
 * This names the surface both need: showable under every flag posture and
 * never Olumi.
 */
export const UNFLAGGED_FALLBACK_SURFACE: OutputTab = 'analysisNew'

/**
 * The number of tabs the strip is currently asked to lay out.
 *
 * ⚠ THIS IS A RECORDED LITERAL, NOT A DERIVATION, AND THAT IS DELIBERATE —
 * the header of this file bans hand-maintained mirrors, so the exception needs
 * its reason stated. Setting it to `presentedSurfaces().length` would make
 * shell-conformance's *"the strip never has to lay out more than the recorded
 * maximum"* a tautology: it could never RED, because the budget would move to
 * meet whatever the Record said. A guard that agrees with itself is worse than
 * no guard. So the number stays written down, the conformance case asserts
 * EQUALITY against the Record, and any change to the presented set — a surface
 * added OR one hidden — must be re-recorded here deliberately.
 *
 * ⚠ The prose here used to say *"a sixth surface REDs"* while the value was 4;
 * it was written when five surfaces were presented and was never re-read. Do
 * not restate the count in words. Derive it: `presentedSurfaces().length`.
 *
 * Was 4 until 18 Aug 2026; 3 since Compare's row was hidden by contract; 4
 * again since 27 Aug 2026, when the temporary 'Analysis (New)' comparison
 * surface was added beside Analysis. 5 since 30 Sep 2026, when Compare's row
 * came back as previous Run vs this Run (SC-24 v3, ChatGPT #75 5917800777;
 * lease DL #75 5917856638). Re-record it here in the same change, deliberately.
 */
export const MAX_PRESENTED_SURFACES = 5

/**
 * The olumi-core lane's strip: every presented surface but the CEE-only Lenses, plus the lane's own Team and its Model drawn from the View
 * (DL 4 Nov, R2: Paul's staging has the Model tab). Recorded, not derived, like the strip's maximum; the dock is a vertical rail, and
 * `scripts/olumi-core/two-people.mjs` witnesses every lane tab inside it at 1280 and 1440. Re-record it here in the same change.
 */
// 7 since lane C (S4, 27 Nov) added Stress-test; re-recorded here, and witnessed in the lane's 1232/1.33 captures.
export const MAX_LANE_PRESENTED_SURFACES = 7

/**
 * The surfaces offered as tabs, in strip order.
 *
 * Flag state still applies on top of this (Olumi and Compare are flagged);
 * `presentedAsTab: false` is the stronger statement and is not a flag — a
 * surface hidden here stays out of the strip with its flag ON, which is what
 * the Compare row is a live test of (`journey`'s flag is absent, so it could
 * never distinguish the two).
 */
export function presentedSurfaces(): WorkspaceSurfaceDescriptor[] {
  return presentedSurfacesWithLane().filter(s => s.laneOnly !== true)
}

/** Every surface offered as a tab on SOME build, in strip order, including the ones only the olumi-core lane has (`laneOnly`). */
export function presentedSurfacesWithLane(): WorkspaceSurfaceDescriptor[] {
  // Iterate the RECORD (membership), then sort by ORDER (presentation). An id
  // absent from ORDER sorts last rather than vanishing — see ORDER's header.
  const rank = (id: OutputTab) => {
    const i = WORKSPACE_SURFACE_ORDER.indexOf(id)
    return i === -1 ? Number.MAX_SAFE_INTEGER : i
  }
  return (Object.keys(WORKSPACE_SURFACES) as OutputTab[])
    .map(id => WORKSPACE_SURFACES[id])
    .filter(s => s.presentedAsTab)
    .sort((a, z) => rank(a.id) - rank(z.id))
}

/**
 * The descriptor for a tab id, with a documented fallback.
 *
 * The shell indexes `WORKSPACE_SURFACES[activeTab]` to derive its body layout.
 * The reviewer found no reachable path that supplies an unknown id — but the
 * old tab-id ternary DEGRADED to an empty-ish body where a bare index THROWS,
 * and a render-time throw in the shell takes the whole dock down. One line
 * removes the class of failure rather than arguing about its reachability.
 */
export function surfaceFor(tab: OutputTab | string, coreLane = false): WorkspaceSurfaceDescriptor {
  const surface = WORKSPACE_SURFACES[tab as OutputTab] ?? WORKSPACE_SURFACES.results
  // The View Model tab has its own gutter. The older Model body uses the shell's.
  return surface.id === 'diagnostics' && !coreLane ? { ...surface, padding: 'shell' } : surface
}

// ───────────────────────────────────────────────────────────────────────────
// 4. DERIVED LAYOUT — the shell's body classes come from the declaration
// ───────────────────────────────────────────────────────────────────────────

/**
 * The class list for the shell's body element, for a given surface.
 *
 * DERIVED FROM THE DECLARATION, so the layout model a surface gets is the one
 * it asked for, and a new surface gets whatever it declared rather than
 * whatever the ternary's else-branch happened to be.
 */
export function shellBodyClassName(surface: WorkspaceSurfaceDescriptor): string {
  const base = 'flex-1 min-h-0'
  if (surface.scroll === 'self') {
    // The shell reserves the space and gets out of the way. No overflow, no
    // padding — the surface owns both.
    return `${base} flex flex-col overflow-hidden`
  }
  const gutter = surface.padding === 'shell' ? 'px-3 py-3 space-y-4' : ''
  return `${base} olumi-scrollbar overflow-y-auto ${gutter}`.trim()
}
