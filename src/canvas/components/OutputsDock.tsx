/**
 * OutputsDock - Canonical right-side outputs dock (CURRENT UX)
 *
 * ✅ ARCHITECTURE NOTE:
 * This is the **canonical Results UX** for the canvas. It provides a streamlined,
 * dock-based interface with three tabs:
 *
 * Tabs:
 * - Results: Pre-run validation + Run button, post-run KPI headline, range display,
 *            insights panel, decision review, top drivers
 * - Compare: Side-by-side run comparison with delta interpretation
 * - Structure: Graph text view with node breakdown, evidence stats, streaming diagnostics
 *
 * This component supersedes the legacy ResultsPanel (src/canvas/panels/ResultsPanel.tsx),
 * which is NOT currently rendered in the main canvas flow.
 *
 * Features:
 * - Auto-opens on run completion/error
 * - Resizable width
 * - Persistent state in localStorage
 * - Syncs with `showResultsPanel` store flag for UI coordination
 * - Auto-fix for validation issues with telemetry tracking
 * - Slow-run feedback messages (20s/40s thresholds)
 */

import { controls } from '../../styles/controls'
import { transitions } from '../../styles/transitions'
import { useEffect, useLayoutEffect, useState, useRef, useMemo, useCallback, lazy, Suspense } from 'react'
import { AlertTriangle, CheckCircle, HelpCircle } from 'lucide-react'
import { HoverButton } from '../../olumiView/look/Hover'
import { OkIcon } from '../../olumiView/look/icons'
import '../../olumiView/look/dock.css'
import { useShallow } from 'zustand/react/shallow'
import { useUIStore, type OutputTab } from '../../stores/uiStore'
import { useDockState } from '../hooks/useDockState'
import { CANVAS_LAYER } from '../layers'
import { AnalysisRunningBanner } from './AnalysisRunningBanner'
import { AnalysisRunAnnouncer } from './AnalysisRunAnnouncer'
import { AnalysisRunStateCover } from './AnalysisRunStateCover'
import { runStatusRegion } from './analysisRunStatus'
import { registerCanonicalRunner, RUN_DISPATCHER_UNAVAILABLE_REASON, type CanonicalRunOptions, type CanonicalRunOutcome } from '../analysis/canonicalRunRegistry'
import { useAnalyseAfterCommittedChange } from '../analysis/useAnalyseAfterCommittedChange'
import { useEditDeliveryHeld } from '../registration/editDeliveryHold'
import { useShowToastSafe } from '../ToastContext'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { useCanvasStore, selectResultsStatus, selectReport, selectError, selectResultsSource, selectResultsStartedAt, selectReportIsFromEarlierRun } from '../store'
import { selectRunOnRecord, useAnalysisState } from '../state/analysisStateSelector'
import { selectRunOnRecordWithoutResult, selectSavedRunUnconfirmed, useDeclinedSavedRunStore } from '../stores/declinedSavedRunStore'
import { useAnalysisWaitExhausted } from '../../components/results/analysisNew/useAnalysisWaitExhausted'
import { getScenario } from '../store/scenarios'
// ── The workspace-shell contract ────────────────────────────────────────────
// This dock IS the shell. `shellContract.ts` states what it owns and what a
// child surface may never set; read that file before changing width, tabs,
// scroll regions, the footer region or the type/spacing/radius scales here.
import {
  DEFAULT_WORKSPACE_SURFACE,
  UNFLAGGED_FALLBACK_SURFACE,
  SHELL_CONTAINER_NAME,
  presentedSurfacesWithLane,
  shellBodyClassName,
  surfaceFor,
  type WorkspaceSurfaceDescriptor,
} from './workspaceShell/shellContract'
import {
  PanelWidthProvider,
  useMeasuredPanelWidth,
} from './workspaceShell/usePanelWidth'
import {
  WorkspaceShellCollapsedStrip,
  WorkspaceShellTabStrip,
  DOCK_PANEL_DOM_ID,
  DOCK_TABLIST_LABEL,
  railTabDomId,
  LANE_TAB_ICON,
  tabDomId,
} from './workspaceShell/WorkspaceShellTabStrip'
import { AnalysisStateRegion } from '../../components/results/analysisState/AnalysisStateRegion'
import { useAnalysisRunState } from '../../components/results/analysisState/useAnalysisRunState'
import { DecisionOverviewCard } from '../../components/results/decision-overview/DecisionOverviewCard'
import { isDecisionOverviewEnabled } from '../../flags'
import { resolveModelDisplayName, UNNAMED_MODEL_FALLBACK } from '../domain/modelDisplayName'
import { getStarter, resolveStarterId } from '../starters/loadStarter'
import { resolveNodeTypeLiteral } from '../domain/nodes'
import { deriveResultsTabFreshness } from './resultsTabFreshness'
import { typography, typo } from '../../styles/typography'
import {
  trackCompareOpened,
  trackAutoFixClicked,
  trackAutoFixSuccess,
  trackAutoFixFailed,
} from '../utils/sandboxTelemetry'
import { isJourneyTabEnabled, isCompareTabEnabled, isAiPanelV2Enabled, isPreAnalysisV3Enabled } from '../../flags'
import { OlumiTabBody } from './OlumiTabBody'
import { PersistentInputStrip } from './PersistentInputStrip'
import { SelectionPill } from './SelectionPill'
import { useReveal } from '../../olumiView/reveal'
import { composerStepsAside } from '../../olumiView/revealReturn'
import { useConversationContext, useOptionalConversationContext } from '../conversation/ConversationContext'
import { useFloatingPanelState } from '../hooks/useFloatingPanelState'
import { dockHostsOlumi } from './olumiSurface'
import {
  listenForFloatingOlumiRequests,
  needsSingleExpandedPanel,
  requestFloatingOlumiSurface,
} from './panelComposition'
import {
  CANONICAL_EDIT_AUTHORITY,
  hasServerGraphAuthority,
} from '../mutations/mutationAuthority'
import { dockWidthBounds, parseStoredDockWidth, resolveDockWidth } from './dockWidth'
import {
  shouldAutoExpandDockForResponse,
  latestRealMessageIsAssistantReply,
  latestRealMessageIsFailedTurn,
} from './collapsedResponseSignal'
import {
  countAnalysisReviewBlocks,
  shouldReturnToOlumiAfterRun,
} from './runReturnSignal'
import { scrollAnalysisResultIntoView } from './scrollAnalysisResultIntoView'
import { useTransitionReceipt } from '../hooks/useTransitionReceipt'
import { focusFloating } from '../hooks/useFloatingFocus'
import { modelTabFactorsToVerify } from './model-tab/utils'
import { getGoalDirection } from '../utils/getObjectiveText'
import { useDebugShortcut } from '../hooks/useDebugShortcut'
import { IdentifiabilityBadge, normalizeIdentifiabilityTag } from './IdentifiabilityBadge'
import { ValidationPanel, type CritiqueItem } from './ValidationPanel'
import { PreAnalysisPanel } from './pre-analysis'
import {
  computeInfluenceCoverage,
  isTransitionBridgeReviewed,
} from './pre-analysis-v3/selectors/computeInfluenceCoverage'
// Lazy: flag-off users never pay the v3 bundle cost.
const PreAnalysisPanelV3 = lazy(() => import('./pre-analysis-v3'))
import { useConversation, type UseConversationReturn } from '../conversation/useConversation'
import type { ChipMeta } from '../conversation/chipMeta'
import {
  canRunAnalysis as canRunAnalysisUtil,
  getRunButtonTooltip,
  readinessObjectsToRun,
  verdictLicenceSuperseded,
  RUN_LICENCE_SUPERSEDED_REFUSAL,
  type ReadinessVerdictLicence,
} from '../utils/canRunAnalysis'
import { useAnalysisHoldReason } from '../hooks/useAnalysisHold'
import { selectOptionsNeedingValues } from '../utils/composeBlockedReason'
import { WarningBanner } from './WarningBanner'
import { DegradedStateBanner } from './DegradedStateBanner'
import { degradedAnalysisTypes } from './degradedAnalysisTypes'
// ROADMAP 2.109: the goal-threshold normalisation helpers and the
// success-measure/scenario-key lookups left with the retired chip parameter —
// only the goal-node resolver is still used (the atomic target commit).
import { resolveActiveGoalNodeId } from '../hooks/goalThresholdResolvers'
import { useScenario } from '../../hooks/useScenario'
import { focusExistingTarget, focusModelTarget } from '../utils/focusHelpers'
import { ModelTabBody } from './ModelTabBody'
import { ReanalyseBar } from './model-tab/ReanalyseBar'
import { shellRerunControl, useReanalyseBarInputs } from './workspaceShell/rerunControl'
import { useHeldHeightWhile } from '../conversation/hooks/useHeldHeightWhile'
import { AnalysisReadinessBar } from './workspaceShell/AnalysisReadinessBar'
import {
  deriveReadinessCheck,
  readinessNothingHasAnswered,
} from './pre-analysis-v3/footer/readinessDisplay'
import { JourneyTabBody } from '../journey/JourneyTabBody'
import { CompareRunPairBody } from '../compare-tab/CompareRunPairBody'
// Results Panel Redesign: v7 four-section layout components
import { useResultsSectionData } from '../../components/results/useResultsSectionData'
import type { TornadoRow } from '../../components/results/TornadoChart'
import { useCanvasResultsSync } from '../../components/results/useCanvasResultsSync'
import { ResultsBody } from '../../components/results/ResultsBody'
import { staleReasonFromTrustSemantic } from '../../components/results/analysisNew/staleReason'
import { AnalysisNewTabBody } from '../../components/results/analysisNew/AnalysisNewTabBody'
import { useProgramBoardShowsResult, useViewOnlyRunChances, ViewOnlyRunChancesBlock } from '../../components/results/analysisNew/ViewOnlyRunChances'
import { RecordYourView } from '../../components/results/analysisNew/sections/CommitmentSummary'
import { useSavedModelProgramState } from '../nodes/shared/savedModelProgram'
import { ViewComparisonPointer } from './model-tab/ViewComparisonPointer'
import { SectionErrorBoundary } from './SectionErrorBoundary'
import { useGuidanceStore, withOlumiReveal } from '../stores/guidanceStore'
import { useDraftStore, draftStreamPhaseFor } from '../stores/draftStore'
import { executeAutoFix, determineFixType, type AutoFixParams } from '../utils/autoFix'
import { getStrengthCorrections } from '../../adapters/plot/v2/adapter'
// P0.6: User-friendly error messages
import { getUserFriendlyError } from '../../lib/userFriendlyErrors'
import { areDriversInformative } from '../../lib/driversGating'
import { useDegeneracyDismissal } from './DegeneracyWarning'
// P0.7: Loading skeletons
import { ResultsPanelSkeleton } from './ResultsPanelSkeleton'
// P0.8: Instrumentation
import { trackRunStarted, trackRunCompleted, trackRunFailed } from '../../lib/resultsInstrumentation'
import { isErrorReport } from '../../adapters/plot/v2/responseMapper'
import { useScenarioComparison, COMPARISON_UNAVAILABLE_REASON } from '../hooks/useScenarioComparison'
import { mapRobustness } from '../../lib/mappers/mapRobustness'
import type { MappedRobustness } from '../../lib/mappers/types'
// ScenarioComparison modal removed - now rendered as ComparisonCanvasLayout in ReactFlowGraph
import type { CritiqueItemV1 } from '../../adapters/plot/types'
import { verboseDebug } from '../../utils/verboseLog'
import { AnalysisFooter } from '../shared/AnalysisFooter'
import {
  derivePostFooterStatus,
  derivePostFooterMeta,
  deriveRerunActionLabel,
} from './utils/postAnalysisFooter'
import { rankingWasWithheld } from '../../components/results/leaderDesignation'
import { analysisClaimPolicy } from '../../components/results/analysisClaimPolicy'
import { useGraphReadiness } from '../hooks/useGraphReadiness'
import {
  selectAnalysisReadinessAuthority,
  useAnalysisReadinessAuthority,
} from '../state/analysisStateSelector'
import { selectBoundMayRun, useAnalysisMayRun, useBoundAdmissionWording } from '../hooks/useAnalysisReady'
// ROADMAP 2.635 (I-4) — read at DISPATCH time, not via a render-scope selector:
// the whole point of the licence barrier is to see the store as it is when the
// run actually goes out, not as it was when the gate was computed.
import { useReadinessStore } from '../stores/readinessStore'
import { AskOlumiDrawer } from '../../components/results/coaching/AskOlumiDrawer'
import { AssistantOpenedNotice } from './AssistantOpenedNotice'
import { DefineSuccessModal, DecisionRecordModal, HowComputedModal, openDecisionRecord, useDecisionRecordForScenario } from '../../components/results/modals'
import { useIsViewer } from '../../lib/viewerMode'
import { coreLaneShowsSurface, isOlumiCoreLane } from '../../olumiCore/lane'
import { TeamTab } from '../../olumiCore/team/TeamTab'
import { BriefPanel, useBriefPanelOpen, useBriefPanelShown } from '../../olumiView/BriefPanel'
import { awaitsBriefOf } from '../../olumiView/ViewWelcome'
import { CoreCompareTab, useLatestApproved } from '../../olumiCore/compare'
import { StressTestTab } from '../../olumiView/v12/tools/StressTest' // lane C (S4, 27 Nov)
import { shownModel, useViewStore } from '../../olumiView/store'
import { TAB_COUNT_CLASS, useLaneTabCount } from '../../olumiView/shell/tabCounts'
import { useViewFollows } from '../../olumiView/follow'
import { useViewCanvas } from '../../olumiView/canvas'
import { useViewPoll } from '../../olumiView/poll'
import { useViewNote } from '../../olumiView/note'
import { useOwnViewFirst } from '../../olumiCore/ownViewFirst'
import { PortAnalysisTab } from '../../olumiView/port/PortAnalysisTab'
import { ViewModelTabBlock } from '../../olumiView/ViewModelTab'
import { ViewReasoningBlock } from '../../olumiView/ViewReasoning'
import { useAnswersAsks, ViewChat } from '../../olumiView/ViewChat'
import { useDockFrontsOlumi } from '../../olumiView/findingSurface'
import { DockComposer } from '../../olumiView/ViewWelcome'
import { focusDockedOlumi } from '../conversation/dockedOlumiFocus'
import { RUN_ANALYSIS_LABEL } from '../runAnalysisLabel'

/**
 * Map API critique format (CritiqueItemV1) to ValidationPanel format
 * Converts severity to level and passes through node/edge references for click-to-focus
 * Only marks items as auto_fixable if we actually support that fix type
 */
function mapCritiqueToValidation(critique: CritiqueItemV1[] | undefined): CritiqueItem[] {
  if (!critique || critique.length === 0) return []

  return critique.map(c => ({
    level: c.severity === 'BLOCKER' ? 'blocker' : c.severity === 'WARNING' ? 'warning' : 'info',
    message: c.message,
    code: c.code,
    node_id: c.node_id,
    edge_id: c.edge_id,
    suggested_fix: c.suggested_fix,
    // Only show auto-fix button if we actually support this fix type
    auto_fixable: c.auto_fixable && c.code ? !!determineFixType(c.code) : false,
  }))
}

/** Derived from the store's union rather than hand-mirrored beside it —
 *  the two were previously separate "must match exactly" copies (trap 12). */
type OutputsDockTab = OutputTab

interface OutputsDockState {
  isOpen: boolean
  activeTab: OutputsDockTab
}

export const OUTPUTS_DOCK_STORAGE_KEY = 'canvas.outputsDock.v1'
const STORAGE_KEY = OUTPUTS_DOCK_STORAGE_KEY

/**
 * Render-time read of the persisted dock-tab from sessionStorage. Used by
 * FloatingOlumiPanel to align its render-time duplicate-surface yield gate
 * with the SAME effective tab that OutputsDock paints on first render —
 * before the E1 sync effect copies the persisted state into useUIStore.
 *
 * Without this, OutputsDock can restore `state.activeTab='olumi'` from
 * sessionStorage while `useUIStore.activeOutputTab` is still its own initial
 * 'results', and both surfaces would paint for one frame before the post-
 * paint effect reconciles them.
 *
 * ⚠ THE TWO DEFAULTS ARE DELIBERATELY DIFFERENT AND THIS IS NOT A BUG TO FIX.
 * Since 9 Sep 2026 the dock's own default is `DEFAULT_WORKSPACE_SURFACE`
 * ('analysisNew'); `useUIStore`'s stays 'results' because it is a GLOBAL with
 * consumers outside this dock. On a fresh session (nothing persisted) this
 * returns `null` and the yield gate falls back to the global — which is safe
 * because that gate asks only "is the effective tab `olumi`?", and both
 * candidates answer no. Derive before adding a consumer that needs to tell
 * `results` and `analysisNew` apart.
 *
 * Returns `null` when sessionStorage is unavailable or the persisted
 * payload is missing/invalid (consumer falls back to useUIStore).
 */
export function readPersistedActiveDockTab(): OutputsDockTab | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(OUTPUTS_DOCK_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<OutputsDockState>
    const tab = parsed?.activeTab
    // 'altview' is deliberately absent: the retired V7 comparison tab must not
    // rehydrate from a session persisted before its retirement — an unknown id
    // falls through to null and the dock opens on its default tab.
    if (tab === 'results' || tab === 'analysisNew' || tab === 'compare' || tab === 'diagnostics' || tab === 'journey' || tab === 'olumi' || (tab === 'team' && isOlumiCoreLane())) {
      return tab
    }
    return null
  } catch {
    return null
  }
}

/**
 * Render-time read of the persisted dock OPEN-state from sessionStorage.
 * Mirrors readPersistedActiveDockTab so FloatingOlumiPanel can decide whether
 * the dock is actually hosting Olumi (dockHostsOlumi) without a render-time
 * dependency on OutputsDock's component state. Returns null when sessionStorage
 * is unavailable or the persisted payload is missing/invalid.
 */
export function readPersistedDockOpen(): boolean | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(OUTPUTS_DOCK_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<OutputsDockState>
    return typeof parsed?.isOpen === 'boolean' ? parsed.isOpen : null
  } catch {
    return null
  }
}

/**
 * Pure helper for the toggle-open click handler.
 *
 * Returns the next persisted `state.isOpen` value based on the user's CURRENT
 * VISUAL STATE (effectiveIsOpen) rather than the stored preference. This
 * matters during the aiPanelV2 first-use rail: state.isOpen is true (default)
 * but visually the dock is collapsed because `isFirstUse` overrides
 * effectiveIsOpen. Without this helper, clicking the rail's chevron would
 * set state.isOpen=false → effectiveIsOpen stays false → no visible change.
 *
 * Tested in isolation via aiPanelV2.interactions.spec.tsx.
 */
export function deriveNextDockIsOpen(isFirstUse: boolean, storedIsOpen: boolean): boolean {
  const wasVisuallyOpen = isFirstUse ? false : storedIsOpen
  return !wasVisuallyOpen
}

// Round-2 had `selectEffectiveActiveTab` — a render-time redirect from
// 'olumi' to a fallback when the floating panel was open. Round-3 made
// the click handler close the floating panel on Olumi-tab click, and
// round-5 added a guard effect for non-click paths, so the helper became
// dead identity. Removed in round-5 to avoid future reviewers assuming it
// still enforces the duplicate-surface invariant — the invariant is now
// enforced by `handleTabClick` + the close-floating-on-olumi-active
// effect (see OutputsDockBody below).

/**
 * Whether the dock renders as its collapsed 40px rail rather than its full
 * body — the "first use" state.
 *
 * ⚠⚠ THE INPUT HAS NOW CHANGED TWICE IN ONE DAY, AND THE SECOND CHANGE IS
 * PAUL'S RULING R1 (16 Aug 2026) OVERTURNING THE FIRST.
 *
 * Until 16 Aug this was `!hasGraphContent`. #728 changed it to
 * `!hasAnalysisResult` for a measured reason: a drafted graph ended first use,
 * the dock claimed its FULL width with no analysis in it, and at 1280x800 with
 * the committed CEE draft capture the expanded dock reserved 361px of
 * `computeFitPadding` — an 843px fitting box for a graph needing 1008px at the
 * legibility floor, so the product's own first view of the user's model was
 * clamped and overflowing. Collapsed: 1136px, fits at 0.563.
 *
 * Paul vetoed the resulting behaviour (ledger L-06: "right panel hidden until
 * first analysis"). **R1 RULED: the right panel is visible immediately when
 * the model appears; the panel starts NARROW so the graph keeps priority.**
 * The 843px measurement was never an argument for hiding the panel — it was an
 * argument about WIDTH, and R1 answered it with width: the rail input reverted
 * to model content and a companion rule narrowed the dock until an analysis
 * existed.
 *
 * ⚠⚠ THE WIDTH HALF IS NOW WITHDRAWN (17 Aug 2026) AND THIS RAIL PREDICATE IS
 * UNCHANGED BY THAT. R1's VISIBILITY ruling stands — the panel appears the
 * moment the model does. What is withdrawn is the narrowing, because the
 * legibility it was buying was never delivered at ANY dock width (760 / 843 /
 * 896 fit box against a 1008px requirement) while the panel lost 35% of its
 * content budget. See the deleted `resolveDockWidthForAnalysisState` note
 * below for the full record. The two halves were briefed as a pair; only one
 * of them turned out to be doing anything.
 *
 * Pure and exported so the rule is mutation-testable without mounting the dock.
 *
 * @param hasModelContent there is a model on the canvas — the thing the panel
 *   would be reporting on. THIS, not the existence of an analysis, is what
 *   ends first use (R1).
 * @param analysisActive a run is IN FLIGHT (results status is anything but
 *   `idle`/`cancelled`). Outputs are not here yet but they are coming, and the
 *   run's own progress narration lives in the dock body.
 *
 *   ⚠ This is NOT redundant with the run-start effect's override, and the
 *   difference is reachable: that effect fires on the `idle → active`
 *   TRANSITION, so it never fires for a run that is ALREADY active when the
 *   dock mounts — a page reload mid-analysis, or a resumed session. Without
 *   this input the user would watch their running analysis from behind a 40px
 *   rail. The override still earns its place for the other direction: once a
 *   run has opened the dock it STAYS open, so a cancelled run does not collapse
 *   the dock out from under the user.
 * @param userExplicitlyOpened the session-scoped override raised by the rail's
 *   own chevron, by a started run, and by the collapsed-response signal. Once
 *   raised it wins outright: an explicit expand is never undone by this rule.
 */
export function shouldRenderFirstUseRail(input: {
  aiPanelV2On: boolean
  hasModelContent: boolean
  analysisActive: boolean
  userExplicitlyOpened: boolean
}): boolean {
  return (
    input.aiPanelV2On &&
    !input.hasModelContent &&
    !input.analysisActive &&
    !input.userExplicitlyOpened
  )
}

/**
 * ⚠⚠ `resolveDockWidthForAnalysisState` WAS HERE AND IS DELETED (17 Aug 2026).
 *
 * It was R1's "starts NARROW so the graph keeps priority" half: until an
 * analysis result existed, the dock was clamped to `dockWidthBounds().min`.
 * Three things were wrong with it and only the third is about layout taste.
 *
 *  1. **It bought nothing.** The clamp existed to close the 843px graph clamp.
 *     It did not: the drafted graph needs 1008px at the 0.50 legibility floor
 *     and the fit box reaches only 896px even at 280 (760 / 843 / 896 for dock
 *     416 / 333 / 280 — asserted in `computeFitPadding.spec.ts`). The
 *     post-draft fit clamped at the floor at EVERY dock width, so the trade
 *     was one-sided from the day it shipped.
 *  2. **The floor is an unconditional constant**, so `Math.min(full, min)`
 *     produced 280px at 1280, at 1920 and at 3840 alike. Screen size was
 *     irrelevant, and content budget fell from 390px to 254px (−35%) at every
 *     one of them. A per-input rule returning the same answer for every input
 *     is the tell (trap 20) and nothing was looking.
 *  3. **Its input did not persist.** `hasCompletedFirstRun` lives in a store
 *     with no `persist()` middleware (`store.ts:424`), so every page reload
 *     re-narrowed the dock for a user who had run analyses all day. The fix is
 *     NOT to persist the flag — that would make a wrong rule rarer. The dock's
 *     width is not a function of analysis state, and the dependency is gone.
 *
 * The width now comes from `resolveDockWidth` alone: an explicit user drag
 * wins, otherwise the responsive default, re-clamped to the drag bounds. 280
 * is a FLOOR a user may drag to, never a width the product chooses for them.
 *
 * Containment, not the final design — the canonical panel shell that owns
 * width, tabs, scroll/sticky regions, type scale and spacing is separate work.
 */

/**
 * Whether a programmatic tab activation is entitled to END the first-use rail.
 *
 * Only a forced activation of the OLUMI tab is — that is `revealOlumiSurface()`,
 * and revealing a thread the user cannot see is meaningless behind a 40px rail.
 *
 * ⚠ THE 'olumi' CLAUSE IS THE WHOLE POINT, AND ITS ABSENCE WAS A MEASURED
 * REGRESSION (16 Aug 2026). Without it, ANY forced activation cleared the rail —
 * which looks equivalent, since all of them are "programmatic navigation that
 * has decided to front the dock". But `FirstUseComposer` forces `'results'` on
 * the 0→N draft transition, so the DRAFT ITSELF cleared the rail: the dock
 * re-claimed its full width with no analysis in it and the post-draft fit went
 * straight back to the clamped 843px this lane exists to remove. One change
 * silently undoing the other, on the single journey both were written for.
 *
 * The full test suite was GREEN with that defect present — it is a two-effect
 * interaction, invisible to every unit test — and it was caught only by
 * re-running the browser measurement on the final tip. Hence this pure helper:
 * so the rule has somewhere to be tested, and a mutant has something to bite.
 *
 * Two different questions under one mechanism (trap 21): "reveal the Olumi
 * thread" legitimately claims the dock; "the draft landed, front Analysis" does
 * not. A started run ends the rail through its own effect, so no other tab
 * needs this.
 */
export function forcedActivationEndsRail(versionChanged: boolean, resolvedTab: string): boolean {
  return versionChanged && resolvedTab === 'olumi'
}

/** Dynamic accessor: re-evaluates feature flags on every call. Exported so
 *  parity tests can verify tab gating without remounting OutputsDock. The
 *  component computes its own OUTPUT_TABS via useMemo at render time, so a
 *  localStorage flag flip plus a re-render is enough — no module reload
 *  required for the gating to reflect the new flag state. */
export function getOutputTabsForParity(coreCompareAvailable = false): WorkspaceSurfaceDescriptor[] {
  // ⚠ IDENTITY TRAP — READ THIS BEFORE WRITING A TEST AGAINST "THE MODEL TAB".
  // The tab a user (and every brief, roadmap row and bug report) calls "Model"
  // has id `'diagnostics'`, not `'model'`. There is no tab whose id is 'model'.
  // A spec that queries `'model'` — by id, by testid, or by `getByRole('tab',
  // { name: ... })` against the wrong string — binds to NOTHING and passes
  // vacuously, and this is the most-touched surface in the product. The live
  // testid is `outputs-dock-tab-diagnostics`; bind to that, or to the exact
  // label 'Model' — never to a guessed id (ROADMAP 2.474; trap 19 — bind by
  // identity, never by a value another object could satisfy).
  //
  // The list itself now comes from `WORKSPACE_SURFACES` in the shell contract,
  // where every surface declares who owns its scroll and its padding. Runtime
  // flags and approved-version availability determine which tabs appear.
  //
  // The TEMPORARY 'altview' comparison tab (Paul, 12 Aug 2026) is RETIRED: it
  // hosted the V7 assessment group beside Analysis for the V7-vs-Current
  // adjudication, which is settled in favour of the consolidated cockpit.
  //
  // Journey is absent by CONTRACT, not by flag — `presentedAsTab: false`. See
  // its row in `shellContract.ts` for the ruling and the evidence.
  //
  // ⚠ AND THEREFORE THERE IS NO `journey` BRANCH HERE. One used to sit below
  // the `compare` line (`if (surface.id === 'journey') return
  // isJourneyTabEnabled()`), and it could never execute: `presentedSurfaces()`
  // filters on `presentedAsTab` (`shellContract.ts:412`) BEFORE this callback
  // ever sees a surface, so no journey descriptor reaches it whatever the flag
  // says. A dead flag check next to two live ones is worse than none — it reads
  // as "the flag decides", which is exactly the belief the contract row exists
  // to correct. `presentedSurfaces().map(s => s.id)` is asserted not to contain
  // 'journey' in `tests/ci-guards/shell-conformance.spec.ts`, and
  // `OutputsDock.dom.spec.tsx` drives the whole dock with the flag forced ON.
  const coreLane = isOlumiCoreLane()
  return presentedSurfacesWithLane().filter(surface => {
    if (!coreLaneShowsSurface(surface.id)) return false
    if (surface.id === 'olumi') return isAiPanelV2Enabled()
    if (surface.id === 'compare') return isCompareTabEnabled() && (!coreLane || coreCompareAvailable)
    return true
  }).map(surface => coreLane ? { ...surface, label: surface.laneLabel ?? surface.label } : surface)
}

/**
 * Public OutputsDock entry point.
 *
 * **Critical singleton invariant:** exactly one `useConversation()` instance
 * must be mounted at runtime. Two instances cause the scenario-hydration
 * race at `useConversation.ts:797` plus duplicated telemetry, and split
 * message state between the dock's Analysis/Model CTAs and the Olumi
 * floating surfaces (each surface would send via a different conversation).
 *
 * Under aiPanelV2 ON: the canvas-root `<ConversationProvider>` in
 * `ReactFlowGraph` owns the singleton; this host MUST consume that context
 * (never call `useConversation()` directly).
 *
 * Under aiPanelV2 OFF: there is no provider, so this host owns the
 * conversation directly via `useConversation()` (legacy behaviour).
 *
 * The flag check happens HERE so each branch is a distinct component
 * (Rules-of-Hooks compliant: each branch calls hooks unconditionally; only
 * the entry-point branches on the flag).
 */
export function OutputsDock() {
  if (isAiPanelV2Enabled()) {
    return <OutputsDockProviderHost />
  }
  return <OutputsDockLegacyHost />
}

/**
 * FF-on host: consumes the singleton conversation from the
 * `<ConversationProvider>` mounted at the canvas root. Never calls
 * `useConversation()`. Throws if the provider is missing (which would
 * indicate a wiring bug — the provider must always wrap the dock under
 * FF-on).
 */
function OutputsDockProviderHost() {
  const { sendMessage, dispatchAction } = useConversationContext()
  return <OutputsDockBody sendMessage={sendMessage} dispatchAction={dispatchAction} />
}

/**
 * FF-off host: owns its own `useConversation()` instance (legacy path —
 * matches origin/staging behaviour before the floating-first port).
 */
function OutputsDockLegacyHost() {
  const { sendMessage, dispatchAction } = useConversation()
  return <OutputsDockBody sendMessage={sendMessage} dispatchAction={dispatchAction} />
}

