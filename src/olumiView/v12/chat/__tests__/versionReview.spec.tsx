import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useUIStore } from '../../../../stores/uiStore'
import type { View } from '../../../client'
import { noteEditSaved, useModelNotice } from '../../../notice'
import { useViewStore } from '../../../store'
import { Proposal, REVIEW_LABEL, ViewChat } from '../../../ViewChat'
import { BadgeCount } from '../../detailed/marks'
import * as placement from '../../../look/placeNear'
import * as proposalAsk from '../proposalAsk'

const saved: View = JSON.parse(readFileSync('src/olumiView/golden/capacity-v3.view.json', 'utf8'))
const pending: View = JSON.parse(readFileSync('src/olumiView/golden/proposal.view.json', 'utf8'))
const first = saved.chat[0]!
const version = saved.version!
const changes = [
  { id: 'goal', top: true, text: 'Set the capacity goal.', detail: 'The threshold is per week, as stated in the brief.', family: 'aim', olumi: null },
  { id: 'demand', top: false, text: 'Add weekend demand.', detail: '', family: 'quantity', olumi: { glyph: '✦', title: 'Olumi estimated demand' } },
  { id: 'staff', top: false, text: 'Add the staffing constraint.', detail: '', family: 'limit', olumi: null },
]
const review = { changes, groups: null, turn: first.id }
const reviewed = (served: unknown = review, id = version.id) => ({ ...version, id, review: served as NonNullable<View['version']>['review'] })
const withReview = { ...saved, proposal: null, version: reviewed() }

function show(view: View = withReview, receipt = true) {
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  if (receipt && view.version !== null) noteEditSaved({ version: view.version.id, n: view.version.n })
  return render(<ViewChat />)
}

function openList() {
  // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
  fireEvent.click(screen.getByTestId('view-version-review-toggle'))
  return screen.getByTestId('view-changes')
}

afterEach(() => {
  cleanup()
  useModelNotice.setState({ notice: null })
  proposalAsk.useProposalAsk.setState(proposalAsk.useProposalAsk.getInitialState())
  const ask = proposalAsk.useVersionAsk
  ask?.setState(ask.getInitialState())
  useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null, at: null })
  useUIStore.setState(useUIStore.getInitialState())
})

it('opens Review from the receipt and keeps unresolved lines verbatim, with their detail and Olumi mark', () => {
  show()
  const foot = screen.getByTestId('view-chat-foot-version')
  const row = screen.getByTestId('view-version-review')
  expect(foot).toHaveAccessibleName(version.label)
  // CHANGED BY DESIGN (B1, Paul 3 Dec; Panel-6-foot-row.dc.html:27)
  expect(foot.textContent).toBe(String(version.n))
  expect(foot).toHaveAttribute('aria-expanded', 'false')
  expect(row).toHaveAttribute('data-open', 'false')
  expect(screen.queryByTestId('view-changes')).toBeNull()

  fireEvent.click(foot)
  expect(foot).toHaveAttribute('aria-expanded', 'true')
  // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
  const receipt = screen.getByTestId('view-model-notice-block')
  expect(screen.getByTestId('view-chat-pinned').querySelector('[data-view="version.label"]')?.textContent).toBe(version.label)
  expect(within(screen.getByTestId('view-chat-pinned')).queryByRole('button', { name: REVIEW_LABEL })).toBeNull()
  expect(screen.queryByTestId('view-changes')).toBeNull()
  const toggle = within(receipt).getByTestId('view-version-review-toggle')
  expect(toggle).toHaveAccessibleName(REVIEW_LABEL)
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(toggle)
  // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
  expect(row.querySelector('[data-view="version.label"]')?.textContent).toBe(version.label)
  expect(row).toHaveAttribute('data-open', 'true')
  const list = within(row).getByTestId('view-changes')
  const lines = changes.map((change) => list.querySelector(`[data-change="${change.top ? 'top' : 'rec'}:${change.id}"]`))
  expect(list.querySelectorAll('[data-change]')).toHaveLength(changes.length)
  changes.forEach(({ text }, i) => {
    expect(lines[i]?.querySelector(`[data-view="version.review.changes.${i}.text"]`)?.textContent).toBe(text)
  })
  const detail = lines[0]!.querySelector<HTMLElement>('[data-ds="panel-section"]')!
  const detailToggle = within(detail).getByRole('button', { name: changes[0]!.text })
  const paragraph = detail.querySelector<HTMLElement>('[data-view="version.review.changes.0.detail"]')!
  expect(detailToggle.textContent).toBe(changes[0]!.text)
  expect(detailToggle.nextElementSibling).toContainElement(paragraph)
  expect(paragraph.textContent).toBe(changes[0]!.detail)
  expect(detailToggle).toHaveAttribute('aria-expanded', 'false')
  const mark = lines[1]!.querySelector('[data-olumi-mark]')
  expect(mark).toHaveAttribute('aria-label', changes[1]!.olumi!.title)
  expect(list.querySelectorAll('[data-olumi-mark]')).toHaveLength(1)
})

