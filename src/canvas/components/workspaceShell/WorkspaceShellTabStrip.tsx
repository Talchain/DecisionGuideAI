/**
 * The right-hand dock's tab strip. Owned by the shell; no child may render a
 * tab or add a control to this row.
 *
 * ── THE OVERFLOW DEFECT, AND WHY THE OBVIOUS FIX IS WRONG ─────────────────
 * The buttons carried `flex-1` but no `min-w-0` and no truncation, so their
 * default `min-width: auto` floored each one at min-content and `flex-basis:0`
 * never bit. The `<nav>` shrank; its children did not; they spilled under the
 * sibling controls.
 *
 * The obvious fix — `truncate` on the BUTTON — silently deletes protected
 * content. Each button holds the label AND, trailing it, the three-state
 * freshness icon and the factors-to-verify badge. `truncate` is
 * `overflow:hidden` on the button, and because the text sits in a nested span
 * there is no ellipsis either: it just clips, and what it clips first is the
 * trailing affordances. That would remove the CANNOT-CONFIRM state (leaving
 * the product asserting a freshness it cannot confirm) and the Model tab's
 * provenance badge — two of the six protected items, killed by a layout fix.
 *
 * So the rule is split by element:
 *   - `min-w-0` on the BUTTON, so `flex-basis: 0` finally bites;
 *   - `truncate` on the LABEL SPAN ONLY, so the label ellipsises;
 *   - `shrink-0` on the freshness icon and the verify badge, so they are the
 *     last things to give up space rather than the first;
 *   - `title` with the full label, so an ellipsised tab is still identifiable.
 *
 * A class-presence spec passes on the broken implementation, so it is not the
 * mechanism. The mechanism is the visual-regression harness: the label must
 * ellipsise AND the two protected testids must be painted with a non-zero box.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Hover, HoverButton } from '../../../olumiView/look/Hover'
import { OkIcon, type IconId } from '../../../olumiView/look/icons'
import { TAB_COUNT_CLASS, useLaneTabCount } from '../../../olumiView/shell/tabCounts'
import type { OutputTab } from '../../../stores/uiStore'
import { typography, lookType } from '../../../styles/typography'
import { VersionsTrigger } from '../../versions/VersionsTrigger'
import { usePanelWidth } from './usePanelWidth'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { HIT_44 } from '../../../styles/hitArea'
import { SELECTED } from '../../../styles/selected'
import {
  SHELL_TAB_HEIGHT_PX,
  SHELL_TABSTRIP_COMPACT_BELOW_PX,
  SHELL_TABSTRIP_HEIGHT_PX,
  SHELL_TABSTRIP_INSPECT_IN_ROW_FROM_PX,
  type WorkspaceSurfaceDescriptor,
} from './shellContract'

/**
 * The shared class for the row's icon controls. Named once because the row's
 * controls have to read as one set — a control that self-styles differently
 * looks like a button that lost its styling.
 */

const rowIconControl = (lane: boolean) =>
  `inline-flex items-center justify-center ${lane ? 'w-7 h-7' : 'w-6 h-6'} rounded border border-field ` +
  `${lane ? lookType.controlCompact : /* @look-type-older */ typography.panelMeta} text-text-header hover:bg-panel shrink-0 ${HIT_44}`

/**
 * The DOM id of a dock tab, and of the panel they all control. Both halves of
 * the `aria-controls` / `aria-labelledby` pair are built from THIS function, so
 * the two can never drift into naming different elements — the failure mode a
 * hand-written pair invites (CLAUDE.md trap 12).
 *
 * The rail's tabs (rendered by `OutputsDock` when the dock is collapsed) build
 * their ids from `railTabDomId` instead. The two strips never co-render, but
 * they are given distinct id-spaces anyway: a duplicate id is invisible to
 * every test that queries by testid and silently breaks the one thing these
 * attributes exist to do.
 */
export const tabDomId = (id: OutputTab): string => `outputs-dock-tab-${id}`
export const railTabDomId = (id: OutputTab): string => `outputs-dock-rail-tab-${id}`
export const DOCK_PANEL_DOM_ID = 'outputs-dock-panel'

/**
 * v10 review item 8: on the olumi-core lane an unselected dock tab is its icon alone (a light Tip and an accessible name), the selected tab
 * icon plus word. Same icon map as the collapsed rail in `OutputsDock`; Olumi keeps its own mark.
 */
