 import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { OutputsDock, OUTPUTS_DOCK_STORAGE_KEY } from '../OutputsDock'
import { useCanvasStore } from '../../store'
import { runChangeDelta } from '../../compare-tab/__tests__/__fixtures__/runChangeArtefact'
import { STORAGE_KEY as RUN_HISTORY_STORAGE_KEY } from '../../store/runHistory'
import { __resetTelemetryCounters, __getTelemetryCounters } from '../../../lib/telemetry'
import { useGuidanceStore } from '../../stores/guidanceStore'
import { setTeamFetch } from '../../../olumiCore/team/api'
import { derivedUuidOf } from '../../../olumiCore/team/sid'
import type { View } from '../../../olumiView/client'
import bakery from '../../../olumiView/golden/bakery.view.json'
import { useViewStore } from '../../../olumiView/store'
// 34edc1fd ("conversation singleton + explicit first-use submit signal",
// 2026-05-19) made OutputsDockProviderHost consume useConversationContext,
// which throws outside a <ConversationProvider>. aiPanelV2 defaults ON, so
// OutputsDock() takes the provider branch. This spec was dead when that
// requirement landed and so still rendered <OutputsDock /> bare. Wrapper
// matches the established pattern in OutputsDock.analysis-run.spec.tsx /
// OutputsDock.conversationSingleton.spec.tsx.
import { ConversationProvider } from '../../conversation/ConversationContext'
// PreAnalysisPanel (rendered in the pre-run state this spec pins) calls
// useShowToast(), which throws outside a <ToastProvider>. Using the REAL
// provider rather than mocking the hook keeps the toast path exercised.
import { ToastProvider } from '../../ToastContext'

function withProviders(node: React.ReactNode) {
  return (
    <ToastProvider>
      <ConversationProvider>{node}</ConversationProvider>
    </ToastProvider>
  )
}

function renderOutputsDock() {
  return render(withProviders(<OutputsDock />))
}

const { mockIsOrchestratorV2Enabled, mockIsLegacyDirectRunEnabled } = vi.hoisted(() => ({
  mockIsOrchestratorV2Enabled: vi.fn(() => false),
  mockIsLegacyDirectRunEnabled: vi.fn(() => true),
}))

// Mock react-router-dom (useScenario calls useNavigate)
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    useNavigate: vi.fn(() => vi.fn()),
  }
})

// Mock flags module with all required exports
// Spread the REAL flags module and override only what this spec pins.
//
// This was a hand-listed allowlist of 6 flags. Because a vi.mock factory
// REPLACES the whole module, every flag added to src/flags.ts since was
// silently absent, and the first consumer to import one threw at collection
// ("No isRequireLoginEnabled export is defined on the ../../../flags mock" —
// via lib/poc.ts <- AuthContext). That is what actually kept this file dead,
// NOT the "needs network mock (fetch /bff/cee)" the exclude claimed.
//
// importOriginal makes the mock drift-proof: new flags arrive with their real
// implementations, so this spec cannot rot again the same way.
vi.mock('../../../flags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../flags')>()
  return {
    ...actual,
    isTelemetryEnabled: () => true,
    isCompareEnabled: () => true,
    // The dock's Compare tab is gated on isCompareTabEnabled() (a distinct,
    // default-OFF flag), NOT isCompareEnabled() — the gate moved in 3c290f2f
    // ("feat(ai-panel-v2): OutputsDock — drop embedded mode, add Olumi tab +
    // footer stack", 2026-05-19). This spec only ever forced the old flag, so
    // once importOriginal started supplying the REAL isCompareTabEnabled the
    // Compare tab vanished. Forcing the flag the dock actually reads preserves
    // this spec's original intent (Compare present).
    isCompareTabEnabled: () => true,
    isOrchestratorV2Enabled: mockIsOrchestratorV2Enabled,
    isLegacyDirectRunEnabled: mockIsLegacyDirectRunEnabled,
    isJourneyTabEnabled: vi.fn(() => false),
    // Pre-analysis v3 gate stays off here: this spec pins the LEGACY pre-run
    // panel; the v3 panel has its own suite under pre-analysis-v3/__tests__.
    isPreAnalysisV3Enabled: vi.fn(() => false),
  }
})

// The Model tab badge now counts only what the Model tab can CONFIRM, which is
// gated on `CANONICAL_EDIT_AUTHORITY.modelFactorConfirmation`. `null` = the REAL
// table (transparent for every other case in this file); a badge case that is
// about the value shapes rather than the gate sets it to `'server_graph'`.
// Same getter pattern as `canvas/__tests__/undoGestureAnswered.spec.ts`.
const factorConfirmationAuthority = vi.hoisted(() => ({ current: null as string | null }))
vi.mock('../../mutations/mutationAuthority', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../mutations/mutationAuthority')>()
  return {
    ...actual,
    get CANONICAL_EDIT_AUTHORITY() {
      return factorConfirmationAuthority.current === null
        ? actual.CANONICAL_EDIT_AUTHORITY
        : { ...actual.CANONICAL_EDIT_AUTHORITY, modelFactorConfirmation: factorConfirmationAuthority.current }
    },
  }
})

afterEach(() => {
  factorConfirmationAuthority.current = null
})

function ensureMatchMedia() {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => true,
      }),
    })
  }
}

// Module scope, not describe scope: the 'I.2a' block below also seeds this key
// and threw `ReferenceError: STORAGE_KEY is not defined` when it was a const
// local to the first describe. Now aliased to the key the dock actually
// exports rather than a re-typed literal, so it cannot drift.
const STORAGE_KEY = OUTPUTS_DOCK_STORAGE_KEY

// Captured before any test mutates the store, so `results` can be returned to
// a genuinely pristine value between tests. The spec never reset `results` at
// all: a leaked `report` from an earlier test flips runStatusRegion() from
// 'slow-run' to 'banner' (isRunning && hasReport wins — analysisRunStatus.ts),
// which is why the slow-run cases could not find their live region.
const PRISTINE_RESULTS = useCanvasStore.getState().results

/** A real run pair for the displayed analysis (the identity `useDisplayedRunDeltaView` checks), so Compare is a tab. */
function seedRunPair() {
  const hash = 'dock-spec-pair'
  useCanvasStore.setState({
    results: { ...(useCanvasStore.getState().results ?? {}), hash } as never,
    runDelta: { delta: runChangeDelta(), analysisHash: hash, scenarioId: useCanvasStore.getState().currentScenarioId ?? null },
  } as never)
}

function resetDockEnvironment() {
  ensureMatchMedia()
  try {
    sessionStorage.removeItem(STORAGE_KEY)
    // ⚠⚠ THE FIXTURE NOW STATES THE TAB IT ALWAYS ASSUMED (9 Sep 2026).
    //
    // Most cases in this file assert Analysis-surface furniture — the error
    // banner, the identifiability badge, the stale-results banner, the
    // edit-model button, the run-status region. They never fronted that tab,
    // because until the default-tab ruling the dock OPENED on it and they got
    // it for free. The ruling moved the default to Reasoning, so the implicit
    // precondition became false and twelve cases failed on missing elements.
    //
    // This is the same class of repair the `nodes` and `hasCompletedFirstRun`
    // notes below record, and for the same reason: the fixture was wrong, not
    // the assertions — every one of which is untouched. Seeding the dock's OWN
    // persisted state is the product's real "the user is on Analysis" path.
    //
    // ⭐ AND THE CASES THAT ARE ABOUT THE DEFAULT ITSELF MUST OPT OUT — they
    // clear this key for themselves and say why. A fixture that decides the tab
    // cannot also be the evidence for which tab is the default.
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ isOpen: true, activeTab: 'results' }))
  } catch {}
  try {
    window.history.replaceState({}, '', '/canvas')
  } catch {}
  try {
    localStorage.removeItem(RUN_HISTORY_STORAGE_KEY)
  } catch {}
  useCanvasStore.setState({
      // Seed a minimal graph. 3c290f2f ("feat(ai-panel-v2): OutputsDock — drop
      // embedded mode, add Olumi tab + footer stack", 2026-05-19) added the
      // first-use rail: `isFirstUse = aiPanelV2On && !hasGraphContent` forces
      // effectiveIsOpen=false, so an EMPTY canvas renders the 40px icon rail
      // with no dock body at all. Every test here asserts on dock-body content
      // in states that presuppose a graph (pre-run Run button, Results, Compare),
      // so an empty store was simply the wrong fixture — the spec was written
      // before the rail existed and never reset `nodes` at all (it also leaked
      // nodes between tests). Setup only: no assertion relaxed.
      nodes: [
        { id: 'seed-goal', type: 'goal', data: { label: 'Seed Goal' }, position: { x: 0, y: 0 } },
        { id: 'seed-decision', type: 'decision', data: { label: 'Seed Decision' }, position: { x: 100, y: 100 } },
      ],
      edges: [{ id: 'seed-e1', source: 'seed-decision', target: 'seed-goal' }],
      results: PRISTINE_RESULTS,
      currentScenarioFraming: null,
      currentScenarioLastResultHash: null,
      // ⚠ WAS `false` UNTIL 16 Aug 2026 — the same "wrong fixture" the comment
      // above describes, one rule further on. `shouldRenderFirstUseRail` was
      // re-based from "does a graph exist" onto "does an analysis RESULT
      // exist", so seeding nodes is no longer enough to put the dock into its
      // body: a drafted-but-unanalysed session renders the 40px rail, and the
      // tests below assert on tab-strip and dock-body chrome (ARIA sections,
      // the Model verify badge, persisted tab state, ?tab= handling, the
      // Journey flag) which only exist once the body is showing.
      //
      // Seeding a session that HAS an analysis result is the accurate fixture
      // for those assertions, not a relaxation of them — every assertion is
      // untouched. Tests that genuinely exercise the PRE-RUN dock or the rail
      // itself set `hasCompletedFirstRun: false` explicitly for themselves, and
      // still do.
      hasCompletedFirstRun: true,
      // Store state with no per-test reset, and `handleTabClick('results')`
      // raises it. It is one of the dock's two reveal triggers, so a leak from
      // an earlier case silently re-fronts Analysis on a later mount. Harmless
      // while Analysis was also the default; a source of order-dependent passes
      // now that it is not.
      showResultsPanel: false,
    } as any)
  useGuidanceStore.setState({
    guidanceItems: [],
    activeGuidanceItemId: null,
    inspectorDeepLinkField: null,
    _sendMessage: null,
    _runAnalysis: null,
    _sendChip: null,
    _scrollToPatch: null,
  })
  mockIsOrchestratorV2Enabled.mockReturnValue(false)
  mockIsLegacyDirectRunEnabled.mockReturnValue(true)
  factorConfirmationAuthority.current = null
}