interface OutputsDockBodyProps {
  /** Forwards `opts` so Olumi's text can travel as a chip (T1H). */
  sendMessage: (text: string, opts?: { hidden?: boolean; debugSource?: string; chipMeta?: ChipMeta }) => Promise<void> | void
  dispatchAction: UseConversationReturn['dispatchAction']
}

function OutputsDockBody({ sendMessage, dispatchAction }: OutputsDockBodyProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  const coreLane = isOlumiCoreLane()
  const compareEnabled = isCompareTabEnabled()
  const latestApproved = useLatestApproved(coreLane && compareEnabled)
  const coreCompareLatest = latestApproved != null && latestApproved >= 2 ? latestApproved : null
  const coreCompareAvailable = coreCompareLatest !== null
  const compareTarget = coreLane && !coreCompareAvailable ? 'diagnostics' : 'compare'
  // ⭐ THE DEFAULT TAB, AND THE ONLY SITE THAT DECIDES WHERE A FRESH SESSION
  // LANDS. `useDockState` reaches for this default ONLY when sessionStorage
  // holds nothing valid for this key — a restored session wins outright — so
  // this is exactly "the tab when nobody has chosen". Ruling and the three
  // things it is not: `DEFAULT_WORKSPACE_SURFACE` in the shell contract.
  const [state, setState] = useDockState<OutputsDockState>(STORAGE_KEY, {
    isOpen: true,
    activeTab: DEFAULT_WORKSPACE_SURFACE,
  })
  // Conversation callbacks come from props so the OutputsDock function above is
  // the single useConversation() host; OutputsDockBody never calls it
  // directly. Under the aiPanelV2 floating-first UX, the canvas-root
  // ConversationProvider becomes the singleton instead — see
  // ReactFlowGraph.tsx.
  // An empty thread has no ConversationPanel to register guidance callbacks.
  // Analysis belongs to the existing conversation host, independently of the
  // transcript lifecycle. Keep the same reveal behaviour as registered actions.
  const dispatchCanonicalAction = useMemo(() => withOlumiReveal(dispatchAction), [dispatchAction])
  const dispatchCanonicalActionRef = useRef<typeof dispatchCanonicalAction>(null)
  // Save can yield across a host update or unmount. Only the committed, mounted
  // host may dispatch its pending run; a replacement host owns a separate ref.
  useLayoutEffect(() => {
    dispatchCanonicalActionRef.current = dispatchCanonicalAction
    return () => { dispatchCanonicalActionRef.current = null }
  }, [dispatchCanonicalAction])

  // Tab guards: a persisted tab whose flag is off cannot be honoured, so the
  // choice is void and the session falls back to the DEFAULT. Not an override —
  // there is nothing left to override, because the surface the user chose does
  // not exist under this flag posture.
  //
  // ⚠ 26 Sep 2026: the default is now Olumi, which IS flagged (`aiPanelV2`), so
  // "the default is always a safe landing" stopped being true. The landing is
  // the default when Olumi can be shown, else `UNFLAGGED_FALLBACK_SURFACE`
  // (Reasoning, unflagged by ruling) — so this fallback can never itself be
  // flagged off.
  useEffect(() => {
    const landing = isAiPanelV2Enabled() ? DEFAULT_WORKSPACE_SURFACE : UNFLAGGED_FALLBACK_SURFACE
    if (state.activeTab === 'journey' && !isJourneyTabEnabled()) {
      setState(prev => ({ ...prev, activeTab: landing }))
    }
    if (state.activeTab === 'compare' && !compareEnabled) {
      setState(prev => ({ ...prev, activeTab: landing }))
    }
    if (state.activeTab === 'olumi' && !isAiPanelV2Enabled()) {
      setState(prev => ({ ...prev, activeTab: UNFLAGGED_FALLBACK_SURFACE }))
    }
    // The lane's own surfaces both ways: Team only on the lane, and a tab the lane hides (a restored Model or Compare) never on it.
    if (!coreLaneShowsSurface(state.activeTab)) {
      setState(prev => ({ ...prev, activeTab: landing }))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- one-time init guard

  // (UX correction P0 redirect effect is mounted later, after the
  // floatingPanelIsOpen subscriber is declared — keeps Rules of Hooks
  // happy with the deps array.)

  /**
   * Session-scoped override that ends the first-use rail (see
   * `shouldRenderFirstUseRail`). Raised by the rail's own chevron
   * (`toggleOpen`), by a started run, by the collapsed-response signal, and by
   * a forced tab activation. Never persisted, so a returning user with no
   * analysis still gets the rail.
   *
   * Declared HERE, above the E1 sync effect, because that effect raises it —
   * keeping the declaration below its first use would rely on closure timing to
   * stay legal.
   */
  const userExplicitlyOpenedRailRef = useRef(false)

  // E1: Sync external tab changes from Zustand store (programmatic navigation).
  // Also watches activeOutputTabVersion so `forceActivateOutputTab` triggers
  // the sync even when the tab value itself didn't change — e.g. auto-dock
  // wants 'results' and global is already 'results' but the dock has a
  // different tab persisted to localStorage.
  const externalTab = useUIStore(s => s.activeOutputTab)
  const externalTabVersion = useUIStore(s => s.activeOutputTabVersion)
  const prevExternalTabRef = useRef(externalTab)
  const prevExternalVersionRef = useRef(externalTabVersion)
  useEffect(() => {
    const tabChanged = externalTab !== prevExternalTabRef.current
    const versionChanged = externalTabVersion !== prevExternalVersionRef.current
    if (!tabChanged && !versionChanged) return
    prevExternalTabRef.current = externalTab
    prevExternalVersionRef.current = externalTabVersion
    // J1 step 4: a tab asked for (a canvas ask opening the Olumi tab, a chip opening the Team tab) is shown: the brief's account gives way.
    if (isOlumiCoreLane()) useBriefPanelOpen.setState({ sid: null }) // L34 F2
    // ROADMAP 2.639 — a forced activation must also make the dock VISIBLE.
    //
    // The aside carries `hidden` (display:none) whenever an overlay right-panel
    // is active (`isOverlayPanelActive`, this file). Auto-dock already clears it
    // — see the `openRightPanel('results')` on the auto-open path below, "Task F
    // ... close overlay panels so OutputsDock becomes visible". This effect, the
    // OTHER programmatic-navigation entry point, did not; and it is the one the
    // 0.32.0 panel verbs (`open_panel` / `open_section`) ride, via
    // `forceActivateOutputTab`. With the provenance or clarifier hub open the
    // assistant "opened" a panel behind display:none: the turn reported success
    // and nothing on screen moved.
    //
    // ⚠ VERSION-COUNTER PATH ONLY, deliberately. `setActiveOutputTab` does not
    // bump `activeOutputTabVersion` (uiStore.ts), so a plain value sync leaves a
    // hub the user opened for themselves exactly where they put it. Closing an
    // overlay is a claim on the user's screen, and only navigation that has
    // already decided to front the dock is entitled to make it.
    if (versionChanged) {
      useUIStore.getState().openRightPanel('results')
    }
    // Validate the requested tab is enabled before navigating.
    //
    // ⚠ THE FALLBACK MOVED; THE PASS-THROUGH DID NOT. An explicit request for
    // `'results'` still resolves to `'results'` — this branch only fires when
    // the requested surface is FLAGGED OFF and there is nothing to honour, so
    // it is a default, not an override. That distinction is load-bearing: the
    // 0.32.0 panel verbs (`open_panel` / `open_section`) ride this path via
    // `forceActivateOutputTab`, and remapping a live request here would make
    // the assistant open a surface it did not name.
    // Resolve a request for Compare to Model while the lane is waiting for approved versions.
    const resolvedTab = (externalTab === 'compare' && !compareEnabled)
      || (externalTab === 'journey' && !isJourneyTabEnabled())
      || (externalTab === 'olumi' && !isAiPanelV2Enabled())
      || !coreLaneShowsSurface(externalTab)
      ? DEFAULT_WORKSPACE_SURFACE
      : externalTab === 'compare' ? compareTarget : externalTab
    // A forced activation OF THE OLUMI TAB must also clear the FIRST-USE RAIL,
    // for the same reason `versionChanged` clears an overlay panel above. Since
    // 16 Aug the rail persists until an analysis result exists, and
    // `effectiveIsOpen` is `isFirstUse ? false : state.isOpen` — so the
    // `isOpen: true` below is overridden by the rail, and `revealOlumiSurface()`
    // would "open" a dock that stays 40px wide. That is ROADMAP 2.639's defect
    // (the turn reports success and nothing on screen moves) reachable again
    // through a different override, so it gets 2.639's answer. This is what
    // makes the class-8 guarantee true.
    //
    // ⚠ SCOPED TO 'olumi' DELIBERATELY, and the wider version cost a measured
    // regression. Clearing the rail on ANY forced activation looks equivalent —
    // both are "programmatic navigation that has decided to front the dock" —
    // but a forced 'results' activation on the 0→N draft transition bumps the
    // same counter. The rail would therefore be cleared by the draft itself, the
    // dock would re-claim its full width with no analysis in it, and the
    // post-draft fit went straight back to the clamped 843px that lane existed
    // to fix — the class-8 change silently undoing the coexistence change, on
    // the one journey both were written for. Caught only by re-running the
    // browser measurement on the final tip.
    //
    // ⚠⚠ AND THAT `forceActivateOutputTab('results')` IS THE ONE SITE THE 9 Sep
    // 2026 DEFAULT-TAB RULING DOES NOT REACH FROM THIS FILE. It lives in
    // `FirstUseComposer.tsx:219`, outside this lane's ownership, and it fires on
    // the 0→N draft transition — so a fresh individual who types a brief is
    // still put on Analysis by it, whatever `DEFAULT_WORKSPACE_SURFACE` says.
    // It is deliberately NOT worked around here: remapping a live, explicit
    // request inside this sync effect would also remap the assistant's
    // `open_panel` verb, which is the defect above in a new coat. The smallest
    // enabling change is that one literal in its own file, by its own owner.
    //
    // The two are different questions (trap 21): "reveal the Olumi thread"
    // legitimately claims the dock; "the draft landed, front Analysis" does not.
    // A run start clears the rail through its own effect, so nothing else needs
    // this.
    //
    // ⚠⚠ THE EXAMPLE ABOVE IS NOW HISTORICAL — UPDATED 10 Sep 2026, IN THE SAME
    // COMMIT THAT CHANGED IT. This comment used to assert, in the present tense,
    // that "`FirstUseComposer` calls `forceActivateOutputTab('results')` on the
    // 0→N draft transition". IT NO LONGER DOES: per Paul ("on initial model
    // generation, the AI chat panel should be displayed first") that transition
    // now forces **'olumi'**, so it takes the rail-ending branch below BY
    // DESIGN — it is the "reveal the Olumi thread" case, not the "front
    // Analysis" case. The scoping rule and its reasoning are UNCHANGED and
    // still load-bearing; only the cited caller moved. Left in place rather
    // than deleted because the 843px regression is real and the next lane
    // widening this predicate needs to know why it is narrow — but a comment
    // left asserting the old call site in the present tense is exactly how that
    // call site gets re-introduced.
    if (forcedActivationEndsRail(versionChanged, resolvedTab)) {
      userExplicitlyOpenedRailRef.current = true
    }
    setState(prev => {
      if (prev.activeTab === resolvedTab && prev.isOpen) return prev
      return { ...prev, isOpen: true, activeTab: resolvedTab as OutputsDockTab }
    })
  }, [externalTab, externalTabVersion, setState, compareEnabled, compareTarget])


  // Phase 1A.5: Debug controls visibility (Shift+D shortcut)
  const { showDebug } = useDebugShortcut()

  // Phase 2 Sprint 1B: Slow-run UX feedback (20s/40s thresholds)
  const runStartTimeRef = useRef<number | null>(null)

  // Transition bridge: snapshot of pre-analysis review progress captured at run time
  const transitionBridgeRef = useRef<{ verifiedCount: number; influenceCoverage: number }>({ verifiedCount: 0, influenceCoverage: 0 })

  // Phase 2: Response warnings banner dismissal state
  const [warningsDismissed, setWarningsDismissed] = useState(false)
  // P2: Degraded/partial state banner dismissal
  const [degradedBannerDismissed, setDegradedBannerDismissed] = useState(false)
  const scenarioComparison = useScenarioComparison()

  const results = useCanvasStore(s => s.results)
  const robustnessRunId = results?.hash ? `run-${results.hash.slice(0, 8)}` : undefined

  // React #185 FIX: Combine state selectors with shallow comparison
  // Using individual selectors for objects (runMeta, graphHealth, etc.) caused
  // infinite re-render loops in production builds because Zustand v5's
  // useSyncExternalStore triggers re-renders when object references change,
  // even if contents are identical. The shallow comparator prevents this.
  const {
    runMeta,
    graphHealth,
    showResultsPanel,
    showComparePanel,
    hasCompletedFirstRun,
    nodes,
    edges,
    framing,
  } = useCanvasStore(
    useShallow(s => ({
      runMeta: s.runMeta,
      graphHealth: s.graphHealth,
      showResultsPanel: s.showResultsPanel,
      showComparePanel: s.showComparePanel,
      hasCompletedFirstRun: s.hasCompletedFirstRun,
      nodes: s.nodes,
      edges: s.edges,
      framing: s.currentScenarioFraming,
    }))
  )

  // The server's run state says whether this scenario has been Run — the run control then offers to run AGAIN
  // (`selectRunOnRecord`; a stale cold reload restores that verdict without the result block).
  const runOnRecordLocally = useCanvasStore(s => selectRunOnRecord(s.analysisStateV1))
  // A saved Run the boot could not confirm still EXISTS: the control offers to run again and one sentence says why the
  // Run is not shown, never "first pass" (`declinedSavedRunStore.ts`; P0 #72 5893379882).
  const declinedSavedRun = useDeclinedSavedRunStore(s => s.declined)
  const currentScenarioIdForRun = useCanvasStore(s => s.currentScenarioId)
  const savedRunUnconfirmed = selectSavedRunUnconfirmed(declinedSavedRun, currentScenarioIdForRun, runOnRecordLocally)
  // The olumi-core lane's View (olumi.view/2): read for this scenario (src/olumiView/follow.ts); the canvas, the chat and the Team tab
  // are all drawn from it (src/olumiView/canvas.ts), so the canvas never re-triggers the read.
  const coreView = useViewStore(shownModel)
  const checkCount = useLaneTabCount('analysisNew')
  const teamCount = useLaneTabCount('team')
  useViewFollows(isOlumiCoreLane(), currentScenarioIdForRun ?? null)
  useViewCanvas(isOlumiCoreLane())
  // J1 step 4 gave the brief's account a focused panel (olumiView/BriefPanel).
  // L34 F2: the dock keeps its active tab until the brief is explicitly opened.
  const briefPanel = useBriefPanelShown() && isOlumiCoreLane()
  // J1 gate: a revealed view or a piece of evidence open from the board is a focused panel too, as the brief's account is: the selection
  // footer and the composer step out of its way. The tab strip stays (18 Nov: a detail never hides the dock's navigation).
  const revealOpen = useReveal((r) => r.selected !== null || r.evidence !== null) && isOlumiCoreLane()
  // A member core holds until they have given or skipped their own view (the View's `gated`) lands on it, in the Team tab, and no Olumi
  // note is drawn until they have (PILOT-PACK 1.1, src/olumiCore/ownViewFirst.ts). The landing happens once per scenario and person: once
  // they have given or skipped, nothing moves them again.
  const ownViewFirst = useOwnViewFirst(isOlumiCoreLane())
  const ownViewLanded = useRef<string | null>(null)
  useEffect(() => {
    if (!ownViewFirst) return
    const v = useViewStore.getState().view
    const at = `${useViewStore.getState().sid}:${v?.you_id}`
    if (ownViewLanded.current === at) return
    ownViewLanded.current = at
    setState((prev) => ({ ...prev, isOpen: true, activeTab: 'team' }))
    useUIStore.getState().setActiveOutputTab('team' as OutputTab)
    if (typeof window !== 'undefined') window.requestAnimationFrame(() => { document.querySelector<HTMLTextAreaElement>('[data-testid="team-view-text"]')?.focus() })
  }, [ownViewFirst]) // eslint-disable-line react-hooks/exhaustive-deps -- setState is stable
  useViewNote(isOlumiCoreLane() && !ownViewFirst)
  // Each member sees the others' input arrive: the View read again while the page is seen (R2).
  useViewPoll(isOlumiCoreLane())
  // The canvas's asks are answered while the dock is on the page, collapsed or on another tab (lane audit 24).
  useAnswersAsks(isOlumiCoreLane())
  const runOnRecord = runOnRecordLocally || savedRunUnconfirmed
  const runStateKindForStatus = useCanvasStore(s => s.analysisStateV1?.run_state.kind ?? null)

  // Actions don't need shallow - they're stable references
  const setShowResultsPanel = useCanvasStore(s => s.setShowResultsPanel)
  const setShowComparePanel = useCanvasStore(s => s.setShowComparePanel)
  const setHighlightedNodes = useCanvasStore(s => s.setHighlightedNodes)
  const applyAutoFixChanges = useCanvasStore(s => s.applyAutoFixChanges)
  // P2: Success target affordance - threshold update
  const setGoalThreshold = useCanvasStore(s => s.setGoalThreshold)
  const setActiveGuidanceItem = useGuidanceStore(s => s.setActiveGuidanceItem)

  // Derived values from runMeta
  const diagnostics = runMeta.diagnostics
  const correlationIdHeader = runMeta.correlationIdHeader
  const effectiveCorrelationId = correlationIdHeader || diagnostics?.correlation_id
  const hasTrim = diagnostics?.trims === 1
  const hasDiagnostics = !!diagnostics
  const correlationMismatch = !!(
    diagnostics?.correlation_id &&
    correlationIdHeader &&
    diagnostics.correlation_id !== correlationIdHeader
  )

  const isPreRun = !hasCompletedFirstRun
  // DL ruling A (23 Oct): only on a program board, whose Run is automatic, do the served words take the pre-analysis
  // panel's place (its "Analyse anyway" included). Every other board keeps that panel unchanged.
  const viewOnlyChancesServed = useViewOnlyRunChances()
  // U2: the legacy goal-threshold modal and the results "how computed" card open only from ResultsBody, which a program
  // board never mounts; they are not mounted there either. Only a board known not to be a program mounts the legacy
  // surfaces: while its read is pending or failed a board may be one, and a known program stays one across re-reads.
  const programBoardDock = useSavedModelProgramState() !== 'not_program'
  const viewOnlyChances = programBoardDock ? viewOnlyChancesServed : null
  // P1 S6b (30 Oct): the person reads a program Run's chances here, so S6's record door sits under them too, on S6's gate
  // (a bound, current Run; never for a viewer, below). The same modal and read-back; Reasoning keeps its own door.
  const programShowsResult = useProgramBoardShowsResult()
  const programDecisionRecord = useDecisionRecordForScenario(currentScenarioIdForRun)
  // ⭐ ONE RERUN CONTROL (`workspaceShell/rerunControl.ts`): after the first Run, the footer's Re-analyse when the
  // model changed, otherwise the composer icon. Read once here for the composer; the bar reads the same predicate.
  const rerunInputs = useReanalyseBarInputs()
  const shellRerun = shellRerunControl(rerunInputs)
  // Reasoning's pre-run status names a Run on record instead of "No analysis has run yet" (DL #75 5922639119).
  const runOnRecordWithoutResult = selectRunOnRecordWithoutResult({ isPreRun, savedRunUnconfirmed, runStateKind: runStateKindForStatus })
  // Empty state: hide panel when canvas has no nodes (FF off).
  const hasGraphContent = nodes.length > 0

  // aiPanelV2 first-use derivation. When the floating-first UX is ON and
  // there's no graph + no real (non-synthetic) messages, the dock collapses
  // to its 40px rail and the floating composer becomes the entry point.
  // The collapse is NOT persisted — derived per render so returning users
  // with an empty canvas only see the rail until they explicitly engage.
  const aiPanelV2On = isAiPanelV2Enabled()
  // Read here (not at the later `resultsStatus` site) because the rail
  // derivation below needs it and runs first. Same selector, so no extra
  // subscription cost beyond the one hook call.
  const railResultsStatus = useCanvasStore(selectResultsStatus)
  // "A run is in flight." Mirrors the auto-switch effect's own `isNowActive`
  // notion — anything that is not idle/cancelled — so the two cannot drift into
  // disagreeing about what an active run is.
  const analysisActive = railResultsStatus !== 'idle' && railResultsStatus !== 'cancelled'
  const conversationCtxForFirstUse = useOptionalConversationContext()
  const realMessageCount = conversationCtxForFirstUse
    ? conversationCtxForFirstUse.messages.filter((m) => !m.synthetic).length
    : 0
  // First-use ends when a MODEL EXISTS — the thing the panel reports on (ruling
  // R1, 16 Aug 2026) — OR the user explicitly expands the dock (the rail's
  // chevron), OR a run starts (see the auto-switch effect, which drops the lock
  // so a running analysis is visible). We do NOT use realMessageCount here —
  // the brief is explicit that the empty Analysis tab should not flash after a
  // user message but before the graph builds.
  //
  // ⚠⚠ THIS INPUT HAS FLIPPED TWICE IN ONE DAY. It was `!hasGraphContent`,
  // became `!hasCompletedFirstRun` on 16 Aug (#728, to close a measured 843px
  // graph clamp), and R1 reverts it — because Paul's veto is about VISIBILITY
  // and the 843px measurement is about WIDTH. R1's width half (a pre-analysis
  // narrowing) is WITHDRAWN as of 17 Aug: it bought no legibility at any dock
  // width and cost 35% of the panel's content budget. This VISIBILITY rule is
  // untouched by that. See the predicate's own header for the full record.
  // UI restore stage 1, rows 3 and 4 (DL ruling 10 Nov): on the olumi-core lane a scenario waiting for its brief opens on the rail, as
  // the previous product's first use did; the brief is typed in the welcome composer on the canvas (olumiView/ViewWelcome.tsx). A
  // member core holds for their own view first is not writing a brief, and a rail the person opened stays open.
  const viewUuid = useViewStore((s) => s.uuid)
  // A drafted model can already be shown before the scenario has an approved version.
  // Keep the dock on that model while the scenario identity settles.
  const onScreen = currentScenarioIdForRun ?? null
  const awaitsBrief = useViewStore((s) => shownModel(s) === null && awaitsBriefOf(s, onScreen))
  const isFirstUse = isOlumiCoreLane()
    ? awaitsBrief && !ownViewFirst && !userExplicitlyOpenedRailRef.current
    : shouldRenderFirstUseRail({
    aiPanelV2On,
    hasModelContent: hasGraphContent,
    analysisActive,
    userExplicitlyOpened: userExplicitlyOpenedRailRef.current,
  })
  // realMessageCount kept for downstream consumers (Olumi tab empty-state
  // logic); intentionally does NOT participate in isFirstUse.
  void realMessageCount

  // Visual open state: first-use forces the collapsed rail WITHOUT writing the
  // persisted preference (a returning user with an empty canvas must still get
  // the rail). Defined once here and reused by the docked-Olumi close-effect
  // below, the --dock-right-offset effect, and render.
  const effectiveIsOpen = isFirstUse ? false : state.isOpen
  // On the lane a scenario waiting for its brief has the Olumi tab ready behind the rail, so opening the rail lands on the conversation.
  // Decided by the View, never by the canvas being empty for a moment while a paired scenario's View loads (lane audit 1.1).
  useEffect(() => {
    // A member core holds for their own view lands on it instead (above): the brief is not theirs to write.
    if (!isOlumiCoreLane() || !awaitsBrief || ownViewFirst) return
    setState((prev) => ({ ...prev, activeTab: 'olumi' }))
    useUIStore.getState().setActiveOutputTab('olumi' as OutputTab)
  }, [awaitsBrief, viewUuid]) // eslint-disable-line react-hooks/exhaustive-deps -- setState is stable
  // ACCOUNTS viewer mode (PANEL 5947736451): a viewer keeps the results and loses the
  // readiness / re-analyse bars and the Run action. Only the owner can run.
  const isViewer = useIsViewer()

  // Round 3 UX correction: clicking the Olumi tab CLOSES the floating panel
  // and shows the docked Olumi conversation (see handleTabClick). For the
  // non-click paths (programmatic setActiveOutputTab, persisted state on
  // page load) we add a guard effect below so the duplicate-readable-
  // surface invariant ("never both at once") still holds.
  // Keep the selected tab and its panel paired while the lane is waiting for approved versions.
  const effectiveActiveTab = state.activeTab === 'compare' ? compareTarget : state.activeTab

  /**
   * ⭐⭐ ONE DERIVATION OF "THIS RUN START WILL FRONT THE ANALYSIS TAB", read by
   * BOTH the merged auto-switch effect below and the run announcer's yield rule.
   *
   * It lived inside the effect until 10 Sep 2026, and the announcer could only
   * see the CONSEQUENCE of it — `state.activeTab` — which is one commit behind
   * at a run start because the effect that moves the tab runs in the same flush.
   * So the announcer announced a start that the banner was about to announce
   * again, and the predicate's two attempted fixes each closed one direction and
   * opened the other. Hoisted rather than recomputed at the call site: a second
   * `Boolean(showResultsPanel)` would be a hand-maintained mirror of this one
   * (trap 12), and a mirror of the navigation decision is exactly what the yield
   * rule must not have.
   *
   * Read the full four-cell domain at `runAnnouncementForTransition`'s START arm
   * in `analysisRunStatus.ts`.
   */
  const navigatesToAnalysisTab = Boolean(showResultsPanel)

  // Track the last non-Olumi tab the user was on so the docked-Olumi
  // float-out path can return them to that context (Reasoning / Analysis /
  // Compare / Model / Journey) rather than always landing on one surface.
  //
  // The fallback arm is reached when the session OPENED or RESTORED straight
  // into the Olumi tab, so no non-Olumi tab was ever recorded. It must never be
  // Olumi itself — a swap from Olumi to Olumi leaves the floating panel
  // yielding to the dock and the float-out showing nothing — which is why it is
  // `UNFLAGGED_FALLBACK_SURFACE` and not the (now Olumi) default.
  const lastNonOlumiTabRef = useRef<OutputsDockTab>(
    effectiveActiveTab !== 'olumi' ? effectiveActiveTab : UNFLAGGED_FALLBACK_SURFACE,
  )
  useEffect(() => {
    if (effectiveActiveTab !== 'olumi') lastNonOlumiTabRef.current = effectiveActiveTab
  }, [effectiveActiveTab])
  // Retire the floating/hero Olumi surface ONLY when the docked composer will
  // actually take over — i.e. dockHostsOlumi: the Olumi tab is selected AND the
  // dock is showing its body (effectiveIsOpen), not the empty-canvas/collapsed
  // rail. Closing it whenever the tab is merely selected (the old behaviour)
  // strands the user with zero composers on the rail. The singleton
  // ConversationContext preserves draft + message state, so this is a clean
  // surface switch with no data loss. Single source of truth: olumiSurface.ts.
  useEffect(() => {
    if (!dockHostsOlumi({ dockEffectiveOpen: effectiveIsOpen, dockTab: state.activeTab })) return
    if (useFloatingPanelState.getState().isOpen) {
      useFloatingPanelState.getState().close()
    }
  }, [state.activeTab, effectiveIsOpen])
  // Symmetric RE-ENGAGE (empty-canvas never-zero guarantee). When the dock is
  // NOT hosting the Olumi composer (collapsed rail or a non-Olumi tab) and no
  // surface is open, an EMPTY canvas must re-open the first-use hero. Without
  // this, opening the dock to Olumi and then collapsing it strands the user
  // with zero composers: the close-effect above retired the hero, and
  // FirstUseComposer's one-shot auto-open won't re-fire. Empty-canvas only — a
  // populated canvas keeps the deliberate "collapsed; reopen from the rail"
  // state (resolveOlumiSurface → 'none'). A user-opened floating panel (isOpen
  // already true) is left untouched. Mirrors the close-effect; together they
  // keep exactly one Olumi composer on an empty canvas. SoT: olumiSurface.ts.
  useEffect(() => {
    if (hasGraphContent) return
    if (dockHostsOlumi({ dockEffectiveOpen: effectiveIsOpen, dockTab: state.activeTab })) return
    if (!useFloatingPanelState.getState().isOpen) {
      useFloatingPanelState.getState().open('system-first-use')
    }
  }, [hasGraphContent, state.activeTab, effectiveIsOpen])
  const openFloatingByUser = useFloatingPanelState((s) => s.open)

  // First-touch response signal (collapsed-dock defect). On the empty-canvas
  // first-use journey the dock is the collapsed rail and the floating hero
  // (FirstUseComposer) — which has NO transcript — is the entry point. When the
  // user sends a brief and CEE replies with a clarify_v2 question + chips (a
  // conversational turn that drafts no graph), that response renders ONLY in the
  // collapsed Olumi tab: the user typed, the spinner ended, and nothing visibly
  // happened. A DRAFT turn masks the same gap (canvas populates + the 0→N
  // reposition force-activates Analysis); a clarify turn adds no nodes, so
  // neither fires. Surface it by docking the Olumi tab — the same rail-override
  // drop + tab-dock the user's own chevron-expand performs (toggleOpen).
  //
  // The same gap swallows a FAILED turn: when the send times out / errors, the
  // "Not delivered" marker + Retry + recovery guidance render only inside the
  // collapsed dock (the user typed, waited, and saw nothing). An invisible error
  // is worse than an invisible question, so a failed turn surfaces the same way
  // (latestRealMessageIsFailedTurn) — a distinct predicate, never a loosening of
  // the assistant-reply scan.
  //
  // The decision + both message scans are pure/tested helpers
  // (collapsedResponseSignal.ts); this effect only gathers inputs and, on the
  // true→false isThinking EDGE of a live send, acts. The edge is the reliable
  // "user's own composer send" discriminator — hydration/session-resume set
  // isThinking=false without a preceding true, so a page load never trips it,
  // and a background/system failure (which adds no user bubble) surfaces nothing.
  const conversationIsThinking = conversationCtxForFirstUse?.isThinking ?? false
  // ⭐ THE FOOTER KEEPS ITS SPACE WHILE A TURN IS IN FLIGHT (S-F): a bar collapsing mid-turn moved a bottom reader's
  // dialogue. Its wording is never held — only the space, released when the turn settles (`useHeldHeightWhile`).
  const heldFooter = useHeldHeightWhile(conversationIsThinking)
  const prevConversationThinkingRef = useRef(conversationIsThinking)
  const conversationMessagesRef = useRef(conversationCtxForFirstUse?.messages)
  conversationMessagesRef.current = conversationCtxForFirstUse?.messages
  const floatingPanelIsOpen = useFloatingPanelState((s) => s.isOpen)
  const floatingPanelSource = useFloatingPanelState((s) => s.source)
  const floatingPanelMinimised = useFloatingPanelState((s) => s.isMinimised)
  useEffect(() => {
    const wasThinking = prevConversationThinkingRef.current
    prevConversationThinkingRef.current = conversationIsThinking
    const thinkingSettled = wasThinking && !conversationIsThinking
    // A floating panel showing its own transcript already displays the reply —
    // the transcript-less first-use hero (source 'system-first-use') does not.
    const floatingTranscriptVisible =
      floatingPanelIsOpen && !floatingPanelMinimised && floatingPanelSource !== 'system-first-use'
    const surface = shouldAutoExpandDockForResponse({
      aiPanelV2On,
      thinkingSettled,
      dockCollapsed: !effectiveIsOpen,
      hasGraphContent,
      floatingTranscriptVisible,
      hasAssistantReply: latestRealMessageIsAssistantReply(conversationMessagesRef.current),
      hasFailedTurn: latestRealMessageIsFailedTurn(conversationMessagesRef.current),
    })
    if (!surface) return
    // Same override the user's explicit rail-expand uses: drop the first-use
    // rail lock for the session and dock the Olumi tab. The close-effect above
    // then retires the first-use hero, leaving exactly one Olumi surface.
    userExplicitlyOpenedRailRef.current = true
    setState((prev) => ({ ...prev, isOpen: true, activeTab: 'olumi' }))
    useUIStore.getState().setActiveOutputTab('olumi' as OutputTab)
  }, [
    conversationIsThinking,
    aiPanelV2On,
    effectiveIsOpen,
    hasGraphContent,
    floatingPanelIsOpen,
    floatingPanelSource,
    floatingPanelMinimised,
    setState,
  ])

  // Round-14: coordinates a user-initiated float-out from ANY trigger
  // (the OlumiTabBody float-out icon, the persistent strip's chevron, the
  // strip's redirect-mode button click). When the active dock tab is
  // 'olumi', we must swap it to a non-Olumi fallback BEFORE opening the
  // floating panel — otherwise FloatingOlumiPanel's render-time
  // yieldToDockedOlumi guard suppresses the panel mount and the user
  // sees nothing. The sessionStorage write is synchronous so the
  // floating panel's persisted-state fallback read agrees with the
  // React state on the very first render (useDockState's effect-based
  // write would land too late). When activeTab is not 'olumi', the
  // swap is skipped — just opens the panel.
  const floatOutToWindow = () => {
    // The olumi-core lane mounts no floating panel: every way to Olumi fronts this dock's Olumi tab, with its composer (review 00065).
    if (isOlumiCoreLane()) {
      setState((prev) => ({ ...prev, isOpen: true, activeTab: 'olumi' }))
      useUIStore.getState().setActiveOutputTab('olumi' as OutputTab)
      // Once the tab has drawn its composer, the person is in it (review 00066 ledger).
      if (typeof window !== 'undefined') window.requestAnimationFrame(() => { focusDockedOlumi() })
      return
    }
    if (state.activeTab === 'olumi') {
      const fallback = lastNonOlumiTabRef.current
      try {
        const cur = JSON.parse(sessionStorage.getItem(OUTPUTS_DOCK_STORAGE_KEY) || '{}')
        sessionStorage.setItem(
          OUTPUTS_DOCK_STORAGE_KEY,
          JSON.stringify({ ...cur, activeTab: fallback }),
        )
      } catch {
        // sessionStorage blocked (private mode, quota). The React
        // setState below still runs; useDockState's effect catches up.
      }
      setState((prev) => ({ ...prev, activeTab: fallback }))
      useUIStore.getState().setActiveOutputTab(fallback as OutputTab)
      /**
       * ⭐ THE REQUEST WAITS ONE FRAME, AND THAT IS THE WHOLE FIX FOR A
       * TWO-CLICK FLOAT-OUT.
       *
       * The swap above is bookkeeping — it exists so `yieldToDockedOlumi` does
       * not suppress the panel mount. But writing `setActiveOutputTab` also
       * moves `externalTab`, which is a dependency of the external-tab sync
       * effect, and THAT effect reads a closed dock as a state to correct:
       * `if (prev.activeTab === resolvedTab && prev.isOpen) return prev` —
       * otherwise `isOpen: true`.
       *
       * Issued synchronously, the order was: bookkeeping → shell collapses the
       * dock (`isOpen: false`) → commit → sync effect runs, sees the tab it
       * asked for but a CLOSED dock, and re-opens it. The float-out's own
       * bookkeeping woke the effect that undid the float-out's collapse, and
       * the composition reconciler then minimised the panel the user had just
       * asked for. Measured at four viewports: the chevron took TWO clicks at
       * 1280 and 1440 (where the constrained rule makes the shell collapse the
       * dock) and one at 1680 and 1920 (where it does not, so no collapse
       * existed to undo).
       *
       * Deferred by one frame, the sync effect runs FIRST, against an open dock
       * already on the fallback tab — so its guard returns `prev` untouched,
       * exactly as designed — and the collapse that follows has no pending
       * dependency change left to wake it. No predicate is widened and no
       * ownership rule is reinterpreted; two steps that were racing are
       * sequenced. The sessionStorage write above stays synchronous, because
       * the reason for THAT is a first-render read, not this ordering.
       */
      const request = () => requestFloatingOlumiSurface(() => openFloatingByUser('user'))
      if (typeof window === 'undefined') request()
      else window.requestAnimationFrame(request)
      return
    }
    requestFloatingOlumiSurface(() => openFloatingByUser('user'))
  }

  const transitionReceipt = useTransitionReceipt((s) => s.receipt)

  // Factors needing user verification (for Model tab badge)
  const factorsToVerify = useMemo(
    () => modelTabFactorsToVerify(nodes.filter(n => n.type === 'factor' || (n.data as any)?.kind === 'factor')).length,
    [nodes],
  )

  const resultsStatus = useCanvasStore(selectResultsStatus)
  // Wave1-L2: the run's TRUE start, so the banner narrates the age of the RUN
  // rather than the age of the banner (survives remounts and tab switches).
  const resultsStartedAt = useCanvasStore(selectResultsStartedAt)
  const report = useCanvasStore(selectReport)
  const error = useCanvasStore(selectError)
  // ROADMAP 2.1127 — provenance of the report on screen, PROVEN from the store's
  // run-epoch stamps rather than inferred from `status === 'error'`.
  const reportIsFromEarlierRun = useCanvasStore(selectReportIsFromEarlierRun)
  const resultsSource = useCanvasStore(selectResultsSource)

  // A.9: Auto-dismiss conversation indicator after 5 seconds
  const [convIndicatorVisible, setConvIndicatorVisible] = useState(false)
  const prevResultsSourceRef = useRef<'direct' | 'conversation' | undefined>(undefined)
  useEffect(() => {
    if (resultsSource === 'conversation' && prevResultsSourceRef.current !== 'conversation') {
      setConvIndicatorVisible(true)
      const id = setTimeout(() => setConvIndicatorVisible(false), 5000)
      return () => clearTimeout(id)
    }
    prevResultsSourceRef.current = resultsSource
    return undefined
  }, [resultsSource])

  // ROADMAP 2.1229 — the four Supabase analysis-persistence callbacks
  // (setAnalysisRunning / resetAnalysisStatus / persistAnalysisSuccess /
  // persistAnalysisFailure) were destructured here ONLY to be handed to
  // `useV2Run` as its `V2RunPersistence`. That hook and its direct
  // browser->PLoT `/v2/run` call are retired, so this surface no longer has a
  // persistence caller. They remain exported by `useScenario` and are still
  // the right callbacks for a canonical-path writer — see the PR body for the
  // gap this leaves on the V5 block path.
  const { flushPendingSaves } = useScenario()

  // Results-surface staleness is driven by the CEE freshness slice (the single
  // source of truth) via the same fresh→unknown dirty rule as AnalysisFreshnessNotice
  // — NOT by the local `graphEditedSinceLastRun` flag, which fabricated 'stale' and
  // could contradict the CEE-only notice (e.g. a validated patch + CEE 'fresh' showed
  // "reflects the current model" alongside "may not reflect your current graph").
  // The results may be outdated when the displayed verdict is 'stale' (CEE) or
  // 'unknown' (cannot-confirm: a local edit downgraded a fresh verdict, or CEE
  // could not determine freshness). 'fresh'/'none'/null → not stale.
  //
  // ⚠ RE-POINTED (analysis-state authority, step 5). This read
  // `resolveDisplayedFreshness(analysisFreshness, dirty)` directly, which is
  // blind to CEE's composed `analysis_state` verdict — so on a refused turn the
  // strip said "current" here while the hero said "complete" and the selector
  // said "outdated", all at once. It now reads THE one selector.
  //
  // Byte-identical when CEE states no verdict: the selector's derived branch IS
  // `resolveDisplayedFreshness` over the same two store fields (plus the orphan
  // fold the strip already applied).
  // ⭐ ONE CALL, THREE MEMBERS (A3 link 4). `requiresRerun` and `semantic` join
  // `displayedFreshness` on the SAME composition — the rerun affordance's label
  // therefore cannot disagree with the strip above it, because neither of them
  // derives the fact. `requiresRerun` had NO product reader before this: CEE
  // composed its verdict on every turn and nothing consumed it.
  const composedAnalysisState = useAnalysisState()
  /**
   * ⭐⭐ ONE ANSWER TO "IS THIS CLIENT STILL WAITING?", READ BY BOTH SURFACES.
   *
   * `trust.isRunning` is `localRunning || wireRunning`, and only the local half
   * has a clock: the wire half is a statement about the turn CEE composed and
   * is cleared only by a later turn. Witnessed (bundle `b3d5806d`, 19 Sep 2026)
   * that a later turn may never come — CEE committed a run's result and
   * suppressed the directive that would have delivered it — so the wire said
   * `running` indefinitely for a run that had finished 42 seconds in.
   *
   * ⚠ IT IS DERIVED ONCE AND THREADED, never computed at each call site. The
   * cover and the tab body mount two lines apart and answer the same question;
   * deriving it twice is how a shimmering skeleton ends up above a sentence
   * saying nothing is coming (trap 21, the shape this dock has paid for before
   * in `isRunning` vs the composed pair).
   *
   * See `useAnalysisWaitExhausted.ts` for the bound and why it is imported
   * rather than written.
   */
  const provisionalWaitExhausted = useAnalysisWaitExhausted(composedAnalysisState.trust.isRunning)
  const displayedFreshness = composedAnalysisState.displayedFreshness
  const analysisNotConfirmedFresh = displayedFreshness === 'stale' || displayedFreshness === 'unknown'
  /**
   * ⚠⚠ THE REASON, NOT JUST THE FLAG — and it belongs here, beside the boolean
   * that loses it.
   *
   * `analysisNotConfirmedFresh` is ONE boolean over `'stale' || 'unknown'`, and
   * the Reasoning tab rendered "The model has changed since this analysis ran."
   * for BOTH — asserting a fact about the user's model from an absence of
   * evidence, on that panel's FIRST line. The comment a few lines below already
   * forbids exactly this ("so the stale banner never claims 'you've updated the
   * model' for a CEE-sourced 'unknown'"), and the OLD tab honours it:
   * `AnalysisFreshnessNotice` computes `freshness === 'stale'` with STRICT
   * equality and gives 'unknown' its own sentence.
   *
   * ⚠ ResultsBody deliberately does NOT receive this. The old tab already makes
   * the distinction through its own notice; handing it a second authority for
   * one question is the trap this is fixing, not a symmetry to restore.
   */
  /**
   * ⭐⭐ READ FROM THE TRUST SEMANTIC, NOT FROM `displayedFreshness` — the two
   * answer the same question and only one of them can see a LOCAL EDIT.
   *
   * `displayedFreshness` turns `'stale'` only when CEE says so. The trust
   * semantic is a SEPARATELY COMPOSED value that a local edit can turn
   * `'changed'`; `classifyFreshnessForDisplay` is one of the four routes to it,
   * not the value itself. The four are enumerated once, at
   * `components/results/analysisNew/staleReason.ts`, and deliberately not
   * repeated here. So immediately after a user edits a value, the footer said "Model
   * changed. Results may be out of date." while this panel said "We cannot
   * confirm whether this analysis reflects the current model" — both on screen,
   * witnessed on the deployed build. The panel was not being careful, it was
   * blind.
   *
   * ⚠⚠ THIS COMMENT NO LONGER RESTATES THAT FUNCTION'S RULE, DELIBERATELY.
   * What sat here was a SECOND COPY of a one-line summary that also sat in
   * `staleReason.ts`, and nothing kept the two in step — the estate's
   * hand-maintained-mirror defect, on a claim about another module's branches.
   * Both copies were rewritten together once and were STILL false, in the
   * other direction: they said a retained `'unknown'` dirtied locally yields
   * `'cannot_confirm'`, which is wrong for the `graph_patch: applied` state
   * (`VERDICT_ABSENT_FROM_PAYLOAD` + dirty, no import hold), where the
   * function returns `'changed'`. The branches are now enumerated ONCE, beside
   * the reader this line calls, in
   * `components/results/analysisNew/staleReason.ts`, derived by executing the
   * function over its whole input space and pinned by name in its spec.
   * **Read it there; do not re-summarise it here.**
   *
   * ⚠ A THIRD FALSE SENTENCE SAT HERE THROUGH `1eeb360c`, and it was the same
   * mirror one level up: BOTH files claimed the trust semantic simply IS
   * `classifyFreshnessForDisplay`. It is one route of four — see the `semantic`
   * assignment in `canvas/state/analysisStateSelector.ts` (`:584-591` at that
   * commit) — so it was a closed claim about one function, attached to a value
   * with more routes than it accounts for. Corrected in both copies together;
   * the routes are listed only in `staleReason.ts`.
   *
   * ONE shared admission, read by both surfaces. The fail-closed rule is
   * unchanged: only the authority's own `'changed'` licenses the stronger
   * sentence — see `staleReasonFromTrustSemantic`.
   */
  /**
   * ⚠ READ FROM THE BINDING ALREADY IN SCOPE, NOT FROM A SECOND SUBSCRIPTION.
   * The first cut called `useAnalysisTrust()` here — which is literally
   * `useAnalysisState().trust`, and `composedAnalysisState` is that same
   * selector, already bound above in this component (no line number here —
   * this PR removed one from `adapters.ts` for going stale, and the first
   * draft of this sentence had gone stale the same way). Two independent subscriptions to one
   * authority is harmless within a render and is exactly what the comment
   * beneath this argues against; caught in review.
   */
  const analysisStaleReason = staleReasonFromTrustSemantic(composedAnalysisState.trust.semantic)
  // Brief step 6 — the composed run state that decides WHICH truth-state
  // banner this surface may render. It derives nothing new: it maps the
  // verdicts the refusal/freshness/results owners already publish onto the
  // contract's state names.
  //
  // ⚠ THE MIGRATION HAS LANDED, AND IT IS A UNION, NOT THE ONE-LINE SWAP THIS
  // COMMENT USED TO PROMISE. `useAnalysisRunState` now consumes
  // `useAnalysisState()`'s wire verdict as the authority while keeping the local
  // refusal limb, because #737's selector never mints `refused` from legacy
  // signals — a plain substitution would have re-darked the refusal notice. See
  // that file's header for the precedence order and the one adjudicated cell.
  const analysisRunState = useAnalysisRunState()
  // Anchor-run-control (Paul, 21-Jul): the sticky bottom AnalysisFooter is the
  // SOLE Rerun owner in every post-run state — it carries the robustness
  // verdict AND the Rerun action together, and being OUTSIDE the scroller it is
  // the tab's most reliable always-visible recovery affordance. The freshness
  // strip (AnalysisFreshnessNotice) still states fresh/stale/unknown but no
  // longer renders a Rerun, so there is exactly one Rerun and no duplicate.
  // Within the not-fresh window, distinguish a model that definitely CHANGED since
  // the run (CEE 'stale' or a local edit that downgraded a retained 'fresh') from a
  // CANNOT-CONFIRM state where CEE could not determine freshness — so the stale
  // banner never claims "you've updated the model" for a CEE-sourced 'unknown'.

  // Results Panel Redesign: Section data hook for RecommendationSection, DriversSection, ConfidenceSection
  const resultsSectionData = useResultsSectionData()
  // Wave 1: decision title for the overview card — same source as the
  // ScenarioSwitcher header (scenario name; null when unsaved/untitled).
  // Memoised: getScenario parses the whole scenarios localStorage blob, so
  // it must never run per render (review B1); flag-off renders skip it via
  // the mount-site gate below.
  const overviewScenarioId = useCanvasStore((s) => s.currentScenarioId)
  /**
   * ⭐ THE GOAL THE MODEL IS ABOUT, so this card can name a model nobody has
   * stored a title for. Selector returns a STRING OR NULL — a primitive — so it
   * cannot re-render this component on identity alone (React #185, the standing
   * hazard in this file).
   */
  const overviewGoalLabel = useCanvasStore((s) => {
    const goal = (s.nodes ?? []).find((n) => resolveNodeTypeLiteral(n) === 'goal')
    const label = (goal?.data as { label?: unknown } | undefined)?.label
    return typeof label === 'string' && label.trim().length > 0 ? label : null
  })
  // Canvas v3.1 DESIGN-GAP #5: a saved example is named by its own manifest
  // title — the same rung the top bar reads (`CanvasMVP`), so the two surfaces
  // give one answer. Primitive selector, same reason as above.
  const overviewQuestionLabel = useCanvasStore((s) => {
    const question = (s.nodes ?? []).find((n) => resolveNodeTypeLiteral(n) === 'decision')
    const label = (question?.data as { label?: unknown } | undefined)?.label
    return typeof label === 'string' ? label : null
  })
  const overviewExampleTitle = useCanvasStore((s) => {
    const starterId = resolveStarterId(s.nodes ?? [])
    return starterId ? (getStarter(starterId)?.title ?? null) : null
  })
  /**
   * ⛔⛔ THIS CARD SAID "Untitled draft" FOR A MODEL THE REST OF THE PRODUCT
   * NAMES, and the estate already owned the answer it was missing.
   *
   * Witnessed on deployed `12c9d410`, guest, saved example *Customer Data
   * Platform Selection*: the app header read "Replace CDP Within Budget and
   * Compliance Constraints", the canvas decision node read "Customer Data
   * Platform Selection", and this `<h2>` read **"Untitled draft"** — three
   * surfaces, three answers, one of them claiming the model has no name at all.
   *
   * ⭐ THE CAUSE WAS TWO DERIVATIONS OF ONE CONCEPT, not a missing string.
   * `getScenario()` reads the scenarios localStorage record, and a GUEST has
   * none — measured on the live page: `currentScenarioId` was set while the
   * whole scenarios key was absent, so this always resolved `null`. The header
   * never had that problem because `CanvasMVP` falls back to
   * `resolveModelDisplayName`, whose own module header names this exact case:
   * *"a GUEST's model is called 'Untitled model' forever, with the goal it is
   * plainly about sitting in the same store, unread."* That fix reached the
   * toolbar and missed this card. Same owner now reads for both.
   *
   * ⚠ NULL, NOT THE GENERIC, WHEN NOTHING CAN BE DERIVED. `resolveModelDisplayName`
   * ends at `UNNAMED_MODEL_FALLBACK` ("Untitled model"); this card has its own
   * deliberate wording for that state ("Untitled draft" — *"it is untitled, and
   * it is a draft"*). Returning null hands the decision back to the card so this
   * change cannot quietly restyle the genuinely-unnamed case.
   *
   * ⛔ DISPLAY ONLY. `modelDisplayName` writes nothing and neither does this —
   * the auto-title's Supabase write remains the only thing that NAMES a model.
   *
   * Memoised because `getScenario` parses the whole scenarios blob (review B1).
   */
  const overviewTitle = useMemo(() => {
    if (!isDecisionOverviewEnabled()) return null
    const stored = overviewScenarioId ? getScenario(overviewScenarioId)?.name : null
    if (typeof stored === 'string' && stored.trim().length > 0) return stored
    const derived = resolveModelDisplayName(null, overviewGoalLabel, overviewExampleTitle, overviewQuestionLabel)
    return derived === UNNAMED_MODEL_FALLBACK ? null : derived
  }, [overviewScenarioId, overviewGoalLabel, overviewExampleTitle, overviewQuestionLabel])

  // Tornado chart: Derive per-factor outcome bounds from driver influence and recommended option range.
  // Each factor's contribution to the outcome swing is proportional to its normalised influence.
  const tornadoData = useMemo<{ rows: TornadoRow[]; expectedOutcome: number | null }>(() => {
    const rec = resultsSectionData?.recommendation
    const drv = resultsSectionData?.drivers
    if (!rec?.recommendedOption || !drv?.drivers?.length) {
      return { rows: [], expectedOutcome: null }
    }
    const expected = rec.recommendedOption.expected
    const p10 = rec.recommendedOption.outcome?.p10
    const p90 = rec.recommendedOption.outcome?.p90
    if (expected == null || p10 == null || p90 == null) {
      return { rows: [], expectedOutcome: null }
    }
    const downRange = expected - p10  // distance from expected to pessimistic
    const upRange = p90 - expected    // distance from expected to optimistic

    // Codex final-audit B1: order + size by the SHARED display influence
    // (driverDisplayModel) — the same number the panel, hero and graph badge
    // use — so this chart can never contradict them under partial coverage.
    const infl = (d: (typeof drv.drivers)[number]) =>
      d.displayInfluence ?? d.influenceScore ?? d.normalisedInfluence
    const rows: TornadoRow[] = [...drv.drivers]
      .filter(d => infl(d) > 0.01)
      .sort((a, b) => infl(b) - infl(a))
      .slice(0, 5) // Cap at 5 rows for readability
      .map(d => {
        const influence = infl(d)
        // NOTE: lowOutcome/highOutcome represent outcome at the factor's low/high
        // raw value, NOT "worse/better" from the user's perspective.
        // For negative-direction factors (e.g. churn), low factor value = better
        // outcome, but the rendering assumes lowOutcome < expected < highOutcome.
        // Fixing the semantic mapping requires adding direction to TornadoRow and
        // making the render layer direction-aware (swap bar colours). Deferred to
        // Phase 3.3 alongside drag interaction work.
        return {
          factorKey: d.factorKey,
          label: d.factorLabel,
          lowOutcome: expected - influence * downRange,
          highOutcome: expected + influence * upRange,
          canFocus: d.canFocus,
          matchedNodeId: d.matchedNodeId,
          direction: d.direction === 'negative' ? 'negative' as const : 'positive' as const,
        }
      })

    return { rows, expectedOutcome: expected }
  }, [resultsSectionData?.recommendation, resultsSectionData?.drivers])

  // Graph Interaction P1: Canvas → Results sync for DriversSection
  const [driversExpanded, setDriversExpanded] = useState(false)
  // Brief 5.8B D7: persist expert toggle state to localStorage. Lazy
  // initialiser reads the stored value on first render so the visible
  // toggle never flickers from false → true after hydration. Persist on
  // change via useEffect; the storage key is global (`olumi.expertMode`)
  // so the user's preference is shared across decisions.
  const [expertMode, setExpertMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    try {
      return window.localStorage.getItem('olumi.expertMode') === 'true'
    } catch {
      return false
    }
  })
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      window.localStorage.setItem('olumi.expertMode', String(expertMode))
    } catch {
      // localStorage may be blocked (private mode, quota, etc.) — silently
      // fall back to in-memory state for this session.
    }
  }, [expertMode])
  const { highlightedDriverId, registerDriverRef } = useCanvasResultsSync({
    drivers: resultsSectionData.drivers.drivers,
    isAccordionExpanded: driversExpanded,
    onExpandAccordion: () => setDriversExpanded(true),
  })

  const isRunning = resultsStatus === 'preparing' || resultsStatus === 'connecting' || resultsStatus === 'streaming'
  /**
   * ⭐⭐⭐ ONLY THE WIRE HALF EXPIRES. A LOCAL RUN IS FIRST-HAND KNOWLEDGE.
   *
   * ⛔ THE REGRESSION THIS CLOSES, found by an independent seat before merge.
   * `trust.isRunning` is `localRunning || wireRunning`, and an earlier cut
   * subtracted the exhaustion from the COMBINED value. The sequence that breaks
   * it is the one this very change creates:
   *
   *   an old record settles `deadline`/`withheld`  ->  the restored "Run the
   *   analysis" act is pressed  ->  `resultsAnalysing` sets `preparing`, so
   *   `localRunning` is TRUE  ->  but the WIRE still carries the old
   *   `started_at`, so the old record still matches and exhaustion is still
   *   TRUE  ->  the combined subtraction hides the cover for the run that is
   *   ACTIVE RIGHT NOW and says it stopped waiting, mid-retry.
   *
   * The recovery affordance would have broken the recovery.
   *
   * ⭐ The rule: a record may only expire the wait it describes. `isRunning`
   * here is the dock's LOCAL flag — a request this client issued and is
   * watching — and no record about an earlier run may speak for it.
   *
   * ⚠ `waitExhausted` is subtracted too, not only the cover, so the panel
   * cannot say "this analysis has not reached this page" while a run it
   * dispatched is in flight. One expression, every reader.
   */
  const analysisWaitExhausted = provisionalWaitExhausted && !isRunning
  const analysisStillAwaited =
    isRunning || (composedAnalysisState.trust.isRunning && !analysisWaitExhausted)

  // Wave1-L2 (seam D-M): exactly ONE run-status region, now mounted for
  // EVERY in-flight run rather than only when a previous report is on
  // screen — a first run used to be silent until 20s. See
  // analysisRunStatus.ts for why the dock's own slow-run copy was deleted
  // rather than kept alongside it.
  const runStatus = runStatusRegion({ isRunning })

  // ROADMAP 2.635 — `stale` feeds the gate's COPY (I-3) and `verdictAtMs`
  // identifies WHICH verdict licensed a run (I-4).
  const {
    readiness,
    stale: readinessStale,
    verdictAtMs: readinessVerdictAtMs,
    // `error` and `refresh` feed the readiness bar the shell hosts on the
    // Olumi surface: the CHECK-failed arm outranks the gate copy there for
    // the same reason it does on the Analysis footer, and Retry is the
    // recovery that goes with it.
    error: readinessError,
    refresh: refreshReadiness,
  } = useGraphReadiness()
  // ⭐ The CANONICAL readiness authority — `analysis_state.readiness`, stated by
  // the producer on the turn. Read beside the side-car verdict deliberately: the
  // two used to be one name with two meanings, and seeing them on adjacent lines
  // is the cheapest possible reminder of which one decides. `canRunAnalysis`
  // applies the precedence; this surface never does.
  const analysisReadiness = useAnalysisReadinessAuthority()
  // CEE's admission verdict for this turn — the same fact the chat chip gates
  // on, so the two affordances cannot tell different stories about one payload.
  const analysisMayRun = useAnalysisMayRun()
  const admissionWording = useBoundAdmissionWording()

  // C1 review: the orphan-banner footer suppression is GONE. It rested on a
  // premise that is false at this ref — it claimed the footer would carry
  // "duplicate stale messaging", but the footer's label comes from
  // `derivePostFooterStatus(robustnessVerdict)`, which only ever emits
  // robustness copy ('Stable ranking' / 'Ranking sensitive to assumptions' /
  // 'Robustness not assessed' / 'Robustness unknown') and never freshness.
  // Its meta is the producer's robustness reason. Neither duplicates the
  // banner's "Refresh analysis · Coaching may be out of date".
  //
  // The suppression's only REAL effect was CTA dedupe against the banner's
  // own "Run analysis" — and the footer already carries its own robustness
  // verdict + producer meta (never freshness copy), so suppressing the whole
  // footer would have deleted the verdict + the anchor's Rerun, which the
  // anchor-run-control fix says must STAY.
  //
  // It must not come back as an action-level gate either. AnalysisOrphanBanner
  // (deleted in the F11 fold) mounted inside ResultsBody — INSIDE the
  // scroller — so it scrolled away. Letting a scrolling surface suppress the
  // footer's action would recreate the exact zero-affordance blocker this
  // lane fixed: the footer is the tab's only always-visible Rerun owner (it
  // sits outside the scroller) and must never yield its action.
  //
  // Net: banner + footer can coexist — which is precisely what the base
  // already did on the legacy path, deliberately ("the legacy
  // DecisionConfidencePanel path stays unaffected"). All paths now agree.

  // Unified run gating — same function used by ConversationPanel/ChatComposer.
  const hasValidationBlockers = useCanvasStore(s =>
    s.graphHealth?.issues?.some((i: { severity: string }) => i.severity === 'error' || i.severity === 'blocker') ?? false
  )

  // Options the readiness verdict graded as not-yet-ready, joined to the labels
  // the user actually sees. Feeds ONLY the blocked-state COPY (never `allowed`)
  // so the panel can name the real remedy instead of showing the engine's
  // refusal sentence. `ceeAnalysisReady` is the very payload readinessStore
  // sends as `analysis_ready`, so this is the verdict's own input, not a second
  // source of truth.
  const ceeAnalysisReadyForCopy = useCanvasStore(s => s.ceeAnalysisReady)
  const optionsNeedingValues = useMemo(() => {
    const labelById = new Map<string, string>()
    for (const n of nodes) {
      const data = n.data as Record<string, unknown> | undefined
      if (typeof data?.label === 'string') labelById.set(n.id, data.label)
    }
    return selectOptionsNeedingValues(ceeAnalysisReadyForCopy, labelById)
  }, [ceeAnalysisReadyForCopy, nodes])

  // ROADMAP 2.122 — the run gate must stay shut while a streamed draft's
  // structure is on the canvas but its numbers have not settled. The PHASE is
  // handed to the gate unexamined: which phases count as unsettled is
  // `canRunAnalysis`'s decision to make, in one tested place, not a two-clause
  // expression re-derived at every call site. (A mutant that dropped one clause
  // from an earlier version of that expression, right here, survived the
  // battery — nothing tested this component's copy of the rule.)
  // Review F2: scoped to the OPEN scenario — an unsettled draft on another
  // scenario must not reach this gate at all. `draftStreamPhaseFor` owns that
  // decision; re-deriving it here is what M15/M16 punished.
  const draftStreamPhase = useDraftStore((s) => draftStreamPhaseFor(s, overviewScenarioId))
  // ⭐ THE HOLD AND ITS SENTENCE, from the one authority (`heldReason`). It
  // names the user's own unconfirmed edit when that is what analysis is
  // waiting on, and it re-renders when the wire mark or the pending-value
  // register moves — neither of which is a store write.
  const analysisHold = useAnalysisHoldReason()

  const runGateResult = canRunAnalysisUtil({
    graphHealth: graphHealth ?? null,
    readiness,
    analysisReadiness,
    // ⭐ CEE's own admission verdict — a DIFFERENT question from
    // `analysisReadiness`, off a DIFFERENT slice. Without it this control
    // refuses a model CEE would analyse now, while `SuggestedChips` offers a
    // live "Run analysis" chip on the same payload. See `readinessObjectsToRun`.
    //
    // ⚠ Read through `useAnalysisMayRun`, NOT off `ceeAnalysisReadyForCopy`
    // above: that value is documented as feeding the blocked-state COPY and
    // never `allowed`, and quietly widening its remit would falsify its own
    // comment. Same selector the chip gate uses, so one fact, one owner.
    mayRun: analysisMayRun,
    admissionWording,
    hasBlockers: hasValidationBlockers,
    nodeCount: nodes.length,
    isRunning,
    // ONE value carries both "is analysis held?" and "what does the user read
    // about it?" — see `heldReason`. Two parameters here is how the panel and
    // the composer came within one review of naming the same state differently.
    // ⚠ THE FULL CURRENT STATE, NOT A RECONSTRUCTION. Passing only
    // `{ nodes, importPendingServerRegistration }` once computed an empty-edge
    // acknowledgement key, so a real receipt for an edge-bearing starter
    // released the full-state selector but NOT this affordance. The hook reads
    // the store's whole state, edit registers included, in one snapshot.
    analysisHeldOn: analysisHold,
    draftStreamPhase,
    optionsNeedingValues,
    readinessStale,
  })
  // ROADMAP 2.635 (I-4) — the identity of the verdict this gate result was
  // computed against, captured at the same moment so the two cannot drift.
  const licensedByVerdict = useMemo<ReadinessVerdictLicence>(
    () => ({ verdictAtMs: readinessVerdictAtMs, stale: readinessStale }),
    [readinessVerdictAtMs, readinessStale],
  )
  const canRunAnalysis = runGateResult.allowed
  const runBlockedTooltip = getRunButtonTooltip(runGateResult)
  // ⭐ THE ITEMISED FORM OF THAT TOOLTIP, FROM THE GATE ITSELF — no longer a
  // second derivation in this file.
  //
  // ⚠ THIS USED TO RE-COMPOSE THE SENTENCES OFF `analysisReadiness` while the
  // gate composed the string, and the defect that cost was exactly the one two
  // expressions of one fact always cost. `runBlockedTooltip` is the gate's
  // `reason`, which carries a generated `" (+N more issues)"` suffix as soon as
  // a second blocker exists — so on a model with a validation error AND missing
  // option values the two values disagreed, `deriveReadinessDisplay` correctly
  // refused to trust either to speak for the other, and the user was shown one
  // collapsed line with none of the values named. It also covered only the
  // READINESS blockers, so a naive fix would have rendered those and silently
  // dropped the validation error from the same list.
  //
  // The gate now publishes both shapes of its own blocking set
  // (`GateBlockedListing`), with the summary string beside the list, so the
  // surfaces can PROVE the two came from one computation rather than compare
  // their bytes and hope.
  const runBlockedListing = runGateResult.blockedListing
  // ── INPUTS FOR THE SHELL-HOSTED READINESS BAR ──────────────────────────────
  // Both are DERIVED THROUGH THE PANEL'S OWN OWNER (`readinessDisplay.ts`), not
  // restated here. `usePreAnalysisModel` builds the identical two values from
  // the identical store fields; a second expression in this file is exactly the
  // mirror that let the bar and the footer disagree in the first place.
  const readinessCheckForBar = useMemo(
    () =>
      deriveReadinessCheck({
        error: readinessError,
        verdictRetained: readiness != null,
        stale: readinessStale,
        verdictAtMs: readinessVerdictAtMs,
        retry: refreshReadiness,
      }),
    [readinessError, readiness, readinessStale, readinessVerdictAtMs, refreshReadiness],
  )
  const readinessUnanswered = readinessNothingHasAnswered(readiness, analysisReadiness)
  const showToast = useShowToastSafe()

  // Handle Run button click
  //
  // v5-canonical-analysis brief: when VITE_V5_CANONICAL_ANALYSIS=true AND
  // VITE_ENABLE_V5_ORCHESTRATOR=true, the Run path emits a chip-shaped
  // dispatch (action_type: 'run_analysis', source: 'chip') so CEE persists
  // a run_analysis fact and Phase 3 coaching can attach. This is the EXACT
  // same payload shape the suggested-chips emit — we do NOT route through
  // free-text LLM, and we do NOT use a generic conversation message
  // (per correction 1).
  //
  // When the canonical flag is off, behaviour is unchanged: direct V2.
  //
  // Run-path convergence: this is THE canonical runner. It is registered in
  // canonicalRunRegistry so every other visible run affordance (canvas
  // ⌘Enter, command palette) executes this exact pipeline instead of
  // building its own request. It never no-ops silently: a blocked gate
  // returns the human-readable reason for the caller to surface.
  const runCanonicalAnalysis = useCallback(async (opts?: CanonicalRunOptions): Promise<CanonicalRunOutcome> => {
    if (isRunning) return { status: 'already-running' }
    if (!canRunAnalysis) {
      return { status: 'blocked', reason: runBlockedTooltip || 'Analysis is not available right now.' }
    }
    // F1 barrier: an authenticated user who edits then presses Analyse within
    // the 1500ms autosave debounce would otherwise dispatch a canonical V5 run
    // (scenario_id only, no graph on the wire) that CEE resolves against the
    // PREVIOUS persisted graph. Flush any pending/dirty save and AWAIT it before
    // dispatch. No-op for guests/inactive persistence (their runs carry the
    // graph and are gated elsewhere). A failed flush must NOT proceed to a run
    // of a stale persisted graph — abort with a surfaced reason.
    try {
      await flushPendingSaves()
    } catch (err) {
      console.error('[OutputsDock] pre-run save flush failed; aborting run:', err)
      return {
        status: 'blocked',
        reason: 'Could not save your latest changes. Check your connection and try again.',
      }
    }
    // ── ROADMAP 2.635 (I-4): the run is bound to the verdict that licensed it ──
    //
    // The gate above was evaluated during RENDER. This callback dispatches
    // later, and the `flushPendingSaves()` await immediately above is a real
    // window — a fresh verdict, or a staleness mark, can land inside it. Until
    // now nothing tied the click to the assessment that opened the gate, so a
    // run dispatched against a SUPERSEDED verdict looked exactly like one
    // dispatched against a current one, and a doomed run was un-attributable.
    //
    // The check is deliberately narrow. A moved licence alone does NOT stop the
    // run: staleness marks flip on ordinary canvas churn, and refusing on that
    // would hand the user a Run button that fails whenever they touched
    // anything. It stops only the case that is actually doomed — the licence
    // moved AND the verdict now on screen OBJECTS. That question is asked of
    // `readinessObjectsToRun`, the gate's own rung predicate, so there is still
    // exactly one definition of what a readiness objection is (I-5).
    const licenceAtDispatch = useReadinessStore.getState()
    // Re-read at DISPATCH time, not closed over from render: the flush above is
    // a real window and a fresh turn can land inside it. Reading the render-time
    // value here would answer with a verdict the store may have already replaced.
    const analysisReadinessAtDispatch = selectAnalysisReadinessAuthority(
      useCanvasStore.getState().analysisStateV1,
    )
    // ⭐ Read at DISPATCH time for the same reason as the authority beside it:
    // the flush is a real window and a fresh turn can land inside it. Closing
    // over the render-scope `analysisMayRun` would answer with an admission
    // verdict the store may already have replaced — and this barrier exists
    // precisely to catch the state as it is when the run goes out.
    // Bound to the revision on screen, the same verdict the gate read.
    const mayRunAtDispatch = selectBoundMayRun(useCanvasStore.getState())
    if (
      verdictLicenceSuperseded(licensedByVerdict, {
        verdictAtMs: licenceAtDispatch.verdictAtMs,
        stale: licenceAtDispatch.stale,
      }) &&
      // ⭐ Same precedence at the barrier as at the gate. Without the second
      // argument this asks the SIDE-CAR about a run the PRODUCER licensed, so a
      // gate that correctly opened would be re-refused between the click and
      // the wire — the silent-death class, re-created by omission.
      readinessObjectsToRun(
        licenceAtDispatch.readiness,
        analysisReadinessAtDispatch,
        mayRunAtDispatch,
      )
    ) {
      console.warn('[OutputsDock] run licence superseded before dispatch', {
        licensedByVerdictAtMs: licensedByVerdict.verdictAtMs,
        licensedByStale: licensedByVerdict.stale,
        atDispatchVerdictAtMs: licenceAtDispatch.verdictAtMs,
        atDispatchStale: licenceAtDispatch.stale,
      })
      return { status: 'blocked', reason: RUN_LICENCE_SUPERSEDED_REFUSAL }
    }
    // Capture pre-analysis review progress for transition bridge
    const storeState = useCanvasStore.getState()
    const { verifiedCount, influenceCoverage } = computeInfluenceCoverage(
      storeState.nodes,
      storeState.preAnalysisSensitivity?.factor_influence ?? null,
      isTransitionBridgeReviewed,
    )
    transitionBridgeRef.current = { verifiedCount, influenceCoverage }
    // Telemetry counts come from the store snapshot, NOT from render-scope
    // arrays: listing nodes/edges in this callback's deps re-minted the
    // closure (and re-registered the canonical runner) on every drag frame
    // and keystroke, for data only read at run time.
    const optionCount = storeState.nodes.filter((n) => n.type === 'option').length
    // P0.8: Track run started
    trackRunStarted({
      option_count: optionCount,
      node_count: storeState.nodes.length,
      edge_count: storeState.edges.length,
    })
    // P0: Log graph used for observability
    console.warn('[GRAPH_USED_FOR_RUN]', {
      node_count: storeState.nodes.length,
      edge_count: storeState.edges.length,
      option_count: optionCount,
      template_id: (framing as any)?.templateId || 'canvas-graph',
    })

    // Canonical V5 chip-action path. Mirrors what suggested chips do for
    // action_type:'run_analysis' — same chip metadata, same dispatcher.
    //
    // ROADMAP 2.1229 — this is now the ONLY run path. It used to be gated on
    // `isV5CanonicalRunPath()`, with the flag-off leg falling through to
    // `runV2Analysis()`: a DIRECT browser->PLoT `/v2/run` call that bypassed
    // the CEE orchestration seam entirely. That seam is retired, so there is
    // no second path for a flag to choose between and the gate is gone with
    // it. The host supplies the same singleton dispatcher even before a
    // transcript exists. A missing host callback still refuses without fallback.
    {
      const dispatch = dispatchCanonicalActionRef.current
      if (dispatch) {
        // ROADMAP 2.109 — the `goal_threshold` CHIP PARAMETER IS RETIRED.
        // This block used to re-attach the store threshold to every plain run.
        // It is deleted because the parameter was a WRITE-ONLY channel: at CEE
        // staging tip `1ba181e7` the complete manifest of non-test
        // `chip.parameters` readers is two sites — the `add_option` ingress
        // (`route-v2.ts:2684`) and the typed-chip mutation pre-route
        // (`turn-executor.ts:4536`, reader map = set_factor_value /
        // adjust_edge_strength / add_constraint) — and NEITHER is
        // `run_analysis`. The `run_analysis` handler contains zero occurrences
        // of `parameters` or `goal_threshold`.
        //
        // The user's target reaches CEE through the GRAPH (`goal_threshold_raw`,
        // persisted on the goal node), which is the channel that actually closed
        // the defect. DO NOT re-introduce this write: a second writer racing the
        // raw-anchored graph channel is the split-brain class, and it would
        // serve a value nothing reads.
        //
        // The generic `parameters` passthrough deliberately SURVIVES — node
        // chips ship `chip_id` provenance through it.
        const parameters = opts?.parameters
        // Fire-and-forget — the dispatcher streams the response and
        // routeV5Response handles all state mutations. We deliberately do
        // NOT await: the OutputsDock UI subscribes to canvas store status
        // for spinner state.
        dispatch({
          action_type: 'run_analysis',
          // Wave F-B: caller-supplied chip parameters (e.g. `chip_id`
          // provenance from a node chip) ride the canonical dispatch — no
          // surface builds its own pipeline. The former `goal_threshold`
          // example is gone with the parameter itself (ROADMAP 2.109).
          ...(parameters ? { parameters } : {}),
          label: 'Run analysis',
          message: 'Run analysis',
          source: 'chip',
        })
        return { status: 'dispatched' }
      }
      // RETIRED SILENT FALLBACK (#723), and as of ROADMAP 2.1229 there is no
      // longer any direct path left to fall back TO.
      //
      // This used to drop through to `runV2Analysis()` — a DIRECT
      // browser→PLoT `/v2/run` call that bypasses the CEE orchestration
      // seam — whenever the dispatcher had not registered. The only trace
      // was a DEV-only console warning, so in a production build the product
      // silently ran a different, unorchestrated analysis path and presented
      // the result as if it were the canonical one.
      //
      // The host not supplying a dispatcher means the run genuinely cannot
      // proceed. Say so, and run nothing.
      console.error(
        '[OutputsDock] canonical run dispatcher is unavailable from the conversation host; refusing to run.',
      )
      return { status: 'unavailable', reason: RUN_DISPATCHER_UNAVAILABLE_REASON }
    }
  }, [canRunAnalysis, runBlockedTooltip, isRunning, framing, flushPendingSaves, licensedByVerdict])

  // Expose the canonical runner to other surfaces (canvas shortcut, palette).
  useEffect(() => registerCanonicalRunner(runCanonicalAnalysis), [runCanonicalAnalysis])

  // Paul 14 Oct (#94 6166259456): every committed change (an edit, Olumi's approved change, Undo, Redo) is analysed
  // through this same runner once nothing else is in flight; the rerun surfaces compare it with the preceding Run.
  const editDeliveryHeld = useEditDeliveryHeld()
  useAnalyseAfterCommittedChange({
    run: runCanonicalAnalysis,
    idle: !isRunning && !conversationIsThinking && !editDeliveryHeld,
    hasRunOnRecord: rerunInputs.hasRunOnRecord,
  })

  const handleRunAnalysis = useCallback(async () => {
    const outcome = await runCanonicalAnalysis()
    if (outcome.status === 'blocked' || outcome.status === 'unavailable') {
      showToast(outcome.reason, 'warning')
    }
  }, [runCanonicalAnalysis, showToast])


  // P2 Task 1: Handle threshold change and trigger re-run.
  //
  // Commit-only semantics: the upstream input fires this only on a committed
  // change (Apply button / blur), never on live keystrokes. A small debounce
  // ref guards against accidental double-fire (rapid re-Apply within 500ms
  // collapses to one rerun) per v5-canonical-analysis brief correction 6.
  //
  // Routing mirrors handleRunAnalysis: canonical flag ON → chip dispatch,
  // OFF → direct V2.
  const lastThresholdRerunAtRef = useRef<number>(0)
  const handleApplyThreshold = useCallback((threshold: number | null) => {
    const store = useCanvasStore.getState()
    // Codex final-audit B2 — atomic store + goal-node commit (the bare
    // setGoalThreshold updated only the global value, leaving the goal node
    // showing "target missing" after an apply). Lane 5: one shared
    // goal-node resolution (validated to exist).
    const goalNodeId = resolveActiveGoalNodeId(store)
    if (goalNodeId) store.setGoalThresholdAndUpdateNode(goalNodeId, threshold)
    else setGoalThreshold(threshold)
    const now = Date.now()
    if (now - lastThresholdRerunAtRef.current < 500) return
    lastThresholdRerunAtRef.current = now
    // Wave F-B: the threshold rerun goes through the canonical runner like
    // every other run affordance — same gate, same V5/V2 routing. The V2
    // fallback reads store.goalThreshold (UI-SEM-058), already set above.
    //
    // ROADMAP 2.109 — the `goal_threshold` chip parameter is RETIRED (it had
    // no CEE reader for `run_analysis`; see the note in dispatchRunAnalysis).
    // The atomic store + goal-node commit above is what carries the user's
    // target to CEE, through the graph's `goal_threshold_raw`. The
    // normalisation that used to build the chip parameter is deleted with it.
    void runCanonicalAnalysis({
      source: 'apply-threshold',
    }).then((outcome) => {
      // Review (b): the hero copy promises "Applying runs the analysis
      // again" — a gated outcome must say why instead of silently saving
      // the threshold without a rerun.
      if (outcome.status === 'blocked' || outcome.status === 'unavailable') showToast(outcome.reason)
      else if (outcome.status === 'already-running') {
        showToast('Analysis is already running. Your target is saved; rerun when it finishes.')
      }
    })
  }, [setGoalThreshold, runCanonicalAnalysis, showToast])

  // Lane 3 (SF2) perf — evidence-demanded (rerunContinuity render-count pin):
  // with the body mounted through a run, unstable prop identities defeated
  // ResultsBody's memo on every SSE tick. The focus handler is stable; the
  // corrections snapshot re-reads when a new report lands (its collection
  // cadence — the adapter records them during request building).
  const handleFocusResultNode = useCallback((nodeId: string) => {
    // Fail closed on stale/unknown ids — result payloads can reference
    // elements that no longer exist on this canvas (deleted nodes,
    // recovered sessions with different ids).
    if (!focusExistingTarget(nodeId, 'node')) return
    setHighlightedNodes([nodeId])
    setTimeout(() => setHighlightedNodes([]), 3000)
  }, [setHighlightedNodes])
  /**
   * ⭐⭐ THE ROUTE TO THE ESTIMATES FOR A READER WHO CANNOT SET ONE WHERE THEY
   * ARE — the FALLBACK half of the act beside the Reasoning tab's refusal.
   *
   * When CEE withholds a leader designation it says why, and the reason names
   * its own remedy: "no option can be called the leader … until you have set at
   * least one of them". `AtAGlance` renders that sentence unparaphrased.
   *
   * ⚠⚠ AMENDED 11 Sep 2026 — THIS WAS THE ONLY DESTINATION AND IS NOW THE
   * SECOND ONE. It was written on 10 Sep with the rationale that "the reader
   * could reach the estimates from nowhere on that panel", which was true that
   * day. The next morning the value control on "what I estimated" shipped: the
   * SAME act, on the Reasoning tab itself, about two sections below that
   * button. For as long as both stood, the product sent a reader to another
   * tab to do something available where they already were — neither change
   * wrong, neither change's tests able to see it (CLAUDE.md trap 21).
   * `AnalysisNewTabBody` now tries the in-page act first and calls this when
   * there is none.
   *
   * ⚠ AND THERE GENUINELY IS NONE, OFTEN. The manifest behind "what I
   * estimated" is written only on the COLD READ (`serverGraphHydration` reaches
   * `setContextIntegrity` only on `status === 'graph'`), so a freshly-drafted
   * decision lists no estimated factors at all; the in-page act also goes when
   * the canvas no longer holds the node the manifest names, or when there is no
   * conversation to carry the edit. This route is the honest destination in
   * every one of those states, which is why it stays.
   *
   * ⚠ THE ROUTE IS THE SHIPPED ONE, NOT A NEW ONE. Two precedents already deep-
   * link results surfaces into Model tab v2 — `TriageActionCardsBody.tsx`'s
   * `openValueEditor` and `AnalysisHeroContainer.tsx`'s `onReviewValue` — and
   * both carry the same two confessions in their own comments. Reused verbatim.
   *
   * ⚠ PASS THE KEY, NOT THE TESTID. `MODEL_SECTION_TARGET`
   * (`ModelTabBody.tsx`) maps section NAMES to testids and its consumer does
   * `MODEL_SECTION_TARGET[pending] ?? 'model-tab-v2-panel'`, so a testid misses
   * the lookup and the `??` SILENTLY lands the user at the panel top with
   * nothing selected — the exact failure the call exists to fix, shipped that
   * way twice before. `reviewEstimatesRoutesToFactors.spec.ts` asserts the
   * argument is a member of the DERIVED key set rather than equal to a string,
   * because a rename would satisfy equality while pointing nowhere.
   *
   * ⚠ THE TAB SWITCH COMES FIRST. The user is looking at Reasoning when they
   * press this; setting a pending section without switching points a surface
   * nobody is on. Both precedents order it this way and say so.
   *
   * ⛔ AND THERE IS NO THIRD CALL, DELIBERATELY — this is where this handler
   * DIFFERS from its two precedents and the difference is load-bearing. Both of
   * them end in `focusModelTarget(<id>)` because both are acting on ONE named
   * factor: a triage row, a resolve-next row. This act has no such subject.
   * Measured on the live wire, the refusal carries `missing_important_inputs:
   * []` and its sentence says "at least ONE of them" — the model names no
   * particular estimate, and there is no per-row targeting mechanism in the
   * product to name one with (`requestModelTabSection` has 17 callers;
   * `requestModelTabRow` / `selectModelRow` / `focusModelRow` have none). So the
   * destination is the factors SECTION, and passing an id chosen here would be
   * a deep link to an arbitrary row dressed as the model's answer.
   */
  const handleReviewEstimates = useCallback(() => {
    useUIStore.getState().setActiveOutputTab('diagnostics')
    useUIStore.getState().requestModelTabSection('factors')
  }, [])

  /**
   * ⭐⭐ THE ROUTE TO ONE NAMED RELATIONSHIP — the act beside "One assumption
   * worth pinning down", whose sentence tells the reader to change a strength
   * and, until now, offered only a camera move.
   *
   * ⚠ THIS IS `handleReviewEstimates`'S SIBLING, NOT ITS GENERALISATION, and
   * the difference is the third call. That handler deliberately makes only two
   * calls because the refusal it answers names no particular estimate — it says
   * "at least one of them" — and passing an id chosen by the dock would be a
   * deep link to an arbitrary row dressed as the model's answer. This act DOES
   * have a subject: the view model carries the edge id the producer named, and
   * it only carries it where the Model tab established it can serve the editor.
   * So here the third call is not merely permitted, it is the point.
   *
   * ⚠ ORDER IS LOAD-BEARING, AND IT IS THE ORDER BOTH PRECEDENTS USE. Tab
   * first: setting a pending section without switching points a surface nobody
   * is on. Section before focus: the group arrives COLLAPSED by design, and
   * `focusModelTarget` scrolling to a row inside a shut group lands the reader
   * on a closed header — the same harm the group default exists to avoid,
   * one component along.
   *
   * ⚠ THE FOCUS CALL'S RETURN IS DELIBERATELY UNREAD HERE, AND THAT IS A
   * WEAKER POSITION THAN ITS SIBLING IN `AnalysisNewTabBody`, WHICH TOASTS ON
   * FALSE. It is acceptable only because of the order above: the tab and the
   * section have already moved, so a stale id costs the reader a scroll rather
   * than a dead press — they land on the Relationships group with their row
   * somewhere in it. It would be actively wrong to read the boolean and say
   * nothing, or to say something here that the view model has already made
   * unreachable: `reviewTargetId` is present only where the destination
   * established it can serve this edge, so a resolve failure means the canvas
   * moved underneath the reader, not that the act was mis-offered.
   */
  const handleReviewTarget = useCallback((targetId: string) => {
    useUIStore.getState().setActiveOutputTab('diagnostics')
    useUIStore.getState().requestModelTabSection('relationships')
    focusModelTarget(targetId)
  }, [])

  const strengthCorrectionsForRun = useMemo(() => getStrengthCorrections(), [report])

  // Handle auto-fix for validation issues
  const handleAutoFix = useCallback(async (item: CritiqueItem): Promise<boolean> => {
    // Track that auto-fix was clicked
    trackAutoFixClicked()

    if (!item.code) {
      trackAutoFixFailed()
      return false
    }

    const fixType = determineFixType(item.code)
    if (!fixType) {
      console.warn('[OutputsDock] No auto-fix available for code:', item.code)
      trackAutoFixFailed()
      return false
    }

    const params: AutoFixParams = {
      fixType,
      nodeId: item.node_id,
      edgeId: item.edge_id,
    }

    try {
      const result = executeAutoFix(params, nodes, edges)

      if (result.success) {
        // Use store action instead of direct setState (P1 fix - proper history/undo support)
        applyAutoFixChanges({
          nodes: result.updatedNodes,
          edges: result.updatedEdges,
        })

        trackAutoFixSuccess()
        return true
      }

      console.warn('[OutputsDock] Auto-fix failed:', result.message)
      trackAutoFixFailed()
      return false
    } catch (err) {
      console.error('[OutputsDock] Auto-fix error:', err)
      trackAutoFixFailed()
      return false
    }
  }, [nodes, edges, applyAutoFixChanges])

  // ⛔ REMOVED (A5, cascade): `canonicalBands` and `mostLikelyValue`.
  //
  // Neither had any other reader. The full chain was
  //   canonicalBands → mostLikelyValue → verdict → readinessFromConfidence
  //   → decisionReadiness → `hasDecisionReadiness: !!decisionReadiness`
  // inside a `verboseDebug(...)` call. Five derivations terminating in a boolean
  // coerced for a debug line. Removing the mapper at the end of that chain left
  // every link unread, and the compiler named them one at a time (TS6133).
  //
  // ⚠ IF YOU EVER REINSTATE A BANDS READ HERE, KEEP #353's GUARD: `.results` must
  // be optional-chained too — a Supabase-hydrated report can lack the bands block
  // entirely (the hydration invariant checks only `status === 'complete' && report`),
  // and the unguarded read hard-crashed the whole canvas. Fail closed to null;
  // never fabricate a number.
  // Lane 3 (SF2): the retained report keeps RENDERING through every status —
  // resultsStart/resultsAnalysing/resultsError/resultsCancelled all preserve
  // `results.report` by contract ("so UI doesn't flash empty"), but the old
  // `status === 'complete'` gate unmounted the whole body on every rerun,
  // wiping subtree state (hero lens choice, the goal-lens auto-switch's
  // transition ref, accordions) and making four shipped surfaces dead code
  // (strip running copy + completion toast, running-banner copy, error
  // stale-banner, footer loading state). Run/err state is conveyed by the
  // banner + strip + aria-busy, never by blanking the results.
  const hasInlineSummary = Boolean(report)
  const goalDirection = getGoalDirection(framing, nodes)
  const isError = resultsStatus === 'error'

  // ⛔ REMOVED (A5, cascade): `baselineValue` and `verdict` (`deriveVerdict(...)`).
  //
  // The comment here read "Compute verdict for VerdictCard", but no VerdictCard
  // consumed it: after `readinessFromConfidence` was deleted above, `verdict` had
  // ZERO readers and the compiler said so (TS6133). Its last surviving use was the
  // `verdict?.verdict === 'supports'` argument to the dead confidence→readiness
  // mapper — i.e. this computation was already orphaned by an earlier change and
  // was being kept alive solely by a value nothing rendered.

  // Legacy CEE types (deprecated)
  const ceeTrace = runMeta.ceeTrace ?? null
  // M1 CEE Orchestrator types (preferred)
  const ceeTraceV1 = runMeta.ceeTraceV1 ?? null

  // Phase 1 Section 3: CEE degraded state (non-blocking overlay behaviour)
  const ceeDegraded = ceeTrace?.degraded === true || ceeTraceV1?.id_mismatch === true

  // ⛔ REMOVED (A5): `readinessFromConfidence` / `decisionReadiness`, and the
  // `mapConfidenceToReadiness` import that fed them.
  //
  // It was a DEAD COMPUTATION. `decisionReadiness` had exactly two occurrences in
  // this file: its own definition, and `hasDecisionReadiness: !!decisionReadiness`
  // inside the `verboseDebug('[TrustSignals] OutputsDock', …)` call below. It
  // reached no surface — the boolean was coerced for a debug line and discarded.
  // So this was not a lightly-used readiness authority competing with the gate; it
  // was a second readiness NOTION that no user could ever see.
  //
  // The one gate authority is `readinessObjectsToRun` (utils/canRunAnalysis.ts),
  // where the CEE producer verdict SUPERSEDES the side-car rather than being OR'd
  // with it — converged 19 Aug 2026 and pinned in both directions by
  // `utils/__tests__/canonicalReadinessAuthority.spec.ts`. Nothing here fed it.
  //
  // ⚠ Do not reintroduce a confidence→readiness mapper as a fallback. Two mappers
  // of this name existed (this one, and a twin inside the never-mounted
  // `DecisionReadinessBadge.tsx`) with DIFFERENT signatures and DIFFERENT logic —
  // one keyed on `level.toUpperCase()`, the other lowercased and took an extra
  // parameter. Both are deleted. If a confidence-derived readiness is ever wanted
  // on screen, it belongs behind the canonical authority, not beside it.
  // ⛔ REMOVED (ROADMAP 2.1273): `const recommendationStability = report?.robustness
  // ?.recommendation_stability ?? report?.robustness?.ranking_stability`, and the
  // `stability:` argument it fed to `derivePostFooterMeta`.
  //
  // It was a DEAD READ on both limbs. `derivePostFooterMeta` has not read its
  // `stability` input since the F7 display-honesty change (see
  // `./utils/postAnalysisFooter.ts`, which documents the parameter as
  // deliberately not destructured); and `ranking_stability` is a field PLoT has
  // never emitted at all, so the `??` fallback could not fire either. Both the
  // local and the now-unused `PostFooterMetaInput.stability` field are gone, so
  // the withheld field has no reader on this path rather than a reader whose
  // value is discarded downstream.
  // Footer status is driven by the display-safe robustness verdict ONLY
  // (single-source rule — the same `robustnessVerdict` field that drives the
  // certified "Robustness unknown" glyph), NEVER by raw recommendation_stability.
  // The verdict is now the producer's own robustness.display_verdict (PLoT
  // #202, consumed lane 35 fix 3), normalised fail-closed in the hook; when
  // it is absent (older PLoT builds) the footer keeps the neutral
  // "Robustness unknown" state instead of a green "Stable ranking" derived
  // from raw stability (which contradicted the glyph on the same tab). Raw
  // stability is retained only as neutral metadata in derivePostFooterMeta
  // below. See ./utils/postAnalysisFooter.ts + ROBUSTNESS-VERDICT-CONTRACT.
  // ⛔ AND ONLY WHERE THIS RUN'S LICENCE SUPPORTS A STABILITY STATEMENT (PL #94
  // 6135017311): a `quantified_provisional` run read "Stable ranking" here from
  // PLoT's verdict alone, while the checks glyph and the Reasoning tab — which
  // read `mayStateStability` — said "Robustness not established".
  // DL ruling (14 Oct 2026): a run whose LEADER alone is withheld does not license a ranking-stability claim either.
  const footerStabilityLicensed =
    analysisClaimPolicy(resultsSectionData.recommendation).mayStateStability &&
    !rankingWasWithheld(resultsSectionData.recommendation)
  const postFooterStatus = derivePostFooterStatus(
    resultsSectionData.recommendation.robustnessVerdict,
    footerStabilityLicensed,
  )
  const POST_FOOTER_ICONS = { check: CheckCircle, warning: AlertTriangle, unknown: HelpCircle } as const
  const postRunFooter = {
    icon: POST_FOOTER_ICONS[postFooterStatus.icon],
    iconClass: postFooterStatus.iconClass,
    label: postFooterStatus.label,
  }
  const postRunMetaText = derivePostFooterMeta({
    // No `stability:` argument — the helper stopped reading it at F7 and the
    // field is gone from `PostFooterMetaInput` (2.1273). The historical note
    // that lived here (a "Robustness unknown · 59% stability" self-contradiction,
    // whose number was the leader's win probability rather than a robustness
    // verdict) is preserved in `./utils/postAnalysisFooter.ts`'s header.
    robustnessVerdict: resultsSectionData.recommendation.robustnessVerdict,
    /**
     * Producer-owned reason phrase, rendered verbatim as the leading meta
     * segment (never authored in the UI).
     *
     * ⚠⚠ WITHHELD WHEN THE RUN WITHHELD ITS RANKING — the SECOND of three render
     * sites for this sentence, and the reason the panel fix alone did not close
     * the defect. Measured on deployed `73825428`: the producer said
     * `producer_leader_permission: { permitted: false }` and this footer still
     * read "…changed WHICH OPTION LEADS on its own", three sections below a
     * panel that correctly said the leader was not assessed.
     *
     * ⚠ ONE PREDICATE, IMPORTED — never a second expression of it here. The
     * glance gates on the same `rankingWasWithheld`, so the two cannot drift
     * (the #709/#737 shape: two surfaces, one harm, a day apart).
     *
     * The third site is `TriageActionCardsBody.tsx:763`, on the PARKED Analysis
     * tab, and is deliberately NOT changed here — reported rather than fixed.
     */
    //
    // The status line's licence (above) also gates this sentence: "this run
    // held up under the changes we tested" is the same stability claim in the
    // producer's words, and an unlicensed run states neither.
    robustnessVerdictReason: rankingWasWithheld(resultsSectionData.recommendation) || !footerStabilityLicensed
      ? null
      : resultsSectionData.recommendation.robustnessVerdictReason,
    reviewCards: resultsSectionData.confidence.topEvidenceGaps ?? resultsSectionData.confidence.evidenceGaps ?? [],
    // Only while the footer's Rerun is actually unpressable. While a run is in
    // flight the control is disabled for an obvious reason the label already
    // states ("Running analysis…"), so repeating a gate reason there would be
    // noise — and it is not the reason the button is disabled.
    blockedReason: !canRunAnalysis && !isRunning ? runBlockedTooltip : null,
  })

  // Node value lookup for pre-filling triage card editors with current observed values.
  // Keyed by canvas numeric ID AND by node label (normalised to fac_ snake_case) so that
  // semantic IDs from PLoT evidence gaps (e.g. "fac_current_mrr") can also resolve.
  // Heuristic fallback — remove when PLoT guarantees target_node_id on all evidence gaps.
  const nodeValueLookup = useMemo(() => {
    const lookup: Record<
      string,
      { value: number | null; unit: string | null; cap: number | null; displayValue: string | null }
    > = {}
    for (const n of nodes) {
      const nd = n.data as Record<string, unknown>
      const obs = (nd?.observedState ?? nd?.observed_state ?? {}) as Record<string, unknown>
      const raw = obs?.raw_value as number | undefined
      const val = obs?.value as number | undefined
      // intervention_details[factor_id].display_value — pre-formatted string
      // supplied by CEE/PLoT, preferred over raw-value formatting (Brief 4 T7).
      const intervention = (nd?.intervention_details ?? {}) as Record<string, { display_value?: unknown; unit?: unknown }>
      const ownIntervention = intervention[n.id]
      const interventionDisplay = typeof ownIntervention?.display_value === 'string'
        ? ownIntervention.display_value
        : null
      const interventionUnit = typeof ownIntervention?.unit === 'string' ? ownIntervention.unit : null
      const entry = {
        value: raw ?? val ?? null,
        unit: interventionUnit ?? ((obs?.unit as string | undefined) ?? null),
        cap: (obs?.cap as number | undefined) ?? null,
        displayValue: interventionDisplay,
      }
      lookup[n.id] = entry
      // Secondary key: derive fac_ snake_case ID from label so PLoT semantic IDs match
      const label = nd?.label as string | undefined
      if (label) {
        const facKey = 'fac_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/_+$/, '')
        if (!lookup[facKey]) lookup[facKey] = entry
        // Also index by raw label for direct label matches
        if (!lookup[label]) lookup[label] = entry
      }
    }
    return lookup
  }, [nodes])

  // Brief 5.4 Phase 11: "Create decision brief" placeholder removed.
  // confirmLabel / confirmTitle / isConfirmProvisional / confirmGapCount deleted.
  // "Rerun analysis" is the sole primary action in AnalysisFooter.

  verboseDebug('[TrustSignals] OutputsDock', {
    isPreRun,
    hasReport: !!report,
    hasGraphQuality: !!report?.graph_quality,
    hasInsights: !!report?.insights,
  })

  useDegeneracyDismissal(robustnessRunId)

  const mappedRobustness: MappedRobustness | null = useMemo(() => {
    const raw = (report as any)?.robustness
    if (!raw) return null
    return mapRobustness(raw, { sourcePath: 'top_level' })
  }, [report])

  const ceeQuality = useCanvasStore(s => s.ceeQuality)

  /**
   * ⚠ REMOVED 2026-09-11 (v1 Model-stack removal).
   *
   * (The ROADMAP 1.7 note that stood here — influence_score takes priority over
   * elasticity/sensitivity_score/importance_score — still holds and still lives
   * where it is enforced: the `deriveFactorInfluenceMap` doctrine comment in
   * `model-tab/utils.ts`. It is not lost, only no longer duplicated at a call
   * site that no longer exists.)
   *
   * `const factorInfluenceMap = useMemo(() => deriveFactorInfluenceMap(report), [report])`
   * was here. Its ONLY consumer was the `factorInfluence` prop on the
   * `ModelTabBody` element below, and inside `ModelTabBody` the value reached
   * only the `FactorsSection` child — which sat behind
   * `LEGACY_DETAILED_EDITOR_MOUNTED = false` and was deleted. So this derivation
   * ran on every report and fed a component no user could see.
   *
   * ⛔ DO NOT WRITE THE JSX OPENING-TAG FORM OF EITHER COMPONENT IN THIS FILE'S
   * PROSE — i.e. never spell an angle bracket immediately followed by
   * `ModelTabBody` anywhere above the real element near the foot of this file.
   * `oneExpertSwitchReachesTheDock.sourceScan.spec.ts` locates that element by
   * `indexOf` on exactly that string and takes the FIRST occurrence, so a comment
   * written in tag form becomes the "element" it scans and its POSITIVE CONTROL
   * reds. The first draft of this comment did it, and so did the first draft of
   * THIS warning about it. The guard fails LOUD rather than silently — which is
   * why this is a note and not a defect — but the next author gets to skip the
   * diagnosis.
   *
   * ⚠ NO USER-VISIBLE CHANGE, and the distinction matters: the influence figures
   * were already unreachable — the gate was `false`, not merely collapsed. What
   * this removes is the computation, not a surface.
   *
   * `deriveFactorInfluenceMap` (`model-tab/utils.ts`) is KEPT with its spec: it is
   * a pure, tested helper the v2 outline may consume when it surfaces influence.
   * It now has NO production caller — recorded here so that is a known fact
   * rather than a discovery.
   */

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const resolveTab = (): OutputsDockTab | null => {
        // Prefer real query string: /canvas?tab=insights
        const searchParams = new URLSearchParams(window.location.search)
        const fromSearch = searchParams.get('tab') as OutputsDockTab | null
        if (fromSearch && OUTPUT_TABS.some(tab => tab.id === fromSearch)) {
          return fromSearch
        }

        // Fallback: read from hash fragment: /#/canvas?tab=insights
        const hash = window.location.hash
        const qIndex = hash.indexOf('?')
        if (qIndex !== -1) {
          const hashQuery = hash.slice(qIndex + 1)
          const fromHash = new URLSearchParams(hashQuery).get('tab') as OutputsDockTab | null
          if (fromHash && OUTPUT_TABS.some(tab => tab.id === fromHash)) {
            return fromHash
          }
        }

        return null
      }

      const initialTab = resolveTab()
      if (!initialTab) return

      setState(prev => {
        if (prev.isOpen && prev.activeTab === initialTab) {
          return prev
        }
        return { ...prev, isOpen: true, activeTab: initialTab }
      })
    } catch {}
    // One-time mount init: read `?tab=` from the URL once and apply.
    // OUTPUT_TABS is now a per-render useMemo (post-floating-first port,
    // the tab list is flag-time-derived), so including it in the deps
    // would re-run the URL parse on every render — wrong shape for an
    // init guard. Matches the `[]`-with-explanation pattern used by the
    // journey/compare/olumi persisted-tab guard above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setState])

  // MERGED EFFECT: Handles both resultsStatus and showResultsPanel dock opening
  // Fix for React #185: Previously two separate effects could cascade and cause infinite loops.
  // Now unified with ref-based debounce to prevent rapid state updates.
  //
  // I.1 Fix: Only auto-switch to Results tab when status *transitions* from
  // idle/cancelled into an active state — not on every render where status is
  // already non-idle. This prevents yanking users off the Structure/Compare tab
  // when they navigate there post-analysis.
  const lastDockOpenRef = useRef<number>(0)
  const prevAutoSwitchStatusRef = useRef(resultsStatus)

  // ROADMAP 2.204 — the bookkeeping the post-run RETURN effect below reads.
  // Kept next to the effect that creates the situation, so the two halves of
  // "we moved them / we move them back" are read together.
  //   - activeTabRef mirrors the selected tab for the effects that carry an
  //     exhaustive-deps disable (their closures over `state` are stale by
  //     construction; the ref is not).
  //   - runAutoSwitchedToAnalysisRef records that THIS run is what moved the
  //     user off their tab. Only a run that actually switched earns a return.
  //   - userInteractedSinceRunRef records deliberate engagement with the dock
  //     since the run started (see the capture handlers on the <aside>).
  const activeTabRef = useRef(state.activeTab)
  activeTabRef.current = state.activeTab
  const runAutoSwitchedToAnalysisRef = useRef(false)
  const userInteractedSinceRunRef = useRef(false)

  useEffect(() => {
    const prevStatus = prevAutoSwitchStatusRef.current
    prevAutoSwitchStatusRef.current = resultsStatus

    const wasInactive = prevStatus === 'idle' || prevStatus === 'cancelled'
    const isNowActive =
      resultsStatus === 'preparing' ||
      resultsStatus === 'connecting' ||
      resultsStatus === 'streaming' ||
      resultsStatus === 'complete' ||
      resultsStatus === 'error'

    // Reveal the dock when:
    // 1. Status transitions from idle/cancelled → active (user started a run)
    // 2. showResultsPanel flag is explicitly set (external trigger)
    const statusTransitioned = wasInactive && isNowActive
    if (!statusTransitioned && !showResultsPanel) return

    // ⭐⭐ TWO QUESTIONS UNDER ONE EFFECT, NOW NAMED APART (trap 21).
    //
    // This effect used to answer both with one line — `activeTab: 'results'` —
    // and that made a RUN START a navigation command. Under the 9 Sep 2026
    // ruling (`DEFAULT_WORKSPACE_SURFACE`) that is exactly wrong on the journey
    // the ruling is about: a fresh user lands on Reasoning, presses Run, and is
    // yanked to the Analysis tab the ruling put them somewhere else to avoid.
    //
    //   REVEAL  — "outputs are coming, make the dock visible". Fires for BOTH
    //             triggers, unchanged: rail lock dropped, overlay panels closed,
    //             `isOpen: true`, `outputs-dock-opened` dispatched.
    //   NAVIGATE — "front the Analysis tab". Fires ONLY for trigger 2.
    //
    // WHY A RUN START MAKES NO TAB CLAIM AT ALL, rather than being re-pointed at
    // the new default:
    //   (a) Re-pointing it at `analysisNew` would yank a user who explicitly
    //       chose Analysis. Default ≠ override, in both directions.
    //   (b) A RE-RUN already makes no claim — `wasInactive` is false from
    //       'complete', so the product has behaved this way for every run after
    //       the first, and UI #1198's suite pins it. Dropping the claim makes
    //       the first run behave like every other run instead of being the one
    //       exception.
    //   (c) It is not a claim anyone needs. Every dock surface shows a run in
    //       flight: Analysis has its own banner, and Reasoning, Model, Compare
    //       and the coaching panel all mount `AnalysisRunStateCover` (#1198).
    //       Moving the user was buying visibility that already exists.
    //   (d) A rule with no condition cannot drift. The alternative — "navigate
    //       unless the user has chosen" — needs a second record of what counts
    //       as choosing, kept in step with the tab-click path, the `?tab=` path
    //       and the restore path. That is a hand-maintained mirror (trap 12).
    //
    // Trigger 2 KEEPS its claim, and keeps `'results'` deliberately: it is
    // raised by affordances that name Analysis — the palette's `action:results`,
    // ⌘/Ctrl+3 "ensure Results are visible", a `?run=` share link, template
    // insert — and by the REHYDRATION of the persisted `ui.showResultsPanel`
    // preference, which is maintained as "the dock was open AND Analysis was
    // fronted" (see the two `setShowResultsPanel(tab === 'results')` sites
    // below). Both are choices to honour, not defaults to override.
    // Derived ONCE at component scope (see its docblock): the announcer's yield
    // rule reads the same value, so "we will navigate" and "the tab will speak"
    // cannot drift into disagreeing.

    // Debounce: prevent rapid updates within 50ms (React #185 fix)
    const now = Date.now()
    if (now - lastDockOpenRef.current < 50) {
      return
    }
    lastDockOpenRef.current = now

    // ROADMAP 2.204: record the navigation this effect is ABOUT to perform.
    // Placed after the debounce so the record can never claim a switch that
    // did not happen. A run start also CLEARS the interaction record — the Run
    // control is itself a click inside the dock, and the click that started the
    // run must not be read as "the user is busy on this tab".
    // ⚠ An ASSIGNMENT, never a conditional set. As an `if` this record was
    // only ever raised and never lowered, so it survived a run that produced
    // no block (error / cancel / the useV2Run path): the user sat on Analysis,
    // ran again FROM Analysis — a run that switched nothing and earns no
    // return — and was yanked on the new arrival by the FIRST run's stale
    // record, contradicting this record's own stated invariant. Reachable
    // because `resultsSettle` lands a reportless run on 'idle'
    // (store.ts:3359-3365), which makes the next run's `wasInactive` true.
    // Assigning both ways means the record always describes THIS run.
    //
    // ⚠ DERIVED FROM THE NAVIGATION THIS EFFECT WILL PERFORM, not from a second
    // copy of the target literal. It was `activeTabRef.current !== 'results'`,
    // which was a mirror of the (then unconditional) switch below; now that the
    // switch is conditional, that mirror would claim a move on every run start
    // and 2.204 would return a user who was never taken anywhere. The record
    // says "we moved them" only when both halves are true: a navigation
    // happened, AND it landed somewhere they were not already.
    if (statusTransitioned) {
      userInteractedSinceRunRef.current = false
      runAutoSwitchedToAnalysisRef.current =
        navigatesToAnalysisTab && activeTabRef.current !== 'results'
    }

    // Drop the first-use rail lock. Since 16 Aug the rail persists until an
    // analysis result EXISTS (`hasCompletedFirstRun`), which is only set when a
    // run COMPLETES — so without this, the dock would stay collapsed for the
    // whole duration of the first run and the user would watch their analysis
    // run behind a 40px rail. `isOpen: true` below is not enough on its own:
    // `effectiveIsOpen` is `isFirstUse ? false : state.isOpen`, so the rail
    // overrides it. A started run is exactly the "outputs are coming" signal the
    // dock should open for; this is the same one-line override the user's own
    // chevron-expand and the collapsed-response signal already use.
    userExplicitlyOpenedRailRef.current = true

    // Task F: Auto-open results — close overlay panels so OutputsDock becomes
    // visible. ⚠ `'results'` here is a `RightPanelMode` (`uiStore.ts:39`), NOT a
    // dock tab id — that union has no `analysisNew` member. It means "the dock
    // owns the right slot", and is untouched by the default-tab ruling.
    useUIStore.getState().openRightPanel('results')

    setState(prev => {
      const nextTab = navigatesToAnalysisTab ? 'results' : prev.activeTab
      // Guard: only update if state actually needs to change
      if (prev.isOpen && prev.activeTab === nextTab) {
        return prev // No change needed
      }
      // Mutual exclusion: close inspector when dock auto-opens
      if (!prev.isOpen) {
        window.dispatchEvent(new Event('outputs-dock-opened'))
      }
      return { ...prev, isOpen: true, activeTab: nextTab }
    })
    // We intentionally depend on both triggers. setState from useDockState is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultsStatus, showResultsPanel])

  // ROADMAP 2.204 — RETURN the user to the surface the run produced.
  //
  // The effect above navigates AWAY on run start; this one is its counterpart.
  // The turn that completes the analysis puts its output — the decision-review
  // card and the turn's review/coaching cards — in the OLUMI tab, whose wrapper
  // is `hidden` while Analysis is fronted (see the wrapper at the bottom of this
  // file). Live-proven 31 Jul: it stayed at 0 px² for a 180 s poll with the
  // analysis complete and never self-revealed, so a tester who clicks Run and
  // stays put never sees it.
  //
  // The trigger is the ARRIVAL of a new analysis-result block, not
  // `resultsStatus === 'complete'`: the non-conversational run path completes
  // the results store while putting nothing in the Olumi tab, and returning a
  // user to an empty surface is worse than leaving them. Decision rules and the
  // full rationale live in runReturnSignal.ts; this effect only gathers inputs.
  const reviewBlockCount = useMemo(
    () => countAnalysisReviewBlocks(conversationCtxForFirstUse?.messages),
    [conversationCtxForFirstUse?.messages],
  )
  const prevReviewBlockCountRef = useRef(reviewBlockCount)
  // ROADMAP 2.204-R3 — the arrival raises a token here; the effect BELOW spends
  // it, once the tab is actually fronted. See that effect for why it cannot be
  // done in this one.
  const [resultScrollToken, setResultScrollToken] = useState(0)
  useEffect(() => {
    const previousCount = prevReviewBlockCountRef.current
    prevReviewBlockCountRef.current = reviewBlockCount
    const shouldReturn = shouldReturnToOlumiAfterRun({
      aiPanelV2On,
      runAutoSwitchedToAnalysis: runAutoSwitchedToAnalysisRef.current,
      dockTab: state.activeTab,
      dockEffectiveOpen: effectiveIsOpen,
      userInteractedSinceRun: userInteractedSinceRunRef.current,
      reviewContentArrived: reviewBlockCount > previousCount,
    })
    if (!shouldReturn) return
    // ROADMAP 2.204-R3 — the scroll rides the RETURN's own decision, verbatim.
    //
    // It was briefly a second predicate that widened the tab clause to admit
    // `dockTab === 'olumi'`. That widening was withdrawn: derived at the bytes,
    // the we-moved-them record has exactly ONE raise (the merged auto-switch
    // effect above, which raises it only when it is in the same breath
    // scheduling `activeTab: 'results'` — since 9 Sep 2026 the two are derived
    // from one `navigatesToAnalysisTab`, so they cannot disagree), and every
    // other write clears or spends it. So "record true AND tab already
    // Olumi" is reachable only through a stale render closure — the batched
    // flush pinned by this file's ADV-3 spec — where it is harmful, not
    // beneficial. There is no shape in which the widened clause helps, so there
    // is no clause. One decision, no mirror to drift.
    setResultScrollToken((token) => token + 1)
    // Spend the record: one return per run, never a repeat.
    runAutoSwitchedToAnalysisRef.current = false
    setState(prev => ({ ...prev, isOpen: true, activeTab: 'olumi' }))
    useUIStore.getState().setActiveOutputTab('olumi' as OutputTab)
    // The same bookkeeping handleTabClick performs for any non-Results tab.
    // `showResultsPanel` is the merged effect's SECOND trigger, so leaving it
    // true here would let that effect pull the user straight back on the next
    // results-status change.
    if (showResultsPanel) setShowResultsPanel(false)
  }, [
    reviewBlockCount,
    aiPanelV2On,
    state.activeTab,
    effectiveIsOpen,
    showResultsPanel,
    setShowResultsPanel,
    setState,
  ])

  // ROADMAP 2.204-R3 — land the returned tester ON the card, not 2,248 px above
  // it.
  //
  // ## Why this is a SECOND effect and not two lines in the one above
  // The effect above decides to return and calls `setState({activeTab:'olumi'})`.
  // At that moment the DOM still has `hidden` (`display: none`) on the Olumi
  // wrapper — React has not re-rendered yet — and an element inside a
  // `display: none` subtree has no layout box, so a `scrollIntoView` issued there
  // does nothing. That is precisely the defect being fixed: ChatThread's own
  // smart-scroll already fires in that commit and is silently swallowed (see
  // runReturnSignal.ts and the spec's THE CAUSE test, which measures it). This
  // effect depends on `state.activeTab`, so it runs after the commit that
  // REMOVED `hidden` — the first moment the card can actually be scrolled.
  //
  // ## Why a token, spent once
  // `state.activeTab` changes on every manual tab click too. Without a token
  // that is spent, every later click back to Olumi would re-scroll the user onto
  // the card — a yank, and exactly the failure mode 2.204's discipline exists to
  // prevent. The token is raised only by an arrival that passed that discipline,
  // and each token scrolls at most once.
  //
  // ## ⚠ Why the token is marked handled BEFORE the tab guard, not after
  // Because a never-yank verdict has a SHELF LIFE. Every gate the raise passed —
  // "the user has not interacted", "we moved them here" — was true in the commit
  // that raised the token and says nothing about any later commit. So a token
  // that cannot be spent on the very next commit must be DISCARDED, never
  // carried: parked, it would discharge on the user's own next visit to the
  // Olumi tab, minutes later, possibly in a different scenario, after they had
  // wheeled and toured tabs. Marking first makes the token strictly
  // single-shot — spent by being used, or spent by expiring — so its verdict can
  // never outlive the flush it was formed in.
  //
  // Reachability of the unspendable case is not hypothetical: React 18 batches
  // the block's arrival and the results completion into ONE flush, and the
  // merged auto-switch effect above runs first within it, so this effect can see
  // a tab value that is already superseded. Pinned by the ADV-3 / ADV-4 cases in
  // OutputsDock.runReturnsToOlumi.spec.tsx.
  const handledResultScrollTokenRef = useRef(0)
  useEffect(() => {
    if (resultScrollToken === 0) return
    if (handledResultScrollTokenRef.current === resultScrollToken) return
    handledResultScrollTokenRef.current = resultScrollToken
    if (state.activeTab !== 'olumi') return
    scrollAnalysisResultIntoView()
  }, [resultScrollToken, state.activeTab])

  // Effect: Switch to compare tab when showComparePanel flag is set
  useEffect(() => {
    if (!showComparePanel) return

    setState(prev => {
      if (prev.isOpen && prev.activeTab === compareTarget) {
        return prev
      }
      // Mutual exclusion: close inspector when dock auto-opens
      if (!prev.isOpen) {
        window.dispatchEvent(new Event('outputs-dock-opened'))
      }
      return { ...prev, isOpen: true, activeTab: compareTarget }
    })

    // Reset the flag after switching (one-shot trigger)
    setShowComparePanel(false)
  }, [showComparePanel, setState, setShowComparePanel, compareTarget])

  // Run-duration clock, kept ONLY for the `duration_ms` telemetry on the
  // completed/failed event below.
  //
  // The 20s/40s slow-run MESSAGE this effect used to set is gone.
  // AnalysisRunningBanner is now the single narration for every run (see
  // analysisRunStatus.ts) and derives its own elapsed time from the store's
  // true run start, so a second interval here would be a second stage table
  // to keep in sync — exactly the drift that left the first-run copy saying
  // "Taking longer than expected..." at 20s, a wait that is entirely typical.
  useEffect(() => {
    const isRunning = resultsStatus === 'preparing' || resultsStatus === 'connecting' || resultsStatus === 'streaming'

    if (isRunning) {
      if (runStartTimeRef.current === null) {
        runStartTimeRef.current = Date.now()
      }
    } else {
      // Clear tracking when run completes/errors/cancels/navigates away
      runStartTimeRef.current = null
    }
  }, [resultsStatus])

  // P0.8: Track run completed/failed events
  const prevResultsStatus = useRef(resultsStatus)
  useEffect(() => {
    const prevStatus = prevResultsStatus.current
    prevResultsStatus.current = resultsStatus

    // Detect transition to 'complete'. Lane 3 review fold: a resultless
    // settle restores the RETAINED report at 'complete' — that is not a run
    // completion, and the flag exists to distinguish exactly this.
    if (
      resultsStatus === 'complete' &&
      prevStatus !== 'complete' &&
      report &&
      !useCanvasStore.getState().results.settledWithoutNewReport
    ) {
      // ⚠ 'complete' DOES NOT MEAN 'succeeded' — ROADMAP 1.68.
      //
      // `useV2Run.ts:846-866` (the HTTP-200-but-failed branch) settles a
      // FAILURE through `resultsComplete`, because that is the action which
      // renders the critique list the user needs to see. Emitting
      // run_completed here unconditionally recorded a whole failure class as a
      // success — while the same block persisted `ANALYSIS_FAILED` to Supabase,
      // so the database and the analytics disagreed.
      //
      // `isErrorReport` is owned by the module that BUILDS the error report,
      // so no sentinel string is copied into this file. Exactly one event still
      // fires per settle, so the single-emitter invariant is unchanged.
      if (isErrorReport(report)) {
        // The code is exact, not inferred: `useV2Run`'s branch is the only
        // producer of error reports and it declares ANALYSIS_FAILED. A second
        // producer reds `runSettleClassification.spec.ts`, which is the signal
        // to carry the code on the report instead.
        trackRunFailed({ error_code: 'ANALYSIS_FAILED' })
      } else {
        trackRunCompleted({
          confidence_level: report.confidence?.level as 'high' | 'medium' | 'low' ?? 'medium',
          drivers_informative: areDriversInformative(report.drivers_payload),
          trace_id: runMeta?.correlationIdHeader ?? undefined,
          duration_ms: runStartTimeRef.current ? Date.now() - runStartTimeRef.current : undefined,
        })
      }
    }

    // Detect transition to 'error'
    if (resultsStatus === 'error' && prevStatus !== 'error' && error) {
      trackRunFailed({
        error_code: error.code ?? 'UNKNOWN',
        error_message: error.message,
      })
    }
  }, [resultsStatus, report, error, runMeta?.correlationIdHeader])

  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    // Reflect VISUAL state (post-first-use override), not persisted preference.
    const visuallyOpen = isFirstUse ? false : state.isOpen
    const value = visuallyOpen ? 'var(--dock-right-expanded)' : 'var(--dock-right-collapsed)'
    root.style.setProperty('--dock-right-offset', value)

    return () => {
      root.style.setProperty('--dock-right-offset', '0rem')
    }
  }, [state.isOpen, isFirstUse])
  // Dock width: responsive by default, re-derived on every viewport change.
  //
  // Previously this ran ONCE on mount (deps `[]`) and only ever applied a
  // PERSISTED width, so (a) a user who had never dragged the dock got a fixed
  // 416px at every viewport — 32.5% of a 1280px laptop, and 444px removed
  // from the graph's fitView box — and (b) a width persisted on a wide screen
  // survived unclamped into a narrow one. Both are fixed by deriving the width
  // from `resolveDockWidth` and re-running it on `resize`.
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    const root = document.documentElement

    const apply = () => {
      let stored: number | null = null
      try {
        stored = parseStoredDockWidth(localStorage.getItem('panel.results.width'))
      } catch {
        // localStorage can throw (private mode / disabled storage). Treat it
        // as "no explicit preference" rather than skipping the responsive
        // default entirely — the old code returned early and left 416px.
        stored = null
      }
      const viewportWidth = window.innerWidth || root.clientWidth || 0
      if (!viewportWidth) return
      // One rule: an explicit user drag wins, otherwise the responsive
      // default, re-clamped to the drag bounds. Deliberately NOT a function of
      // whether an analysis exists — see the deleted
      // `resolveDockWidthForAnalysisState` note above, and the mounted pins in
      // `OutputsDock.dockWidth.dom.spec.tsx`.
      root.style.setProperty('--dock-right-expanded', `${resolveDockWidth(viewportWidth, stored)}px`)
    }

    apply()

    // rAF-coalesced: a drag-resize of the window fires `resize` continuously,
    // and each apply writes a CSS var that re-lays-out the dock AND is read
    // back by computeFitPadding/measureDockInset.
    let frame: number | null = null
    const onResize = () => {
      if (frame !== null) return
      frame = window.requestAnimationFrame(() => {
        frame = null
        apply()
      })
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      if (frame !== null) window.cancelAnimationFrame(frame)
    }
    // ⚠ `hasCompletedFirstRun` WAS a dependency here and is deliberately gone:
    // the width is no longer a function of analysis state, so re-running the
    // effect when an analysis lands would recompute the same number. The empty
    // dep list is the assertion — if a future change makes the width depend on
    // store state again, the dependency has to come back, and that is exactly
    // the moment the mounted independence pin should stop it.
  }, [])
  const transitionClass = prefersReducedMotion ? '' : transitions.widthAndOpacity

  // OUTPUT_TABS computed per render so a localStorage flag flip is picked
  // up on the next re-render without requiring a module reload.
  const OUTPUT_TABS = useMemo<WorkspaceSurfaceDescriptor[]>(
    () => getOutputTabsForParity(coreCompareAvailable),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flag accessors are stable; we re-run by value
    // No `isJourneyTabEnabled()` here: `getOutputTabsForParity` no longer reads
    // it (journey is hidden by contract), so listing it would re-run this memo
    // on a value the computation cannot consume.
    [aiPanelV2On, compareEnabled, coreCompareAvailable],
  )

  // ── Shell width, published once, derived from the live element ────────────
  // The dock's own rect is the authority; every child reads `--panel-width` or
  // `usePanelWidth()` rather than assuming a width. See `usePanelWidth.tsx`.
  const shellRef = useRef<HTMLElement | null>(null)
  const panelWidth = useMeasuredPanelWidth(shellRef)

  /**
   * One composition authority for the two supported thinking surfaces. At a
   * width where the expanded dock + floating Olumi would squeeze the living
   * model below its canonical legible viewport, the surface the user fronts
   * wins and the other becomes its compact one-click affordance.
   */
  const constrainedCompositionNow = useCallback((): boolean => {
    if (typeof window === 'undefined') return false
    const dock = shellRef.current
    const floating = useFloatingPanelState.getState()
    if (!dock) return false
    const dockRect = dock.getBoundingClientRect()
    if (dockRect.width <= 0 || dockRect.height <= 0) return false
    return needsSingleExpandedPanel({
      viewportWidth: window.innerWidth,
      dockInset: Math.max(0, window.innerWidth - dockRect.left),
      floatingPanelWidth: floating.size.width,
      dockExpanded: effectiveIsOpen,
    })
  }, [effectiveIsOpen])

  // Expanding Outputs wins the constrained composition and minimises (never
  // closes) floating Olumi. Re-run on viewport changes so resize and reload
  // converge to the same state.
  useEffect(() => {
    const reconcile = () => {
      const floating = useFloatingPanelState.getState()
      if (!floating.isOpen || floating.isMinimised) return
      if (constrainedCompositionNow()) floating.minimise()
    }
    reconcile()
    window.addEventListener('resize', reconcile)
    return () => window.removeEventListener('resize', reconcile)
  }, [constrainedCompositionNow, floatingPanelIsOpen, floatingPanelMinimised, panelWidth])

  // Choosing floating Olumi reverses that relationship: collapse Outputs,
  // wait one frame for its usable rectangle to publish, then reveal/focus the
  // floating surface. At roomy widths the request is deliberately untouched.
  useEffect(() => {
    return listenForFloatingOlumiRequests((reveal) => {
      if (!constrainedCompositionNow()) return false
      setState((prev) => ({ ...prev, isOpen: false }))
      if (showResultsPanel) Promise.resolve().then(() => setShowResultsPanel(false))
      window.requestAnimationFrame(reveal)
      return true
    })
  }, [constrainedCompositionNow, setState, setShowResultsPanel, showResultsPanel])

  const toggleOpen = () => {
    // Derive nextIsOpen from what the user SEES right now (visual state),
    // not from state.isOpen. During first-use the rail is visible despite
    // state.isOpen=true; flipping state would leave effectiveIsOpen=false
    // and the user would perceive "nothing happened". See deriveNextDockIsOpen.
    const nextVisible = deriveNextDockIsOpen(isFirstUse, state.isOpen)
    // User explicitly chose to expand/collapse the dock — disable the
    // first-use rail override for the rest of the session (without writing
    // anything to localStorage, so returning users still get the rail on
    // a fresh empty canvas).
    userExplicitlyOpenedRailRef.current = true
    // ROADMAP 2.1132 — the user working the dock's own open/close control is
    // the same "this is mine" signal `setActiveOutputTab` already honours, so
    // it spends the assistant's attribution outright.
    //
    // ⚠ THIS LINE IS LOAD-BEARING AND ITS ABSENCE WAS A SHIPPED LIE. The
    // notice mounts under `{effectiveIsOpen && …}`, so a collapse UNMOUNTS it
    // and the effect cleanup kills the 8s timeout — but the STORE STAMP
    // survived, with nothing left alive to clear it. The stamp then outlived
    // its own window indefinitely, and the next expand — performed BY THE
    // USER — re-mounted a notice saying "Opened by Olumi". Clearing the flag
    // here is what makes `uiStore`'s "NOT A LATCH" doctrine true on this path
    // as well as on the tab-click path. Pinned by UNMOUNT-1 / UNMOUNT-2.
    useUIStore.getState().clearOutputSurfaceOrigin()
    setState(prev => {
      const nextIsOpen = nextVisible
      // Keep showResultsPanel in sync primarily for highlighting & telemetry when
      // the dock is explicitly opened or closed. Schedule the store update on a
      // microtask to avoid cascading updates during the same render cycle.
      // Guard: Only update store if value actually changes (React #185 fix)
      Promise.resolve().then(() => {
        const shouldShowResults = nextIsOpen && prev.activeTab === 'results'
        if (shouldShowResults !== showResultsPanel) {
          setShowResultsPanel(shouldShowResults)
        }
      })
      // Mutual exclusion: close inspector when dock expands
      if (nextIsOpen) {
        window.dispatchEvent(new Event('outputs-dock-opened'))
      }
      return { ...prev, isOpen: nextIsOpen }
    })
  }

  // ROADMAP 2.204: any deliberate interaction inside the dock stands the
  // post-run return down. Ref-only — deliberately not state, so it cannot
  // re-render the dock on every keystroke.
  const markDockInteraction = useCallback(() => {
    userInteractedSinceRunRef.current = true
  }, [])

  const handleTabClick = (tab: OutputsDockTab) => {
    // ROADMAP 2.204: an explicit tab choice is the strongest "leave me where I
    // put myself" signal there is, so it spends the auto-switch record outright
    // rather than relying on the pointer/key capture above (which a keyboard
    // activation via click() would not produce).
    runAutoSwitchedToAnalysisRef.current = false
    userInteractedSinceRunRef.current = true
    // UX correction (round 3): clicking the Olumi tab ALWAYS docks the
    // conversation into the right panel. If the floating panel is open,
    // close it first so the conversation surface is unambiguous. The
    // singleton ConversationContext preserves the draft text and message
    // state across the floating-to-docked transition (no data loss).
    if (tab === 'olumi' && useFloatingPanelState.getState().isOpen) {
      useFloatingPanelState.getState().close()
    }
    // ⭐ AFFORDANCE SWEEP A2 — WITHOUT THIS LINE THE COLLAPSED RAIL'S TAB
    // ICONS ARE DEAD CONTROLS.
    //
    // `effectiveIsOpen` is `isFirstUse ? false : state.isOpen`, so the
    // `isOpen: true` below is OVERRIDDEN by the first-use rail: a fresh guest
    // on an empty canvas clicked the rail's `Analysis` icon and NOTHING
    // rendered — the tab selection was applied to a panel the user could not
    // see, discoverable only by separately pressing `Expand outputs dock`.
    // Measured on the deployed build (`9ff14c19`), scored DEAD.
    //
    // Choosing a tab is at least as strong a "show me the outputs" signal as
    // the chevron beside it, and this is the SAME one-line override the
    // chevron (`toggleOpen`), the run-start auto-switch and the
    // collapsed-response signal already use — not a second mechanism. Keeping
    // it a ref means the rail lock is spent for the session without writing a
    // persisted preference, so a returning user with an empty canvas still
    // gets the rail (see `shouldRenderFirstUseRail`).
    userExplicitlyOpenedRailRef.current = true
    setState(prev => ({ ...prev, isOpen: true, activeTab: tab }))
    // E1: Sync tab state to Zustand store for cross-component navigation
    useUIStore.getState().setActiveOutputTab(tab as OutputTab)
    // Mutual exclusion: close inspector when dock opens via tab click
    window.dispatchEvent(new Event('outputs-dock-opened'))

    // Treat the Results tab as the canonical "results visible" state for
    // highlight overlays and results-viewed telemetry.
    // Guard: Only update store if value actually changes (React #185 fix)
    const shouldShowResults = tab === 'results'
    if (shouldShowResults !== showResultsPanel) {
      setShowResultsPanel(shouldShowResults)
    }

    if (tab === 'compare') {
      trackCompareOpened()
    }

    // `?tab=` names the surface WHEN IT IS NOT THE DEFAULT; the default needs no
    // param. So the deleted-param case follows `DEFAULT_WORKSPACE_SURFACE`
    // rather than staying pinned to `'results'`.
    //
    // ⚠ THIS IS A CORRECTION, NOT TIDINESS, AND ITS ABSENCE WOULD BE A SILENT
    // LOSS OF INTENT. The reader above returns `null` for a bare URL and leaves
    // the tab alone, so absence resolves to whatever the session defaults to.
    // Leaving the delete on `'results'` would therefore make a link copied from
    // the Analysis tab open on REASONING for the recipient — the sender's
    // explicit choice discarded by the address bar. With this, Analysis is
    // carried as `?tab=results` and reproduces itself.
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href)
        if (tab === DEFAULT_WORKSPACE_SURFACE) {
          url.searchParams.delete('tab')
        } else {
          url.searchParams.set('tab', tab)
        }
        window.history.replaceState({}, '', url.toString())
      } catch {}
    }
  }

  const handleResizeStart = (event: any) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    event.preventDefault()

    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0
    if (!viewportWidth) return

    // Same bounds as the mount/resize path — derived from ONE source so the
    // two cannot drift (they were separate hand-copied literals).
    const { min: minWidth, max: maxWidth } = dockWidthBounds(viewportWidth)
    const root = document.documentElement

    const handleMove = (e: MouseEvent) => {
      const fromRight = viewportWidth - e.clientX
      const nextWidth = fromRight
      const clamped = Math.max(minWidth, Math.min(maxWidth, nextWidth))
      root.style.setProperty('--dock-right-expanded', `${clamped}px`)
      try {
        localStorage.setItem('panel.results.width', String(clamped))
      } catch {}
    }

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
  }

  // R25 (plan v3 item 7, 10A "resizable panel"): the same resize by keyboard. The handle is a focusable vertical separator; the arrows
  // move it 16px (left widens the panel), Home and End go to the widest and narrowest, within the same bounds as the drag.
  const DOCK_KEY_STEP = 16
  const [dockWidthNow, setDockWidthNow] = useState<number | null>(null)
  const handleResizeKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0
    const aside = event.currentTarget.parentElement
    if (!viewportWidth || aside === null) return
    const { min: minWidth, max: maxWidth } = dockWidthBounds(viewportWidth)
    const now = Math.round(aside.getBoundingClientRect().width)
    const next = event.key === 'ArrowLeft' ? now + DOCK_KEY_STEP : event.key === 'ArrowRight' ? now - DOCK_KEY_STEP
      : event.key === 'Home' ? maxWidth : event.key === 'End' ? minWidth : null
    if (next === null) return
    event.preventDefault()
    const clamped = Math.max(minWidth, Math.min(maxWidth, next))
    document.documentElement.style.setProperty('--dock-right-expanded', `${clamped}px`)
    setDockWidthNow(clamped)
    try { localStorage.setItem('panel.results.width', String(clamped)) } catch {}
  }

  // AI panel v2: freshness indicator on the Results tab label. Driven by the CEE
  // freshness verdict + local dirty overlay (displayedFreshness), NOT the legacy
  // graph-hash stale path deleted on 2026-07-16 (_internal.graphHash is never
  // written, so its isStale could never fire and would contradict the
  // CEE-derived Results state).
  // Strictly FF-gated — no behaviour change when FF_AI_PANEL_V2 is off.
  //
  // It MUST distinguish a genuine CEE 'stale' verdict (warning glyph + stale label)
  // from the cannot-confirm overlay state ('unknown' — produced when local edits
  // downgrade a retained 'fresh'), which gets a NEUTRAL glyph + neutral label,
  // mirroring AnalysisFreshnessNotice. Rendering the stale glyph/label for
  // cannot-confirm would fabricate 'stale', which the overlay never does.
  const { reallyStale: resultsTabReallyStale, showIcon: showResultsTabFreshnessIcon } =
    deriveResultsTabFreshness(isAiPanelV2Enabled(), displayedFreshness)

  // Task C: Panel coordination — hide OutputsDock when an overlay panel is active
  const activeRightPanel = useUIStore(s => s.activeRightPanel)
  const isOverlayPanelActive = activeRightPanel === 'provenance' || activeRightPanel === 'clarifier'
  // Where core's finding is drawn is decided by one function (olumiView/findingSurface); the dock only says whether the Olumi tab is on screen.
  const olumiFronted = effectiveIsOpen && effectiveActiveTab === 'olumi' && !isOverlayPanelActive
  useLayoutEffect(() => { useDockFrontsOlumi.getState().set(olumiFronted); return () => useDockFrontsOlumi.getState().set(false) }, [olumiFronted])

  // Empty state: under FF off, unmount when canvas has no nodes. Under
  // aiPanelV2 we keep the dock mounted so the 40px rail can show even
  // before any graph exists (the first-use floating composer is the
  // entry point in that state).
  if (!hasGraphContent && !aiPanelV2On) {
    return null
  }
  // When an overlay panel is active, keep mounted (preserve scroll position,
  // tab state, effect continuity) but hide visually via CSS.

  // effectiveIsOpen is defined once near isFirstUse (above) and reused here.

  // ⚠ THESE FALLBACKS ARE NOT FREE NUMBERS — they must equal the `:root`
  // declarations in `src/index.css` (`--dock-right-expanded: 19.9375rem` =
  // 319px since the flush panel, 26 Sep 2026; it was 26rem = 416px. Written in
  // rem because `shell-conformance`'s dock-width-literal rule hunts the px
  // spelling of `DOCK_RESPONSIVE_MAX_WIDTH` in shell scope, exactly as it did
  // when this said 26rem;
  // `--dock-right-collapsed: 2.5rem`), which in turn must equal
  // `DOCK_RESPONSIVE_MAX_WIDTH` in `dockWidth.ts`. `--dock-right-expanded`
  // said `24rem` here for as long as the declaration said 26rem: the default
  // was widened and this hand-copy was missed, so the two disagreed by 32px
  // and the css-var census had the pair ALLOWLISTED as known drift.
  //
  // Kept as literals on purpose. Building them from the constant
  // (`` `var(--x, ${DOCK_RESPONSIVE_MAX_WIDTH}px)` ``) reads as the safer fix
  // and is not: the census resolves interpolations in the property-NAME
  // region only, so the fallback arrives as a placeholder and the comparison
  // is blinded permanently. Agreement is enforced instead by the derived
  // guard in `tests/ci-guards/css-var-resolution.spec.ts` — edit either side
  // and it REDs, naming both.
  // ⭐⭐ THE CONTRACT'S FLUSH PANEL, NOT A FLOATING CARD (DESIGN-GAP #4,
  // design audit 26 Sep 2026 §2 item 6). The locked visual contract states
  // `.ai-panel{position:absolute;right:0;top:51px;bottom:0;width:319px;
  // border-left:1px solid #DCD7CF}`. Served at `853feeb7` this aside was a
  // 416×721 card at (852,63): `right: 12`, a 12px gap under the top bar, a
  // 16px gap above the viewport bottom, a 1px `--border-default` box on all
  // four sides, the 20px `standalone` radius and a two-layer shadow. Every one
  // of those is what makes a panel read as a card floating over the canvas.
  //
  //  - `right: 0`, `top: var(--topbar-h)`, `bottom: var(--bottombar-h)` —
  //    edge to edge between the top bar's bottom rule and the viewport bottom
  //    (`--bottombar-h` is 0px on the canvas route, `ReactFlowGraph.tsx`).
  //  - No rule: the contract's left edge rule is a one-sided border, retired
  //    by Design System v5 §6 (Paul, 18 Oct 2026). The panel's white against
  //    the warm canvas (`--bg-panel` on `--bg-canvas`) is the edge.
  //  - No radius and no shadow: a flush panel has no corners to round and
  //    nothing to lift off.
  //
  // `SHELL_RADIUS_PX.standalone` stays in the contract for the other
  // standalone surfaces; this aside simply stops being one.
  //
  // ⚠ `background` + `backdropFilter` ARE KEPT, DELIBERATELY. At 0.95 over the
  // canvas the panel reads as the contract's `--panel` (#FEFEFE) white, and the
  // blur is load-bearing in a way that has nothing to do with looks: it makes
  // this aside the CONTAINING BLOCK for its `position: fixed` descendants
  // (measured, see the `containerType` note below). Removing it would move the
  // AskOlumiDrawer, the comparison overlay and two toasts from dock-scoped to
  // viewport-scoped — a behaviour change that belongs in its own step.
  //
  // The canvas side needs no change: `computeFitPadding` and
  // `measureDockInset` read this element's LIVE rect, so the board gets back
  // the 12px gap plus (416 − 319) px automatically.
  // J1 gate (UI session 8 Nov, the prototype's dock): on the olumi-core lane the open dock is an inset card, 300 px, 8 px off the
  // window's edges and the header strip, rounded, with the prototype's edge and shadow.
  // UI restore, 11 Nov (Paul: "the previous UI plugged into the alpha data model"): the lane's dock is the previous product's again (flush
  // right, full height, its own width; collapsed, its icon rail). The inset card is no longer drawn; its branches below are to be removed
  // once Paul has judged the pair (output/ui-restore-20261111/IMPROVEMENTS.md A6).
  const insetDock: boolean = false
  const useDockFrameClass = isOlumiCoreLane()
  const bodySurface = surfaceFor(effectiveActiveTab, useDockFrameClass)
  const dockGeometry = {
    width: insetDock ? 300 : effectiveIsOpen
      ? 'var(--dock-right-expanded, 22.5rem)'
      : 'var(--dock-right-collapsed, 2.5rem)',
    right: insetDock ? 8 : 0,
    top: insetDock ? 'calc(var(--topbar-h, 0px) + 8px)' : 'var(--topbar-h, 0px)',
    // V11 rehearsal (DL 9 Nov): flush to the window's foot, no gap under the dock.
    bottom: insetDock ? 8 : 'var(--bottombar-h)',
  }
  const asideStyle: React.CSSProperties = useDockFrameClass ? { ...dockGeometry, zIndex: CANVAS_LAYER.dock } : {
    position: 'fixed',
    ...dockGeometry,
    background: insetDock ? 'var(--bg-panel)' : 'rgb(var(--bg-panel-rgb) / 0.95)',
    backdropFilter: 'blur(8px)',
    borderRadius: insetDock ? 16 : 0,
    border: insetDock ? '1px solid var(--border-emphasis)' : undefined,
    boxShadow: insetDock ? 'var(--shadow-3)' : 'none',
    zIndex: CANVAS_LAYER.dock,
    overflow: 'hidden',
    // ⭐ THE MECHANISM THAT MAKES THE ORIGINAL DEFECT IMPOSSIBLE, NOT MERELY
    // FIXED. The dock lost 35% of its width and not one of ~450 panel
    // components knew, because there were ZERO container queries in the tree.
    // This declares the shell a size container, so a child can write a real
    // `@container workspace-shell (...)` rule sized against the PANEL — which
    // is what actually varies — instead of a viewport breakpoint, which
    // barely does.
    //
    // ⚠ THIS WAS FIRST SHIPPED ABSENT, ON A REASON THAT IS FALSE. The comment
    // here used to say `container-type` implies `contain: layout` and would
    // therefore make this element the containing block for the three
    // FIXED-positioned descendants further down this file that mean the
    // VIEWPORT (the scenario-comparison overlay `fixed inset-0 z-[1000]` and
    // two `fixed bottom-24 right-4` toasts). That was reasoned from spec text
    // and never measured. MEASURED in Chromium, viewport 1280x800, with a
    // positive control:
    //
    //   no containment            overlay [0,0,1280,800]   toast [1164,664,…]
    //   container-type:inline-size overlay [0,0,1280,800]  toast [1164,664,…]
    //   container-type:size        overlay [0,0,1280,800]  toast [1164,664,…]
    //   contain:layout (CONTROL)   overlay [852,12,416,776] toast [1152,652,…]
    //
    // The control collapses the overlay to the dock, so the probe can see the
    // effect it was looking for; neither `container-type` value does, and the
    // computed `contain` stays `none`. `@container` matching was confirmed in
    // the same run. Three independent engines were reported to agree.
    //
    // ⚠⚠ AND A SECOND FINDING THE ISOLATED PROBE MISSED, WHICH MATTERS MORE:
    // in the REAL dock a fixed descendant IS dock-scoped — measured
    // [853,13,414,770] at 1280x800, not the viewport. The cause is
    // the dock's 8px backdrop blur, which creates a
    // containing block for fixed descendants and has been on this element
    // since long before any of this:
    //
    //   nothing                           [0,0,1280,800]    viewport
    //   container-type: inline-size       [0,0,1280,800]    viewport
    //   backdrop-filter: blur(8px)        [852,12,416,776]  DOCK
    //   backdrop-filter + container-type  [852,12,416,776]  DOCK
    //
    // So the three viewport-`fixed` descendants further down this file — the
    // scenario-comparison `fixed inset-0 z-[1000]` overlay and two
    // `fixed bottom-24 right-4` toasts — are ALREADY panel-sized on staging,
    // and have been. That is a real pre-existing defect (a "full-screen"
    // overlay that covers only the dock); it is REPORTED, not changed here,
    // because fixing it alters an overlay's appearance and belongs in its own
    // reviewable step. Nothing about it is caused or worsened by this line.
    //
    // `e2e/visual/shellLayout.visual.spec.ts` asserts the DISCRIMINATING
    // claim rather than an absolute one: toggling `container-type` off and on
    // against the real dock must move a fixed descendant by exactly nothing.
    containerType: 'inline-size',
    containerName: SHELL_CONTAINER_NAME,
  }

  return (
    // The shell publishes its LIVE measured width to every descendant. A child
    // that needs to branch on width calls `usePanelWidth()` or reads
    // `--panel-width`; it never assumes one, and never uses a viewport
    // breakpoint, because the panel's width and the window's are unrelated.
    <PanelWidthProvider value={panelWidth}>
      {/* F9: THE single aria-live region for run start/settle, mounted once
          at the dock call site so it survives tab switches and speaks for
          runs dispatched from ANY tab. It is a SIBLING of the aside, not a
          child (review-folds C3): the aside hides with the `hidden` class
          while an overlay panel is active, and display:none removes its
          whole subtree from the accessibility tree — the announcer must
          keep speaking exactly then. It yields while the Analysis tab is
          fronted (except a first-run settle) — that tab's own furniture
          (narration banner, completion toast, error alert) already
          announces there. Rule: runAnnouncementForTransition in
          analysisRunStatus.ts. */}
      <AnalysisRunAnnouncer
        analysisTabFronted={effectiveIsOpen && effectiveActiveTab === 'results'}
        // ⭐ The PENDING half. `analysisTabFronted` above is one commit stale at
        // a run start — the merged effect schedules the tab move in the same
        // flush — so without this the announcer speaks and then the banner it
        // just caused to mount speaks again. Same value the effect navigates on.
        willFrontAnalysisTab={navigatesToAnalysisTab}
      />
    <aside
      ref={shellRef}
      className={`${transitionClass} flex flex-col transition-shadow pointer-events-auto${useDockFrameClass ? ' ok-dock-frame' : ''}${isOverlayPanelActive ? ' hidden' : ''}`}
      style={asideStyle}
      aria-label="Outputs dock"
      data-testid="outputs-dock"
      data-panel-composition={effectiveIsOpen ? 'expanded' : 'collapsed'}
      // ROADMAP 2.204: the honest "the user is engaged here" signal for the
      // post-run return. Capture phase on the dock ROOT, so any pointerdown,
      // keydown or wheel anywhere inside it counts — the tab strip, every
      // Analysis-tab control, the composer, and the scroll region. DERIVED
      // from real events rather than an enumerated list of controls, which
      // would rot the moment one is added and read green while it did
      // (trap 12). Read-only ref writes: no state, no re-render, no
      // interference with any handler.
      //
      // ⚠ WHEEL, NOT SCROLL — and the distinction is load-bearing. The dock
      // body is `overflow-y-auto`, so scroll-reading the Analysis tab while a
      // run finishes is the most likely waiting behaviour there is, and a
      // pointer/key pair cannot see it: that user was yanked mid-read.
      // `onScrollCapture` would be the wrong repair — ChatThread's
      // useSmartScroll fires `scrollIntoView` programmatically
      // (useSmartScroll.ts:33), emitting a `scroll` event with no user behind
      // it, which would stand the return down for exactly the passive tester
      // this row exists to serve. `wheel` only fires for a real gesture, so
      // passive waiting still fires nothing.
      onPointerDownCapture={markDockInteraction}
      onKeyDownCapture={markDockInteraction}
      onWheelCapture={markDockInteraction}
    >
      {/* Parity P7a: the Work-through-it-with-Olumi drawer mounts ONCE at the
          dock root (fixed-position overlay) so asks routed from ANY tab —
          graph node sparkles included — surface visibly instead of
          auto-sending into a conversation the user cannot see. */}
      <AskOlumiDrawer />
      {/* Round-2 wiring: the parity modals mount once at the same root so
          openDefineSuccess()/openDecisionRecord() work from any surface. */}
      {!programBoardDock && <DefineSuccessModal />}
      <DecisionRecordModal />
      {/* P1-9: Model-Card-Lite. Mounted at the same root so
          openHowComputed() works from the results header (and, later, from a
          number's own affordance) without prop drilling. */}
      {!programBoardDock && <HowComputedModal />}
      {effectiveIsOpen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the panel"
          aria-valuemin={typeof window === 'undefined' ? undefined : dockWidthBounds(window.innerWidth).min}
          aria-valuemax={typeof window === 'undefined' ? undefined : dockWidthBounds(window.innerWidth).max}
          aria-valuenow={dockWidthNow ?? undefined}
          tabIndex={0}
          data-testid="outputs-dock-resize"
          onMouseDown={handleResizeStart}
          onKeyDown={handleResizeKey}
          className="absolute inset-y-0 left-0 z-20 w-2 cursor-col-resize bg-transparent hover:bg-panel-border/60 focus-visible:bg-info/40 focus-visible:outline-none"
        />
      )}
      {/* The header region. It carried its own `rounded-t-2xl` (16px), a
          second declaration of a radius the shell owns — and one that no
          longer matched once the shell adopted the DS `lg` 20px. It is simply
          gone: the shell is `overflow: hidden`, so it already clips this
          child to its own corner radius, exactly once. */}
      <div
        className="sticky top-0 z-10"
        // The contract's `.panel-tabs` bottom rule is retired (DS v5 §6): the
        // tab strip sits on the panel's own background, set apart by its height.
        data-dock-header={useDockFrameClass ? '' : undefined}
        style={useDockFrameClass ? undefined : { background: 'rgb(var(--bg-panel-rgb) / 0.95)' }}
      >
        {!effectiveIsOpen && <WorkspaceShellCollapsedStrip onToggleOpen={toggleOpen} />}

        {/* The tab strip is the shell's, and only the shell's. Its layout
            rules — per-tab truncation with the freshness icon and the
            factors-to-verify badge exempt, `shrink-0` on every control, an
            icon rather than an ASCII glyph on the collapse button — live in
            `workspaceShell/WorkspaceShellTabStrip.tsx` with the reasoning. */}
        {effectiveIsOpen && !briefPanel && (
          <WorkspaceShellTabStrip
            surfaces={OUTPUT_TABS}
            activeTab={effectiveActiveTab}
            onTabClick={handleTabClick}
            isOpen={effectiveIsOpen}
            onToggleOpen={toggleOpen}
            expertMode={expertMode}
            onToggleExpertMode={() => setExpertMode(prev => !prev)}
            showResultsFreshnessIcon={showResultsTabFreshnessIcon}
            resultsStale={resultsTabReallyStale}
            factorsToVerify={factorsToVerify}
            // A5: the store's own `hasCompletedFirstRun`, read above — the
            // field `ReanalyseBar` reads. The strip defaults it to `true`, so
            // omitting it here left a never-run model showing a freshness glyph
            // (`OutputsDock.neverRunTabGlyph.spec.tsx`).
            hasCompletedFirstRun={hasCompletedFirstRun}
            // No `onInspectAnalysis`: the ⓘ "Inspect this analysis" is off the golden journey (workstream D,
            // 8 Oct). Reasoning's own "About this analysis" section stays one scroll away on that tab.
          />
        )}
        {/* ROADMAP 2.1132 — when the ASSISTANT fronted this dock via an
            `open_panel` / `open_section` ui_directive, say so, here, directly
            under the tab strip that just moved. The answer belongs where the
            question is asked ("why did that open?"), not somewhere the user has
            to hunt. Renders null on every user-driven activation; see
            AssistantOpenedNotice.tsx for the clearing rules and for why the
            copy names neither a reason nor a surface. */}
        {effectiveIsOpen && <AssistantOpenedNotice />}
      </div>

      {/* The collapsed rail is the SECOND instance of the dock's tab strip, and
          it carries the same contract as the expanded one: which panel is
          fronted is state the product knows, so it is published rather than
          left to colour. The rail is icon-only, so its `aria-label` is the
          ONLY label each control has — it is protected content and the tab
          semantics are added around it, never in place of it.

          The tablist is NESTED INSIDE the `<nav>` rather than replacing its
          role — an explicit role replaces the implicit one, and the sibling
          suites resolve this element with
          `getByRole('navigation', { name: 'Outputs sections' })`. Putting the
          role on the `<nav>` deleted the landmark and turned eighteen sibling
          assertions RED against a green baseline. Landmark outside, widget
          inside: both are true and nothing that binds here has to change.

          ⚠ WHAT THE RAIL DOES NOT TAKE FROM THE EXPANDED STRIP: roving
          `tabIndex` and arrow-key traversal. The reason is on the button
          below — read it before adding either. The short version is that the
          rail's activation path expands the dock, so an arrow key would
          unmount the rail rather than move along it, and a roving index
          without traversal simply deletes two icons from the tab order. */}
      {!effectiveIsOpen && (
        <nav aria-label={DOCK_TABLIST_LABEL}>
        <div
          // Leave room for the corner badges inside the clipped rail.
          className={`flex flex-col items-center gap-2 py-3${isOlumiCoreLane() ? ' pr-2' : ''}`}
          role="tablist"
          aria-orientation="vertical"
          aria-label={DOCK_TABLIST_LABEL}
          data-testid="outputs-dock-rail-tablist"
        >
          {OUTPUT_TABS.map(tab => {
            const lane = isOlumiCoreLane()
            const count = tab.id === 'analysisNew' ? checkCount : tab.id === 'team' ? teamCount : null
            return (
              <HoverButton
                words={lane ? tab.label : undefined}
                key={tab.id}
                type="button"
                id={railTabDomId(tab.id)}
                role="tab"
                aria-selected={effectiveActiveTab === tab.id}
                // ⚠⚠ THE RAIL DELIBERATELY HAS NO ROVING `tabIndex`, AND THAT
                // IS THE OPPOSITE OF THE EXPANDED STRIP THREE FILES OVER. Do
                // not "make them consistent" without reading this.
                //
                // A roving `tabIndex` takes every non-selected tab OUT of the
                // tab order, and is only honest when something puts focus back
                // — the expanded strip pairs it with real arrow traversal
                // (`WorkspaceShellTabStrip` holds refs and calls `.focus()` on
                // the tab it moves to). The rail has no such mechanism, and it
                // CANNOT have the obvious one: every rail activation runs
                // through `handleTabClick`, which sets `isOpen: true` — so the
                // first arrow key would UNMOUNT the rail and mount the
                // expanded strip instead of stepping along it. Traversal that
                // destroys the thing being traversed is not traversal.
                //
                // Adding the roving index without traversal made two of the
                // three rail icons unreachable by keyboard, where before this
                // change all three were plain Tab-reachable buttons. That is
                // a `role="tab"` advertising a contract the rail does not
                // honour — the same defect this change exists to remove, one
                // level down. So the rail keeps `role="tab"` and
                // `aria-selected` (which are TRUE — it really is a tab set and
                // it really does know which panel is fronted) and keeps every
                // icon in the natural tab order, exactly as at `463fc931`.
                data-testid={`outputs-dock-rail-tab-${tab.id}`}
                onClick={() => handleTabClick(tab.id)}
                className={`${count ? 'relative ' : ''}flex items-center justify-center ${lane ? controls.chipIcon : `w-7 h-7 rounded-full ${typography.caption}`} border focus:outline-none focus-visible:ring-2 focus-visible:ring-info focus-visible:ring-offset-1 ${
                  effectiveActiveTab === tab.id
                    ? 'text-info border-info'
                    : 'text-text-header bg-panel border-panel-border hover:bg-panel'
                }`}
                style={effectiveActiveTab === tab.id ? { backgroundColor: 'color-mix(in srgb, var(--info) 15%, transparent)' } : undefined}
                aria-label={count ? `${tab.label} ${count}` : tab.label}
                title={lane ? undefined : tab.label}
              >
                <OkIcon id={LANE_TAB_ICON[tab.id]} size={lane ? 14 : undefined} decorative inherit={tab.id !== 'olumi'} />
                {count ? <span aria-hidden="true" className={`${TAB_COUNT_CLASS} absolute right-0 top-0 translate-x-1/2 -translate-y-1/2 w-max`} data-tab-count>{count}</span> : null}
              </HoverButton>
            )
          })}
        </div>
        </nav>
      )}

      {/* ⭐ THE BODY'S LAYOUT MODEL IS DECLARED, NOT INFERRED.
            This read `effectiveActiveTab === 'results' || … === 'olumi' ? A : B`
            — one ternary on tab id choosing between two incompatible layout
            models, so gutters differed per tab for no stated reason and a NEW
            tab silently got whichever branch the else happened to be. Each
            surface now declares `scroll` and `padding` in `WORKSPACE_SURFACES`,
            both REQUIRED fields on a `Record` over the tab union, so a tab that
            has not declared them does not compile. The class list is derived
            from that declaration and reproduces the ternary's LAYOUT classes
            exactly for all five of today's surfaces.

            ⚠ TWO THINGS DID CHANGE HERE AND THEY ARE NOT LAYOUT — do not read
            "same classes" as "nothing moved". The inherited body token went
            `typography.caption` -> `typography.panelBody`. Both are 12px, so
            it reads like a rename; it is not. `caption` is `leading-normal`
            (1.5), `panelBody` is `leading-relaxed` (1.625), and LINE-HEIGHT
            INHERITS — measured live in Chromium on all four mounted tabs, this
            element computes 12px/19.5px where it used to compute 12px/18px, so
            every descendant without its own `leading-*` moved with it. The tab
            buttons separately went `caption font-medium` -> `panelBody`, i.e.
            weight 500 -> 400.

            Both are deliberate DS v5 §2.2/§2.4 corrections — `caption` is not
            in the panel scale, and §2.4 forbids weight overrides on panel
            tokens — and both are baked into the re-blessed visual references.
            Recorded because four child lanes inherit this baseline; see
            `SHELL_INHERITED_BODY_TYPOGRAPHY` in the shell contract. */}
      {effectiveIsOpen && briefPanel && <BriefPanel />}
      {effectiveIsOpen && !briefPanel && (
        <div
          // The body IS the tab panel the strip controls, so it says so. The
          // label is derived from `effectiveActiveTab` — the same value the
          // strip renders its selection from — so the panel cannot announce a
          // tab the user has left. A hardcoded id here would go stale on the
          // first tab change and nothing would notice.
          id={DOCK_PANEL_DOM_ID}
          role="tabpanel"
          aria-labelledby={tabDomId(effectiveActiveTab)}
          className={`${shellBodyClassName(bodySurface)} ${typography.panelBody} text-text-header`}
          data-testid="outputs-dock-body"
          data-shell-scroll-owner={bodySurface.scroll}
          data-shell-padding-owner={bodySurface.padding}
        >
            {effectiveActiveTab === 'results' && (
              <div className="flex-1 min-h-0 flex flex-col">
                {aiPanelV2On && transitionReceipt === 'model-drafted' ? (
                  <div
                    className="px-3 py-2"
                    role="status"
                    aria-live="polite"
                    data-testid="ai-panel-transition-receipt"
                  >
                    <span className={typo('panelMeta', 'text-info')}>Model drafted. Review readiness.</span>
                  </div>
                ) : null}
                <div className={`flex-1 min-h-0 ${isPreRun && nodes.length > 0 ? 'flex flex-col' : 'olumi-scrollbar overflow-y-auto px-3 py-3 space-y-6'}`}>
                {/* P0.6: User-friendly error display */}
                {isError && error && (() => {
                  // Coached recovery branch: when the failure is specifically about
                  // options missing intervention mappings, the system already knows
                  // which options need attention. Render names + a configure CTA
                  // instead of a generic "something went wrong" banner. Warning
                  // palette (amber), not error red — this is a known modelling
                  // state, not a system fault.
                  const isInterventionRecovery =
                    (error.code === 'EMPTY_INTERVENTIONS' ||
                      error.code === 'MISSING_INTERVENTIONS') &&
                    Boolean(error.affectedOptions && error.affectedOptions.length > 0)

                  if (isInterventionRecovery) {
                    const affected = error.affectedOptions!
                    const headline = 'Options need their effects mapped'
                    const verb = affected.length === 1 ? "doesn't" : "don't"
                    const tail = ` ${verb} have clear effects on the model's factors yet. Map how each option changes the factors it influences.`
                    const primaryLabel = `Configure ${affected[0].label}`

                    const openOptionInInspector = (optionId: string) => {
                      try {
                        useCanvasStore.getState().selectNodeWithoutHistory(optionId)
                      } catch {
                        /* non-critical: focus is best-effort */
                      }
                      focusExistingTarget(optionId, 'option')
                    }

                    return (
                      <div
                        className="flex flex-col gap-2 px-3 py-3 rounded-lg border bg-panel border-warning/30"
                        role="alert"
                        aria-live="polite"
                        data-testid="outputs-error-banner"
                        data-error-code={error.code}
                      >
                        <div className={`${typography.panelHeader} text-warning`}>
                          {headline}
                        </div>
                        <div className={`${typography.panelBody} text-text-body`}>
                          {affected.map((opt, idx) => {
                            // Inline list separator: "A and B" for two; "A, B, and C" for three+
                            let separator = ''
                            if (idx > 0) {
                              if (affected.length === 2) separator = ' and '
                              else if (idx === affected.length - 1) separator = ', and '
                              else separator = ', '
                            }
                            return (
                              <span key={opt.id}>
                                {separator}
                                <button
                                  type="button"
                                  onClick={() => openOptionInInspector(opt.id)}
                                  className="underline text-warning hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-warning rounded"
                                  data-testid={`coached-option-${opt.id}`}
                                >
                                  {opt.label}
                                </button>
                              </span>
                            )
                          })}
                          <span>{tail}</span>
                        </div>
                        <div className="flex flex-col gap-2 mt-1">
                          <div className="flex gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openOptionInInspector(affected[0].id)}
                              className={`${typography.caption} font-medium px-3 py-1.5 rounded bg-primary text-text-on-color hover:opacity-90`}
                              data-testid="coached-primary-configure"
                            >
                              {primaryLabel}
                            </button>
                            <button
                              type="button"
                              onClick={handleRunAnalysis}
                              disabled={isRunning}
                              className={`${typography.caption} font-medium px-3 py-1.5 rounded border border-warning/30 text-text-body bg-transparent hover:bg-panel disabled:opacity-50`}
                              data-testid="coached-secondary-retry"
                            >
                              Retry analysis
                            </button>
                            <button
                              type="button"
                              onClick={() => setState(prev => ({ ...prev, isOpen: false }))}
                              className={`${typography.caption} text-text-light hover:text-text-body underline`}
                              data-testid="coached-tertiary-edit"
                            >
                              Edit model
                            </button>
                          </div>
                        </div>
                        {import.meta.env.DEV && (
                          <details className="mt-2">
                            <summary className={`${typography.code} text-text-light cursor-pointer`}>
                              Debug info
                            </summary>
                            <div className={`${typography.code} text-text-light mt-1`}>
                              Code: {error.code} | Request ID: {error.request_id || 'n/a'}
                            </div>
                          </details>
                        )}
                      </div>
                    )
                  }

                  // ⚠ ROADMAP 2.1127 — `hasPartialResults` used to be fed
                  // `Boolean(report)`, and that conflated two different things.
                  // `report` at status 'error' is ALWAYS the RETAINED PREVIOUS
                  // run's snapshot: `store.ts :: resultsError` preserves it by
                  // design, every `resultsError` call site in `useV2Run` leaves
                  // it untouched, and the one genuinely partial path
                  // (`analysis_status === 'partial'`) settles through
                  // `resultsComplete`, never through the error path. So the
                  // failed run's partial results were never what was on screen
                  // — the previous run's results were — and the flag made this
                  // banner append "Your core results are still valid." to EVERY
                  // failure that followed a success.
                  //
                  // The previous run's output stays on screen (deliberate — it
                  // is the user's best available context) and is attributed by
                  // `stale-results-banner` below, which names it as the previous
                  // analysis. This banner speaks only for the run that failed.
                  //
                  // ⚠ `canRetry` is deliberately NOT passed. The store's
                  // `error.canRetry` carries `ApiError.retryable`, which answers
                  // "would an AUTOMATIC retry help?" (false for
                  // `ProcessingError` and `MalformedApiResponseError`) — a
                  // different question from "may the USER re-run?". Passing it
                  // through removed "Try Again" from the two classes whose own
                  // copy tells the user to try again. `getUserFriendlyError`
                  // owns the user-facing decision via `USER_RERUN_BLOCKED_CODES`
                  // (CLAUDE.md trap 21 — two questions under one name).
                  const friendlyError = getUserFriendlyError({
                    code: error.code,
                    message: error.message,
                  })

                  // Task P.3.4: CEE timeout with complexity context (>15 nodes)
                  const isCeeTimeout = error.code === 'CEE_TIMEOUT' || error.code === 'TIMEOUT'
                  const isComplexGraph = nodes.length > 15
                  if (isCeeTimeout && isComplexGraph) {
                    friendlyError.explanation = 'Your model has many factors. Try simplifying to the 8-10 most important ones, then add detail after your first analysis.'
                  }

                  return (
                    <div
                      className={`flex flex-col gap-2 px-3 py-3 rounded-lg border ${
                        friendlyError.severity === 'error'
                          ? 'bg-panel border-danger/30'
                          : friendlyError.severity === 'warning'
                            ? 'bg-panel border-warning/30'
                            : 'bg-panel border-info/30'
                      }`}
                      role="alert"
                      aria-live="polite"
                      data-testid="outputs-error-banner"
                    >
                      <div className={`${typography.panelHeader} ${
                        friendlyError.severity === 'error'
                          ? 'text-danger'
                          : friendlyError.severity === 'warning'
                            ? 'text-warning'
                            : 'text-info'
                      }`}>
                        {friendlyError.headline}
                      </div>
                      <div className={`${typography.caption} text-text-header`}>
                        {friendlyError.explanation}
                      </div>
                      <div className="flex flex-col gap-2 mt-1">
                        <div className="flex gap-2">
                          {friendlyError.canRetry && (
                            <button
                              type="button"
                              onClick={handleRunAnalysis}
                              disabled={isRunning}
                              className={`${typography.caption} font-medium px-3 py-1.5 rounded ${
                                friendlyError.severity === 'error'
                                  ? 'bg-danger-600 text-text-on-color hover:bg-danger-700'
                                  : friendlyError.severity === 'warning'
                                    ? 'bg-warning text-text-on-color hover:bg-warning-hover'
                                    : 'bg-info text-text-on-color hover:bg-info-hover'
                              } disabled:opacity-50`}
                              // ROADMAP 2.1127 — the re-run affordance needs an
                              // IDENTITY a test can bind to. Its LABEL is
                              // per-code ("Try Again", "Review Model", "Refresh
                              // Page"…), so a guard written against the words
                              // silently stops seeing the button whenever the
                              // copy changes — which is how a mutant that
                              // re-opened the affordance for every code
                              // survived a suite that looked for /try again/i.
                              data-testid="error-primary-action"
                            >
                              {friendlyError.actionText}
                            </button>
                          )}
                          {/* Task P.3.5: Edit model button (secondary action) */}
                          <button
                            type="button"
                            onClick={() => setState(prev => ({ ...prev, isOpen: false }))}
                            className={`${typography.caption} font-medium px-3 py-1.5 rounded border ${
                              friendlyError.severity === 'error'
                                ? 'border-danger/30 text-danger hover:bg-danger-light'
                                : friendlyError.severity === 'warning'
                                  ? 'border-warning/30 text-warning hover:bg-warning-light'
                                  : 'border-info/30 text-info hover:bg-info-light'
                            }`}
                            data-testid="edit-model-button"
                          >
                            Edit model
                          </button>
                          {/* ⛔ `error-secondary-action` REMOVED (ledger L-10).
                              It rendered `friendlyError.secondaryActionText`
                              over a handler that was BYTE-IDENTICAL to "Edit
                              model" beside it: `setState({ isOpen: false })`.
                              The label is a pure string with no behaviour
                              attached, so the button promised four different
                              things and did one — and two of the four are
                              outright false: `CEE_DEGRADED` offered "Retry Full
                              Analysis" (it retried nothing; the Retry lives in
                              `error-primary-action`) and `COMPARISON_FAILED`
                              offered "View Individual Results" (it navigated
                              nowhere). A control whose label names an action it
                              cannot perform is the guarantee-theatre class, not
                              a cosmetic defect, so it is removed rather than
                              relabelled. `secondaryActionText` is still emitted
                              by `lib/userFriendlyErrors.ts` (not this lane's
                              file) and now has no consumer — flagged in the PR
                              body for its owner to retire or to give a real
                              handler. */}
                        </div>
                        {/* Task P.3.5: Coaching text for repeated failures */}
                        <p className={`${typography.caption} text-text-header`}>
                          If analysis keeps failing, try simplifying to 8-10 of the most important factors.
                        </p>
                      </div>
                      {/* Debug info (only in dev mode) */}
                      {import.meta.env.DEV && (
                        <details className="mt-2">
                          <summary className={`${typography.code} text-text-light cursor-pointer`}>
                            Debug info
                          </summary>
                          <div className={`${typography.code} text-text-light mt-1`}>
                            Code: {error.code} | Request ID: {error.request_id || 'n/a'}
                          </div>
                        </details>
                      )}
                    </div>
                  )
                })()}
                {/* v7: Rerun + Compare buttons moved to sticky footer below */}
                {/* ⭐ AFFORDANCE SWEEP A3 — THE EMPTY STATE THAT WAS SIMPLY ABSENT.
                    Every section in this branch is gated on either
                    `isPreRun && nodes.length > 0` (the pre-run panel, below) or
                    `!isPreRun` (everything after it), so the intersection —
                    no analysis has completed AND no model on the canvas — had
                    NO renderer at all. A fresh guest who opened the Analysis
                    tab got a COMPLETELY BLANK panel: zero copy, no reason, no
                    next step. Measured on the deployed build (`9ff14c19`),
                    scored DEAD.

                    The Model tab already does this correctly (`ModelOutline`'s
                    "Nothing in this group yet"), so this copies that pattern
                    rather than inventing a second one.

                    ⚠ WHAT THIS COPY MAY CLAIM, AND WHY IT CLAIMS SO LITTLE.
                    The reachable condition is exactly `isPreRun && nodes.length
                    === 0`, so the only facts in evidence are "no analysis has
                    completed in this session" and "the canvas holds no model".
                    Both sentences below say only that. It deliberately does NOT
                    promise that describing a decision will produce a model on
                    the canvas — that is the very promise the same sweep found
                    broken on the `Build the model` chip, and repeating it here
                    would make this fix another instance of the defect class it
                    removes. The button's acceptance path is the one thing that
                    IS proven: the Olumi tab mounts a composer that takes a
                    description (sweep A5, WORKS), and `handleTabClick('olumi')`
                    is the same call the tab strip makes. */}
                {isPreRun && nodes.length === 0 && (
                  <div
                    className="flex flex-col items-start gap-2"
                    data-testid="outputs-analysis-empty"
                  >
                    <div className={`${typography.panelHeader} text-text-header`}>
                      Nothing to analyse yet
                    </div>
                    <p className={`${typography.panelBody} text-text-light`}>
                      This panel reports on a model. There isn’t one on the canvas yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleTabClick('olumi')}
                      // `py-2` (8px), not the `py-1.5` (6px) the sibling
                      // buttons in this file use: 6px is OFF the DS spacing
                      // scale, and `tests/ci-guards/shell-conformance.spec.ts`
                      // pins `off-scale-spacing` in this file at EXACTLY 6 —
                      // it REDs on growth as well as on an unrecorded fix. New
                      // markup in the shell host stays on-scale so the ratchet
                      // holds without the pin moving.
                      className={`${isOlumiCoreLane() ? controls.chipText : `${typography.panelBody} rounded px-3 py-2`} bg-primary text-text-on-color hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-info focus-visible:ring-offset-1`}
                      data-testid="outputs-analysis-empty-describe"
                    >
                      Describe your situation to Olumi
                    </button>
                  </div>
                )}
                {/* Pre-run state: Show consolidated guidance and Run button */}
                {/* DL ruling A (23 Oct): on a program board, a bound, current view-only Run says its served words here
                    instead of the pre-analysis panel, whose lines ("No goal selected", "Analyse anyway") say no result
                    exists. */}
                {/* The olumi-core lane draws each option's lines from core's View (src/olumiView/), never from the adapter's CEE shape. */}
                {isPreRun && nodes.length > 0 && ((isOlumiCoreLane() && coreView !== null) || viewOnlyChances !== null) && (
                  // Round 7 (9 Nov, a probe at 1232): on the olumi-core lane this block is the whole tab and no CEE run ever ends "pre-run",
                  // so the wrapper above never scrolls; the block scrolls itself, or what is below the fold cannot be reached.
                  <div className={`${isOlumiCoreLane() ? 'olumi-scrollbar min-h-0 flex-1 overflow-y-auto ' : ''}px-4 py-3`} data-testid="outputs-pre-run-view-only">
                    {/* The View's lines as shown (`shownModel`): the approved model's, or a held proposal's under its heading (R25), drawn
                        with the crafted analysis components ported onto olumi.view/3 (src/olumiView/port/, Paul 7 Nov). */}
                    {isOlumiCoreLane() && coreView !== null ? <PortAnalysisTab /> : viewOnlyChances === null ? null : <ViewOnlyRunChancesBlock chances={viewOnlyChances} />}
                    {programShowsResult && (programDecisionRecord !== null || !isViewer) ? (
                      <div className="mt-3">
                        <RecordYourView canCapture={!isViewer} record={programDecisionRecord} onRecord={openDecisionRecord} testId="analysis-results-record" />
                      </div>
                    ) : null}
                  </div>
                )}
                {/* U2 (provisional, pending Paul's design call): a program board with no Run shows CEE's served words only
                    (above, when a Run exists) and otherwise nothing; never the legacy pre-analysis panel. */}
                {isPreRun && nodes.length > 0 && viewOnlyChances === null && !programBoardDock && (
                  isPreAnalysisV3Enabled() ? (
                    /* Pre-analysis panel v3 (flag preAnalysisV3): outcome-centred
                       panel, lazy-loaded so flag-off users pay no bundle cost.
                       Reinstatement: flag off restores the legacy branch below,
                       byte-identical. See docs/pre-analysis-panel-solution-design-v1.md §14. */
                    <div className="flex-1 min-h-0 flex flex-col" data-testid="outputs-pre-run-v3">
                      <Suspense fallback={null}>
                        <PreAnalysisPanelV3
                          onAnalyse={handleRunAnalysis}
                          isAnalysing={isRunning}
                          canRun={canRunAnalysis}
                          blockedReason={runBlockedTooltip}
                          blockedListing={runBlockedListing}
                          runOnRecord={runOnRecord}
                          savedRunUnconfirmed={savedRunUnconfirmed}
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 flex flex-col" data-testid="outputs-pre-run">
                      {/* Pre-Analysis Panel - M1 rebuild with new component architecture */}
                      {/* Goal node selector and threshold are now inside AnalysisSettings accordion */}
                      <PreAnalysisPanel
                        onAnalyse={handleRunAnalysis}
                        isAnalysing={isRunning}
                        blockedReason={runBlockedTooltip}
                        onSendMessage={sendMessage}
                        expertMode={expertMode}
                      />
                    </div>
                  )
                )}
                {/* 1.16i + first-five-minutes: visible staged processing for
                    the WHOLE analysis turn, on every run. It renders above
                    the retained report when there is one and above the
                    results skeleton when there is not — a first run is no
                    longer silent for its first 20 seconds. The skeleton
                    below is decorative so this stays the one live region. */}
                {runStatus === 'banner' && <AnalysisRunningBanner startedAt={resultsStartedAt} />}
                {/* ROADMAP 2.1229 — the Cancel button is REMOVED, not rebound.
                    It was gated on the V2 hook's own in-flight flag precisely
                    because `cancelRun` could only abort the direct `/v2/run`
                    request; its own comment said it "must not render for a V5
                    analysing turn". With the direct seam retired that flag can
                    never be true, so the control was dead by construction.
                    Re-gating it on the store's analysing status would render a
                    Cancel that cannot cancel a CEE turn — a false control.
                    Cancelling a canonical analysis turn is a real capability
                    this surface does not have; it is called out in the PR body
                    rather than faked here. */}
                {/* P0.7: Loading skeleton during analysis (when streaming without report) */}
                {isRunning && !report && (
                  <ResultsPanelSkeleton />
                )}
                {/* P0 Engine: Identifiability Badge - only show when we have a meaningful status */}
                {(() => {
                  // Safely normalize backend identifiability tag to prevent runtime errors
                  const normalizedStatus = !isPreRun
                    ? normalizeIdentifiabilityTag(report?.model_card?.identifiability_tag)
                    : null
                  // Don't show badge for 'unknown' status - it just says "Run analysis to calculate"
                  return normalizedStatus && normalizedStatus !== 'unknown' && (
                    <IdentifiabilityBadge status={normalizedStatus} />
                  )
                })()}
                {/* NOTE: UnifiedStatusBadge removed - TrustSignal now provides plain-language
                    reliability assessment. Keeping import for potential future use in Compare tab. */}
                {/* v1.1 Contract: Engine critique shown post-run only if blockers exist
                    Note: Pre-run validation uses graphHealth, post-run uses engine critique
                    Only show if engine detected blockers that prevented clean results.

                    ⛔ ROADMAP 2.651 — Paul's Ruling 3. The `!analysisNotConfirmedFresh`
                    limb of this gate is RETIRED. RCA-C/F18 freshness-gated the render
                    because an engine critique bakes the run-time limit into its free text
                    ("Graph too large: 16 nodes (limit: 12)"), which a newer live limit
                    could contradict. That is an argument about what the display CLAIMS,
                    and the tab already answers it — AnalysisFreshnessNotice states "Model
                    changed since this analysis. Re-run to update." directly above. Hiding
                    it also hid ValidationPanel's Auto-fix, a graph MUTATION affordance,
                    from the user's first edit onward. Staleness is a property of RESULTS,
                    never a lock: out-of-date results are labelled, not withheld — the same
                    doctrine the wrapper below already records ("v6 keeps stale results
                    fully readable … No dimming, no aria-disabled lockout"). Live
                    graphHealth still speaks in parallel; it is no longer made to speak
                    INSTEAD. `!isPreRun` and the BLOCKER filter are untouched — both are
                    pinned in `OutputsDock.staleEngineCritique.spec.tsx`. */}
                {!isPreRun && report?.run?.critique && report.run.critique.some(c => c.severity === 'BLOCKER') && (
                  <div data-testid="outputs-engine-critique">
                    <ValidationPanel
                      critique={mapCritiqueToValidation(report.run.critique)}
                      onAutoFix={hasServerGraphAuthority(CANONICAL_EDIT_AUTHORITY.postRunAutoFix)
                        ? handleAutoFix
                        : undefined}
                    />
                  </div>
                )}
                {/* Phase 2: Response warnings banner (edge type inferred, weights normalized, etc.) */}
                {!isPreRun && !warningsDismissed && report?.warnings && report.warnings.length > 0 && (
                  <WarningBanner
                    warnings={report.warnings
                      .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
                      .map((msg) => ({ code: 'GENERAL', message: msg }))}
                    onDismiss={() => setWarningsDismissed(true)}
                    onViewAffected={(ids) => {
                      setHighlightedNodes(ids)
                      setTimeout(() => setHighlightedNodes([]), 3000)
                    }}
                  />
                )}
                {/* P2: Degraded/partial state banner */}
                {!isPreRun && !degradedBannerDismissed && (ceeDegraded || (
                  resultsSectionData?.drivers?.driversStatus &&
                  resultsSectionData.drivers.driversStatus !== 'computed'
                ) || (
                  resultsSectionData?.confidence?.robustnessStatus &&
                  resultsSectionData.confidence.robustnessStatus !== 'computed'
                )) && (
                  <DegradedStateBanner
                    ceeDegraded={ceeDegraded}
                    ceeTimeoutReason={ceeDegraded ? 'Model review may be incomplete.' : undefined}
                    islPartial={
                      (resultsSectionData?.drivers?.driversStatus !== 'computed') ||
                      (resultsSectionData?.confidence?.robustnessStatus !== 'computed' &&
                       resultsSectionData?.confidence?.robustnessStatus !== undefined)
                    }
                    analysisTypes={degradedAnalysisTypes(resultsSectionData)}
                    onDismiss={() => setDegradedBannerDismissed(true)}
                  />
                )}
                {/* I.2c: Stale results indicator — shown when the current run
                    errored AND the results still on screen are PROVABLY from an
                    earlier run.
                    ⚠ ROADMAP 2.1127: this used to render on `isError && report`,
                    which is not the same claim. `useV2Run` stores this run's
                    report at `:991` and then runs ~120 unguarded lines before
                    returning, so a throw in that window settles a failure with
                    THIS run's numbers on screen — and the chip called them the
                    previous analysis. `selectReportIsFromEarlierRun` compares
                    the store's run-epoch stamps and fails CLOSED on unknown
                    provenance: no stamp, no claim. */}
                {/* ⭐ MOVED, NOT RETIRED (cockpit simplification, brief step 6).
                    This attribution now renders INSIDE `<AnalysisStateRegion>`'s
                    body slot, as `bodyAttribution` — see the region's mount
                    below. Its predicate, copy, testid and full reachable-cell
                    matrix are unchanged and stay pinned by
                    `OutputsDock.failedRunHonesty.spec.tsx`.
                    WHY it moved: it answers "whose numbers are on screen?",
                    which is a claim about the BODY, not about whether the
                    analysis ran or is current. Leaving it out here is what
                    lets the truth-state slot above the body hold exactly one
                    banner without swallowing a true provenance disclosure. */}
                {/* Wave F-B (brief §5.2): the top-level stale banner is RETIRED —
                    AnalysisFreshnessNotice (mounted below in this tab's
                    scroller, above the results body) is the sole freshness
                    owner and carries the one Rerun. The 0.6 dim on the
                    results body (below) stays, driven by the same canonical
                    verdict. */}
                {/* A.9: Conversation-triggered analysis indicator — auto-dismisses after 5s */}
                {convIndicatorVisible && !isPreRun && report && (
                  <div
                    className="flex items-center gap-1.5 px-3 py-1.5"
                    role="status"
                    aria-live="polite"
                    data-testid="conv-results-indicator"
                    onClick={() => setConvIndicatorVisible(false)}
                  >
                    <OkIcon id="talk-first" size={14} decorative />
                    <span className={`${typography.caption} text-text-light`}>
                      Updated from conversation
                    </span>
                  </div>
                )}
                {/* ======================================================================
                    Results Panel v7: Four-Section Flat Layout
                    Sections: 1. Hero  2. Options comparison  3. Drivers  4. Strengthen
                    18px gaps between sections, no accordion wrappers on Drivers.
                    Legacy blocks (InsightsPanel, AdvancedSettings, variance warning) removed
                    from Results tab — they are not in the v7 prototype.
                    ====================================================================== */}
                {/* Wave 1: Decision overview — the orientation surface, first
                    in the canonical hierarchy (brief §3). Mount-site gated
                    (house pattern, review B1): flag-off renders NOTHING and
                    pays no subscription or parsing cost. */}
                {/* ⭐⭐ THE ONE TRUTH-STATE REGION (brief step 6, ruling R1).
                    Before this, seven independently-sourced truth-state
                    children hung off this scroller and none gated any other —
                    the mechanism behind L-36/S06, where "This analysis did not
                    run" and "Cannot confirm whether this analysis is current"
                    stacked directly above a fully rendered result. Three
                    claims, two of them contradictory, every component correct
                    in isolation.
                    The region owns ONE banner slot and ONE body slot; which
                    banner is a function of `analysisRunState` alone. Mounting
                    either notice anywhere else on this surface REDs
                    `AnalysisStateRegion.singleTruthBanner.spec.tsx`'s
                    single-mount-site guard, which DERIVES the mount sites from
                    the source rather than mirroring a hand-kept list. */}
                {/* ⚠ THE OVERVIEW CARD STAYS OUTSIDE THE REGION, ABOVE IT, and
                    that is a correction to this lane's first draft — which put
                    it inside the body slot and inverted the canonical
                    hierarchy (caught by
                    `OutputsDock.analysis-run.spec.tsx`'s "the overview mounts
                    FIRST" case, which exists precisely to pin brief §3).
                    It belongs outside on the merits, not merely to keep a test
                    green: the card is the ORIENTATION surface and by its own
                    §4.1 "shows no analysis outcomes". The region owns the
                    truth-state banner and the RESULTS body — what the run
                    produced and whether it can be trusted. Orientation is
                    neither. */}
                {isDecisionOverviewEnabled() && !isPreRun && hasInlineSummary && resultsSectionData && (
                  <DecisionOverviewCard title={overviewTitle} />
                )}
                <AnalysisStateRegion
                  runState={analysisRunState}
                  hasReport={!isPreRun && hasInlineSummary && Boolean(resultsSectionData)}
                  bodyAttribution={
                    isError && report && reportIsFromEarlierRun ? (
                      <div
                        className="flex items-center gap-2 px-3 py-2 bg-panel border border-warning/30 rounded"
                        role="status"
                        data-testid="stale-results-banner"
                      >
                        <OkIcon id="stale-analysis" size={14} decorative />
                        <span className={`${typography.caption} text-text-header`}>
                          Showing results from previous analysis
                        </span>
                      </div>
                    ) : null
                  }
                >
                {/* ROADMAP 2.1163 / EXT-2 — CEE's typed analysis refusal
                    (`analysis_ready.blocked_reason`, PR #942), which had ZERO
                    readers repo-wide until this mount.

                    ⚠ DELIBERATELY NOT GATED ON `!isPreRun && hasInlineSummary &&
                    resultsSectionData` like its neighbours. Those gates mean
                    "there are results to decorate"; a refused analysis is
                    exactly the case where there are NONE, so borrowing them
                    would hide the notice in the state it exists to explain —
                    and a user who asked for an analysis and got silence is the
                    harm this row closes. The component owns its own gate
                    (renders null when the slice is empty), so this costs one
                    primitive-selector subscription and nothing else.

                    It sits ABOVE the dim wrapper for the same reason the
                    freshness strip does: the signal must never be inside an
                    aria-disabled region. It is a SIBLING of DecisionOverview-
                    Card, not a state of it — that card's `liveState` derivation
                    is untouched ('unassessed'/collapsed on a cleared readiness
                    slice is correct, per the 2026-08-14 deployed-UI trace).

                    ⭐ THE UNGATED-NESS IS PRESERVED, BY PRECEDENCE RATHER THAN
                    BY MOUNT SITE. `mapToAnalysisRunState` orders `refused`
                    ABOVE `never_run` precisely so a refused FIRST analysis —
                    where `hasCompletedFirstRun` is false and there are no
                    results to decorate — still reaches the user.

                    ⚠⚠ AN EARLIER VERSION OF THIS COMMENT NAMED THE WRONG GUARD,
                    AND AN ADVERSARIAL REVIEW PROVED IT BY EXECUTION. It claimed
                    that unifying the gates "would re-dark it and RED
                    `applyV5State.analysisRefusalNotice.spec.tsx`". Deleting the
                    refusal arm from the mapping left that spec — and 53/53
                    tests across all four refusal-touching specs — GREEN, because
                    that one is STORE-level: it proves the wire populates the
                    slice and says nothing about the slice → run-state hop.
                    A comment that names a guard which does not guard is worse
                    than no comment: it tells the next reader the seam is
                    covered, so they stop looking.
                    The guard that actually bites is
                    `useAnalysisRunState.mapping.spec.ts`, which pins the
                    refusal arm against `never_run` AND against every freshness
                    arm as discriminating pairs. Verified by deleting the arm
                    and watching it RED. */}
                {!isPreRun && hasInlineSummary && resultsSectionData && (
                  <div
                    // Parity audit: v6 keeps stale results fully readable —
                    // the freshness strip above carries the warning and the
                    // recovery action. No dimming, no aria-disabled lockout;
                    // data-freshness-confirmed preserves the signal for tests.
                    // Lane 3 review fold: the historical `!isError` escape
                    // existed for banner mutual-exclusion when the body only
                    // mounted at 'complete'; with the body now mounted at
                    // 'error' it stamped confirmed='true' over an unconfirmed
                    // display (a false test/debug signal) and unlocked
                    // mutations below.
                    data-freshness-confirmed={analysisNotConfirmedFresh ? 'false' : 'true'}
                    data-testid="results-body-stale-wrapper"
                    // Lane 3 (SF2): run-in-flight is MARKED, not blanked —
                    // v6 doctrine (content stays readable, no dim/lockout).
                    aria-busy={isRunning || undefined}
                    data-run-status={resultsStatus}
                  >
                  {/* B3 authority gate: post-run cards previously wrote only
                      React-Flow state and then offered Rerun. Withholding both
                      mutation callbacks removes those controls; the canonical
                      factor transaction remains available in Model. */}
                  <ResultsBody
                    resultsSectionData={resultsSectionData}
                    stabilityLicensed={footerStabilityLicensed}
                    tornadoData={tornadoData}
                    highlightedDriverId={highlightedDriverId}
                    registerDriverRef={registerDriverRef}
                    strengthCorrections={strengthCorrectionsForRun}
                    onFocusNode={handleFocusResultNode}
                    isRunning={isRunning}
                    onApplyThreshold={handleApplyThreshold}
                    nSamples={(report as any)?.summary?.n_samples_used ?? (report as any)?.meta?.n_samples}
                    seedUsed={(report as any)?.meta?.seed}
                    fragileEdgeCount={(report as any)?.robustness?.fragile_edges?.length}
                    robustEdgeCount={(report as any)?.robustness?.robust_edges?.length}
                    responseHash={results?.hash}
                    nodeCount={nodes.length}
                    edgeCount={edges.length}
                    identifiability={report?.model_card?.identifiability_tag}
                    goalDirection={goalDirection}
                    onActivateGuidanceItem={setActiveGuidanceItem}
                    verifiedCount={transitionBridgeRef.current.verifiedCount}
                    influenceCoverage={transitionBridgeRef.current.influenceCoverage}
                    driversExpanded={driversExpanded}
                    onDriversExpandChange={setDriversExpanded}
                    onSendMessage={sendMessage}
                    expertMode={expertMode}
                    nodeValueLookup={nodeValueLookup}
                    // ⛔ ROADMAP 2.651 — Paul's Ruling 3. This value NO LONGER
                    // GATES ANY AFFORDANCE. `ResultsBody`'s suppression is now
                    // `isRunning` alone; staleness is carried by the display
                    // (`AnalysisFreshnessNotice`, and `data-freshness-confirmed`
                    // on the wrapper above), never by withholding a control.
                    // The prop is kept so this derivation stays visible at the
                    // seam — re-attaching a lock to it must be a visible diff.
                    // (The historical Lane 3 note about the `!isError` escape
                    // "re-enabling factor mutations against a not-fresh display"
                    // described the retired Brief 4 Task 13 gate and no longer
                    // applies: mutations are correct on a not-fresh display.)
                    isStale={analysisNotConfirmedFresh}
                  />
                  </div>
                )}
                </AnalysisStateRegion>
                </div>
                {/* Brief 5.4 Phase 11: "Create decision brief" placeholder removed.
                    Anchor-run-control (Paul, 21-Jul): the sticky bottom anchor
                    is the SOLE Rerun owner. It shows the robustness verdict AND
                    the Rerun action ALONGSIDE each other — never the verdict in
                    place of the run control (Paul's finding: "the bottom anchor
                    shows the verdict in the slot where the run-analysis control
                    should be"). The footer is the tab's most reliable
                    always-visible owner — it sits OUTSIDE the scroller, so it
                    can never scroll away. The freshness strip above keeps
                    stating fresh/stale/unknown but no longer carries a Rerun, so
                    there is exactly one Rerun and no duplicate. See the
                    orphan-banner note above for why nothing else may suppress
                    this footer. */}
                {!isPreRun && hasInlineSummary && resultsSectionData && (
                  <AnalysisFooter
                    statusIcon={postRunFooter.icon}
                    statusIconClassName={postRunFooter.iconClass}
                    statusText={postRunFooter.label}
                    metaText={postRunMetaText}
                    metaPlacement="stacked"
                    // ⭐ A3 LINK 4 — the affordance states the staleness verdict
                    // instead of the hardcoded 'Rerun' that stood here. The
                    // label is ALSO the accessible name (`AnalysisFooter`
                    // leaves `actionAriaLabel` unset). It MARKS, it does not
                    // gate: `actionDisabled` below is untouched, because a
                    // stale analysis is rerunnable and disabling the one
                    // control that fixes it would be a worse lie than silence.
                    actionLabel={deriveRerunActionLabel({
                      isRunning,
                      requiresRerun: composedAnalysisState.requiresRerun,
                      semantic: composedAnalysisState.semantic,
                    })}
                    actionVariant="secondary"
                    onAction={isViewer ? undefined : handleRunAnalysis}
                    actionDisabled={isRunning || !canRunAnalysis}
                    actionLoading={isRunning}
                    actionTitle={!canRunAnalysis && !isRunning ? runBlockedTooltip : undefined}
                    testId="results-analysis-footer"
                  />
                )}
              </div>
            )}
            {effectiveActiveTab === 'analysisNew' && (
              // ⭐ TEMPORARY comparison surface (Paul, 27 Aug 2026): the SAME
              // analysis run, laid out around the reasoning. The existing
              // Analysis branch above is untouched.
              //
              // SINGLE DATA AUTHORITY, AND IT IS THE POINT OF THE EXPERIMENT:
              // every expression below is the SAME one `ResultsBody` receives
              // in the `results` branch — the same `resultsSectionData`
              // instance, the same sample/seed/hash reads, the same focus
              // handler, the same freshness derivation. Never a re-derivation.
              // If these two lists ever diverge, the two tabs stop being a
              // presentation comparison and the whole experiment is void.
              /*
               * ⚠ BOUNDARIED, BECAUSE THIS TAB WAS THE ONE SURFACE WHERE A
               * SINGLE THROW BLANKS EVERYTHING.
               *
               * `ResultsBody` — the existing Analysis tab — wraps its sections
               * in 25 separate `SectionErrorBoundary`s, so a failure there
               * costs one region and the rest of the panel survives. This tab
               * was mounted bare, and `OutputsDock` had no boundary of its own
               * anywhere, so any throw inside it took out the whole dock:
               * Olumi, Analysis, Model, every tab, not just this one.
               *
               * That matters more than usual here because this is the surface
               * being evaluated. A blank dock is indistinguishable from a
               * broken build, and it would take the working tabs down with it.
               *
               * One boundary at the tab root rather than 25 inside it: the
               * whole tab is the experiment, so degrading it as a unit is the
               * honest granularity. Sections inside can earn their own later.
               */
              // The olumi-core lane draws this tab from core's View (src/olumiView/ViewReasoning.tsx): CEE's report, run state and Run
              // control have no source there, so neither the cover nor the legacy body mounts (DL brief, 4 Nov).
              isOlumiCoreLane() ? (
                <SectionErrorBoundary section="Reasoning">
                  <ViewReasoningBlock />
                </SectionErrorBoundary>
              ) : (
              <>
              {/* #1198 — THE RUN, SHOWN. `AnalysisRunStateCover` is the shared
                  in-flight treatment for dock surfaces outside the Analysis
                  tab; Compare, Model and the coaching panel all mount it, and
                  this tab — added later — never did. Dispatching a run with it
                  fronted therefore changed nothing on screen, and the reachable
                  path is this tab's OWN "Re-analyse": the auto-switch above
                  fires only from idle/cancelled, so a re-run leaves the user
                  exactly here.

                  ⚠ VISUAL ONLY, DELIBERATELY. The dock-level announcer yields
                  just for `results`, so it ALREADY says "Analysis started." on
                  this tab — assistive tech was told and a sighted user was not.
                  The cover mounts the banner with `announces={false}`, keeping
                  one live region per surface (the stacked-narration class
                  Wave1-L2 exists to prevent). A second one here would be the
                  regression, not the fix.

                  Fed from the COMPOSED trust pair, not from the dock's local
                  `isRunning`. An earlier cut used the local one on the
                  reasoning that it avoided a second source at this call site;
                  that was backwards. The composed selector IS the single
                  authority — `localRunning || wireRunning`, with the clock
                  supplied by whichever source asserts the run
                  (`analysisStateSelector.ts:477-500`, which states in terms
                  that the pair must not be split) — and the local derivation is
                  its narrower half. The three sibling surfaces that already
                  mount this cover all read the trust pair; the local value
                  would have made this tab the only one blind to a wire-asserted
                  run.

                  ⚠ AND IT IS READ FROM `composedAnalysisState`, ALREADY BOUND
                  ABOVE, rather than from a second `useAnalysisTrust()` call —
                  that hook is literally `useAnalysisState().trust`, so calling
                  it here would have been two subscriptions to one authority in
                  the file whose comments argue against exactly that. */}
              <AnalysisRunStateCover
                isRunning={analysisStillAwaited}
                startedAt={composedAnalysisState.trust.runStartedAt}
                contentRetained={!isPreRun}
              />
              <SectionErrorBoundary section="Reasoning">
                <AnalysisNewTabBody
                  resultsSectionData={resultsSectionData}
                  isPreRun={isPreRun}
                  runOnRecordWithoutResult={runOnRecordWithoutResult}
                  isRunning={isRunning}
                  /* ⭐ THE SAME AUTHORITY THE COVER ABOVE READS. `isRunning` is
                     the dock's LOCAL flag and stays where it is because it
                     feeds the view model; the busy MARKER must agree with the
                     cover and the announcer, which read
                     `localRunning || wireRunning`. Passing the local one here
                     left the tab telling the user a run was in flight while
                     leaving its content unmarked. */
                  isBusy={analysisStillAwaited}
                  /* The client's own answer, beside the producer's. See the
                     derivation above and the prop's note on why it is not
                     derived inside the body. */
                  waitExhausted={analysisWaitExhausted}
                  nSamples={(report as any)?.summary?.n_samples_used ?? (report as any)?.meta?.n_samples}
                  seedUsed={(report as any)?.meta?.seed}
                  responseHash={results?.hash}
                  onFocusNode={handleFocusResultNode}
                  isStale={analysisNotConfirmedFresh}
                  staleReason={analysisStaleReason}
                  onReanalyse={handleRunAnalysis}
                  /* ⭐⭐ THE FALLBACK BESIDE THE REFUSAL SENTENCE. `AtAGlance`
                     renders CEE's withheld-designation reason, which names its
                     own remedy; this routes to the Model tab's factors section,
                     where an estimate can be reviewed or set.

                     ⚠ AMENDED 11 Sep 2026 — IT IS NO LONGER THE FIRST CHOICE.
                     The tab body now serves the act IN PAGE when its own "what
                     I estimated" register offers one, and calls this when it
                     does not; see `handleReviewEstimates` above for why the
                     rationale this comment used to carry went stale, and
                     `AnalysisNewTabBody`'s `reviewEstimates` for the
                     composition. The dock is still the only authority on where
                     the DOCK points — that has not moved.

                     Fail-closed all the way down — the tab body threads it,
                     `AtAGlance` renders the sentence alone without it, so an
                     unmounted prop is silent rather than a dead button. Which
                     is exactly why `reviewEstimatesRoutesToFactors.spec.ts`
                     pins THIS binding at THIS mount rather than trusting this
                     comment: nothing else in the tree would RED if it went
                     missing. */
                  onReviewEstimates={handleReviewEstimates}
                  onReviewTarget={handleReviewTarget}
                  /* ⭐⭐ THE GATE'S OWN TWO EXPRESSIONS, THREADED. These are
                     the identifiers `canRunAnalysis` and `runBlockedTooltip`
                     bound above off the one `runGateResult` — the same two
                     `AnalysisReadinessBar` receives below as `canRun` /
                     `blockedReason`, and the same two `PreAnalysisPanelV3`
                     receives. Not two values that agree: the same two.
                     `ribbonAndFooterShareOneAdmission.sourceScan` pins that
                     identity at this mount rather than trusting this comment.

                     Why the ribbon needs them: `AtAGlance` renders a re-run
                     control on its staleness ribbon, and this surface also
                     carries a shell footer bar (`shellContract.ts` gives
                     `analysisNew` `footerBar: 'reanalyse'`). The ribbon
                     control was handed a bare handler and no gate, so it could
                     not refuse a run this verdict refuses.

                     ⭐ AND THE FOOTER FOR THIS SURFACE READS THE SAME PAIR.
                     The `reanalyse` arm below hands `ReanalyseBar` the same
                     three expressions the `readiness` arm passes to
                     `AnalysisReadinessBar` — the gate value, its refusal
                     sentence, and the running flag. `AnalysisReadinessBar` is
                     the bar `shellContract.ts` declares for `olumi`, not for
                     this surface; both are now readers of the one verdict
                     computed above, so do not give either control a predicate
                     of its own (CLAUDE.md trap 21). Before #1212 this arm took
                     a bare handler and disabled on it alone; `ReanalyseBar`
                     now disables on `!onReanalyse || blocked || isAnalysing`.
                     `reanalyseBarIsGated.sourceScan` pins that binding at the
                     mount rather than trusting this comment. */
                  canRunAnalysis={canRunAnalysis}
                  runBlockedReason={runBlockedTooltip}
                  onSendMessage={sendMessage}
                  /* ⭐ THE GATE'S OWN REFUSAL, NOT A SECOND EXPRESSION OF IT.
                     `runBlockedListing` is `runGateResult.blockedListing`,
                     already computed above for the run button — passing it down
                     is what lets the pre-run panel explain a refusal without
                     becoming a second authority on whether one exists. */
                  blockedListing={runBlockedListing}
                />
              </SectionErrorBoundary>
              </>
              )
            )}
            {effectiveActiveTab === 'compare' && (
              // SC-24 v3 (ChatGPT #75 5917800777; lease DL #75 5917856638): previous Run vs this Run, rendered from
              // the comparison CEE produced for the analysis on screen — the SAME reader and section the Reasoning
              // receipt uses. The old browser-derived body (`CompareTabBody`) is no longer on this path.
              // On the olumi-core lane, core's own comparison of two approved versions (`olumiCore/compare.tsx`).
              coreLane
                ? coreCompareLatest !== null && <CoreCompareTab latest={coreCompareLatest} />
                : <CompareRunPairBody responseHash={results?.hash} runOnRecordWithoutResult={runOnRecordWithoutResult} />
            )}
            {effectiveActiveTab === 'diagnostics' && coreLane && <ViewModelTabBlock latestApproved={compareEnabled ? latestApproved : undefined} />}
            {effectiveActiveTab === 'diagnostics' && !isOlumiCoreLane() && (
              <ModelTabBody
                showDebug={showDebug}
                hasDiagnostics={hasDiagnostics}
                diagnostics={diagnostics}
                hasTrim={hasTrim}
                effectiveCorrelationId={effectiveCorrelationId}
                correlationMismatch={correlationMismatch}
                correlationIdHeader={correlationIdHeader}
                nodes={nodes}
                edges={edges}
                robustness={mappedRobustness}
                ceeQuality={ceeQuality}
                expertMode={expertMode}
                // 2.581's convergence, now applied to the Model tab. The
                // outline's Plain/Advanced control used to drive a private
                // `useState` that this tab's own transparency block could not
                // see and that was discarded on every tab switch (this render is
                // conditional, so `ModelTabBody` unmounts). It now writes the
                // one preference, exactly as the Compare pill above does.
                onToggleExpert={setExpertMode}
                onSendMessage={sendMessage}
              />
            )}
            {/* ── "What's changed" POINTER ──────────────────────────────────
                A person can edit and re-run without leaving this tab, and the
                explanation lives on Reasoning. Navigation only — the wording
                claims nothing, because on four of the producer's five cases
                there is no cause to review.

                ⚠ MOUNTED HERE, NOT INSIDE `model-tab-v2/`. That directory is
                under a boundary guard that forbids importing any store module,
                and this needs three store reads. Putting it in the dock keeps
                the guard intact instead of arguing with it. */}
            {effectiveActiveTab === 'diagnostics' && !isOlumiCoreLane() && <ViewComparisonPointer />}
            {effectiveActiveTab === 'journey' && (
              <JourneyTabBody />
            )}
            {/* Lane C (S4, 27 Nov): the Stress-test tool (TT-stress), olumi-core lane only (`laneOnly`). */}
            {effectiveActiveTab === 'stress' && isOlumiCoreLane() && <StressTestTab />}
            {effectiveActiveTab === 'team' && (
              // The olumi-core lane only (`laneOnly` in the shell contract): the team's panels, read from and written to core.
              <TeamTab />
            )}
            {/* Olumi: keep mounted across tab switches so ChatThread's scroll
                position and useSmartScroll state survive. Visibility toggled
                with CSS so the underlying ChatThread never unmounts when the
                user switches to Compare/Model/etc.
                Uses `effectiveActiveTab` so the wrapper stays `hidden` on
                the very first paint when persisted state had activeTab='olumi'
                + floating already open. */}
            {aiPanelV2On && (
              <div
                className={`flex flex-1 min-h-0 flex-col ${effectiveActiveTab === 'olumi' ? '' : 'hidden'}`}
                data-testid="olumi-tab-wrapper"
                aria-hidden={effectiveActiveTab !== 'olumi'}
              >
                {/* The olumi-core lane talks to core itself (src/olumiView/ViewChat), the brief included; never through /bff. */}
                {isOlumiCoreLane() ? <ViewChat /> : <OlumiTabBody onFloatOut={floatOutToWindow} />}
              </div>
            )}
          </div>
        )}

        {/* ── THE SHELL'S RESERVED FOOTER REGION ────────────────────────────
            A flex SIBLING of the scrolling body, `flex-shrink-0`, so anything
            in here is always visible and can occlude nothing. This is the
            mechanism a surface-level bar must use; a child pinning itself with
            `sticky bottom-0` inside the body covers whatever the shell put
            below it, and the conformance guard REDs on that.

            ⚠ `ReanalyseBar` IS RENDERED BY THE SHELL, HERE, AND THAT IS THE
            POINT. It used to be `sticky bottom-0` inside `ModelTabBody`, where
            it occluded `ModelFooter`. Simply deleting the `sticky` fixed the
            occlusion and created a worse defect: the Model tab's ONLY stale
            warning and its ONLY Re-analyse control fell ~3,300px below the
            fold — about five screens — and `AnalysisFooter`, the other
            always-visible Rerun owner, mounts on the `results` branch only. So
            the Model tab had no reachable Rerun at all. That is the exact
            regression this file warns about at ROADMAP 2.129(a) ("must
            never"), traded in rather than fixed.

            It is gated on the SURFACE DESCRIPTOR rather than a bare tab-id
            comparison, and it sits OUTSIDE the aiPanelV2 block deliberately:
            the footer stack below is flag-gated, and hosting the control there
            would make it vanish entirely on rollback. The bar renders its own
            null when the analysis is not stale. */}
        {effectiveIsOpen && surfaceFor(effectiveActiveTab).footerBar !== 'none' && !isViewer ? (
          <div
            ref={heldFooter.ref}
            style={heldFooter.style}
            className="flex-shrink-0"
            data-testid="shell-surface-footer-bar"
          >
            {/* ⭐ ONE OWNER, TWO BARS. The gate reads the SURFACE DESCRIPTOR's
                `footerBar` and switches on its value; it does not test a tab id
                and it does not grow a second, parallel condition beside the
                first. Adding a value to that union without handling it here is
                a TYPE ERROR (the `never` arm below), which is the same
                mechanism `scroll`/`padding` use.

                `readiness` exists because of a measured coherence defect: the
                blocked Analysis footer tells the user *"Ask in the chat what
                they need"*, and acting on it fronts the Olumi tab, whose
                selection UNMOUNTS the pre-analysis subtree at
                `effectiveActiveTab === 'results'` above. The advice removed its
                own context. `AnalysisReadinessBar`'s header carries the
                witness; `shellContract.ts`'s `footerBar` doc carries why the
                fix is a footer declaration and NOT a change to that mount. */}
            {(() => {
              // DL ruling 3 Nov (lane audit 12): core runs the analysis on every save, so the olumi-core lane offers no Run control.
              if (isOlumiCoreLane()) return null
              const bar = surfaceFor(effectiveActiveTab).footerBar
              switch (bar) {
                // ⭐ ONE PRE-RUN RUN CONTROL PER SURFACE (26 Sep 2026, register
                // row #31). The Reasoning surface's body already offers "Run
                // the analysis" before the first run; hosting the never-run
                // "Analyse" bar under it drew a second Run button on the same
                // screen. After the first run this arm IS the 'reanalyse' arm.
                case 'reanalyseAfterFirstRun':
                case 'reanalyse':
                  if (bar === 'reanalyseAfterFirstRun' && !rerunInputs.hasRunOnRecord) return null
                  return (
                    <ReanalyseBar
                      onReanalyse={handleRunAnalysis}
                      /* ⭐ THE SAME PAIR THE `readiness` ARM BELOW RECEIVES,
                         from the same two expressions in this file. This arm
                         went without them, so on a saved example the Analysis
                         tab's control sat disabled with the reason while this
                         one sat enabled and silently did nothing — one switch,
                         one owner, two bars, and only one handed the verdict. */
                      canRun={canRunAnalysis}
                      blockedReason={runBlockedTooltip}
                      /* The THIRD member of the pair the sibling receives —
                         without it a run in flight reads as a refusal, because
                         `canRunAnalysis` is false while running. */
                      isAnalysing={isRunning}
                    />
                  )
                case 'readiness':
                  // ⭐ AFTER THE FIRST RUN THE READINESS ARM IS THE REANALYSE ARM
                  // (R3 journey witness 1, 5938917543 step 5: "after Accept #2 the
                  // UI showed no Re-run control" while CEE said `complete_stale`).
                  // `AnalysisReadinessBar` is pre-run only (its own null at :140),
                  // so once a Run existed the Olumi tab, where an Accept happens,
                  // had no surface saying the model changed and no control to
                  // rerun; only the Analysis footer and the Model tab did. The
                  // SAME bar and gate trio as the 'reanalyse' arm above: it renders
                  // its own null unless the model changed (or a held import cannot
                  // confirm), so a fresh Run shows nothing here.
                  if (rerunInputs.hasRunOnRecord) {
                    return (
                      <ReanalyseBar
                        onReanalyse={handleRunAnalysis}
                        canRun={canRunAnalysis}
                        blockedReason={runBlockedTooltip}
                        isAnalysing={isRunning}
                      />
                    )
                  }
                  return (
                    <AnalysisReadinessBar
                      preRunWithModel={rerunInputs.preRunWithModel}
                      canRun={canRunAnalysis}
                      blockedReason={runBlockedTooltip}
                      /* The SAME pair `PreAnalysisPanelV3` receives above, from
                         the same two expressions in this file. That identity is
                         the point: the bar and the footer are two views of one
                         state, and the sentences were reaching only one of
                         them. */
                      blockedListing={runBlockedListing}
                      isAnalysing={isRunning}
                      readinessCheck={readinessCheckForBar}
                      nothingHasAnswered={readinessUnanswered}
                      onAnalyse={handleRunAnalysis}
                      runOnRecord={runOnRecord}
                    />
                  )
                // Unreachable through the guard above, and handled anyway so
                // the `never` arm keeps meaning "a value was added to the union
                // and nobody wired it" rather than "TypeScript cannot see the
                // guard's narrowing through the second lookup".
                case 'none':
                  return null
                default: {
                  const exhaustive: never = bar
                  return exhaustive
                }
              }
            })()}
          </div>
        ) : null}

        {/* aiPanelV2 footer stack: selection pill + stale badge + persistent
            input strip + cog popover. Always visible at panel base when
            flag is on and the dock is expanded. flex-shrink-0 prevents the
            body's overflow from clipping these. */}
        {aiPanelV2On && effectiveIsOpen ? (
          <div className={`flex-shrink-0${briefPanel || (revealOpen && effectiveActiveTab === 'team') ? ' bg-panel-hover' : ''}${isOlumiCoreLane() ? ' relative ok-dock-footer-shadow' : ''}`} data-testid="ai-panel-footer-stack">
            {/* The olumi-core lane draws the selection as a chip inside its composer (ViewChat ViewComposerBody, 17 Nov). */}
            {(revealOpen && effectiveActiveTab === 'team') || isOlumiCoreLane() ? null : <SelectionPill />}
            {/* Wave F-B: StaleAnalysisBadge retired — third stale surface in
                one dock, and its rerun bypassed the canonical runner. The
                freshness strip owns stale + Rerun. */}
            {/* P1c (the approved Reveal comp; Codex grade 10 Nov: the composer competed with "Bring evidence"): while the reveal panel is
                open the composer steps aside and the panel's own question and actions are the dock's foot; closing the panel, or Team
                pressed on the canvas, brings it back. */}
            {composerStepsAside(isOlumiCoreLane(), revealOpen, effectiveActiveTab) ? null : (
            <PersistentInputStrip
              isOlumiTabActive={effectiveActiveTab === 'olumi'}
              onOpenFloating={floatOutToWindow}
              onFocusFloating={focusFloating}
              /* The olumi-core lane writes to core from its own composer, with no Run control: core runs the analysis on every save, so
                 a Run press there is a dead control (DL ruling 3 Nov, lane audit 12; reverses review 00052 #3's keep). */
              composer={isOlumiCoreLane() ? () => <DockComposer /> : undefined}
              /* ⭐ THE AI TAB'S RUN CONTROL, AND THE GAP IT CLOSES.
                 `AnalysisReadinessBar` — the bar this surface declares in
                 `shellContract.ts` — returns null the moment the pre-run window
                 ends (`if (!preRunWithModel) return null`). After a completed
                 analysis the Olumi tab therefore had NO way to run another: the
                 Re-analyse controls live on the Analysis and Model surfaces, a
                 tab away, and the composer sat under a placeholder reading
                 "Ask about the latest analysis…" with nothing to re-run it.

                 ⚠ ONE CONTROL, NOT TWO. The condition is the COMPLEMENT of the
                 bar's own `preRunWithModel`, built from the same two
                 expressions rather than a second opinion about them — so the
                 foot of this tab carries the bar's prominent Analyse before a
                 run and this quiet one after, never both.

                 ⚠ THE RUNNER AND THE GATE ARE THE ONES ALREADY COMPUTED HERE.
                 `handleRunAnalysis` is the canonical runner registered in
                 `canonicalRunRegistry`; `canRunAnalysis` / `runBlockedTooltip`
                 are the gate's own verdict and sentence. Nothing is re-derived
                 for this control (CLAUDE.md trap 21) — the retired
                 `StaleAnalysisBadge`, whose rerun bypassed the canonical
                 runner, is the counter-example this avoids. */
              analysisAction={
                /* ⚠ AND NOT BESIDE THE BAR (Paul, 7 Oct: one rerun control). While the footer's ReanalyseBar shows
                   "Model changed… [Re-analyse]", that button is the rerun; this icon returns when the bar leaves. */
                nodes.length > 0 && !isPreRun && shellRerun === 'composer'
                  ? {
                      onRun: handleRunAnalysis,
                      canRun: canRunAnalysis,
                      isRunning,
                      blockedReason: runBlockedTooltip,
                      label: RUN_ANALYSIS_LABEL,
                    }
                  : undefined
              }
            />
            )}
          </div>
        ) : null}

        {/* M6: Scenario Comparison - Modal removed, now rendered as ComparisonCanvasLayout in ReactFlowGraph */}

        {/* M6: Loading overlay during comparison */}
        {scenarioComparison.loading && (
          <div
            className="fixed inset-0 z-[1000] bg-black/30 flex items-center justify-center"
            role="progressbar"
            aria-label="Generating scenario comparison"
            data-testid="scenario-comparison-loading"
          >
            <div className="bg-panel px-6 py-4 rounded-lg shadow-3 flex items-center gap-3">
              <OkIcon id="olumi-thinking" decorative inherit className="animate-spin text-info" />
              <span className={`${typography.panelBody} text-text-header`}>Generating comparison...</span>
            </div>
          </div>
        )}

        {/* Comparison compute retired — honest unavailable state.
            NOT rendered as an error: nothing failed. The structural diff
            behind this notice is real and locally computed; only the
            numbers are missing, which is exactly what this says. */}
        {scenarioComparison.analysisStatus === 'unavailable' && (
          <div
            className="fixed bottom-24 right-4 z-[1000] bg-panel border border-border px-4 py-3 rounded-lg shadow-3 max-w-sm"
            role="status"
            data-testid="scenario-comparison-unavailable"
          >
            <div className={`${typography.bodySmall} font-medium text-text-header`}>
              Comparison numbers unavailable
            </div>
            <p className={`${typography.caption} text-text-body mt-1`}>
              {COMPARISON_UNAVAILABLE_REASON}
            </p>
            <button
              type="button"
              onClick={scenarioComparison.clearComparison}
              className={`mt-2 ${typography.caption} text-text-body hover:text-text-header underline`}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* M6: Error display for comparison */}
        {scenarioComparison.error && (
          <div
            className="fixed bottom-24 right-4 z-[1000] bg-panel border border-danger/30 px-4 py-3 rounded-lg shadow-3 max-w-sm"
            role="alert"
            data-testid="scenario-comparison-error"
          >
            <div className={`${typography.bodySmall} font-medium text-danger-800`}>
              Comparison failed
            </div>
            <p className={`${typography.caption} text-danger-700 mt-1`}>
              {scenarioComparison.error}
            </p>
            <button
              type="button"
              onClick={scenarioComparison.clearComparison}
              className={`mt-2 ${typography.caption} text-danger-600 hover:text-danger-800 underline`}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Legacy v7 sticky footer removed — superseded by AnalysisFooter above */}
    </aside>
    </PanelWidthProvider>
  )
}