export const LANE_TAB_ICON: Readonly<Record<OutputTab, IconId>> = {
  results: 'tab-analysis',
  analysisNew: 'tab-reasoning',
  compare: 'tab-compare',
  journey: 'tab-journey',
  team: 'team',
  stress: 'tab-stress', // lane C (S4, 27 Nov)
  diagnostics: 'tab-model',
  olumi: 'olumi-mark',
}

/** The accessible name shared by both strips. Written once, used by both. */
export const DOCK_TABLIST_LABEL = 'Outputs sections'

/**
 * The WAI-ARIA tabs keyboard model, shared by the expanded strip and the rail.
 *
 * Left/Right (plus Home/End) move focus AND selection, wrapping at both ends —
 * the same contract `HeroLensTabs` already implements for the analysis lens
 * switcher. Returns the surface to front, or `null` when the key is not one
 * this pattern owns.
 *
 * ⚠ IT RETURNS `null` RATHER THAN DEFAULTING TO A TAB, and that is the whole
 * discrimination. A handler that answered "some tab" for every keystroke would
 * satisfy an arrow-key test and destroy ordinary typing on the strip; the
 * suite's opposite-direction twin pins that an unrelated key is inert.
 */
export function nextTabForKey<T extends { id: OutputTab }>(
  surfaces: readonly T[],
  activeTab: OutputTab,
  key: string,
): T | null {
  if (surfaces.length === 0) return null
  const current = surfaces.findIndex(s => s.id === activeTab)
  // An active tab that is not in the strip is not a position to step from.
  // Home/End are still well-defined, so they are answered before this bails.
  switch (key) {
    case 'Home':
      return surfaces[0] ?? null
    case 'End':
      return surfaces[surfaces.length - 1] ?? null
    case 'ArrowRight':
    case 'ArrowLeft': {
      if (current < 0) return null
      const step = key === 'ArrowRight' ? 1 : -1
      const next = (current + step + surfaces.length) % surfaces.length
      return surfaces[next] ?? null
    }
    default:
      return null
  }
}

export interface WorkspaceShellTabStripProps {
  /** Presented surfaces, already filtered by flags, in strip order. */
  surfaces: readonly WorkspaceSurfaceDescriptor[]
  activeTab: OutputTab
  onTabClick: (tab: OutputTab) => void
  isOpen: boolean
  onToggleOpen: () => void
  expertMode: boolean
  onToggleExpertMode: () => void
  /** Analysis freshness: show an icon at all. */
  showResultsFreshnessIcon: boolean
  /** Analysis freshness: stale (true) vs cannot-confirm (false). */
  resultsStale: boolean
  /** Model provenance: number of factors awaiting verification. */
  factorsToVerify: number
  /**
   * A5: whether any analysis run has EVER completed for this model. Optional,
   * defaulting to `true` — the same defensive default
   * `classifyFreshnessForDisplay`'s own `hasCompletedFirstRun` parameter
   * uses — so every existing mount keeps today's behaviour exactly until it
   * threads the real store value.
   *
   * Both freshness icons assert something about "this analysis": stale says
   * it changed, cannot-confirm says its currency is unknown. Neither is true
   * of a model with no analysis to have a currency — the audit's measured
   * glyph, "Cannot confirm whether this analysis is current.", was shown for
   * a never-run model. `false` suppresses BOTH icons rather than picking a
   * third, invented claim.
   */
  hasCompletedFirstRun?: boolean
  /**
   * The V2 prototype's tab-bar ⓘ, "Inspect this analysis" (`data-action="about"`):
   * front the Reasoning tab and open "About this analysis". Shown only when it
   * can do that: the handler is wired, the Reasoning surface is in the strip,
   * and a run has completed (About states nothing pre-run, so the control would
   * open nothing).
   */
  onInspectAnalysis?: () => void
}

/** The ⓘ's name, its tooltip and its overflow-menu label: one string, the prototype's. */
export const INSPECT_ANALYSIS_LABEL = 'Inspect this analysis'

/**
 * The collapse control.
 *
 * It rendered the bare ASCII characters `>` / `<` as its glyph. A text
 * character is not an icon: it inherits text metrics, it does not align with
 * the icon controls beside it, and it reads to a screen reader as punctuation
 * where the row's other controls read as buttons. The `aria-label` was already
 * correct — only the glyph was wrong.
 */