describe('OutputsDock DOM', () => {
  beforeEach(resetDockEnvironment)

  it('renders with correct ARIA attributes and sections', () => {
    renderOutputsDock()

    const aside = screen.getByLabelText('Outputs dock')
    expect(aside).toBeInTheDocument()

    // Tab set updated for two DELIBERATE product changes this spec pre-dates
    // (it pinned the pre-March-2026 bar). Still an exact, ordered, whole-list
    // assertion — nothing loosened:
    //   - dbf4092b (2026-03-08) "feat(ui): rename Results tab to Analysis"
    //     → the 'results' tab's label is 'Analysis'.
    //   - 3c290f2f (2026-05-19) "feat(ai-panel-v2): OutputsDock — drop
    //     embedded mode, add Olumi tab + footer stack" → an 'Olumi' tab leads
    //     the bar whenever aiPanelV2 is on (it defaults ON).
    //
    // Scoped to the tab nav rather than matching button names across the whole
    // dock: the old free-floating /Model/ name regex also swept up the
    // composer's "Ask about this model…" control. Scoping TIGHTENS this — it
    // now pins the tab bar's exact contents and order, and cannot be satisfied
    // by an unrelated button that happens to share a word.
    const tabNav = screen.getByRole('navigation', { name: 'Outputs sections' })
    const tabs = within(tabNav).getAllByRole('tab')

    // The TEMPORARY 'Alt view' tab (id 'altview') that sat directly after
    // Analysis is RETIRED with the V7 fork it hosted. Its ABSENCE from this
    // list is the assertion: one Analysis surface, no A/B twin.
    //
    // 'Compare' left the same way on 18 Aug 2026 (Fable's ruling) — hidden BY
    // CONTRACT in `workspaceShell/shellContract.ts`, with its flag still ON.
    // The list stays EXACT and ORDERED; nothing is loosened. `compareDeTab
    // .contract.spec.tsx` is the pin that says why, and REDs if the row is
    // reverted.
    // The Olumi tab is its brand mark (vision spec §3, 23 Oct), so a tab reads by its accessible name when it has one.
    expect(tabs.map(tab => tab.getAttribute('aria-label') ?? tab.textContent)).toEqual([
      'Olumi',
      'Analysis',
      // TEMPORARY comparison surface (Paul, 27 Aug 2026) — a second Analysis
      // tab rendering the SAME run through a reasoning-led IA, placed directly
      // after Analysis so the two are adjacent. Added to this EXACT list rather
      // than the list being loosened: an exact, ordered list is what catches a
      // surface silently appearing OR disappearing, and loosening it to make
      // room for the experiment would retire the guard along with it.
      'Reasoning',
      // Paul 14 Oct 2026: all five tabs show from the start — Compare no longer waits for a run PAIR (supersedes
      // workstream D, 8 Oct). This fixture has no pair, and Compare is still listed; before a second run its body
      // shows its own "No comparison yet" state.
      'Compare',
      'Model',
    ])
  })

  it('shows Model tab verify badge when factors need verification', () => {
    // Precondition stated: a Model tab that CAN confirm. Under the deployed
    // table it cannot, and the badge is withheld — see the ⛔ cases below.
    factorConfirmationAuthority.current = 'server_graph'
    useCanvasStore.setState({
      nodes: [
        { id: 'g1', type: 'goal', position: { x: 0, y: 0 }, data: { label: 'Goal' } },
        // ⚠ `value` IS PART OF THE FIXTURE NOW, and it is not decoration: the
        // badge counts factors the user can actually VERIFY, and an AI estimate
        // with no number carries nothing to verify (`factorIsConfirmable`,
        // narrowed 19 Aug 2026). This fixture previously carried a bare
        // `{ source: 'cee_inference' }`, which is not a shape the producer emits
        // — `setObservedValue` always writes `value` — and it was the shape that
        // used to inflate this badge.
        { id: 'f1', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'A', observedState: { value: 0.4, raw_value: 40, source: 'cee_inference' } } },
        { id: 'f2', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'B', observedState: { value: 0.9, raw_value: 90, source: 'user' } } },
      ],
    } as any)
    renderOutputsDock()
    const badge = screen.getByTestId('model-tab-verify-badge')
    expect(badge).toBeInTheDocument()
    expect(badge).toHaveTextContent('1')
  })

  it('⚠ does NOT count an AI estimate with NO VALUE — there is nothing to verify', () => {
    /*
     * The opposite-direction twin of the test above, and the defect the
     * narrowing closes. `factorNeedsVerification` alone is
     * `!source || source === 'cee_inference'`, which a factor with no value at
     * all satisfies — so this badge used to read "1", the user had no way to
     * drive it to zero, and the Confirm the count implies is one the write
     * authority declines. `f1` here is in the `no-value` repair queue instead,
     * which is the repair it actually needs.
     */
    // Connected, so the ABSENCE below is the value guard's, not the authority's.
    factorConfirmationAuthority.current = 'server_graph'
    useCanvasStore.setState({
      nodes: [
        { id: 'g1', type: 'goal', position: { x: 0, y: 0 }, data: { label: 'Goal' } },
        { id: 'f1', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'A', observedState: { source: 'cee_inference' } } },
      ],
    } as any)
    renderOutputsDock()
    expect(screen.queryByTestId('model-tab-verify-badge')).not.toBeInTheDocument()
  })

  it('⚠ DOES count a capped factor carrying `value` and NO `raw_value`', () => {
    /*
     * The other direction, and the one a `raw_value` guard silently drops. This
     * is a staging-witnessed wire shape (`conversation/factorValueEdit.ts:145`):
     * the write authority accepts it, so the badge must count it and the Confirm
     * must be offered. Bound to the count, not merely to the badge's presence.
     */
    factorConfirmationAuthority.current = 'server_graph'
    useCanvasStore.setState({
      nodes: [
        { id: 'g1', type: 'goal', position: { x: 0, y: 0 }, data: { label: 'Goal' } },
        { id: 'f1', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'A', observedState: { value: 0.7, source: 'cee_inference' } } },
      ],
    } as any)
    renderOutputsDock()
    expect(screen.getByTestId('model-tab-verify-badge')).toHaveTextContent('1')
  })

  it('hides Model tab verify badge when no factors need verification', () => {
    factorConfirmationAuthority.current = 'server_graph'
    useCanvasStore.setState({
      nodes: [
        { id: 'f1', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'A', observedState: { source: 'user' } } },
      ],
    } as any)
    renderOutputsDock()
    expect(screen.queryByTestId('model-tab-verify-badge')).not.toBeInTheDocument()
  })

  it('⛔ under the DEPLOYED authority table the badge is WITHHELD — the Model tab cannot confirm', () => {
    /*
     * Measured on deployed `db758d83`: this badge invited "verify" for factors
     * the Model tab has no way to confirm. `modelFactorConfirmation` is
     * `'disabled'`, so the v2 panel mounts no Confirm chip, no "N to verify"
     * chip and no confirm queue. A count of an act the product cannot take is a
     * false claim on the panel.
     */
    expect(factorConfirmationAuthority.current).toBeNull() // the REAL table
    useCanvasStore.setState({
      nodes: [
        { id: 'g1', type: 'goal', position: { x: 0, y: 0 }, data: { label: 'Goal' } },
        { id: 'f1', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'A', observedState: { value: 0.4, raw_value: 40, source: 'cee_inference' } } },
        { id: 'f2', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'B', observedState: { value: 0.7, source: 'cee_inference' } } },
      ],
    } as any)
    renderOutputsDock()
    // The tab the badge sits on IS rendered — so the absence is the badge's.
    const tabNav = screen.getByRole('navigation', { name: 'Outputs sections' })
    const modelTab = within(tabNav).getAllByRole('tab').find(t => t.textContent?.startsWith('Model'))
    expect(modelTab).toBeDefined()
    expect(screen.queryByTestId('model-tab-verify-badge')).not.toBeInTheDocument()
  })

  it('⛔ giving a valueless factor a number does NOT raise the badge (the measured 4 → 5)', () => {
    expect(factorConfirmationAuthority.current).toBeNull() // the REAL table
    const estimate = (id: string) => ({
      id, type: 'factor', position: { x: 0, y: 0 },
      data: { label: id, observedState: { value: 0.4, raw_value: 40, source: 'cee_inference' } },
    })
    useCanvasStore.setState({
      nodes: [
        { id: 'g1', type: 'goal', position: { x: 0, y: 0 }, data: { label: 'Goal' } },
        estimate('e1'), estimate('e2'), estimate('e3'), estimate('e4'),
        { id: 'arr', type: 'factor', position: { x: 0, y: 0 }, data: { label: 'Current ARR', observedState: {} } },
      ],
    } as any)
    renderOutputsDock()
    expect(screen.queryByTestId('model-tab-verify-badge')).not.toBeInTheDocument()
    // The value edit's optimistic write: a number lands, the stamp waits on the receipt.
    act(() => {
      useCanvasStore.setState({
        nodes: useCanvasStore.getState().nodes.map(n =>
          n.id === 'arr' ? { ...n, data: { ...(n.data as object), observedState: { value: 0.6, raw_value: 0.6 } } } : n,
        ),
      } as any)
    })
    expect(screen.queryByTestId('model-tab-verify-badge')).not.toBeInTheDocument()
  })

  it('shows a collapsed icon strip when closed and reopens on icon click', () => {
    renderOutputsDock()

    const collapseButton = screen.getByRole('button', { name: 'Collapse outputs dock' })
    fireEvent.click(collapseButton)

    expect(screen.queryByTestId('outputs-dock-body')).toBeNull()

    const resultsIcon = screen.getByRole('tab', { name: 'Analysis' })
    const modelIcon = screen.getByRole('tab', { name: 'Model' })

    expect(resultsIcon).toBeInTheDocument()
    expect(modelIcon).toBeInTheDocument()
    // The collapsed rail maps the SAME `OUTPUT_TABS` the expanded strip does, so Compare follows the same rule
    // there (Paul 14 Oct 2026, superseding workstream D): present from the start, with no run pair, and still
    // present once one exists. Bound by the exact accessible name.
    expect(screen.getByRole('tab', { name: 'Compare' })).toBeInTheDocument()
    act(() => { seedRunPair() })
    expect(screen.getByRole('tab', { name: 'Compare' })).toBeInTheDocument()

    fireEvent.click(modelIcon)

    const headerLabel = screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })
    expect(headerLabel).toBeInTheDocument()
  })

  it('persists active tab and open state via useDockState', () => {
    const { unmount } = renderOutputsDock()

    // Switch to a NON-DEFAULT tab and leave the dock open. This was Compare
    // until 18 Aug 2026; Compare is hidden by contract now, and Model is the
    // remaining non-default surface — the case is about PERSISTENCE, and any
    // tab that is not the 'results' default exercises it identically.
    const modelTab = screen.getByRole('tab', { name: 'Model' })
    fireEvent.click(modelTab)

    // Unmount and remount to verify persisted state
    unmount()

    renderOutputsDock()

    const aside = screen.getByLabelText('Outputs dock') as HTMLElement
    // Width style should reflect expanded state via CSS variable
    expect(aside.style.width).toContain('var(--dock-right-expanded')
    // Dock should reserve space for the bottom toolbar via CSS variable in bottom position
    expect(aside.style.bottom).toContain('var(--bottombar-h)')

    // Header label (aria-live) should reflect active tab
    const headerLabel = screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })
    expect(headerLabel).toBeInTheDocument()
  })

  it('reads initial active tab from ?tab= query parameter', () => {
    try {
      window.history.replaceState({}, '', '/canvas?tab=diagnostics')
    } catch {}

    renderOutputsDock()

    const headerLabel = screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })
    expect(headerLabel).toBeInTheDocument()
  })

  /**
   * ⚠ THE OMITTED TAB IS THE DEFAULT, AND THE DEFAULT MOVED (9 Sep 2026).
   *
   * The rule here has always been "`?tab=` names the surface when it is not the
   * one a session opens on"; it was written when that surface was Analysis, so
   * the case asserted a bare URL after clicking Analysis. Leaving it that way
   * would have been an actual defect rather than a stale assertion: the reader
   * treats an absent param as "no opinion", so a link copied from Analysis
   * would have opened on Reasoning for whoever received it.
   */
  it('updates ?tab= query parameter when tabs are clicked', () => {
    renderOutputsDock()

    // Switch to Model tab
    const structureTab = screen.getByRole('tab', { name: 'Model' })
    fireEvent.click(structureTab)

    let params = new URLSearchParams(window.location.search)
    expect(params.get('tab')).toBe('diagnostics')

    // Analysis is no longer the default, so it is CARRIED rather than cleared.
    const resultsTab = screen.getByRole('tab', { name: 'Analysis' })
    fireEvent.click(resultsTab)

    params = new URLSearchParams(window.location.search)
    expect(params.get('tab')).toBe('results')

    // ...and the DEFAULT surface is the one that clears it. Asserted here so
    // the "omit the default" half of the rule has a guard of its own, rather
    // than being inferred from the half above.
    // 26 Sep 2026: the default is Olumi, so Reasoning is NAMED now…
    fireEvent.click(screen.getByTestId('outputs-dock-tab-analysisNew'))
    params = new URLSearchParams(window.location.search)
    expect(params.get('tab')).toBe('analysisNew')
    // …and Olumi, the default, clears it.
    fireEvent.click(screen.getByRole('tab', { name: 'Olumi' }))
    params = new URLSearchParams(window.location.search)
    expect(params.get('tab')).toBeNull()
  })

  it('opening the Compare tab from the strip fires its open-telemetry once', ({ onTestFinished }) => {
    // 30 Sep 2026 (SC-24 v3): Compare is presented again, so this case returns to its original intent — click the
    // Compare tab and assert `sandbox.compare.opened === 1` (it was retargeted to an ABSENCE while Fable's 18 Aug
    // hide stood). Bound by the tab's exact accessible name.
    try {
      localStorage.setItem('feature.telemetry', '1')
    } catch {}
    __resetTelemetryCounters()
    // Panel brief item 3 requires two approved versions before Compare appears.
    const view = { ...bakery, version: { ...bakery.version, n: 2 } } as unknown as View
    const uuid = derivedUuidOf(view.id)
    const previousView = useViewStore.getState()
    const { currentScenarioId } = useCanvasStore.getState()
    onTestFinished(() => {
      vi.unstubAllEnvs()
      setTeamFetch(null)
      useViewStore.setState(previousView)
      useCanvasStore.setState({ currentScenarioId })
    })
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    setTeamFetch(async (path) => Response.json(String(path).includes('/view?')
      ? view
      : { versions: [], changes: [], results: [], whatifs: [], scenarios: [] }))
    useCanvasStore.setState({ currentScenarioId: uuid })
    useViewStore.setState({ uuid, sid: view.id, view, at: null, status: 'ready', error: null, stale: false })

    renderOutputsDock()

    // Positive control: the counter starts at 0, so the 1 below is the click's doing.
    expect(__getTelemetryCounters()['sandbox.compare.opened'] ?? 0).toBe(0)
    fireEvent.click(screen.getByRole('tab', { name: 'Compare' }))
    expect(__getTelemetryCounters()['sandbox.compare.opened']).toBe(1)
    // Selecting Compare presents its panel and marks the tab as selected.
    expect(screen.getByText('Compare', { selector: 'span[aria-live="polite"]' })).toBeInTheDocument()
    expect(screen.queryByText('Reasoning', { selector: 'span[aria-live="polite"]' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Compare' })).toHaveAttribute('aria-selected', 'true')
  })

  /**
   * ⚠⚠ RULING REVERSAL (Paul, 9 Sep 2026) — READ THE OLD RULE BEFORE THE NEW.
   *
   * This case read `auto-switches back to Results tab when results become
   * active` and asserted the Analysis header appeared after a status change.
   * A run start no longer makes a tab claim: it REVEALS the dock and leaves the
   * user where they are, so that assertion is inverted here rather than
   * deleted, and it now guards the same seam from the other side.
   *
   * ⭐ THE CASE IS STRONGER THIS WAY, not weaker. Asserting the user STAYS on
   * Model is the assertion that would have caught the defect the ruling names —
   * a user pulled off the tab they chose — and it keeps the neighbour-side-effect
   * precondition below, which is the reason this case exists in its current form.
   */
  it('a run going active does not pull the user off the tab they chose', () => {
    // ⚠ PIN THE PRECONDITION IN-TEST (trap 13b). This case was passing on a
    // NEIGHBOUR'S SIDE EFFECT, and de-tabbing Compare exposed it — measured,
    // not guessed:
    //
    //   `updates ?tab= query parameter when tabs are clicked` ends by clicking
    //   Analysis, and `handleTabClick` does `setShowResultsPanel(tab ===
    //   'results')` — so it leaves `showResultsPanel` TRUE in the canvas store,
    //   which is module state this file never resets. The next case used to
    //   click the COMPARE tab, which set it back to FALSE purely as a side
    //   effect. Compare's tab is gone (Fable, 18 Aug 2026), that click went
    //   with it, and the flag now arrives here TRUE. Probed directly:
    //   `showResultsPanel = true, results.status = idle` at this line.
    //
    // With it TRUE the merged auto-switch effect no longer takes its
    // `if (!statusTransitioned && !showResultsPanel) return` exit at mount, so
    // it runs and arms the 50ms React-#185 debounce (`OutputsDock.tsx`,
    // `lastDockOpenRef`). The status transition below then lands INSIDE that
    // window and is swallowed, the tab never switches, and the case fails on a
    // missing 'Analysis' header. It is a pure timing race — locally the gap
    // exceeds 50ms and it passes; on CI it does not, and shard 1/4 went red
    // while the same shard was green at the base commit and on eleven other
    // recent runs.
    //
    // So the flag is set explicitly here. The case is about the auto-switch,
    // not about what the previous test happened to click.
    act(() => {
      useCanvasStore.setState({ showResultsPanel: false } as any)
    })
    expect(useCanvasStore.getState().showResultsPanel).toBe(false)

    renderOutputsDock()

    // Move away from Results tab
    const structureTab = screen.getByRole('tab', { name: 'Model' })
    fireEvent.click(structureTab)

    const structureHeader = screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })
    expect(structureHeader).toBeInTheDocument()

    // Simulate results starting to stream
    const currentResults = useCanvasStore.getState().results
    act(() => {
      useCanvasStore.setState({
        results: { ...currentResults, status: 'streaming' },
      } as any)
    })

    // The user chose Model. A run going active is not a reason to overrule that.
    expect(
      screen.getByText('Model', { selector: 'span[aria-live="polite"]' }),
      'the run start navigated — it may reveal the dock, it may not choose a tab',
    ).toBeInTheDocument()
    // Bound as the ABSENCE of the tab it used to be pulled to, so a partial
    // revert (both headers rendered, or the switch restored) REDs here.
    expect(
      screen.queryByText('Analysis', { selector: 'span[aria-live="polite"]' }),
    ).toBeNull()
  })

  it('does not render VerdictCard when decision readiness has blockers', () => {
    const baseResults = useCanvasStore.getState().results

    const fakeReport: any = {
      schema: 'report.v1',
      meta: { seed: 101, response_id: 'ready-1', elapsed_ms: 1000 },
      model_card: {
        response_hash: 'hash-ready-1',
        response_hash_algo: 'sha256',
        normalized: true,
      },
      results: {
        conservative: 0.1,
        likely: 0.2,
        optimistic: 0.3,
        units: 'percent' as const,
        unitSymbol: '%',
      },
      run: {
        responseHash: 'hash-ready-1',
        bands: { p10: 0.1, p50: 0.2, p90: 0.3 },
      },
      decision_readiness: {
        ready: false,
        confidence: 'low',
        blockers: ['Graph has unresolved blockers'],
        warnings: [],
        passed: [],
      },
    }

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReport,
      },
    } as any)

    renderOutputsDock()

    expect(screen.queryByTestId('verdict-card')).not.toBeInTheDocument()
  })

  // C5: isDecisionReviewEnabled retired — decision review is always on.
  // Test "does NOT render Decision Review when flag disabled" removed.

  it('renders an error banner in Results tab when results status is error', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'error',
        error: {
          code: 'SERVER_ERROR',
          message: 'Something went wrong.',
        },
      },
    } as any)

    renderOutputsDock()

    const banner = screen.getByTestId('outputs-error-banner')
    expect(banner).toBeInTheDocument()
    expect(banner).toHaveTextContent('SERVER_ERROR')
    // Trailing period dropped by 2d5181dc (2025-12-21) "feat(ux): P0 Results
    // Panel UX improvements (Pilot Gate)", which routed the banner through
    // userFriendlyErrors.ts — its SERVER_ERROR entry is `headline: 'Something
    // went wrong'`. Copy change only; the banner still renders and still
    // carries the code, which the line above pins.
    expect(banner).toHaveTextContent('Something went wrong')
  })

  it('renders user-friendly error and request_id in error banner when provided', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'error',
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests.',
          // retryAfter: reserved for future rate-limit handling, not currently displayed
          retryAfter: 42,
          request_id: 'req-error-123',
        },
      },
    } as any)

    renderOutputsDock()

    const banner = screen.getByTestId('outputs-error-banner')
    expect(banner).toBeInTheDocument()
    // User-friendly headline from userFriendlyErrors mapping
    expect(banner).toHaveTextContent('Too many requests')
    // Debug section shows code and request_id in DEV mode
    expect(banner).toHaveTextContent('Request ID: req-error-123')
  })
})