it('draws the numeral from Core’s version.n and falls back to the icon when the field is absent', () => {
  const served = { ...reviewed(), id: 807, label: 'Saved version', n: 7 }
  show({ ...withReview, version: served })
  const foot = screen.getByTestId('view-chat-foot-version')
  expect(foot.textContent).toBe('7')
  const { n: _n, ...legacy } = served
  act(() => useViewStore.setState({ view: { ...withReview, version: legacy as View['version'] } }))
  expect(foot.textContent).toBe('')
  expect(foot.querySelector('svg')).toBeInTheDocument()
  expect(foot).toHaveAccessibleName(served.label)
})

it('reads the saved list without any proposal or approval controls', () => {
  show()
  const list = openList()
  expect(list).toBeVisible()
  for (const id of ['view-approve', 'view-approve-ticked', 'view-set-aside', 'view-review-changes', 'view-next-step']) {
    expect(screen.queryByTestId(id)).toBeNull()
  }
  expect(list.querySelector('input[type="checkbox"]')).toBeNull()
  expect(document.querySelector('[data-testid^="view-change-tick-"], [data-testid^="view-change-group-"]')).toBeNull()
  expect(screen.getByTestId('view-version-review').querySelector('[data-testid="check-first"]')).toBeNull()
})

it('opens the list from the receipt and ignores a stale Review press after a replacement or pending proposal', () => {
  useUIStore.setState({ activeOutputTab: 'results' })
  const view = { ...withReview, chat: [first, { ...first, id: first.id + 1 }] }
  show(view)
  // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
  const receipt = screen.getByTestId('view-model-notice-block')
  const button = within(receipt).getByTestId('view-version-review-toggle')
  expect(button).toHaveAccessibleName(REVIEW_LABEL)
  expect(screen.queryByTestId('view-chat-reply-review')).toBeNull()
  expect(screen.getAllByRole('button', { name: REVIEW_LABEL })).toEqual([button])
  expect(button.querySelector('svg')).not.toBeNull()
  fireEvent.click(button)
  expect(useUIStore.getState().activeOutputTab).toBe('results')
  expect(screen.getByTestId('view-chat-foot-version')).toHaveAttribute('aria-expanded', 'false')
  expect(within(receipt).getByTestId('view-changes')).toBeVisible()
  expect(proposalAsk.useVersionAsk.getState().id).toBeNull()
  fireEvent.click(button)

  const newer = { ...reviewed({ ...review, changes: [...changes].reverse() }, version.id + 1), label: 'version 2' }
  for (const replacement of [{ ...view, version: newer }, { ...view, proposal: pending.proposal }]) {
    act(() => {
      useViewStore.setState({ view })
      useUIStore.setState({ activeOutputTab: 'results' })
    })
    // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
    const staleChip = screen.getByTestId('view-version-review-toggle')
    const versionAsk = proposalAsk.useVersionAsk.getState()
    const heldAsk = proposalAsk.useProposalAsk.getState()
    const ui = useUIStore.getState()
    act(() => {
      useViewStore.setState({ view: replacement })
      expect(screen.getByTestId('view-version-review-toggle')).toBe(staleChip)
      staleChip.click()
      expect(proposalAsk.useVersionAsk.getState()).toBe(versionAsk)
      expect(proposalAsk.useProposalAsk.getState()).toBe(heldAsk)
      expect(useUIStore.getState()).toBe(ui)
    })
    expect(useUIStore.getState().activeOutputTab).toBe('results')
    expect(screen.queryByTestId('view-changes')).toBeNull()
    expect(screen.queryByTestId('view-version-review-toggle')).toBeNull()
    if (replacement.proposal === null) {
      expect(screen.getByTestId('view-chat-foot-version')).toHaveAccessibleName(newer.label)
      expect(screen.getByTestId('view-version-review')).toHaveAttribute('data-open', 'false')
    }
  }
})

