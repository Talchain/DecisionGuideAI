/**
 * The real dock on the olumi-core lane, opened on Compare: its body is core's comparison (`olumiCore/compare.tsx`), never CEE's run
 * pair (`CompareRunPairBody`, which reads a run delta this lane never has). Harness as `canvas/components/__tests__/OutputsDock.dom.spec.tsx`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('../../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: null }) }) }) }) },
  isSupabaseAvailable: () => false,
  getUserId: async () => null,
  getSessionIdentity: async () => ({ userId: null, accessToken: null }),
}))
vi.mock('dompurify', () => ({ default: { sanitize: (s: string) => s } }))
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: vi.fn(() => vi.fn()) }))
vi.mock('../../flags', async (orig) => ({ ...(await orig<typeof import('../../flags')>()), isCompareTabEnabled: () => true, isAiPanelV2Enabled: () => true }))

import { OutputsDock, OUTPUTS_DOCK_STORAGE_KEY } from '../../canvas/components/OutputsDock'
import { ConversationProvider } from '../../canvas/conversation/ConversationContext'
import { useCanvasStore } from '../../canvas/store'
import { ToastProvider } from '../../canvas/ToastContext'
import { useViewStore } from '../../olumiView/store'
import type { View } from '../../olumiView/client'
import bakery from '../../olumiView/golden/bakery.view.json'
import { setTeamFetch } from '../team/api'
import { derivedUuidOf } from '../team/sid'

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) })
}
afterEach(() => {
  cleanup()
  setTeamFetch(null)
  vi.unstubAllEnvs()
  sessionStorage.removeItem(OUTPUTS_DOCK_STORAGE_KEY)
  useCanvasStore.setState({ currentScenarioId: null })
  useViewStore.setState({ uuid: null, sid: null, view: null, at: null, status: 'none', error: null, stale: false })
})

const bakeryView = bakery as unknown as View
// Use a viewer who has contributed and already has a teammate, so Team onboarding does not take focus.
const view: View = { ...bakeryView, gated: false, collab: { ...bakeryView.collab, alone: false } }
const uuid = derivedUuidOf(view.id)!
const modelNote = 'Comparing versions needs two approved versions. Approve a change to the model to make the second.'
const versions = (n: number | null) => {
  useViewStore.setState({ uuid, sid: view.id, view: { ...view, version: n === null ? null : { ...view.version!, n } }, at: null, status: 'ready', error: null, stale: false })
}
const tab = (id: string) => screen.getByTestId(`outputs-dock-tab-${id}`)
const order = () => within(screen.getByRole('tablist', { name: 'Outputs sections' })).getAllByRole('tab').map(button => button.id)

describe('the dock\'s Compare tab on the olumi-core lane', () => {
  it('shows its note in Model below two approved versions and opens Core’s comparison with two', async () => {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    useCanvasStore.setState({ currentScenarioId: uuid })
    setTeamFetch(async (path) => Response.json(String(path).startsWith(`/api/scenarios/${view.id}/view?`)
      ? useViewStore.getState().view
      : { versions: [], changes: [], results: [], whatifs: [], scenarios: [] }))
    versions(null)
    sessionStorage.setItem(OUTPUTS_DOCK_STORAGE_KEY, JSON.stringify({ isOpen: true, activeTab: 'compare' }))
    await act(async () => {
      render(<ToastProvider><ConversationProvider><OutputsDock /></ConversationProvider></ToastProvider>)
    })
    expect(screen.queryByTestId('outputs-dock-tab-compare')).toBeNull()
    expect(tab('diagnostics')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('view-model-tab')).toHaveTextContent('Compare starts once you approve a version.')

    act(() => versions(1))
    expect(screen.queryByTestId('outputs-dock-tab-compare')).toBeNull()
    expect(screen.getByTestId('view-model-tab')).toHaveTextContent(modelNote)
    expect(screen.queryByTestId('core-compare-tab')).toBeNull()
    const withoutCompare = ['olumi', 'results', 'analysisNew', 'stress', 'diagnostics', 'team']
    expect(order()).toEqual(withoutCompare.map(id => `outputs-dock-tab-${id}`))
    const move = (from: string, key: string, to: string) => {
      tab(from).focus()
      fireEvent.keyDown(tab(from), { key })
      expect(tab(to)).toHaveFocus()
      expect(tab(to)).toHaveAttribute('aria-selected', 'true')
      expect(tab(to)).toHaveAttribute('tabindex', '0')
    }
    fireEvent.click(tab('analysisNew'))
    move('analysisNew', 'ArrowRight', 'stress')
    move('stress', 'ArrowLeft', 'analysisNew')

    act(() => versions(2))
    expect(order()).toEqual(['olumi', 'results', 'analysisNew', 'compare', 'stress', 'diagnostics', 'team'].map(id => `outputs-dock-tab-${id}`))
    move('analysisNew', 'ArrowRight', 'compare')
    expect(await screen.findByTestId('core-compare-tab')).toBeInTheDocument()
    move('compare', 'ArrowRight', 'stress')
    move('stress', 'ArrowLeft', 'compare')
    move('compare', 'End', 'team')
    move('team', 'ArrowRight', 'olumi')
    move('olumi', 'ArrowLeft', 'team')
    move('team', 'Home', 'olumi')
    fireEvent.click(tab('diagnostics'))
    expect(screen.getByTestId('view-model-tab')).not.toHaveTextContent(modelNote)
  }, 120_000)
})