// NOTE: Graph health card tests removed - GraphHealthCard component was removed from Structure tab
// Graph health information is now shown inline in GraphTextView and ValidationPanel

// These cases were written as BARE top-level `it`s with no beforeEach of any
// kind, so they ran against whatever store state the preceding describe
// happened to leave behind — including a leaked `results.report`, which flips
// the run-status region from 'slow-run' to 'banner' and hid the slow-run live
// region these very tests assert on. Wrapping them in a describe that runs the
// same reset as every other block gives them the isolation they always
// assumed. Grouping + setup only: no assertion touched.
describe('OutputsDock DOM: non-blocking CEE + run narration', () => {
  beforeEach(resetDockEnvironment)

// Phase 1 Section 3.3: Non-blocking CEE and degraded banner tests

/**
 * Phase 2 Sprint 1B shipped these as slow-run-message tests: the dock owned a
 * 20s/40s escalation of its own, and they pinned its copy and a11y.
 *
 * That mechanism is gone (first-five-minutes cluster). AnalysisRunningBanner
 * now narrates every run from second 0, so the dock no longer needs a second
 * stage table — and the one it had said "Taking longer than expected..." at
 * 20s, a wait that is entirely typical. The COVERAGE these cases represent is
 * unchanged and still worth having, so they are re-pointed at the surviving
 * mechanism rather than deleted: the dock escalates its narration over a long
 * run, stops narrating when the run ends, and exposes the region to
 * assistive tech correctly.
 */
function startLongRun() {
  const currentResults = useCanvasStore.getState().results
  act(() => {
    useCanvasStore.setState({
      results: { ...currentResults, status: 'streaming', startedAt: Date.now() },
      hasCompletedFirstRun: true,
    } as any)
  })
}

/** Advance the clock, then flush the banner's 200ms stage crossfade. */
function advanceTo(ms: number) {
  act(() => { vi.advanceTimersByTime(ms) })
  act(() => { vi.advanceTimersByTime(250) })
}

it('escalates the narration after 20 seconds', async () => {
  vi.useFakeTimers()

  renderOutputsDock()
  startLongRun()

  // Unlike the old slow-run region, the banner speaks immediately — the
  // silence this replaced was the defect, not the baseline.
  expect(screen.getByTestId('analysis-narration')).toHaveTextContent(
    'Analysing your model…',
  )

  advanceTo(20000)

  expect(screen.getByTestId('analysis-narration')).toHaveTextContent(
    'Still analysing your model…',
  )

  vi.useRealTimers()
})

it('escalates again after 40 seconds', async () => {
  vi.useFakeTimers()

  renderOutputsDock()
  startLongRun()

  advanceTo(40000)

  expect(screen.getByTestId('analysis-narration')).toHaveTextContent(
    'Still analysing — complex models can take a while…',
  )

  vi.useRealTimers()
})

it('stops narrating when analysis completes', async () => {
  vi.useFakeTimers()

  renderOutputsDock()
  startLongRun()

  advanceTo(20000)
  expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()

  const currentResults = useCanvasStore.getState().results
  act(() => {
    useCanvasStore.setState({
      results: { ...currentResults, status: 'complete' },
    } as any)
  })

  expect(screen.queryByTestId('analysis-running-banner')).not.toBeInTheDocument()

  vi.useRealTimers()
})

it('the run-status region has proper accessibility attributes', async () => {
  vi.useFakeTimers()

  renderOutputsDock()
  startLongRun()

  advanceTo(20000)

  const region = screen.getByTestId('analysis-running-banner')
  expect(region).toHaveAttribute('role', 'status')
  expect(region).toHaveAttribute('aria-live', 'polite')

  vi.useRealTimers()
})

}) // end 'OutputsDock DOM: non-blocking CEE + run narration'