it('keeps the explicit canvas review reachable on a fresh mount', () => {
  useViewStore.setState({ view: withReview })
  expect(proposalAsk.askVersionReview(version.id)).toBe(true)
  show(withReview, false)
  expect(screen.getByTestId('view-changes')).toBeVisible()
  expect(screen.getByTestId('view-version-review')).toHaveFocus()
  expect(screen.queryByTestId('view-model-notice-block')).toBeNull()
  expect(screen.getByTestId('view-chat-foot-version')).toHaveAttribute('aria-expanded', 'false')
  expect(proposalAsk.useVersionAsk.getState().id).toBeNull()
})

it('waits for matching saved details and works for edits without a linked answered turn', () => {
  show({ ...withReview, version: reviewed(null) })
  const receipt = screen.getByTestId('view-model-notice-block')
  expect(receipt).toHaveTextContent(`Version ${version.n} saved`)
  expect(screen.queryByTestId('view-version-review-toggle')).toBeNull()
  act(() => useViewStore.setState({ view: { ...withReview, version: reviewed({ changes, groups: null }, version.id + 1) } }))
  expect(screen.queryByTestId('view-version-review-toggle')).toBeNull()
  act(() => useViewStore.setState({ view: { ...withReview, chat: [{ ...first, answer: null }], version: reviewed({ changes, groups: null }) } }))
  expect(screen.getByTestId('view-model-notice-block')).toBe(receipt)
  expect(within(receipt).getAllByRole('button', { name: REVIEW_LABEL })).toHaveLength(1)
  expect(screen.queryByTestId('view-chat-reply-review')).toBeNull()
  expect(screen.queryByTestId('view-changes')).toBeNull()
  expect(openList()).toBeVisible()
})

it('gives a pending proposal the only review chip, row and controls', async () => {
  const proposal = pending.proposal!
  const proposalTurn = pending.chat.find((turn) => turn.id === proposal.id)!
  const view = { ...withReview, chat: [first, proposalTurn] }
  show(view)
  expect(screen.getByTestId('view-chat-foot-version')).toBeInTheDocument()
  // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
  expect(screen.queryByTestId('view-chat-reply-review')).toBeNull()
  expect(within(screen.getByTestId('view-model-notice-block')).getByTestId('view-version-review-toggle')).toBeVisible()

  act(() => useViewStore.setState({ view: { ...view, proposal } }))
  await waitFor(() => expect(screen.getByTestId('view-chat-foot-proposal')).toBeInTheDocument())
  expect(screen.queryByTestId('view-chat-foot-version')).toBeNull()
  // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
  expect(screen.queryByTestId('view-version-review-toggle')).toBeNull()
  expect(screen.queryByTestId('view-changes')).toBeNull()
  const chip = screen.getByTestId('view-chat-reply-review')
  expect(chip.closest('[data-view-turn]')).toHaveAttribute('data-view-turn', 'chat.1')
  fireEvent.click(chip)
  await waitFor(() => expect(screen.getByTestId('view-chat-foot-proposal')).toHaveAttribute('aria-expanded', 'true'))
  expect(screen.getByTestId('view-proposal-row')).toBeVisible()
  expect(screen.getByTestId('view-changes')).toBeVisible()
  for (const id of ['view-approve', 'view-approve-ticked', 'view-set-aside', 'view-change-tick-0']) {
    expect(screen.getByTestId(id)).toBeVisible()
  }
})