function CollapseControl({ isOpen, onToggle }: { isOpen: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={rowIconControl(isOlumiCoreLane())}
      aria-label={isOpen ? 'Collapse outputs dock' : 'Expand outputs dock'}
      data-testid="dock-collapse-control"
    >
      <OkIcon id="collapse-dock" variant={isOpen ? undefined : 'alt'} decorative inherit />
    </button>
  )
}

/** The strip shown when the dock is collapsed to its rail: nothing but the control. */
export function WorkspaceShellCollapsedStrip({ onToggleOpen }: { onToggleOpen: () => void }) {
  return (
    <div className="flex items-center justify-end px-2 py-2">
      <CollapseControl isOpen={false} onToggle={onToggleOpen} />
    </div>
  )
}

/**
 * The compact-width overflow control (design-audit-20260925, gap NARROW-1).
 *
 * Below `SHELL_TABSTRIP_COMPACT_BELOW_PX` there is no row width left for
 * VersionsTrigger and the expert-mode toggle beside four tabs, so both fold
 * into this single control instead of wrapping the strip into a 2×2 grid.
 * Neither control is DROPPED — the gap's own truth-risk requirement is that
 * both stay reachable, not merely reachable via some other screen — so this
 * is a real menu: a keyboard-reachable trigger with an accessible name,
 * opening a panel that holds both controls unchanged, closed by Escape or by
 * clicking outside it.
 */
function TabStripOverflowMenu({
  expertMode,
  onToggleExpertMode,
  onInspectAnalysis,
}: {
  expertMode: boolean
  onToggleExpertMode: () => void
  onInspectAnalysis?: () => void
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const menuId = useId()

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }, [])

  // Clicking outside the open menu closes it, the same dismissal every other
  // popover on the panel already gives a pointer user.
  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target)) return
      close(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open, close])

  return (
    /* ⭐ A DISCLOSURE, NOT AN ARIA MENU (review 5833758302, option a). The
       keyboard contract lives on the WRAPPER, so it holds wherever focus is —
       on the trigger or on either control inside: Escape closes and returns
       focus to the trigger; focus leaving the wrapper closes it. */
    <div
      ref={wrapperRef}
      className="relative shrink-0"
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          close(true)
        }
      }}
      onBlur={event => {
        const next = event.relatedTarget as Node | null
        if (open && (next === null || !wrapperRef.current?.contains(next))) close(false)
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={rowIconControl(false)}
        aria-label="More controls"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid="dock-overflow-trigger"
      >
        <OkIcon id="more" decorative inherit />
      </button>
      {open && (
        <div
          id={menuId}
          data-testid="dock-overflow-menu"
          className="absolute right-0 top-full mt-1 z-20 flex flex-col gap-1 p-1 rounded border border-field bg-panel shadow-md"
        >
          {onInspectAnalysis && (
            <button
              type="button"
              onClick={() => {
                close(false)
                onInspectAnalysis()
              }}
              className={`${typography.panelBody} inline-flex items-center gap-2 px-3 py-2 rounded-md border border-field text-text-light hover:border-info hover:text-info w-full justify-start transition-colors`}
              data-testid="dock-inspect-analysis"
            >
              <OkIcon id="inspect" size={14} decorative inherit />
              {INSPECT_ANALYSIS_LABEL}
            </button>
          )}
          <VersionsTrigger
            variant="labelled"
            className="w-full justify-start"
            data-testid="dock-versions-trigger"
          />
          <button
            type="button"
            onClick={onToggleExpertMode}
            className={`${typography.panelBody} inline-flex items-center gap-2 px-3 py-2 rounded-md border w-full justify-start transition-colors ${
              expertMode
                ? 'text-info border-info'
                : 'text-text-light border-field hover:border-info hover:text-info'
            }`}
            aria-pressed={expertMode}
          >
            <span aria-hidden="true">{'</>'}</span>
            {expertMode ? 'Disable expert mode' : 'Enable expert mode'}
          </button>
        </div>
      )}
    </div>
  )
}

/** DL 06:57Z (2): below this dock width the olumi-core lane's tabs keep one row (see narrowLane). The 1232 dock is 347 px, the 1128 dock 317. */
export const LANE_ONE_ROW_BELOW_PX = 330

