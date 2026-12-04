/**
 * R25 set aside and edit (Paul's 6 Nov test: "I can't find manual editing"; on his finish line, DL 7 Nov). While a proposal is held core
 * offers no edit, so ✎ offers to set it aside: it shows core's heading and base, sets it aside on the press, reads the View again and
 * opens the editor on the base that read returns. Two receipts: set aside, then core's saved version; an edit refused after the set-aside
 * shows both the set-aside and core's refusal, never a saved figure (the PL/DL acceptance row).
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import { writes, type View } from '../client'
import { useViewStore } from '../store'
import { ViewCard } from '../../canvas/nodes/ViewCardNode'
import { setTeamFetch, TeamApiError } from '../../olumiCore/team/api'
import { resetWrites } from '../../olumiCore/team/writes'
import { useMe } from '../../olumiCore/me'
import { useModelNotice } from '../notice'
import { ASIDE_WORDS, HeldEditOffer, useAsideEdit } from '../FigureEdit'
import { HoverButton } from '../look/Hover'
import { TIP_DELAY } from '../look/Tip'
import { CoreCard } from '../previous/CoreCard'
import { levelOf, setDefaultLevel } from '../v12/simpleStore'
import { LOOK_CHIP_CLASS } from '../../v5/blocks/chipClass'

vi.mock('@xyflow/react', async () => ({ ...(await vi.importActual<object>('@xyflow/react')), Handle: () => null }))

const SID = 's_0123456789ab'
const approved: View = { ...JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/real', 'european-22cards.view3.json'), 'utf8')), id: SID }
const base = approved.model!.edit_base!
const card = approved.model!.cards.find((c) => c.figure?.edit)!
// The same board with Olumi's proposal held, as core serves it: no edit anywhere (`edit_base` null), the proposal on the approved base.
const proposal = { id: 41, base, heading: 'Olumi proposes 3 changes', on: 'on version 1', removed: null, problem: null, marks: [], changes: [], groups: null, from: null }
const held = { ...approved, proposal, model: { ...approved.model!, edit_base: null, cards: approved.model!.cards.map((c) => (c.figure ? { ...c, figure: { ...c.figure, edit: null } } : c)) } } as unknown as View
const added = { ...held, model: { ...held.model!, cards: held.model!.cards.map((c) => (c.id === card.id ? { ...c, change: { glyph: '+', title: 'Proposed addition', kind: 'added' } } : c)) } } as unknown as View

let calls: Array<{ method: string; path: string; body: unknown }> = []
let served: View = held
let editAnswer: { status: number; body: unknown } = { status: 201, body: { version: 9, n: 2, receipt: 'approve:42' } }
beforeEach(() => {
  calls = []; served = held; editAnswer = { status: 201, body: { version: 9, n: 2, receipt: 'approve:42' } }
  setTeamFetch((async (u: unknown, init?: RequestInit) => {
    const method = init?.method ?? 'GET', p = String(u)
    calls.push({ method, path: p, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (method === 'GET' && p === '/api/me') return new Response(JSON.stringify({ me: { id: approved.you_id, name: approved.you } }), { status: 200 })
    if (method === 'GET') return new Response(JSON.stringify(served), { status: 200 })
    if (p.endsWith('/discard')) { served = approved; return new Response(JSON.stringify({ receipt: 'discard:41' }), { status: 200 }) }
    return new Response(JSON.stringify(editAnswer.body), { status: editAnswer.status })
  }) as unknown as typeof fetch)
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-0123456789ab', sid: SID, view: held, status: 'ready', error: null, stale: false, at: null })
  useMe.setState({ me: { id: approved.you_id, name: approved.you }, status: 'ready' })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); setTeamFetch(null); resetWrites(); useAsideEdit.setState({ id: null }); useModelNotice.setState({ notice: null }); useViewStore.setState({ uuid: null, sid: null, view: null, error: null, status: 'none' }); useMe.setState({ me: null, status: 'none' }) })

it('PH P3 suppresses board Tips while the set-aside offer is open; CONTRAST: a control tip off the board still shows', () => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  vi.useFakeTimers()
  // s2-behaviour: only board notes are suppressed while a surface is open (Tip.tsx onBoard: an anchor on a card, link or link words).
  render(<><HeldEditOffer id={card.id} guarded /><div className="react-flow__node"><HoverButton words="A board explanation">A board control</HoverButton></div><HoverButton words="A chrome explanation">A chrome control</HoverButton></>)
  fireEvent.click(screen.getByTestId(`view-figure-aside-edit-${card.id}`))
  expect(screen.getByTestId(`view-figure-aside-${card.id}`)).toBeInTheDocument()
  fireEvent.pointerEnter(screen.getByRole('button', { name: 'A board control' }), { pointerType: 'mouse' })
  act(() => { vi.advanceTimersByTime(TIP_DELAY) })
  expect(screen.queryByTestId('lane-tip')).toBeNull()
  fireEvent.pointerLeave(screen.getByRole('button', { name: 'A board control' }))
  fireEvent.pointerEnter(screen.getByRole('button', { name: 'A chrome control' }), { pointerType: 'mouse' })
  act(() => { vi.advanceTimersByTime(TIP_DELAY) })
  expect(screen.getByTestId('lane-tip')).toHaveTextContent('A chrome explanation')
})

/** The card as the canvas draws it: from the View held now, so a re-read redraws it. */
function Live({ id }: { id: string }) { const v = useViewStore((s) => s.view)!; return <ViewCard card={v.model!.cards.find((c) => c.id === id)!} /> }
const posts = () => calls.filter((c) => c.method === 'POST')