it('omits the saved review for absent, null, empty, and v2-shaped versions', () => {
  show()
  expect(screen.getByTestId('view-chat-foot-version')).toBeInTheDocument()
  const unsupported = [
    { ...saved, version },
    { ...saved, version: reviewed(null) },
    { ...saved, version: reviewed({ ...review, changes: [] }) },
    { ...saved, version: reviewed({ ...review, changes: {} }) },
    { ...saved, version: null },
    { ...saved, schema: 'olumi.view/2', version },
    { ...saved, schema: 'olumi.view/2', version: reviewed() },
  ]
  for (const view of unsupported) {
    act(() => useViewStore.setState({ view: view as View }))
    expect(screen.queryByTestId('view-chat-foot-version')).toBeNull()
    // CHANGED BY DESIGN (P3 save receipt, Paul 3 Dec plan; board Panel-4-version-saved.dc.html: 22)
    expect(screen.queryByTestId('view-version-review-toggle')).toBeNull()
    expect(screen.queryByTestId('view-changes')).toBeNull()
    expect(screen.queryByTestId('view-chat-reply-review')).toBeNull()
  }
})

it('shows all saved changes in the kind group despite served bulk groups and has no selection controls', () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ ...changes[2]!, id: `staff-${i}`, text: `Add staffing constraint ${i}.` }))
  const groups = [
    { heading: 'Staffing on weekdays', lines: [6, 0, 3, 1, 5, 2, 4] },
    { heading: 'Staffing at weekends', lines: [7, 8, 9, 10, 11, 12] },
  ]
  show({ ...saved, proposal: null, version: reviewed({ changes: many, groups }) })
  const list = openList()
  const aim = list.querySelector('[data-change-kind="aim"]')!
  expect(within(aim as HTMLElement).getByRole('heading')).toHaveTextContent('Aim 13')
  expect([...aim.querySelectorAll('[data-change-name]')].map((line) => line.textContent)).toEqual(many.map((change) => change.text))
  expect(list.querySelector('input[type="checkbox"]')).toBeNull()
})

