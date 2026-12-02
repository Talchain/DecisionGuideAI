/**
 * Choose per reading (Build 2 UI). Olumi sometimes reads a figure from someone's words; core marks each such reading on the proposal
 * (`proposal.marks[].reading.id`, olumi.view/3) and saves one thing: on approval the readings named in `only_readings` are confirmed, and
 * any other offered reading is not applied. These rows drive the real Proposal through the real client (`writes.approve`) against a mocked
 * core: what is on screen, and exactly what Approve sends. They are not the proof against the engine.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { View } from '../client'
import { useViewStore } from '../store'
import { useUIStore } from '../../stores/uiStore'
import { READINGS_CHANGED, READINGS_NOTE, ViewChat, useViewChat } from '../ViewChat'
import { setTeamFetch } from '../../olumiCore/team/api'
import { HeldEditOffer, ASIDE_WORDS } from '../FigureEdit'

const golden: View = JSON.parse(readFileSync(path.resolve('src/olumiView/golden', 'proposal.view.json'), 'utf8'))
const p0 = golden.proposal!
type Mark = NonNullable<View['proposal']>['marks'][number]
// Two readings of Olumi's, each from another person's words (core's title quotes them), and one mark that is not a reading.
const ADA: Mark = { what: 'Per specialist', status: 'Olumi’s reading: 15 a week', title: 'Ada wrote: “each of us closes about 15 a week”', reading: { id: 'rd_ada' } }
const CAL: Mark = { what: 'Start delay', status: 'Olumi’s reading: 3 weeks', title: 'Cal wrote: “it took three weeks last time”', reading: { id: 'rd_cal' } }
const PLAIN: Mark = { what: 'Budget', status: 'not yet confirmed', title: 'A figure of Olumi’s' }
const withMarks = (marks: Mark[], you = golden.you): View => ({ ...golden, you, proposal: { ...p0, marks } })
// What core serves once the approval is saved: the next version, no proposal held.
const AFTER: View = { ...golden, proposal: null, version: { ...golden.version!, id: 9, n: 2, label: 'Version 2' } }

let posts: Array<{ path: string; body: unknown }> = []
let failNext = 0
let refuseNext = 0
let afterApproval: View | null = null
let served: View = golden
// CHANGED BY DESIGN (sx-panel, PANEL-SPEC 1): a closed review draws core's row and its actions (with readings waiting, its filled button is
// "Review the changes"); the reading rows, their choices, the note and the line by Approve are drawn once it is open. Every row here reads
// them, so the page is shown with the review opened, as the person does it. The choices still live in Proposal's state either way.
const show = (view: View) => {
  served = view
  useViewStore.setState({ uuid: '00000000-0000-4000-8000-000000000001', sid: view.id, view, status: 'ready', error: null, stale: false })
  const r = render(<ViewChat />)
  const review = r.container.querySelector('[data-testid="view-proposal-review"]')
  if (review !== null && review.getAttribute('data-open') !== 'true') fireEvent.click(review.querySelector('[data-testid="view-proposal-review-toggle"]')!)
  return r
}
// PL-1083 (2): the line by Approve says only who is recorded as approving; it never claims what Approve keeps or uses (core may refuse).
const noClaim = (el: HTMLElement) => /^Approving records .+ as the person who approved, never as the author of what Olumi read or proposed\.$/.test((el.textContent ?? '').trim())
const radio = (j: number, which: 'use' | 'keep') => screen.getByTestId(`view-reading-${j}-${which}`) as HTMLInputElement
beforeEach(() => {
  posts = []; failNext = 0; refuseNext = 0; afterApproval = null
  useUIStore.setState({ activeOutputTab: 'olumi' } as never)
  setTeamFetch((async (u: unknown, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      posts.push({ path: String(u), body: JSON.parse(String(init!.body)) })
      if (failNext > 0) { failNext--; throw new TypeError('network down') }
      if (refuseNext > 0) { refuseNext--; return new Response('{"error":"That reading is no longer on offer."}', { status: 400 }) }
      served = afterApproval ?? AFTER
      return new Response('{"version":9,"n":2,"receipt":"r"}', { status: 201 })
    }
    return new Response(JSON.stringify(served), { status: 200 })
  }) as unknown as typeof fetch)
})
afterEach(() => { cleanup(); setTeamFetch(null); useViewChat.setState({ busy: false, said: null }); useViewStore.setState({ uuid: null, sid: null, view: null, status: 'none', error: null }) })

describe('choose per reading', () => {
  it('a held first reading with no saved base goes through review and approval', async () => {
    const v = withMarks([ADA])
    show({ ...v, version: null, proposal: { ...v.proposal!, base: null }, model: { ...v.model!, edit_base: null } })
    render(<HeldEditOffer id="first-reading-figure" />)
    expect(screen.queryByRole('button', { name: new RegExp(ASIDE_WORDS.offer) })).toBeNull()
    expect(screen.queryByText(ASIDE_WORDS.confirm)).toBeNull()
    expect(radio(0, 'keep').closest('label')).toHaveTextContent('Keep the original')
    expect(radio(0, 'use').closest('label')).toHaveTextContent('Use Olumi’s reading')
    fireEvent.click(radio(0, 'use'))
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({ path: `/api/proposals/${p0.id}/approve`, body: { base: null, only_readings: ['rd_ada'] } })
    await waitFor(() => expect(screen.queryByTestId('view-chat-proposal')).toBeNull())
  })

  // PL-661 / PL-629 (13 Nov): neither answer is chosen until the person chooses; an unanswered reading is not a refusal. (Was: on "Keep the
  // original" by default, which made an explicit Keep indistinguishable from none, so a carried reading could never be refused: a 409 always.)
  it('each offered reading has a two-way choice, neither chosen until the person chooses; its source words are core\'s, in view; said once that nothing is saved until Approve', () => {
    const { container } = show(withMarks([ADA, PLAIN, CAL]))
    expect(screen.getAllByTestId('view-readings-note')).toHaveLength(1)
    expect(screen.getByTestId('view-readings-note')).toHaveTextContent(READINGS_NOTE)
    expect(READINGS_NOTE).toContain('Nothing is saved until you press Approve')
    for (const j of [0, 2]) {
      expect(radio(j, 'keep').checked, `reading ${j} keep`).toBe(false)
      expect(radio(j, 'use').checked, `reading ${j} use`).toBe(false)
      expect(radio(j, 'keep').closest('label')).toHaveTextContent('Keep the original')
      expect(radio(j, 'use').closest('label')).toHaveTextContent('Use Olumi’s reading')
    }
    expect(container.querySelector('[data-view="proposal.marks.0.title"]')?.textContent).toBe(ADA.title)
    expect(container.querySelector('[data-view="proposal.marks.0.status"]')?.textContent).toBe(ADA.status) // Olumi's reading stays Olumi's, in core's words
    // CONTRAST: a mark that is not a reading has no choice, and nothing on the card says "Refuse".
    expect(screen.queryByTestId('view-reading-1')).toBeNull()
    expect(screen.getByTestId('view-chat-proposal').textContent).not.toMatch(/refuse/i)
  })

  it('an ordinary proposed change plus one chosen reading: Approve sends the reading WITH every line of the proposal, so both are applied; then the screen is core\'s View', async () => {
    show(withMarks([ADA]))
    fireEvent.click(radio(0, 'use'))
    expect(noClaim(screen.getByTestId('view-readings-approve-says'))).toBe(true)
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ path: `/api/proposals/${p0.id}/approve`, body: { base: p0.base, only: p0.changes.map((c) => c.id), only_top: [], only_readings: ['rd_ada'] } })
    // After approval: what core returns (no proposal held), never what the controls were set to.
    await waitFor(() => expect(screen.queryByTestId('view-chat-proposal')).toBeNull())
  })

  it('two readings with different choices: only the chosen one is sent; Approve ticked sends the ticked lines beside it', async () => {
    show(withMarks([ADA, CAL]))
    fireEvent.click(radio(1, 'use'))
    expect([radio(0, 'keep').checked, radio(0, 'use').checked, radio(1, 'keep').checked, radio(1, 'use').checked]).toEqual([false, false, false, true])
    expect(noClaim(screen.getByTestId('view-readings-approve-says'))).toBe(true)
    fireEvent.click(screen.getByTestId('view-change-tick-1'))
    fireEvent.click(screen.getByTestId('view-approve-ticked'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({ base: p0.base, only: [p0.changes[1]!.id], only_top: [], only_readings: ['rd_cal'] })
  })

  it('a top-level field of the proposal goes in `only_top` beside a chosen reading', async () => {
    const changes = [p0.changes[0]!, { ...p0.changes[0]!, top: true, family: 'question', text: '↻ title', detail: '' }]
    show({ ...golden, proposal: { ...p0, changes, marks: [ADA] } })
    fireEvent.click(radio(0, 'use'))
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({ base: p0.base, only: [changes[0]!.id], only_top: [changes[0]!.id], only_readings: ['rd_ada'] })
  })

  it('must not change: approving the whole proposal confirms no reading unless one is chosen (the body is `base` alone, no `only_readings`)', async () => {
    show(withMarks([ADA, CAL]))
    expect(noClaim(screen.getByTestId('view-readings-approve-says'))).toBe(true)
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ path: `/api/proposals/${p0.id}/approve`, body: { base: p0.base } })
  })

  // PL-661 / PL-629: Keep the original, chosen, is the person's refusal of Olumi's reading and is sent as one (`refuse_readings`, by the served
  // id). (Was: a choice taken back sent no reading; core then refused every approval carrying a reading from an earlier message, 13 Nov 15:03Z.)
  it('CATCH: Keep the original, chosen, is sent as that reading\'s refusal, with every line; a reading left unanswered is neither', async () => {
    show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'use')); fireEvent.click(radio(0, 'keep'))
    expect([radio(0, 'keep').checked, radio(0, 'use').checked, radio(1, 'keep').checked, radio(1, 'use').checked]).toEqual([true, false, false, false])
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({ base: p0.base, only: p0.changes.map((c) => c.id), only_top: [], refuse_readings: ['rd_ada'] })
  })

  it('CATCH: one reading used and one kept, Approve ticked: the ticked lines, the use and the refusal, each by its id', async () => {
    show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'keep')); fireEvent.click(radio(1, 'use'))
    fireEvent.click(screen.getByTestId('view-change-tick-1'))
    fireEvent.click(screen.getByTestId('view-approve-ticked'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({ base: p0.base, only: [p0.changes[1]!.id], only_top: [], only_readings: ['rd_cal'], refuse_readings: ['rd_ada'] })
  })

  it('reload before approval: the choices are back to none chosen, as the note says; nothing was sent', () => {
    const first = show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'use'))
    expect(radio(0, 'use').checked).toBe(true)
    first.unmount()
    show(withMarks([ADA, CAL])) // the page read again: the same View from core
    expect([radio(0, 'keep').checked, radio(0, 'use').checked, radio(1, 'keep').checked, radio(1, 'use').checked]).toEqual([false, false, false, false])
    expect(screen.getByTestId('view-readings-note')).toHaveTextContent('a choice you have not approved is not kept if the page is reloaded')
    expect(posts).toHaveLength(0)
  })

  it('after approval the screen is core\'s View, never what the controls were set to: a reading core still offers is back to none chosen, in core\'s words', async () => {
    // Core's answer here: the SAME proposal still held, Ada's reading no longer offered, Cal's still offered and not confirmed (core's words).
    // Both were set to "Use Olumi's reading" before Approve; the screen must show core's state, not those controls.
    afterApproval = { ...golden, proposal: { ...p0, marks: [{ ...CAL, status: 'Olumi’s reading: 3 weeks · not confirmed' }] } }
    const { container } = show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'use')); fireEvent.click(radio(1, 'use'))
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect((posts[0]!.body as { only_readings: string[] }).only_readings).toEqual(['rd_ada', 'rd_cal'])
    await waitFor(() => expect(container.querySelector('[data-view="proposal.marks.0.status"]')?.textContent).toBe('Olumi’s reading: 3 weeks · not confirmed'))
    expect(radio(0, 'keep').checked).toBe(false) // Cal's, now the first mark: not the "use" that was pressed, and no answer of its own
    expect(radio(0, 'use').checked).toBe(false)
    expect(screen.queryByTestId('view-reading-1')).toBeNull() // Ada's reading is no longer offered: core no longer marks it
    expect(noClaim(screen.getByTestId('view-readings-approve-says'))).toBe(true)
    // A page read again later shows the same: the choices live nowhere but core.
    cleanup()
    show(afterApproval)
    expect([radio(0, 'keep').checked, radio(0, 'use').checked]).toEqual([false, false])
  })

  it('a failed write, then retry: the same selection is sent again, unchanged', async () => {
    show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'use'))
    failNext = 1
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    await waitFor(() => expect(useViewChat.getState().busy).toBe(false))
    expect(screen.queryByTestId('view-proposal-said'), 'said in the card, beside the actions').not.toBeNull() // core's or the client's words for the write that did not go through
    expect(radio(0, 'use').checked).toBe(true) // the choice is still on screen for the retry
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]).toEqual(posts[0])
    expect((posts[1]!.body as { only_readings: string[] }).only_readings).toEqual(['rd_ada'])
  })

  it('a retry after the selection changed is refused: nothing is sent, not the old list and not the new one', async () => {
    show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'use'))
    failNext = 1
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    await waitFor(() => expect(useViewChat.getState().busy).toBe(false))
    fireEvent.click(radio(1, 'use')) // the selection is now both readings
    fireEvent.click(screen.getByTestId('view-approve'))
    expect(screen.getByTestId('view-readings-refused')).toHaveTextContent(READINGS_CHANGED)
    expect(screen.getByTestId('view-readings-refused')).toHaveAttribute('role', 'alert')
    await new Promise((r) => setTimeout(r, 20))
    expect(posts).toHaveLength(1)
    // PL-661: choosing Keep for Cal's is an answer too (a refusal), not a return to none, so the selection still differs and is still refused.
    fireEvent.click(radio(1, 'keep'))
    fireEvent.click(screen.getByTestId('view-approve'))
    expect(screen.getByTestId('view-readings-refused')).toHaveTextContent(READINGS_CHANGED)
    await new Promise((r) => setTimeout(r, 20))
    expect(posts).toHaveLength(1)
  })

  it('CONTRAST: a write core refused was not saved, so a changed selection is sent, and nothing claims it may have been saved', async () => {
    show(withMarks([ADA, CAL]))
    fireEvent.click(radio(0, 'use'))
    refuseNext = 1
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    await waitFor(() => expect(useViewChat.getState().busy).toBe(false))
    expect(screen.getByTestId('view-proposal-said').textContent).toBe('That reading is no longer on offer.') // core's own words
    fireEvent.click(radio(0, 'keep')); fireEvent.click(radio(1, 'use'))
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(screen.queryByTestId('view-readings-refused')).toBeNull()
    expect((posts[1]!.body as { only_readings: string[] }).only_readings).toEqual(['rd_cal'])
  })

  it('a proposal core does not support has no Approve, so no choice is offered and nothing says to press Approve', () => {
    show({ ...golden, proposal: { ...p0, marks: [ADA], verdict: { supported: false, text: 'The evidence does not support this change.', asks: null } as never } })
    expect(screen.queryByTestId('view-approve')).toBeNull()
    expect(screen.queryByTestId('view-reading-0')).toBeNull()
    expect(screen.queryByTestId('view-readings-note')).toBeNull()
  })

  it('a different person approving is named as the approver, never as the source: the quoted words stay their writer\'s', () => {
    const { container } = show(withMarks([ADA], 'Bea'))
    expect(screen.getByTestId('view-readings-approve-says')).toHaveTextContent('Approving records Bea as the person who approved, never as the author of what Olumi read or proposed.')
    const reading = screen.getByTestId('view-reading-0')
    expect(reading.textContent).toContain('Ada wrote')
    expect(reading.textContent).not.toContain('Bea')
    expect(container.querySelector('[data-view="proposal.marks.0.title"]')?.textContent).toBe(ADA.title)
  })

  it('ORDER-UI-5 (3), live v4 (s_037fa202ee78, proposal 16): Olumi\'s placeholder offered on request is never said to be read from someone\'s words; core\'s own words for it are under it; Use still confirms it', async () => {
    const live = JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures/live-v4-placeholder-marks.json'), 'utf8')) as Mark[]
    expect(live.map((m) => m.reading?.id), 'precondition: one offered placeholder').toEqual(['time_until_funding_is_secured_per_gbp_month_removed'])
    const { container } = show(withMarks(live, 'Paul'))
    const panel = screen.getByTestId('view-chat-proposal').textContent ?? ''
    for (const never of ['from someone’s words', 'the words Olumi read', 'their writer’s']) expect(panel, never).not.toContain(never)
    expect(container.querySelector('[data-view="proposal.marks.0.title"]')?.textContent).toBe(live[0]!.title)
    expect(container.querySelector('[data-view="proposal.marks.0.status"]')?.textContent).toBe(live[0]!.status)
    fireEvent.click(radio(0, 'use')); fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toMatchObject({ base: p0.base, only_readings: ['time_until_funding_is_secured_per_gbp_month_removed'] })
    expect((posts[0]!.body as { refuse_readings?: unknown }).refuse_readings).toBeUndefined()
  })

  it('ORDER-UI-5 (5): the three action labels are core\'s proposal.actions where core sends them; absent (older core), today\'s words', () => {
    const core = JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures/core-proposal-actions-e4e9a404.json'), 'utf8')).actions as { keep: string; use: string; approve: string }
    const painted = () => [screen.getByTestId('view-reading-0-keep').parentElement!.textContent, screen.getByTestId('view-reading-0-use').parentElement!.textContent, screen.getByTestId('view-approve').getAttribute('aria-label')] // the approve control is an icon: its words are its name
    // core's served value (golden at e4e9a404)
    let r = show({ ...withMarks([ADA]), proposal: { ...withMarks([ADA]).proposal!, actions: core } })
    // The approve control is an icon whose name is its words: core's default word ('Approve') is named in full, any other word of core's is used as sent.
    expect(core.approve, 'fixture: the golden serves the default word').toBe('Approve')
    expect(painted()).toEqual([core.keep, core.use, 'Approve these changes'])
    r.unmount()
    // DERIVED from core's shape, other words: the buttons follow core, never the UI's constants
    const other = { keep: 'Leave it as written', use: 'Take Olumi’s figure', approve: 'Confirm' }
    r = show({ ...withMarks([ADA]), proposal: { ...withMarks([ADA]).proposal!, actions: other } })
    expect(painted()).toEqual([other.keep, other.use, other.approve])
    r.unmount()
    // absent: today's words
    show(withMarks([ADA]))
    expect(painted()).toEqual(['Keep the original', 'Use Olumi’s reading', 'Approve these changes'])
  })

  it('must not change: a proposal with no reading has no choice, no note, and Approve as before', async () => {
    show(withMarks([PLAIN]))
    expect(screen.queryByTestId('view-readings-note')).toBeNull()
    expect(screen.queryByTestId('view-readings-approve-says')).toBeNull()
    fireEvent.click(screen.getByTestId('view-approve'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({ base: p0.base })
  })

  // DL journey (2): Set aside sends the readings the person kept the original for, so a reading carried from an earlier message is settled
  // (core answers 409 to a discard that leaves it unsettled). CONTRAST: none chosen sends none (an unanswered reading is not a refusal).
  it('Set aside with "Keep the original" chosen for one reading sends that reading as refused, and only it; none chosen sends none', async () => {
    show(withMarks([ADA, PLAIN, CAL]))
    fireEvent.click(radio(0, 'keep'))
    fireEvent.click(screen.getByTestId('view-set-aside'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ path: `/api/proposals/${p0.id}/discard`, body: { refuse_readings: ['rd_ada'] } })
    cleanup(); posts = []; useViewChat.setState({ busy: false, said: null })
    show(withMarks([ADA, PLAIN, CAL]))
    fireEvent.click(screen.getByTestId('view-set-aside'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]!.body).toEqual({})
  })

  // PL-1083, the 12:08Z click-through on 452caf7a's held cut13 proposal (core's two marks, served words, fixture from that View).
  describe('PL-1083: the held readings of a stated net effect', () => {
    const held = JSON.parse(readFileSync(path.resolve('src/olumiView/__tests__/fixtures/live-452caf7a-cut13-held-marks.json'), 'utf8')) as Mark[]
    it('(3) core\'s one explanation under both readings is drawn once above them; each row is its own words and its two choices', () => {
      expect(held.map((m) => m.reading?.id), 'precondition: two readings').toEqual(['angel_investors_might_be_able_to_provide_a_small_amount_of_fundi_2', 'approach_angel_investors_for_a_small_quicker_amount_of_funding'])
      expect(held[0]!.title, 'precondition: core serves the same explanation on both').toBe(held[1]!.title)
      const { container } = show(withMarks(held, 'Paul'))
      expect(screen.getAllByTestId('view-readings-title')).toHaveLength(1)
      expect(screen.getByTestId('view-readings-title').textContent).toBe(held[0]!.title)
      for (const j of [0, 1]) {
        const row = screen.getByTestId(`view-reading-${j}`)
        expect(row.hasAttribute('data-reading-row')).toBe(true)
        expect(row.textContent, `row ${j}`).not.toContain(held[0]!.title)
        expect(container.querySelector(`[data-view="proposal.marks.${j}.status"]`)?.textContent).toBe(held[j]!.status)
      }
      // The explanation sits before the first row, not after it.
      expect(screen.getByTestId('view-readings-title').compareDocumentPosition(screen.getByTestId('view-reading-0')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
    it('(3) CONTRAST: readings with different explanations keep each its own beneath it, and none is drawn above', () => {
      const { container } = show(withMarks([ADA, CAL]))
      expect(screen.queryByTestId('view-readings-title')).toBeNull()
      expect(container.querySelector('[data-view="proposal.marks.0.title"]')?.textContent).toBe(ADA.title)
      expect(container.querySelector('[data-view="proposal.marks.1.title"]')?.textContent).toBe(CAL.title)
    })
    it('(2) the line by Approve never says what Approve keeps or uses, whatever is chosen (none, one, both)', () => {
      show(withMarks(held, 'Paul'))
      const says = () => screen.getByTestId('view-readings-approve-says')
      expect(noClaim(says())).toBe(true)
      fireEvent.click(radio(1, 'use')); expect(noClaim(says())).toBe(true)
      fireEvent.click(radio(0, 'use')); expect(noClaim(says())).toBe(true)
      expect(says().textContent).not.toMatch(/keeps the original|uses Olumi/)
    })
    it('(5) DL 12:5xZ: the short label stays, so the actions keep to their rows; it counts ticked change lines, not the readings chosen', () => {
      show(withMarks(held, 'Paul'))
      fireEvent.click(radio(0, 'use')); fireEvent.click(radio(1, 'use'))
      expect(screen.getByTestId('view-approve-ticked')).toHaveAttribute('aria-label', 'Approve ticked · 0')
      fireEvent.click(screen.getByTestId('view-change-tick-1'))
      expect(screen.getByTestId('view-approve-ticked')).toHaveAttribute('aria-label', 'Approve ticked · 1')
    })
  })
})