// P0 Engine Integration: IdentifiabilityBadge in Results tab
describe('P0 Engine: IdentifiabilityBadge', () => {
  beforeEach(resetDockEnvironment)
  it('renders IdentifiabilityBadge when model_card has identifiability_tag', () => {
    const baseResults = useCanvasStore.getState().results
    const fakeReport: any = {
      results: {
        conservative: 10,
        likely: 20,
        optimistic: 30,
        units: 'percent',
        unitSymbol: '%',
      },
      run: {
        bands: { p10: 10, p50: 20, p90: 30 },
      },
      model_card: {
        response_hash: 'abc123',
        response_hash_algo: 'sha256',
        normalized: true,
        identifiability_tag: 'identifiable',
      },
    }

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReport,
      },
    } as any)

    renderOutputsDock()

    const badge = screen.getByTestId('identifiability-badge')
    expect(badge).toBeInTheDocument()
    // Scoped to the badge: a page-wide getByText('Identifiable') is now
    // ambiguous (the results body renders the word too) and threw
    // "Found multiple elements". Scoping TIGHTENS the assertion — it pins the
    // text to the BADGE rather than to anywhere on the page.
    expect(within(badge).getByText('Identifiable')).toBeInTheDocument()
  })

  it('renders underidentified status with amber styling', () => {
    const baseResults = useCanvasStore.getState().results
    const fakeReport: any = {
      results: {
        conservative: 10,
        likely: 20,
        optimistic: 30,
        units: 'percent',
        unitSymbol: '%',
      },
      run: {
        bands: { p10: 10, p50: 20, p90: 30 },
      },
      model_card: {
        response_hash: 'abc123',
        response_hash_algo: 'sha256',
        normalized: true,
        identifiability_tag: 'underidentified',
      },
    }

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReport,
      },
    } as any)

    renderOutputsDock()

    const badge = screen.getByTestId('identifiability-badge')
    expect(badge).toBeInTheDocument()
    expect(screen.getByText('Under-identified')).toBeInTheDocument()
    expect(badge).toHaveClass('bg-paper-50')
  })

  it('does NOT render IdentifiabilityBadge when identifiability_tag is absent', () => {
    const baseResults = useCanvasStore.getState().results
    const fakeReport: any = {
      results: {
        conservative: 10,
        likely: 20,
        optimistic: 30,
        units: 'percent',
        unitSymbol: '%',
      },
      run: {
        bands: { p10: 10, p50: 20, p90: 30 },
      },
      model_card: {
        response_hash: 'abc123',
        response_hash_algo: 'sha256',
        normalized: true,
        // No identifiability_tag
      },
    }

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReport,
      },
    } as any)

    renderOutputsDock()

    expect(screen.queryByTestId('identifiability-badge')).not.toBeInTheDocument()
  })

  it('does NOT render IdentifiabilityBadge in pre-run state', () => {
    useCanvasStore.setState({
      hasCompletedFirstRun: false,
      results: {
        status: 'idle',
        report: null,
      },
    } as any)

    renderOutputsDock()

    expect(screen.queryByTestId('identifiability-badge')).not.toBeInTheDocument()
  })
})