it('shares the aim-first list, provenance, and brief across proposal, saved version and card preview', () => {
  const brief = 'We need to launch this quarter.'
  const card = saved.model!.cards[0]!
  const cards: NonNullable<View['model']>['cards'] = [
    { ...card, id: 'aim-id', family: 'goal', heading: 'Launch this quarter', author: { by: 'brief', text: 'From the brief', title: brief }, olumi: null },
    { ...card, id: 'option-id', family: 'option', heading: 'Hire a developer', author: { by: 'olumi', text: 'Proposed by Olumi', title: '' }, olumi: null },
    { ...card, id: 'risk-id', family: 'risk', heading: 'Time to ramp up', author: null, olumi: null },
    { ...card, id: 'factor-id', family: 'quantity', heading: 'Development capacity', author: null, olumi: null },
  ]
  const rows = [
    { id: 'removed-id', family: 'claim', text: '− claim: A removed record', detail: '' },
    { id: 'link-id', family: 'relation', text: '+ link: Old link name', detail: '' },
    { id: 'factor-id', family: 'quantity', text: '+ figure: Old factor', detail: '' },
    { id: 'risk-id', family: 'risk', text: '+ risk: Old risk', detail: 'Time before contributing changed from 2 to 4 weeks.' },
    { id: 'option-id', family: 'option', text: '+ option: Old option', detail: brief },
    { id: 'aim-id', family: 'quantity', text: '+ aim: Theirs: Old aim', detail: brief },
  ].map((row) => ({ ...row, top: false, olumi: null, together: null, needs: [] }))
  const link = { ...saved.model!.links[0]!, from: 'option-id', to: 'aim-id', records: ['link-id'] }
  const view = { ...saved, brief, brief_by: 'writer', members: [{ id: 'writer', name: 'Paul' }],
    model: { ...saved.model!, cards, links: [link] }, proposal: null, version: reviewed({ changes: rows, groups: null }) }
  const readList = (list: HTMLElement) => {
    expect(list.querySelectorAll('[data-view="brief"]')).toHaveLength(1)
    expect(list.querySelector('[data-change-brief]')).toHaveTextContent('Paul’s brief')
    expect(list.textContent?.split(brief)).toHaveLength(2)
    expect(list).not.toHaveTextContent(/\+ |Theirs:/)
    expect(list.querySelector('[data-change="rec:aim-id"] [data-person-mark]')).not.toBeNull()
    expect(list.querySelector('[data-change="rec:option-id"] [data-olumi-mark]')).not.toBeNull()
    expect(within(list).queryByRole('button', { name: 'Launch this quarter' })).toBeNull()
    const toggle = within(list).getByRole('button', { name: 'Time to ramp up' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(within(list).getByText(rows[3]!.detail)).toBeVisible()
    return [...list.querySelectorAll('[data-change-kind]')].map((group) => [
      group.getAttribute('data-change-kind'),
      [...group.querySelectorAll('[data-change-name]')].map((name) => name.textContent?.replace(/\s+/g, ' ')),
    ])
  }

  show(view)
  const savedList = readList(openList())
  expect(savedList).toEqual([
    ['aim', ['Launch this quarter']], ['options', ['Hire a developer']], ['risks', ['Time to ramp up']],
    ['factors', ['Development capacity']], ['links', ['Hire a developer to Launch this quarter']], ['other', ['− claim: A removed record']],
  ])
  cleanup()

  const proposal = { ...pending.proposal!, base: null, changes: rows, groups: null }
  useViewStore.setState({ view: { ...view, proposal } })
  render(<Proposal p={proposal} busy={false} evidence={[]} />)
  expect(readList(screen.getByTestId('view-changes'))).toEqual(savedList)
  cleanup()

  useViewStore.setState({ view })
  const badge = { records: rows.map((row) => row.id).reverse(), text: '6 changes', label: 'Review changes', title: '+ Figure: old list',
    open: false, proposed: false, change: '', words: '6 changes', face: '6 changes', icon: '' }
  render(<BadgeCount cardId={card.id} badge={badge} at={card.id} />)
  const chip = screen.getByRole('button', { name: 'Review changes' })
  expect(chip).toHaveAttribute('aria-haspopup', 'dialog')
  fireEvent.click(chip)
  const preview = screen.getByTestId('view-badge-changes')
  const panel = preview.closest<HTMLElement>('[popover]')!
  expect(panel.id).toBe(chip.getAttribute('popovertarget'))
  const placeNear = vi.spyOn(placement, 'placeNear').mockReturnValue({ left: 240, top: 160, maxHeight: 192, near: true })
  try {
    fireEvent(panel, Object.assign(new Event('toggle'), { newState: 'open' }))
    expect(panel.style.getPropertyValue('--ok-change-x')).toBe('240px')
    expect(panel.style.getPropertyValue('--ok-change-y')).toBe('160px')
    expect(panel.style.getPropertyValue('--ok-change-h')).toBe('192px')
  } finally {
    placeNear.mockRestore()
  }
  expect(readList(preview)).toEqual(savedList)
  fireEvent.keyDown(preview, { key: 'Escape' })
  expect(screen.queryByTestId('view-badge-changes')).toBeNull()
  expect(chip).toHaveFocus()
})

it('keeps chip placement independent of CSS anchor positioning', () => {
  expect(readFileSync('src/olumiView/look/float.css', 'utf8')).not.toContain('position-area')
})

it('names the open saved list by Core\'s version label', () => {
  show()
  const list = openList()
  expect(list).toHaveAccessibleName(version.label)
  const label = document.getElementById(list.getAttribute('aria-labelledby') ?? '')
  expect(label).toHaveAttribute('data-view', 'version.label')
})

it('clears a saved-version request that the shown version can no longer serve, and does not replay it', async () => {
  const { container } = show(withReview)
  const newer = reviewed(review, version.id + 1)
  act(() => {
    expect(proposalAsk.askVersionReview(version.id)).toBe(true)
    useViewStore.setState({ view: { ...withReview, version: newer } })
  })
  expect(proposalAsk.useVersionAsk.getState().id).toBeNull()
  expect(screen.queryByTestId('view-changes')).toBeNull()

  act(() => useViewStore.setState({ view: withReview }))
  await waitFor(() => expect(screen.getByTestId('view-chat-foot-version')).toBeInTheDocument())
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
  expect(proposalAsk.useVersionAsk.getState().id).toBeNull()
  expect(screen.queryByTestId('view-changes')).toBeNull()
  expect(container.querySelector('[data-testid="view-version-review"][data-open="true"]')).toBeNull()
})