async function setAside() {
  render(<Live id={card.id} />)
  fireEvent.click(screen.getByTestId(`view-figure-aside-edit-${card.id}`))
  // What is set aside, in core's words, before anything is sent.
  const offer = screen.getByTestId(`view-figure-aside-${card.id}`)
  expect(offer.querySelector('[data-view="proposal.heading"]')).toHaveTextContent(proposal.heading)
  expect(offer.querySelector('[data-view="proposal.on"]')).toHaveTextContent(proposal.on)
  expect(posts()).toEqual([])
  fireEvent.click(screen.getByTestId(`view-figure-aside-confirm-${card.id}`))
  await waitFor(() => expect(screen.getByTestId(`view-figure-form-${card.id}`)).toBeInTheDocument())
  expect(screen.getByTestId(`view-figure-aside-done-${card.id}`)).toHaveTextContent(ASIDE_WORDS.done)
}

describe('✎ while a proposal is held: set aside, then edit on the base core returns', () => {
  async function openSimpleFooter(user: ReturnType<typeof userEvent.setup>) {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    const previousLevel = levelOf(null)
    setDefaultLevel('simple')
    const { container } = render(
      <div className="olumi-look react-flow__node">
        <ReactFlowProvider>
          <CoreCard {...({ id: card.id, type: 'viewCard', data: { card: held.model!.cards.find((c) => c.id === card.id)! }, selected: false,
            dragging: false, zIndex: 0, isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0 } as unknown as NodeProps)} />
        </ReactFlowProvider>
      </div>,
    )
    setDefaultLevel(previousLevel)
    const pencil = screen.getByTestId(`view-figure-aside-edit-${card.id}`)
    expect(container.querySelector('[data-simple-foot]')).toContainElement(pencil)
    const tabStops = container.querySelectorAll('button, [tabindex="0"]').length
    for (let i = 0; i < tabStops && document.activeElement !== pencil; i++) await user.tab()
    expect(pencil).toHaveFocus()
    await user.keyboard('{Enter}')

    const confirm = screen.getByRole('button', { name: ASIDE_WORDS.confirm })
    expect(confirm).toHaveFocus()
    return { confirm, cancel: screen.getByRole('button', { name: 'Cancel' }) }
  }

  it('uses the floating shell inside the Simple card frame', async () => {
    await openSimpleFooter(userEvent.setup())
    const offer = screen.getByRole('group', { name: ASIDE_WORDS.offer })
    expect(offer.parentElement?.closest('.ok-card-frame')).toContainElement(offer)
    expect(offer).not.toHaveClass('ok-card-frame')
    expect(offer).toHaveClass('ok-float')
  })

  it('uses the secondary chip for Cancel in the Simple footer confirmation', async () => {
    const { cancel } = await openSimpleFooter(userEvent.setup())
    // CHANGED BY DESIGN (type13, DS decision 13, Paul 4 Dec)
    expect(cancel).toHaveClass(LOOK_CHIP_CLASS)
    expect(cancel).not.toHaveClass('underline')
  })

  it('keeps the Simple footer confirmation keyboard-focusable while busy and guards both actions', async () => {
    let rejectDiscard!: (reason: TeamApiError) => void
    const pending = new Promise<never>((_, reject) => { rejectDiscard = reject })
    const discard = vi.spyOn(writes, 'discard').mockReturnValue(pending)
    const user = userEvent.setup()
    try {
      const { confirm, cancel } = await openSimpleFooter(user)
      await user.keyboard('{Enter}')
      expect(discard).toHaveBeenCalledTimes(1)
      expect(confirm).toHaveFocus()
      for (const button of [confirm, cancel]) {
        expect(button).toBeEnabled()
        expect(button).toHaveAttribute('aria-disabled', 'true')
      }

      await user.keyboard('{Enter}')
      expect(discard).toHaveBeenCalledTimes(1)
      await user.tab()
      expect(cancel).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(confirm).toBeInTheDocument()
      await user.tab({ shift: true })
      expect(confirm).toHaveFocus()

      const message = 'The pending change could not be set aside.'
      rejectDiscard(new TeamApiError(409, message))
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(confirm).toHaveFocus()
      expect(confirm).not.toHaveAttribute('aria-disabled')
      expect(cancel).not.toHaveAttribute('aria-disabled')
    } finally {
      discard.mockRestore()
    }
  })

  it.each(['Cancel', 'Escape'])('returns focus to the Simple footer pencil on %s', async (action) => {
    const user = userEvent.setup()
    const { confirm, cancel } = await openSimpleFooter(user)
    if (action === 'Cancel') {
      await user.tab()
      expect(cancel).toHaveFocus()
      await user.keyboard('{Enter}')
    } else {
      await user.keyboard('{Escape}')
    }
    expect(confirm).not.toBeInTheDocument()
    expect(screen.getByTestId(`view-figure-aside-edit-${card.id}`)).toHaveFocus()
    expect(posts()).toEqual([])
  })

  it('catch: the offer shows core\'s heading and base; the press sets aside, then the editor opens; the edit posts on the fresh base and says core\'s version', async () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0') // surfaces step 5: this row binds the older look's editor (on the lane a figure is changed in the details' Value row: oneFigureEditor.spec.tsx)
    await setAside()
    expect(posts().map((c) => c.path)).toEqual([`/api/proposals/${proposal.id}/discard`])
    fireEvent.change(screen.getByTestId(`view-figure-typed-${card.id}`), { target: { value: '12' } })
    fireEvent.click(screen.getByTestId(`view-figure-set-${card.id}`))
    await waitFor(() => expect(posts()).toHaveLength(2))
    expect(posts()[1]!.body).toMatchObject({ base, quantity: card.id, typed: '12' })
    await waitFor(() => expect(useModelNotice.getState().notice).toMatchObject({ kind: 'saved', n: 2, by: null })) // a direct edit: no "Approved by"
  })
  it('acceptance row: set aside succeeds and core refuses the edit: the set-aside is still said, the refusal in core\'s words, nothing saved', async () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0') // surfaces step 5: this row binds the older look's editor (on the lane a figure is changed in the details' Value row: oneFigureEditor.spec.tsx)
    editAnswer = { status: 409, body: { error: 'the model changed; edit the figure again' } }
    await setAside()
    fireEvent.change(screen.getByTestId(`view-figure-typed-${card.id}`), { target: { value: '12' } })
    fireEvent.click(screen.getByTestId(`view-figure-set-${card.id}`))
    await waitFor(() => expect(screen.getByTestId(`view-figure-error-${card.id}`)).toHaveTextContent('the model changed; edit the figure again'))
    expect(screen.getByTestId(`view-figure-aside-done-${card.id}`)).toBeInTheDocument()
    expect(useModelNotice.getState().notice).toBeNull()
  })
  it('catch (PL 7 Nov): an open editor keeps the base it opened on; a background re-read to a newer version never moves the draft onto it', async () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0') // surfaces step 5: this row binds the older look's editor (on the lane a figure is changed in the details' Value row: oneFigureEditor.spec.tsx)
    useViewStore.setState({ view: approved })
    render(<Live id={card.id} />)
    fireEvent.click(screen.getByTestId(`view-figure-edit-${card.id}`))
    // Someone else's version lands while the person types: the View now offers edits on a newer base.
    useViewStore.setState({ view: { ...approved, model: { ...approved.model!, edit_base: base + 7 } } as View })
    fireEvent.change(screen.getByTestId(`view-figure-typed-${card.id}`), { target: { value: '12' } })
    fireEvent.click(screen.getByTestId(`view-figure-set-${card.id}`))
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(posts()[0]!.body).toMatchObject({ base, quantity: card.id }) // core then refuses a stale base in its own words
  })
  it('must not change: a card the proposal adds, or an outcome core works out (never editable), gets no offer; with no proposal held, ✎ is the plain edit', () => {
    useViewStore.setState({ view: added })
    render(<Live id={card.id} />)
    expect(screen.queryByTestId(`view-figure-aside-edit-${card.id}`)).toBeNull()
    cleanup()
    useViewStore.setState({ view: held })
    render(<ViewCard card={held.model!.cards.find((c) => c.id === card.id)!} kind="outcome" />)
    expect(screen.queryByTestId(`view-figure-aside-edit-${card.id}`)).toBeNull()
    cleanup()
    useViewStore.setState({ view: approved })
    render(<Live id={card.id} />)
    expect(screen.queryByTestId(`view-figure-aside-edit-${card.id}`)).toBeNull()
    expect(screen.getByTestId(`view-figure-edit-${card.id}`)).toBeInTheDocument()
  })
})