// NOTE: EvidenceCoverage tests removed - component was intentionally removed from Structure tab
// Evidence metrics are now displayed inline in GraphTextView instead




function openStructureTab() {
  const structureTab = screen.getByRole('tab', { name: 'Model' })
  fireEvent.click(structureTab)
}

// I.1 & I.2: Phase 1 UI fix tests
// These tests use consistent node setup to ensure OutputsDock renders properly.
const testNodes = [
  { id: 'goal-1', type: 'goal', data: { label: 'Test Goal' }, position: { x: 0, y: 0 } },
  { id: 'decision-1', type: 'decision', data: { label: 'Test Decision' }, position: { x: 100, y: 100 } },
]
const testEdges = [{ id: 'e1', source: 'goal-1', target: 'decision-1' }]
const fakeReportForTests: any = {
  results: { conservative: 10, likely: 20, optimistic: 30, units: 'percent', unitSymbol: '%' },
  run: { bands: { p10: 10, p50: 20, p90: 30 } },
}

// Was a near-duplicate of the first describe's beforeEach that drifted from it:
// it re-typed the storage key as a literal, never reset `results` or the
// guidance store, and — decisively — never seeded `nodes`, so every case using
// it that didn't set its own graph rendered the aiPanelV2 first-use rail with
// no dock body (see resetDockEnvironment). Delegating removes the drift.
function cleanupDockState() {
  resetDockEnvironment()
}

describe('I.1: Model tab auto-switch guard', () => {
  beforeEach(cleanupDockState)
  it('does NOT auto-switch away from Model tab when status remains complete', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReportForTests,
      },
    } as any)

    renderOutputsDock()

    // User navigates to Model tab
    openStructureTab()

    const structureHeader = screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })
    expect(structureHeader).toBeInTheDocument()

    // Trigger a re-render with status still 'complete' (simulates React re-render)
    act(() => {
      useCanvasStore.setState({
        results: {
          ...useCanvasStore.getState().results,
          status: 'complete',
        },
      } as any)
    })

    // Should remain on Model tab — not yanked back to Results
    const structureHeaderAfter = screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })
    expect(structureHeaderAfter).toBeInTheDocument()
  })

  /**
   * ⚠⚠ RULING REVERSAL (Paul, 9 Sep 2026). This read `auto-switches to Results
   * tab on idle → preparing transition` and asserted the Analysis header.
   *
   * That transition — idle → preparing — is the ONE shape that ever tripped the
   * switch, so this case was the guard's sharpest instance and it is inverted
   * rather than deleted. Note what its NEIGHBOUR above already asserted: a
   * status change that is NOT a transition must not move the user. The two now
   * say the same thing for the same reason, which is the point of the ruling:
   * the first run stops being the one run that overrules the user.
   */
  it('does NOT auto-switch away from Model tab on an idle → preparing transition', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReportForTests,
      },
    } as any)

    renderOutputsDock()

    // User navigates to Model tab after a completed run
    openStructureTab()
    expect(screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })).toBeInTheDocument()

    // Reset status to idle (simulates resultsReset), then start a new run
    act(() => {
      useCanvasStore.setState({
        results: { ...useCanvasStore.getState().results, status: 'idle' },
      } as any)
    })

    // Now start a new analysis (idle → preparing)
    act(() => {
      useCanvasStore.setState({
        results: { ...useCanvasStore.getState().results, status: 'preparing' },
      } as any)
    })

    // Should stay on Model. The dock may open; it may not navigate.
    expect(screen.getByText('Model', {
      selector: 'span[aria-live="polite"]',
    })).toBeInTheDocument()
    expect(
      screen.queryByText('Analysis', { selector: 'span[aria-live="polite"]' }),
    ).toBeNull()
  })
})

describe('I.2b: Cancel button during analysis', () => {
  beforeEach(cleanupDockState)
    // ROADMAP 2.1229 — the "shows cancel button" test is REMOVED with the button.
  // Cancel was gated on `useV2Run`'s OWN in-flight flag because `cancelRun`
  // could only abort the direct `/v2/run` request. That seam is retired, so the
  // control was dead by construction and was deleted rather than re-gated on the
  // store status — a Cancel that cannot cancel a CEE turn is a false control.
  // The companion test below now states the permanent truth: no Cancel renders.

  it('1.16i: NO cancel button on a V5 analysing turn (preparing without a V2 run) — but the running banner shows', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'preparing',
        report: fakeReportForTests,
      },
    } as any)

    renderOutputsDock()

    expect(screen.queryByTestId('cancel-analysis-button')).not.toBeInTheDocument()
    expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()
  })

  it('hides cancel button when analysis is complete', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'complete',
        report: fakeReportForTests,
      },
    } as any)

    renderOutputsDock()

    expect(screen.queryByTestId('cancel-analysis-button')).not.toBeInTheDocument()
  })
})

describe('I.2c: Stale results indicator', () => {
  beforeEach(cleanupDockState)
  it('shows stale results banner when error occurs with previous results', () => {
    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
    } as any)

    // ROADMAP 2.1127 — drive the REAL transitions rather than hand-writing the
    // end state. The chip's sentence ("results from previous analysis") is only
    // true when the report belongs to an EARLIER run, and the store proves that
    // from run-epoch stamps that only the real actions write. A hand-written
    // `{ status: 'error', report }` has no provenance at all, so it was never
    // evidence for the claim this test makes.
    const store = useCanvasStore.getState()
    store.resultsStart({ seed: 1 })
    store.resultsComplete({ report: fakeReportForTests, hash: 'previous-run-hash' } as any)
    // A NEW run begins and fails — this is what makes the results "previous".
    useCanvasStore.getState().resultsStart({ seed: 2 })
    useCanvasStore.getState().resultsError({
      code: 'NETWORK_ERROR',
      message: 'Failed to fetch',
      canRetry: true,
    })

    renderOutputsDock()

    const banner = screen.getByTestId('stale-results-banner')
    expect(banner).toBeInTheDocument()
    expect(banner).toHaveTextContent('Showing results from previous analysis')
  })

  it('does NOT show stale results banner on first-run error (no previous results)', () => {
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'error',
        report: null,
        error: {
          code: 'NETWORK_ERROR',
          message: 'Failed to fetch',
          canRetry: true,
        },
      },
    } as any)

    renderOutputsDock()

    expect(screen.queryByTestId('stale-results-banner')).not.toBeInTheDocument()
  })
})