export function WorkspaceShellTabStrip({
  surfaces,
  activeTab,
  onTabClick,
  isOpen,
  onToggleOpen,
  expertMode,
  onToggleExpertMode,
  showResultsFreshnessIcon,
  resultsStale,
  factorsToVerify,
  hasCompletedFirstRun = true,
  onInspectAnalysis,
}: WorkspaceShellTabStripProps) {
  // gap NARROW-1: below this width four tabs plus VersionsTrigger, the
  // expert-mode toggle and the collapse control do not fit one row, so the
  // strip goes compact rather than wrapping into a 2×2 grid.
  const { width } = usePanelWidth()
  const isCompact = width < SHELL_TABSTRIP_COMPACT_BELOW_PX
  // V11 rehearsal (DL 9 Nov): the olumi-core lane's dock is a 300 px card (the J1 gate's boards fit beside it), where the five labels need
  // 341 px: there a label is never cut, so the tabs take a second row instead. The compact one-row rule stays for every other dock.
  const coreLane = isOlumiCoreLane()
  const checkCount = useLaneTabCount('analysisNew')
  const teamCount = useLaneTabCount('team')
  // UI restore, 11 Nov: the canvas no longer has Model · Explore · Team buttons (Paul withdrew them), so Model and Team are tabs again on
  // the olumi-core lane, as shellContract.ts defines them: every surface is a tab, one entry point each.
  const shown = surfaces
  // On the olumi-core lane a label is never cut, at any width: the tabs wrap to a second row (T3, DL 11 Nov: at 900 px the compact rule had
  // switched wrapping off on the lane too, cutting every label to "Anal…", "Reaso…").
  // DL 06:57Z (2): on a narrow lane dock (1128: 317 px) the six names keep one row (the row's side padding narrows); never cut: where they
  // still do not fit, the row scrolls sideways (a deliberate overflow), never a second row.
  const narrowLane = coreLane && width < LANE_ONE_ROW_BELOW_PX
  const wrapTabs = (coreLane && !narrowLane) || !isCompact
  // Paul, 18 Nov ("Is it doing anything? If not, remove it and move the collapse icon to match the other icons so they're all in one row"):
  // on the olumi-core lane the "…" menu held two things that do nothing new there (version history is the top bar's own control; expert
  // mode changes only the older look's Model tab), so the lane draws neither, and the collapse control sits at the end of the tabs' row.
  // This replaces the 9 Nov header row above the tabs. The older look keeps its controls as they were.

  const inspect =
    onInspectAnalysis && hasCompletedFirstRun && surfaces.some(s => s.id === 'analysisNew')
      ? onInspectAnalysis
      : undefined
  // The ⓘ is a row control wherever the row has room for it, compact or not; only
  // below `SHELL_TABSTRIP_INSPECT_IN_ROW_FROM_PX` does it fold into the overflow menu.
  // The olumi-core lane has no overflow menu (18 Nov), so its ⓘ is a row control at every width: it is never left with nowhere to live.
  const inspectInRow = inspect !== undefined && (coreLane || width >= SHELL_TABSTRIP_INSPECT_IN_ROW_FROM_PX)
  const inspectControl = inspectInRow ? (
    <HoverButton words={coreLane ? INSPECT_ANALYSIS_LABEL : undefined}
      type="button"
      onClick={inspect}
      className={rowIconControl(coreLane)}
      aria-label={INSPECT_ANALYSIS_LABEL}
      title={coreLane ? undefined : INSPECT_ANALYSIS_LABEL}
      data-testid="dock-inspect-analysis"
    >
      <OkIcon id="inspect" decorative inherit />
    </HoverButton>
  ) : null

  // Roving focus: moving selection with the keyboard must move focus with it,
  // or the user's focus is left on a tab that is no longer selected and the
  // next arrow key steps from the wrong place.
  const tabRefs = useRef(new Map<OutputTab, HTMLButtonElement | null>())
  // Where the lane's tabs have wrapped onto two rows (measured: the tabs' tops differ), each is its own width with no dividers, so the second
  // row is plain tabs, not stretched ones behind a stray rule; on one row (the 1232 dock) they fill it with their dividers as before. Stable
  // both ways: own-width tabs that wrapped still wrap, and own-width tabs that fit one row fill it.
  const [laneTwoRows, setLaneTwoRows] = useState(false)
  useLayoutEffect(() => {
    if (!coreLane) return
    const two = new Set([...tabRefs.current.values()].flatMap((el) => (el ? [el.offsetTop] : []))).size > 1
    if (two !== laneTwoRows) setLaneTwoRows(two)
  })
  const laneWrapped = coreLane && laneTwoRows
  const handleTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      const next = nextTabForKey(shown, activeTab, event.key)
      if (!next) return
      event.preventDefault()
      onTabClick(next.id)
      tabRefs.current.get(next.id)?.focus()
    },
    [shown, activeTab, onTabClick],
  )

  return (
    // ⚠ THE OUTER WRAPPER NO LONGER CARRIES `aria-label`. It is a role-less
    // `<div>`, and a generic container cannot take an accessible name — the
    // attribute was silently inert while duplicating a name the elements
    // inside it already carried. An inert claim is the thing removed here.
    //
    // ⚠ WHAT IS *NOT* REMOVED, AND IS NOT AN OVERSIGHT: the name appears
    // TWICE below, on the `<nav>` and again on the `role="tablist"` child.
    // That is deliberate and both are load-bearing — they are two different
    // things to a screen-reader user. The `<nav>` is the LANDMARK ("this
    // region is how you move around the dock"), reachable from a landmark
    // list and resolved by eighteen sibling assertions as
    // `getByRole('navigation', { name: 'Outputs sections' })`. The tablist is
    // the WIDGET ("these controls are a tab set"), and a tablist with no
    // accessible name is announced bare. Unlike the wrapper, BOTH of these
    // elements have a role that can hold a name, so neither claim is inert.
    // `noRolelessContainerClaimsTheStripName` pins exactly this distinction —
    // it explicitly exempts `NAV` and fails only on a role-less claimant.
    // Contract `.panel-tabs{height:45px}` — see `SHELL_TABSTRIP_HEIGHT_PX`.
    <div
      // Compact: 4px strip padding and gap too (served 280 + stale mark was 8px short).
      // The olumi-core lane's six tabs at the dock's 360 px ceiling (DL, 12 Nov: "cramped against the corner" at 2000; measured 345 px of
      // labels in 344): the row keeps 12 px from the dock's edges and each pill 6 px a side, so the six fit with room between them.
      className={`flex items-center ${coreLane ? `flex-wrap gap-x-2 ${narrowLane ? 'px-1' : 'px-3'}` : isCompact ? 'gap-1 px-1' : 'gap-2 px-2'}`}
      style={coreLane ? { minHeight: SHELL_TABSTRIP_HEIGHT_PX } : { height: SHELL_TABSTRIP_HEIGHT_PX }}
      data-testid="outputs-dock-tabstrip"
    >
      <span className={`sr-only ${coreLane ? lookType.body : /* @look-type-older */ typography.viewPanelBody}`} aria-live="polite">
        {surfaces.find(s => s.id === activeTab)?.label ?? ''}
      </span>
      {/* ⚠⚠ THE TABLIST IS A CHILD OF THE `<nav>`, NOT THE `<nav>` ITSELF, AND
          THAT IS NOT A STYLE CHOICE — IT WAS MEASURED.

          The first version of this change put `role="tablist"` ON the `<nav>`.
          An explicit role REPLACES the implicit one, so the `navigation`
          landmark ceased to exist — and eighteen assertions across three
          sibling suites (`OutputsDock.dom`, `OutputsDock.runReturnsToOlumi`,
          `OutputsDock.assistantOpenedAttribution`) resolve this element with
          `getByRole('navigation', { name: 'Outputs sections' })`. All eighteen
          went RED against a 73/73 green baseline at `463fc931`.

          A landmark containing a tablist is the correct shape anyway: the
          `<nav>` says "this region is how you move around the dock", the
          tablist says "these three controls are a tab set". Both are true, and
          nesting them keeps every existing binding working. */}
      <nav className={`flex flex-1 min-w-0 ${narrowLane ? 'overflow-x-auto' : ''}`} aria-label={DOCK_TABLIST_LABEL} data-lane-row={narrowLane ? 'one' : undefined}>
      {/* ⭐ `flex-wrap` IS THE FLOOR UNDER LABEL LEGIBILITY, AND IT IS NOT
          SUFFICIENT ON ITS OWN — the two changes here are load-bearing
          together and were measured separately on deployed staging
          (29 Aug 2026), across the dock's full drag range:

            dock width          shipped        wrap only      wrap + px-1
            280 (minimum)   1 row, 55px lost   3 rows, 0     3 rows, 0
            320             1 row, 40px lost   2 rows, 0     2 rows, 0
            360             1 row, 24px lost   2 rows, 0     2 rows, 0
            416 (default)   1 row,  3px lost   2 rows, 0     1 row,  0

          `flex-auto min-w-0` shrinks every label together with NO legible
          floor, so the strip degrades by shaving all four at once rather than
          by reflowing. At the minimum dock width the Model tab rendered ZERO
          characters. Wrapping converts that failure into an extra row, which
          costs a little header height and never costs a name.

          But wrap ALONE regresses the DEFAULT width to two rows: the four
          labels need 276px inside 289px, and once the 12px of gaps are added
          the fit is sub-pixel marginal, so one tab reflows. Reclaiming padding
          (below) restores genuine slack, which is what keeps the default on one
          row. Neither change alone gets both ends of the range.

          ⚠ AND THE DEFAULT WIDTH DOES NOT VISIBLY TIGHTEN, which is the reason
          this is safe: `flex-auto` GROWS the tabs to fill the row, so the
          padding only lowers each tab's min-content floor. Measured at 416px,
          rendered tab widths are 47/62/99/70 against the shipped 48/62/98/70 —
          the strip looks the same and simply stops clipping. */}
      <div
        // gap-0 in both modes: the spacing now lives inside each `flex-auto` tab,
        // so the divider at a tab's edge sits midway between two labels.
        className={`flex flex-1 min-w-0 ${laneWrapped ? 'gap-x-2' : 'gap-0'} ${wrapTabs ? 'flex-wrap' : 'flex-nowrap'}`}
        role="tablist"
        aria-label={DOCK_TABLIST_LABEL}
        data-testid="outputs-dock-tablist"
      >
        {shown.map(surface => {
          const isActive = activeTab === surface.id
          const count = surface.id === 'analysisNew' ? checkCount : surface.id === 'team' ? teamCount : null
          const verifyWords = surface.id === 'diagnostics' && factorsToVerify > 0
            ? `${factorsToVerify} factor${factorsToVerify !== 1 ? 's' : ''} to verify` : undefined
          return (
            <HoverButton
              words={coreLane ? [surface.label, verifyWords].filter(Boolean).join('\n') : undefined}
              key={surface.id}
              type="button"
              id={tabDomId(surface.id)}
              role="tab"
              // BOTH directions are published, never just the true one. An
              // absent attribute on the inactive tabs would leave a user unable
              // to tell "not selected" from "this control does not report
              // selection at all" — which is the state the strip shipped in.
              aria-selected={isActive}
              aria-controls={DOCK_PANEL_DOM_ID}
              tabIndex={isActive ? 0 : -1}
              ref={el => {
                tabRefs.current.set(surface.id, el)
              }}
              onKeyDown={handleTabKeyDown}
              onClick={() => onTabClick(surface.id)}
              // `min-w-0` is the load-bearing class: without it the button's
              // default `min-width: auto` floors it at min-content, and no
              // amount of flex-shrink can take it below that — which is why the
              // tabs spilled under the controls instead of shrinking.
              //
              // ⚠ `flex-auto`, NOT `flex-1`, and the difference was MEASURED at
              // 1280x800 and 1920x1080. `flex-1` is `flex: 1 1 0%` — basis
              // zero, so every tab ends up the SAME width whatever it holds,
              // and with `min-w-0` it then truncates even when the row has
              // room: at four tabs it rendered "Anal…" and "Mo…" on a row with
              // space to spare, i.e. the fix producing the defect it was
              // written to prevent. `flex-auto` is `flex: 1 1 auto` —
              // content-sized, growing to fill the row and shrinking
              // PROPORTIONALLY only when the content genuinely does not fit.
              title={coreLane ? undefined : surface.label}
              // Vision spec §3 (23 Oct): the Olumi tab is the brand mark alone, so its name is the label.
              aria-label={count ? `${surface.label} ${count}` : surface.id === 'olumi' || coreLane ? surface.label : undefined}
              data-testid={`outputs-dock-tab-${surface.id}`}
              // ⚠ `px-2` (8px, the contract's `padding:10px 8px` horizontal),
              // and it must stay ON THE DESIGN-SYSTEM SPACING SCALE
              // (4·8·12·16·20·24·32·40·48·56·64px) — `shell-conformance`
              // REDs off-scale spacing here. The contract's 10px vertical
              // padding is off-scale, so the tab's HEIGHT is set instead
              // (`SHELL_TAB_HEIGHT_PX`), which draws the same box.
              //
              // ⚠⚠ SUPERSEDED: "NO FILL, NO UNDERLINE" (design-audit-20260925,
              // gap ACTION-1, #2036). That rule replaced a `color-mix(…, 15%, …)`
              // tint plus a `border-b-2` underline with a `border-info/80`
              // outline at `rounded-sm`, after the 15% tint measured 3.92:1 on
              // the label. The locked canvas contract asks for the underline
              // and a MUCH lighter tint (#F3F8FA), and that combination clears
              // AA for the 11px label: info #277A9D on #F3F8FA is 4.50:1
              // (sRGB relative luminance 0.168 vs 0.931), 4.82:1 on white.
              // Selection is still encoded once per channel: colour + one rule.
              // ⭐ THE CONTRACT'S TAB, NOT AN OUTLINED PILL (DESIGN-GAP #4,
              // design audit 26 Sep 2026: served tabs were 12px/400 with the
              // active one a 1px `border-info/80` outline at radius 8, no
              // underline, no tint). Contract `.panel-tabs button{font-size:
              // 11px;border-bottom:2px solid transparent}` and
              // `.panel-tabs button.active{border-color:var(--info);
              // color:var(--info);background:#F3F8FA}`: square, natural width
              // (`flex-initial`, left-aligned as in the contract, still
              // shrinking with `min-w-0` so the label truncates rather than
              // spills), one tint. ⛔ The contract's 2px underline is a one-sided
              // border, retired by Design System v5 §6 (Paul, 18 Oct 2026):
              // selection is now the info colour plus the #F3F8FA tint.
              // Compact (≤320px dock): 4px padding, no gap, so four full labels
              // plus the stale mark or Model badge fit in the 199px tablist.
              // ⭐ Paul 14 Oct 2026: tabs evenly spaced with dividers; all five
              // shown from the start. `flex-auto` (content basis, equal share of
              // the slack — not `flex-1`, see above) spreads the tabs across the
              // row with even gaps; the `before:` rule is the small divider
              // (1px × 14px, border token) at each tab's left edge, none on the first.
              className={`relative ${laneWrapped ? 'flex-none before:hidden' : coreLane ? `before:hidden ${narrowLane ? 'flex-auto shrink-0' : 'flex-auto'}` : narrowLane ? 'flex-auto shrink-0' : 'flex-auto'} ${surface.id === 'olumi' ? 'min-w-6' : 'min-w-0'} ${coreLane ? 'px-0' : isCompact ? 'px-1' : 'px-2'} rounded-none border-0 before:absolute before:content-[''] before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-3.5 before:w-px before:bg-panel-border first:before:hidden ${coreLane ? `${lookType.controlCompact} focus-visible:ring-text-header` : /* @look-type-older */ `${typography.panelMeta} focus-visible:ring-info`} focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                // DL ruling 8 Nov (Paul's look rule, "blue only for Olumi", outranks this locked shell contract): the selected tab is
                // ink, medium weight, on the contract tint; hover darkens to ink. Never the info blue, which means Olumi.
                isActive
                  // V11 pixel pass (9 Nov): on the olumi-core lane the comp's selected tab (`.ptab.on`): the canvas fill and 600, seen at a glance.
                  // P1 (the comp's .ptab.on, DL 10 Nov): on the olumi-core lane the 44 px button stays clear and the selection is drawn on the
                  // label's 32 px rounded pill below, never a full-height box. The pill carries the strip's own padding (4 px a side compact, 8 px
                  // otherwise) and the button none, so every label keeps the width it had (a 282 px compact strip truncated at +6 px).
                  ? (coreLane ? 'text-text-header' : /* @look-type-older */ 'text-text-header font-medium bg-[var(--panel-tab-active-bg)]')
                  : 'text-text-body hover:text-text-header'
              }`}
              // The olumi-core lane's tab is a 44 px target (Paul's look rule).
              style={{ height: coreLane ? 44 : SHELL_TAB_HEIGHT_PX }}
            >
              <span
                className={`flex items-center justify-center gap-1 min-w-0${
                  surface.id === 'results' && resultsStale ? ' text-warning' : ''
                }${coreLane ? ` h-8 rounded-full ${narrowLane ? 'px-0.5' : isCompact ? 'px-1' : 'px-1.5'} transition-colors duration-fast ${isActive ? SELECTED : 'hover:bg-panel-hover'}` : ''}`}
                data-tab-pill={coreLane ? (isActive ? 'on' : '') : undefined}
              >
                {/* Only the LABEL truncates. The affordances after it are
                    protected content and carry `shrink-0`. */}
                {surface.id === 'olumi' ? (
                  // Core lane: a tab is its icon; the SELECTED tab also shows its label (Tabs.md, PL Order 36, 24 Nov), Olumi's beside its logo.
                  <>
                    <OkIcon id="olumi-mark" decorative inherit testid="outputs-dock-tab-olumi-mark" />
                    {coreLane && isActive ? <span className="min-w-0 truncate">{surface.label}</span> : null}
                  </>
                ) : coreLane ? (
                  <>
                    <OkIcon id={LANE_TAB_ICON[surface.id]} size={14} decorative inherit testid={`outputs-dock-tab-icon-${surface.id}`} />
                    {count ? <span aria-hidden="true" className={TAB_COUNT_CLASS} data-tab-count>{count}</span> : null}
                    {isActive ? <span className="min-w-0 truncate">{surface.label}</span> : null}
                  </>
                ) : (
                  // R25 (DL 7 Nov: "Analy…", "Reasoni…" at 1232): on the olumi-core lane the labels are 12px (scale A), set tight so all
                  // five fit the 347px dock whole; the legacy lane is unchanged.
                  <>
                    {coreLane ? (() => {
                      return <OkIcon id={LANE_TAB_ICON[surface.id]} size={14} decorative inherit testid={`outputs-dock-tab-icon-${surface.id}`} />
                    })() : null}
                    <span className={`truncate${isOlumiCoreLane() ? ' tracking-tight' : ''}`}>{surface.label}</span>
                  </>
                )}
                {surface.id === 'results' && showResultsFreshnessIcon && hasCompletedFirstRun && (
                  resultsStale ? (
                    <OkIcon id="stale-analysis" size={14} words="Analysis is stale" testid="results-tab-stale-icon" />
                  ) : (
                    <OkIcon id="cannot-confirm" size={14} testid="results-tab-cannot-confirm-icon" />
                  )
                )}
                {verifyWords !== undefined && (
                  // ⭐ L-58: this was a bare orange number. A `title` is a
                  // hover-only affordance — invisible to a user scanning the
                  // strip, absent on touch, and never reaching a screen reader
                  // as the badge's NAME. The count carries its meaning in the
                  // accessible name too, so "why is there an orange 4?" is
                  // answerable without hovering. (`role="status"` is
                  // deliberately NOT used: a static label on a tab, not a live
                  // announcement.)
                  <Hover focusable={false} words={coreLane ? verifyWords : undefined}
                    className={`inline-flex items-center justify-center rounded-full bg-warning text-text-on-color shrink-0 ${coreLane ? lookType.meta : /* @look-type-older */ typography.panelMeta}`}
                    style={{ minWidth: 16, height: 16, padding: '0 4px' }}
                    title={coreLane ? undefined : verifyWords}
                    aria-label={verifyWords}
                    data-testid="model-tab-verify-badge"
                  >
                    {factorsToVerify}
                  </Hover>
                )}
              </span>
            </HoverButton>
          )
        })}
      </div>
      </nav>
      {/* gap NARROW-1: below the compact threshold there is no row width for
          both controls beside four tabs, so they fold into one overflow
          menu rather than wrapping the strip into a 2×2 grid. Neither
          control is omitted — both stay reachable, just behind one more
          keypress. */}
      {/* The prototype's `.tabbar>.iconbtn`: the ⓘ sits first after the tabs. */}
      {inspectControl}
      {coreLane ? null : /* @look-type-older */ isCompact ? (
        <TabStripOverflowMenu
          expertMode={expertMode}
          onToggleExpertMode={onToggleExpertMode}
          onInspectAnalysis={inspectInRow ? undefined : inspect}
        />
      ) : (
        <>
          {/* ⭐ R4 — version history's home in this panel (#739). The trigger
              carries NO positioning of its own; layout belongs to this row, which
              is the point of retiring the floating pill (L-08). Its `icon` variant
              applies `className` with an EMPTY default, so it is given the SAME
              class as the collapse control and the two read as one control set. */}
          <VersionsTrigger
            variant="icon"
            className={rowIconControl(false)}
            data-testid="dock-versions-trigger"
          />
          <button
            type="button"
            onClick={onToggleExpertMode}
            className={`${typography.panelMeta} px-2 py-1 rounded-full border shrink-0 cursor-pointer transition-colors ${
              expertMode
                ? 'text-info border-info'
                : 'text-text-light border-field hover:border-info hover:text-info'
            }`}
            aria-label={expertMode ? 'Disable expert mode' : 'Enable expert mode'}
            aria-pressed={expertMode}
            title="Toggle expert mode"
          >
            {'</>'}
          </button>
        </>
      )}
      <CollapseControl isOpen={isOpen} onToggle={onToggleOpen} />
    </div>
  )
}
