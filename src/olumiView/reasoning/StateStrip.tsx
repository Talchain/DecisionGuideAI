import { controls } from '../../styles/controls'
import { useViewStore } from '../store'
import { clearWhatIf } from '../whatif'
import { useWhatIfOn } from '../ViewChances'
import type { ViewModel } from '../client'
import { TYPE } from '../port/type'
import { ACTION_FOCUS } from '../../components/results/analysisNew/panelSurfaces'

/** The strip's own words, each already said on this lane: the composer's way back (ViewChat.tsx), the what-if box's label and act. */
export const STATE_WORDS = { whatIf: 'What-if, not saved', clear: 'Clear' } as const

const STRIP = `${TYPE.meta} flex min-h-[36px] items-center gap-2 rounded-lg border-[1.5px] border-dashed px-3 py-1 text-text-header`

/** The tab's one state, in the strip's order (a proposal held, a past version looked at, a what-if shown on this version), or null. */
export type TabState = 'proposal' | 'past' | 'whatif' | null
export function useTabState(model: ViewModel | null): TabState {
  const proposal = useViewStore((s) => s.view?.proposal ?? null), at = useViewStore((s) => s.at)
  const whatIf = useWhatIfOn(model)
  return proposal !== null ? 'proposal' : at !== null ? 'past' : whatIf !== null ? 'whatif' : null
}

export function StateStrip({ state }: { state: TabState }) {
  if (state === 'whatif') {
    return (
      <div className={`${STRIP} border-text-light`} role="status" data-testid="view-reasoning-state" data-state="whatif">
        <p className="m-0 min-w-0 flex-1" data-testid="view-reasoning-whatif">{STATE_WORDS.whatIf}</p>
        <button type="button" className={`${controls.chipText} ${ACTION_FOCUS} inline-flex shrink-0 items-center text-text-light underline`} data-testid="view-reasoning-whatif-clear" onClick={clearWhatIf}>{STATE_WORDS.clear}</button>
      </div>
    )
  }
  return null
}