describe('I.2a: Secondary action button interaction', () => {
  beforeEach(cleanupDockState)
  it('clicking secondary action button closes the dock', () => {
    const baseResults = useCanvasStore.getState().results

    // SERVICE_UNAVAILABLE has secondaryActionText: 'Continue Without'
    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'error',
        report: null,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Service is down.',
          canRetry: true,
        },
      },
    } as any)

    renderOutputsDock()

    // ⚠ THE ASSERTION IS INVERTED, AND THE REASON MATTERS (ledger L-10,
    // cockpit simplification). This test used to prove the secondary button
    // rendered "Continue Without" and closed the dock. Both were true — and
    // together they were the defect: `error-secondary-action`'s handler was
    // BYTE-IDENTICAL to the "Edit model" button beside it
    // (`setState({ isOpen: false })`), while `secondaryActionText` is a pure
    // label with no behaviour attached. So one control rendered four different
    // promises and performed one, and two of the four were false —
    // `CEE_DEGRADED` offered "Retry Full Analysis" (it retried nothing; the
    // retry is `error-primary-action`) and `COMPARISON_FAILED` offered "View
    // Individual Results" (it navigated nowhere).
    //
    // The old test could never have caught that: it pinned the ONE code whose
    // label happens to describe closing the dock. A control whose label names
    // an action it cannot perform is the guarantee-theatre class, so the button
    // is removed rather than relabelled, and this case now pins the removal.
    // `edit-model-button` — the honestly-labelled control with the same
    // behaviour — is asserted present so this is a removal of a duplicate and
    // not a loss of the affordance.
    expect(screen.queryByTestId('error-secondary-action')).not.toBeInTheDocument()
    expect(screen.getByTestId('edit-model-button')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('edit-model-button'))
    expect(screen.queryByTestId('outputs-error-banner')).not.toBeInTheDocument()
  })

  /**
   * ⚠ THE FALLBACK MOVED WITH THE DEFAULT (9 Sep 2026). It read "falls back to
   * Results"; the guard's SUBJECT is unchanged — a persisted tab whose flag is
   * off must not strand the user on a surface the strip does not present — but
   * the surface it falls back TO is now `DEFAULT_WORKSPACE_SURFACE`, because a
   * choice that cannot be honoured is void and a void choice takes the default.
   */
  it('falls back to the default surface when persisted activeTab is journey but flag is OFF (regression)', () => {
    // Seed sessionStorage with journey tab persisted
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ isOpen: true, activeTab: 'journey' }))

    renderOutputsDock()

    // Journey tab should NOT appear in the tab bar
    expect(screen.queryByRole('tab', { name: 'Journey' })).not.toBeInTheDocument()

    // Should fall back to the declared default — Olumi since 26 Sep 2026
    // (Reasoning before; `aiPanelV2` is on in this harness, so Olumi is shown).
    const headerLabel = screen.getByText('Olumi', {
      selector: 'span[aria-live="polite"]',
    })
    expect(headerLabel).toBeInTheDocument()
  })

  /**
   * ⭐ RULING (Paul, 17 Aug 2026): JOURNEY STAYS HIDDEN UNTIL IT IS A REAL
   * MOUNTED CAPABILITY — and this case is the pin, so it is deliberately still
   * driven with the flag ON.
   *
   * It used to assert the opposite ("shows Journey tab when flag is ON") and it
   * was correct about the code. Journey was measured DARK end to end: the flag
   * is absent, and under a diagnostic override the event feed stays empty after
   * a full journey — two independent breaks. A tab that opens onto nothing is
   * the same defect as a CTA that terminates in refusal: the product
   * advertising an action it cannot honour. It also spent a fifth of the tab
   * strip at the width where the strip has least to spare.
   *
   * So the surface is hidden BY CONTRACT (`presentedAsTab: false` in
   * `workspaceShell/shellContract.ts`), NOT by the flag — which is the whole
   * point of driving this case with the flag ON. Turning the flag on must not
   * be enough to light it; only deleting the contract row's ruling can, and
   * doing that REDs here.
   */
  it('does NOT show the Journey tab even when its flag is ON (hidden by contract)', async () => {
    const { isJourneyTabEnabled } = await import('../../../flags')
    vi.mocked(isJourneyTabEnabled).mockReturnValue(true)

    // Need to re-evaluate OUTPUT_TABS with flag on — use dynamic import
    vi.resetModules()

    // Re-mock flags with journey enabled. Same importOriginal spread as the
    // module-level mock, and for the same reason: a hand-listed factory
    // REPLACES the module, so every flag the import graph has gained since
    // (isRequireLoginEnabled via lib/poc.ts <- AuthContext, isAiPanelV2Enabled,
    // isCompareTabEnabled, ...) went missing and threw. Also forces
    // isCompareTabEnabled — the dock's real Compare gate (3c290f2f).
    vi.doMock('../../../flags', async (importOriginal) => {
      const actual = await importOriginal<typeof import('../../../flags')>()
      return {
        ...actual,
        isTelemetryEnabled: () => true,
        isCompareEnabled: () => true,
        isCompareTabEnabled: () => true,
        isOrchestratorV2Enabled: () => false,
        isLegacyDirectRunEnabled: () => true,
        isJourneyTabEnabled: vi.fn(() => true),
      }
    })

    const { OutputsDock: FreshOutputsDock } = await import('../OutputsDock')
    // The providers MUST come from the post-resetModules graph. The top-level
    // `withProviders` closes over the ConversationContext imported before the
    // reset, so its React context object is a different instance from the one
    // FreshOutputsDock consumes — the provider would be invisible to it and
    // useConversationContext would throw as if unwrapped.
    const { ConversationProvider: FreshConversationProvider } = await import(
      '../../conversation/ConversationContext'
    )
    const { ToastProvider: FreshToastProvider } = await import('../../ToastContext')
    // Same reason, for the store: resetModules gives FreshOutputsDock a fresh
    // zustand instance, so the graph seeded by beforeEach (on the ORIGINAL
    // store module) is invisible to it and it renders the empty-canvas
    // first-use rail — icon buttons with no text — instead of the tab bar.
    const { useCanvasStore: freshCanvasStore } = await import('../../store')
    freshCanvasStore.setState({
      nodes: [
        { id: 'seed-goal', type: 'goal', data: { label: 'Seed Goal' }, position: { x: 0, y: 0 } },
        { id: 'seed-decision', type: 'decision', data: { label: 'Seed Decision' }, position: { x: 100, y: 100 } },
      ],
      edges: [{ id: 'seed-e1', source: 'seed-decision', target: 'seed-goal' }],
      // The comment above predicted this exact failure and its symptom — "icon
      // buttons with no text" — it just predicted it one rule early. Since
      // 16 Aug the rail ends on an analysis RESULT, not on graph content, so
      // seeding nodes alone leaves the fresh store on the rail and the assertion
      // below reads six empty strings instead of the tab labels. Mirrors the
      // `beforeEach` fixture; the assertion is untouched.
      hasCompletedFirstRun: true,
    } as any)
    render(
      <FreshToastProvider>
        <FreshConversationProvider>
          <FreshOutputsDock />
        </FreshConversationProvider>
      </FreshToastProvider>,
    )

    // Same two deliberate renames as the ARIA/sections case above
    // (dbf4092b Results→Analysis; 3c290f2f adds the leading Olumi tab), and
    // the same tighter nav-scoped query.
    const tabNav = screen.getByRole('navigation', { name: 'Outputs sections' })
    const tabs = within(tabNav).getAllByRole('tab')
    // The FULL list, not just "Journey is absent" — an exact list also catches
    // a surface silently disappearing, which "not.toContain" never would.
    // The Olumi tab is its brand mark (vision spec §3, 23 Oct), so a tab reads by its accessible name when it has one.
    expect(tabs.map(tab => tab.getAttribute('aria-label') ?? tab.textContent)).toEqual([
      'Olumi',
      'Analysis',
      // TEMPORARY comparison surface (Paul, 27 Aug 2026) — a second Analysis
      // tab rendering the SAME run through a reasoning-led IA, placed directly
      // after Analysis so the two are adjacent. Added to this EXACT list rather
      // than the list being loosened: an exact, ordered list is what catches a
      // surface silently appearing OR disappearing, and loosening it to make
      // room for the experiment would retire the guard along with it.
      'Reasoning',
      // Paul 14 Oct 2026: all five tabs show from the start — Compare no longer waits for a run PAIR (supersedes
      // workstream D, 8 Oct). This fresh-module fixture has no pair, and Compare is still listed.
      'Compare',
      'Model',
    ])
    // ⭐ 18 Aug 2026: 'Compare' left this list the same way Journey did, and
    // THIS case is where the difference between the two shows. Journey's flag
    // is absent, so a green "Journey is hidden" can never tell contract from
    // flag. Compare's flag is forced ON in this very block (see the doMock
    // above) — so its absence here is proof the CONTRACT is what holds a tab
    // shut. Bound by identity below, and pinned in full by
    // `compareDeTab.contract.spec.tsx`.
    // 30 Sep 2026 (SC-24 v3): Compare is presented again, with its flag ON. 8 Oct (workstream D) made it a tab only
    // once a run pair existed; Paul 14 Oct 2026 removed that rule — all five tabs show from the start. This
    // fresh-module fixture has no pair, so Compare's PRESENCE here binds the new rule by identity.
    expect(within(tabNav).getByRole('tab', { name: 'Compare' })).toBeInTheDocument()
    // Bound by IDENTITY to Journey, so a rename of some other tab cannot
    // satisfy this line (trap 19).
    expect(within(tabNav).queryByRole('tab', { name: 'Journey' })).not.toBeInTheDocument()
    // …and the contract, not the flag, is what is holding it shut. Without
    // this the case would pass just as well if the flag accessor had simply
    // broken, which is a different — and much worse — reason to be green.
    // Read the POST-resetModules graph — the same module instances
    // FreshOutputsDock consumed. Asserting the pre-reset copies would be a
    // claim about a different program than the one that just rendered.
    const freshFlags = await import('../../../flags')
    expect(freshFlags.isJourneyTabEnabled()).toBe(true)
    const { WORKSPACE_SURFACES } = await import('../workspaceShell/shellContract')
    expect(WORKSPACE_SURFACES.journey.presentedAsTab).toBe(false)
  })
})

