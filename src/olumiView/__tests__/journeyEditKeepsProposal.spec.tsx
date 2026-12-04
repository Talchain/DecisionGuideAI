import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ViewCard } from '../../canvas/nodes/ViewCardNode'
import { ToastProvider } from '../../canvas/ToastContext'
import { setTeamFetch } from '../../olumiCore/team/api'
import type { View } from '../client'
import { useViewStore } from '../store'
import { ViewChat, useViewChat } from '../ViewChat'
import { LaneEditingLayer } from '../v12/edit/LaneEditingLayer'
import { approved, install, uninstall } from '../v12/edit/__tests__/harness'

const CARD = 'starting_customers'

function LiveCard() {
  const card = useViewStore((s) => s.view?.model?.cards.find((c) => c.id === CARD))
  return card === undefined ? null : <ViewCard card={card} />
}

afterEach(() => {
  cleanup()
  uninstall()
  useViewChat.setState(useViewChat.getInitialState(), true)
  vi.unstubAllEnvs()
})

it('keeps an uneditable proposal on Edit and removes it on explicit Set aside', async () => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  const settled = approved()
  const model = settled.model!
  const cards = model.cards.map((card) => card.figure === null ? card : { ...card, figure: { ...card.figure, edit: null } })
  const proposal = { id: 41, base: model.edit_base, heading: 'Olumi proposes a change to starting customers', on: '', removed: null, problem: null, marks: [], changes: [], groups: null, from: null }
  const held: View = { ...settled, proposal, model: { ...model, edit_base: null, cards } }
  const afterDiscard: View = { ...settled, model: { ...model, cards: model.cards.map((card, i) => card.id === CARD ? cards[i]! : card) }, proposal: null }
  install(held)

  let served = held
  const discard = `/api/proposals/${proposal.id}/discard`
  const posts: string[] = []
  setTeamFetch((async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push(url)
      expect(url).toBe(discard)
      served = afterDiscard
      return new Response(JSON.stringify({ receipt: `discard:${proposal.id}` }), { status: 200 })
    }
    return new Response(JSON.stringify(served), { status: 200 })
  }) as typeof fetch)

  render(<ToastProvider><LiveCard /><LaneEditingLayer /><ViewChat /></ToastProvider>)
  fireEvent.click(screen.getByTestId('view-chat-foot-proposal'))
  expect(screen.getByTestId('view-proposal-row')).toBeVisible()

  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^(Give yours|Change figure):/ })) })
  expect(posts).toEqual([])
  expect(useViewStore.getState().view?.proposal?.id).toBe(proposal.id)
  expect(screen.getByTestId('view-proposal-row')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

  fireEvent.click(screen.getByRole('button', { name: /^Set aside$/ }))
  await waitFor(() => expect(screen.queryByTestId('view-proposal-row')).not.toBeInTheDocument())
  expect(posts).toEqual([discard])
  expect(useViewStore.getState().view?.proposal).toBeNull()
  expect(screen.queryByRole('button', { name: /^Approve$/ })).toBeNull()
})
