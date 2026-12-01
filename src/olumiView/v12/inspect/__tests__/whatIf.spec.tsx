/** V12 what-if bar (Discard, Ask Olumi to propose), the "Not saved" tag, and the inspector's hand-off of a figure to the what-if form. */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useViewChat } from '../../../ViewChat'
import { ViewWhatIfKey } from '../../../ViewWhatIfKey'
import { useViewLens } from '../../../lens'
import { useWhatIf } from '../../../whatif'
import { useViewStore } from '../../../store'
import { SID, install, uninstall, type Stub } from '../../edit/__tests__/harness'
import { NotSavedTag } from '../NotSaved'
import { openWhatIf, useWhatIfFocus } from '../whatIfFocus'

let stub: Stub
beforeEach(() => { stub = install(); useViewLens.setState({ lens: 'what_if' }) })
afterEach(() => { cleanup(); uninstall(); useViewChat.setState({ text: '', prefilled: null, asked: undefined }); useViewLens.setState({ lens: 'full' }); useWhatIf.setState({ shown: null }); useWhatIfFocus.setState({ id: null }) })
const tried = (quantity = 'starting_customers', typed = '300') => {
  const base = useViewStore.getState().view!.model!.edit_base!
  useWhatIf.setState({ shown: { sid: SID, base, quantity, typed, variant: { hypothetical: true, edits: [{ quantity, label: 'q', words: 'core words' }], blocked: null, stopped: null, moved: true, why_not: null, rows: [], most_likely: null } } })
}

describe('what-if tray actions', () => {
  // F2 DL ruling, WRITER-FIX-2.md:12-14 (“F2 (one save path)”). Keeping a trial starts with an Olumi proposal.
  it('says What if, Proposed, Discard and Ask Olumi to propose; the proposal action is disabled with "Try a value first" until a value is tried', () => {
    render(<ViewWhatIfKey />)
    const bar = screen.getByTestId('view-whatif-bar')
    expect(screen.getByTestId('view-whatif-key')).toContainElement(bar)
    expect(bar).toHaveAccessibleName('What if')
    expect(screen.getByTestId('view-whatif-bar-proposed')).toHaveTextContent('Proposed')
    expect(screen.getByTestId('view-whatif-bar-discard')).toBeInTheDocument()
    const keep = screen.getByTestId('view-whatif-bar-keep')
    expect(keep).toHaveAccessibleName('Ask Olumi to propose')
    expect(keep).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('view-whatif-bar-reason')).toHaveTextContent('Try a value first')
    fireEvent.click(keep)
    expect(stub.posts()).toHaveLength(0)
  })
  // F2 DL ruling, WRITER-FIX-2.md:12-14 (“F2 (one save path)”). Keeping a trial starts with an Olumi proposal.
  it('prefills a proposal request for the tried figure, leaving the what-if and the saved model intact', () => {
    tried('starting_customers', '300')
    const shown = useWhatIf.getState().shown
    const saved = structuredClone(useViewStore.getState().view!.model!)
    const heading = saved.cards.find((card) => card.id === 'starting_customers')!.heading
    render(<ViewWhatIfKey />)
    const keep = screen.getByRole('button', { name: 'Ask Olumi to propose' })
    expect(keep).not.toHaveAttribute('aria-disabled')
    fireEvent.click(keep)
    expect(useViewChat.getState().text).toBe(`Please propose changing “${heading}” to 300.`)
    expect(useViewChat.getState().asked?.about).toBe('starting_customers')
    expect(stub.posts()).toEqual([])
    expect(useWhatIf.getState().shown).toBe(shown)
    expect(useViewStore.getState().view!.model).toEqual(saved)
  })
  it('Discard drops the tried value and saves nothing', () => {
    tried()
    render(<ViewWhatIfKey />)
    fireEvent.click(screen.getByTestId('view-whatif-bar-discard'))
    expect(useWhatIf.getState().shown).toBeNull()
    expect(stub.posts()).toHaveLength(0)
  })
})

describe('"Not saved" tag', () => {
  it('is on the figure tried while the lens is on, and on no other figure', () => {
    tried('starting_customers')
    render(<><NotSavedTag id="starting_customers" /><NotSavedTag id="customer_target" /></>)
    expect(screen.getByTestId('what-if-not-saved-starting_customers')).toHaveTextContent('Not saved')
    expect(screen.queryByTestId('what-if-not-saved-customer_target')).toBeNull()
  })
  it('is gone when the lens is off', () => {
    tried('starting_customers'); useViewLens.setState({ lens: 'full' })
    render(<NotSavedTag id="starting_customers" />)
    expect(screen.queryByTestId('what-if-not-saved-starting_customers')).toBeNull()
  })
})

describe('What if from the inspector', () => {
  it('opens the form on that figure', async () => {
    useViewLens.setState({ lens: 'full' })
    render(<ViewWhatIfKey />)
    expect(screen.queryByTestId('view-whatif-key')).toBeNull()
    act(() => openWhatIf('customer_target'))
    const factor = await screen.findByTestId('view-whatif-key-factor')
    expect(factor).toHaveAccessibleDescription(useViewStore.getState().view!.model!.cards.find((c) => c.id === 'customer_target')!.heading)
    expect(useWhatIfFocus.getState().id).toBeNull()
  })
})