/**
 * Wave1-L2 (seam D-M): the run-status narration must be ONE live region.
 *
 * The pre-existing slowRunMessage (>=20s / >=40s) and the new
 * AnalysisRunningBanner narration both render role=status aria-live=polite.
 * Before the fix they stacked from ~20s — directly above one another, making
 * opposing progress claims in exactly the window this lane targets, and a
 * screen-reader user heard both. The banner subsumes the slow-run thresholds
 * into its stage table, so the standalone slow-run region must yield whenever
 * the banner is mounted (isRunning && report).
 *
 * These cases NOW GATE. The file's `exclude` entry in vitest.config.ts has
 * been removed and the harness repaired (provider wrappers, drift-proof flags
 * mock, graph fixture), so the default suite runs them. The pure decision in
 * analysisRunStatus.ts + its spec remains the primary gate for this
 * invariant; these are the integration-level check on top of it.
 */
describe('Wave1-L2: single run-status live region', () => {
  beforeEach(cleanupDockState)

  /** The run-status live regions this dock can render. */
  function runStatusRegions() {
    return [
      // slow-run-message is retired; kept in the enumeration so a
      // reintroduction is COUNTED as a second region rather than ignored.
      ...screen.queryAllByTestId('slow-run-message'),
      ...screen.queryAllByTestId('analysis-running-banner'),
    ]
  }

  it('renders exactly ONE run-status live region at 25s when a report is on screen', () => {
    vi.useFakeTimers()
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'streaming',
        report: fakeReportForTests,
      },
    } as any)

    renderOutputsDock()

    // 25s: inside the window where slowRunMessage used to stack on the banner.
    act(() => {
      vi.advanceTimersByTime(25_000)
    })

    const regions = runStatusRegions()
    expect(
      regions,
      'two stacked aria-live run-status regions make opposing progress claims',
    ).toHaveLength(1)
    // The banner is the one that survives: it carries the staged narration.
    expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()
    expect(screen.queryByTestId('slow-run-message')).not.toBeInTheDocument()

    vi.useRealTimers()
  })

  it('the surviving region still acknowledges the long wait at 25s (no regression in slow-run behaviour)', () => {
    vi.useFakeTimers()
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'streaming',
        report: fakeReportForTests,
        // Stamp the run start the way EVERY store path into a running status
        // does (#327 / 1d6d84cd). The banner's narration clock reads
        // results.startedAt (selectResultsStartedAt -> AnalysisRunningBanner
        // startedAt prop); omitting it drops the banner onto its documented
        // "defensive fallback" — mount time — which is the very origin the
        // #327 round-2 regression used. Seeding it points this case at the
        // real clock source. See the report: this case still does NOT gate
        // the mid-run-mount regression (mount ~= run start here); that gate
        // is AnalysisRunningBanner.spec.tsx, which does run.
        startedAt: Date.now(),
      },
    } as any)

    renderOutputsDock()

    act(() => {
      vi.advanceTimersByTime(25_000)
    })
    // Flush the 200ms narration crossfade. The stage swap is deliberately not
    // instant (CROSSFADE_MS in AnalysisRunningBanner.tsx): the effect that
    // schedules the swap only runs once the 25s advance has flushed, so
    // without this the assertion reads the pre-fade line and the test would
    // fail on a banner that is behaving correctly.
    act(() => {
      vi.advanceTimersByTime(250)
    })

    // The banner's own stage table carries the >=20s long-wait acknowledgement
    // that slowRunMessage used to provide, so the user loses nothing.
    //
    // Copy updated for #327 (1d6d84cd) round-2 "P1 HONESTY", which retired
    // 'This is taking longer than usual — still analysing…': 20-30s IS the
    // typical wait, so the comparative claim was false on an ordinary run, and
    // "usual" isn't derivable from elapsed time (the client holds no
    // distribution of past run durations). The 20s stage is now the
    // non-comparative 'Still analysing your decision…' (NARRATION_STAGES in
    // AnalysisRunningBanner.tsx). #327's own commit message disclosed this pin
    // as stale and left it for this revival lane: "its narration assertion is
    // stale (old copy) — left untouched to avoid colliding with the lane
    // reviving it."
    expect(screen.getByTestId('analysis-running-banner')).toHaveTextContent(
      'Still analysing your model…',
    )

    vi.useRealTimers()
  })

  it('renders exactly ONE run-status live region at 25s when there is NO report', () => {
    vi.useFakeTimers()
    const baseResults = useCanvasStore.getState().results

    useCanvasStore.setState({
      hasCompletedFirstRun: true,
      results: {
        ...baseResults,
        status: 'streaming',
        report: null,
        startedAt: Date.now(),
      },
    } as any)

    renderOutputsDock()

    act(() => {
      vi.advanceTimersByTime(25_000)
    })

    // ⚠ This case previously asserted the OPPOSITE, and in doing so pinned the
    // first-run silence as correct: with no report the banner did not mount,
    // and the dock's slow-run line was the only narration — arriving 20s late
    // and claiming an ordinary wait was longer than expected. The banner now
    // mounts on this path too, above the (decorative) results skeleton, so the
    // single-region guarantee holds with the HONEST region rather than the
    // stale one.
    expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()
    expect(screen.queryByTestId('slow-run-message')).not.toBeInTheDocument()
    expect(runStatusRegions()).toHaveLength(1)

    vi.useRealTimers()
  })
})

/**
 * F9 (UI brief 2026-07-16 item 3): run start/settle is announced by ONE
 * dock-level live region, whichever tab is fronted.
 *
 * The Wave1-L2 rule above guarantees at most one ONGOING narration region
 * inside the Analysis tab. These cases pin its F9 extension: a single
 * always-mounted announcer speaks run START and SETTLE for every other tab,
 * and YIELDS while the Analysis tab is fronted, whose own furniture (the
 * banner's narration div at start, the completion toast at settle) already
 * announces there. Without the yield, an Analysis-tab run start would be
 * spoken twice (the #329 narration-div trap).
 */
describe('F9: dock-level run announcer (single voice for start/settle)', () => {
  beforeEach(cleanupDockState)

  function seedIdle(withReport: boolean) {
    const baseResults = useCanvasStore.getState().results
    useCanvasStore.setState({
      nodes: testNodes,
      edges: testEdges,
      hasCompletedFirstRun: withReport,
      results: {
        ...baseResults,
        status: withReport ? 'complete' : 'idle',
        report: withReport ? fakeReportForTests : null,
      },
    } as any)
  }

  function startRun(withReport: boolean) {
    const current = useCanvasStore.getState().results
    act(() => {
      useCanvasStore.setState({
        results: {
          ...current,
          status: 'streaming',
          startedAt: Date.now(),
          report: withReport ? fakeReportForTests : null,
        },
      } as any)
    })
  }

  function settleRun(status: 'complete' | 'error') {
    const current = useCanvasStore.getState().results
    act(() => {
      useCanvasStore.setState({
        results: {
          ...current,
          status,
          // ⚠ A COMPLETE SETTLE CARRIES A RENDERABLE REPORT. The run announcer
          // now consults `selectHasAnyRealProbability`, because "a report
          // arrived" and "the report contains anything" are different questions
          // and only the second licenses the word complete. Without this the
          // settle scores as empty and announces the honest resultless copy —
          // so these tests would assert the wrong string for the right reason.
          // An 'error' settle deliberately keeps whatever it had.
          ...(status === 'complete'
            ? { report: { option_comparison: [{ id: 'opt-a', win_probability: 0.62 }] } }
            : {}),
        },
      } as any)
    })
  }

  it('mounts exactly one announcer at dock level', () => {
    seedIdle(false)
    renderOutputsDock()
    expect(screen.getAllByTestId('analysis-run-announcer')).toHaveLength(1)
  })

  it('announces rerun start and settle while a NON-Analysis tab is fronted, exactly once', () => {
    // A RERUN (complete -> streaming) does not trip the I.1 auto-switch, so
    // the fronted tab stays fronted for the whole run — exactly the F9
    // scenario (rerun dispatched with another tab in view was silent and
    // frozen). This drove the Compare tab until 18 Aug 2026, when Compare was
    // hidden by contract; Model is the remaining non-Analysis surface and the
    // property under test is "not Analysis", not "Compare".
    seedIdle(true)
    renderOutputsDock()
    fireEvent.click(screen.getByRole('tab', { name: 'Model' }))

    startRun(true)
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent(
      'Analysis started.',
    )
    // Structural single-voice pin: no OTHER live region carries the
    // announcement (one aria-live announcement per transition).
    const speakingRegions = Array.from(
      document.querySelectorAll('[aria-live]'),
    ).filter((el) => (el.textContent ?? '').includes('Analysis started.'))
    expect(speakingRegions).toHaveLength(1)

    settleRun('complete')
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent(
      'Analysis complete.',
    )
  })

  it('announces rerun failure honestly while the Model tab is fronted', () => {
    seedIdle(true)
    renderOutputsDock()
    fireEvent.click(screen.getByRole('tab', { name: 'Model' }))

    startRun(true)
    settleRun('error')
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent(
      'Analysis failed.',
    )
  })

  /**
   * ⭐⭐ THE INVERSION OF A KNOWN GAP — AND THE RECORD OF IT, KEPT.
   *
   * THIS CASE USED TO ASSERT THE OPPOSITE, DELIBERATELY, AND IT WAS RIGHT TO.
   * It was named `KNOWN GAP: a FIRST run from a non-Analysis tab is announced
   * by nobody (fix belongs to analysisRunStatus.ts)` and it asserted the
   * announcer stayed EMPTY. Its own header set the condition for this rewrite:
   * *"REDs when the gap is closed — at which point this case should be inverted
   * to `announces a FIRST run started from a non-Analysis tab`, not deleted."*
   * The gap is closed; this is that inversion, performed to the letter.
   *
   * ── WHAT THE GAP WAS ───────────────────────────────────────────────
   * `runAnnouncementForTransition`'s START arm read
   * `analysisTabFronted || firstRun`. The `|| firstRun` disjunct existed for
   * the dock's I.1 run-start auto-switch — its comment said so aloud: *"the
   * dock's auto-switch is about to front the Analysis tab, whose own furniture
   * speaks"*. The default-tab ruling (9 Sep 2026) removed that auto-switch
   * (`navigatesToAnalysisTab = Boolean(showResultsPanel)`), so the disjunct
   * was yielding to furniture that never arrives. A first run started from
   * Reasoning / Model / Compare reached NO live region: `AnalysisRunStateCover`
   * is visual-only by ruling (`announces={false}`, or an `aria-hidden`
   * skeleton — UI #1198), and the tab-name region does not change because the
   * tab does not change. Silence until SETTLE, 20–40s later.
   *
   * ── WHY THIS IS NOT MERELY A RELAXED ASSERTION ────────────────────────
   * Both preconditions the gap case pinned are KEPT verbatim, because they are
   * what bind this case to the branch it names: the user must still be on
   * Model (no navigation), and the Analysis surface's furniture must NOT be on
   * screen. Without them an announcement here would be fully explained by the
   * pre-ruling behaviour — yanked to Analysis, spoken by the banner — and this
   * case would certify the wrong thing. The single-voice count is added for the
   * opposite direction: the fix must not trade a silence for a double
   * announcement.
   */
  it('announces a FIRST run started from a non-Analysis tab (the inverted KNOWN GAP)', () => {
    seedIdle(false)
    renderOutputsDock()
    // Was the Compare tab until 18 Aug 2026 (hidden by contract). Any fronted
    // tab that is NOT Analysis exercises the rule this case is about.
    fireEvent.click(screen.getByRole('tab', { name: 'Model' }))

    startRun(false)
    // PRECONDITION, PINNED IN-TEST (kept from the gap case): the user is still
    // on Model. Without it, an announcement would be fully explained by the OLD
    // behaviour (yanked to Analysis, the banner speaking) and this case would
    // certify the wrong thing.
    expect(
      screen.getByText('Model', { selector: 'span[aria-live="polite"]' }),
      'the run start navigated — this case would be measuring the pre-ruling behaviour',
    ).toBeInTheDocument()
    // PRECONDITION, PINNED IN-TEST (kept from the gap case): the Analysis
    // surface's furniture is NOT on screen, so the announcement below is
    // provably the dock announcer's and not something speaking on its behalf.
    expect(screen.queryByTestId('headline-skeleton')).toBeNull()
    // ⭐ THE INVERSION ITSELF. This is the assertion that RED'd the gap open.
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent(
      'Analysis started.',
    )
    // ⭐ THE OPPOSITE DIRECTION: exactly ONE live region carries it. The gap's
    // fix must not buy audibility with a double announcement.
    expect(
      Array.from(document.querySelectorAll('[aria-live]')).filter((el) =>
        (el.textContent ?? '').includes('Analysis started.'),
      ),
    ).toHaveLength(1)
    // ...and the settle arm is UNCHANGED by the fix — kept from the gap case,
    // where it recorded the gap's bound. Here it is the regression pin for the
    // arm the one-line change did not touch.
    settleRun('complete')
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent(
      'Analysis complete.',
    )
  })

  /**
   * ⭐ THE DISCRIMINATING TWIN of the case above, and the reason the fix is
   * `analysisTabFronted` ALONE rather than "always announce".
   *
   * Same first run, same store, the ONE input flipped: the Analysis tab is
   * fronted. Its running banner mounts as a real live region there, so the
   * announcer must stay silent or the start is heard twice. If a future change
   * makes the START arm unconditional, THIS case REDs while the one above
   * stays green — which is what makes the pair a binding, not a direction.
   */
  it('a FIRST run started while the Analysis tab is fronted is spoken by the banner, not the announcer', () => {
    seedIdle(false)
    renderOutputsDock()
    fireEvent.click(screen.getByRole('tab', { name: 'Analysis' }))

    startRun(false)
    // PRECONDITION: the Analysis tab really is fronted and its narration
    // furniture really is mounted — otherwise an empty announcer would be the
    // GAP this file just closed, wearing the wrong name.
    expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent('')
  })

  it('yields while the Analysis tab is fronted: the narration banner speaks, the announcer stays silent', () => {
    seedIdle(true)
    renderOutputsDock()

    startRun(true)
    // The Analysis tab's own narration region is the run-start voice here.
    expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent('')
  })

  /**
   * ⭐⭐ THE RUN START THAT CARRIES A NAVIGATION — the population every case in
   * this describe block was blind to, because they all share one value of
   * `showResultsPanel`, the variable that decides whether the dock moves the
   * user (`navigatesToAnalysisTab` at the merged effect).
   *
   * Derived at the bytes 10 Sep 2026: `ReactFlowGraph.tsx:1446` — the ⌘Enter
   * Run shortcut — calls `setShowResultsPanel(true)` in the SAME synchronous
   * gesture as `executeCanonicalRun`. The palette's `action:results`
   * (`usePalette.ts:269,316`), ⌘/Ctrl+3 (`ReactFlowGraph.tsx:1034`) and the
   * template insert (`CanvasMVP.tsx:132`) do the same. So this is reachable on
   * a COMPLETELY FRESH session with empty localStorage, and on reruns as well
   * as first runs — which is why neither `|| firstRun` nor `analysisTabFronted`
   * alone can serve.
   *
   * The harm it closes is a DOUBLE announcement: the dock navigates one commit
   * after the run-start transition, so `analysisTabFronted` reads false when
   * the rule evaluates, the announcer speaks, and then the banner mounts as a
   * real live region on the Analysis tab and speaks too.
   */
  function runStartVoices() {
    return Array.from(document.querySelectorAll('[aria-live]')).filter((el) => {
      const text = (el.textContent ?? '').trim()
      if (!text) return false
      // The dock announcer's own line...
      if (text.includes('Analysis started.')) return true
      // ...or the Analysis tab's narration region, which carries role/aria-live
      // ONLY when it mounts with `announces` (AnalysisRunningBanner). The
      // AnalysisRunStateCover variant on every other surface passes
      // `announces={false}` and is visual-only by ruling (UI #1198), so it is
      // correctly not counted as a voice.
      return el.querySelector('[data-testid="analysis-narration"]') !== null
    })
  }

  it('announces a run start that CARRIES A NAVIGATION exactly once (the announcer yields to the banner it is about to mount)', () => {
    seedIdle(false)
    renderOutputsDock()
    fireEvent.click(screen.getByRole('tab', { name: 'Model' }))
    // PRECONDITION, PINNED IN-TEST: this population starts with NO navigation
    // intent, so the gesture below is what introduces it. Without this the
    // case could be measuring the already-fronted steady state.
    expect(
      useCanvasStore.getState().showResultsPanel,
      'population precondition broken: the navigation intent was already raised',
    ).toBe(false)

    // THE GESTURE, reproduced: raise the intent and start the run in ONE
    // commit, exactly as ReactFlowGraph's ⌘Enter handler does.
    const current = useCanvasStore.getState().results
    act(() => {
      useCanvasStore.setState({
        showResultsPanel: true,
        results: { ...current, status: 'streaming', startedAt: Date.now(), report: null },
      } as any)
    })

    // PRECONDITION, PINNED IN-TEST: the navigation really landed, so the
    // announcer's silence below is DEFERENCE to a banner that exists — not the
    // silence this PR's earlier round was blocked for.
    expect(
      screen.getByRole('tab', { name: 'Analysis' }),
      'the navigation did not land — a silent announcer here would be a SILENCE defect, not a yield',
    ).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('analysis-running-banner')).toBeInTheDocument()

    // ⭐ THE ASSERTION THE PREVIOUS TWO ROUNDS COULD NOT MAKE: exactly ONE live
    // region carries this run start. Counting is the point — "announces" and
    // "announces twice" are different outcomes.
    expect(runStartVoices(), 'exactly one voice for one run start').toHaveLength(1)
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent('')
  })

  /**
   * ⭐ THE DISCRIMINATING TWIN of the case above, counted the same way. Same
   * tab, same first run, the ONE signal flipped: no navigation intent, so the
   * dock does not move and the banner never becomes a live region. The
   * announcer must be the one voice — this is the silence defect's pin, and it
   * is what stops the fix above from being "always yield".
   */
  it('announces a run start with NO navigation exactly once, from the announcer itself', () => {
    seedIdle(false)
    renderOutputsDock()
    fireEvent.click(screen.getByRole('tab', { name: 'Model' }))
    expect(useCanvasStore.getState().showResultsPanel).toBe(false)

    startRun(false)

    // PRECONDITION, PINNED IN-TEST: nothing navigated, so nothing else can be
    // speaking on the announcer's behalf.
    expect(
      screen.getByRole('tab', { name: 'Model' }),
      'the run start navigated — this case would be measuring the other population',
    ).toHaveAttribute('aria-selected', 'true')

    expect(runStartVoices(), 'exactly one voice for one run start').toHaveLength(1)
    expect(screen.getByTestId('analysis-run-announcer')).toHaveTextContent('Analysis started.')
  })
})
