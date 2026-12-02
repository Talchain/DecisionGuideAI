/** V12 details panel: core's own words for the item, only the edits core takes (each through the one form and its route), no "Take out of comparison" (no core route). */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ToastProvider } from '../../../../canvas/ToastContext'
import { setPagePerson, setTeamFetch } from '../../../../olumiCore/team/api'
import { LaneEditingLayer } from '../LaneEditingLayer'
import { useLaneInspector } from '../inspectorStore'
import { linkIdOf } from '../../../layout'
import type { ViewCard, ViewLink } from '../../../client'
import { SAVED_NOT_SHOWN } from '../../../FigureEdit'
import { useViewStore } from '../../../store'
import { SimpleFace } from '../../SimpleFace'
import { SID, approved, install, uninstall, type Stub } from './harness'

let stub: Stub
// Surfaces step 5: the lane's panel (a figure, a risk's size and a link's strength are changed in its Value row); the older look's panel keeps its buttons (oneFigureEditor.spec.tsx S5-C2).
beforeEach(() => { vi.stubEnv('VITE_OLUMI_CORE', '1'); stub = install() })
afterEach(() => { cleanup(); uninstall(); setPagePerson(null); vi.unstubAllEnvs(); useLaneInspector.setState({ current: null }) })
// The layer draws the details panel and the one small form its buttons open (in the panel's place: one thing open at a time).
const mount = () => render(<ToastProvider><LaneEditingLayer /></ToastProvider>)

describe('details panel', () => {
  // Surfaces step 5: the risk's and the link's size is changed in the panel's Value row (the one place), not by a button that opens the small form.
  it('a risk card: its Value row posts /size, no second Set button, and nothing offers to take it out of comparison', async () => {
    useLaneInspector.getState().open({ kind: 'card', id: 'slow_ramp' })
    mount()
    expect(screen.getByTestId('lane-inspector-title')).toHaveTextContent('Slow ramp')
    expect(screen.queryByTestId('lane-inspector-figure')).toBeNull()
    expect(screen.queryByText(/take out of comparison/i)).toBeNull()
    expect(screen.queryByTestId('lane-inspector-size'), 'the Value row is the one place').toBeNull()
    fireEvent.change(screen.getByTestId('inspector-figure-chance'), { target: { value: '20%' } })
    fireEvent.click(screen.getByTestId('inspector-figure-set'))
    await waitFor(() => expect(stub.posts()).toHaveLength(1))
    expect(stub.posts()[0]!.path).toBe(`/api/scenarios/${SID}/size`)
    expect(stub.posts()[0]!.body).toMatchObject({ record: 'slow_ramp', chance: '20%' })
  })
  it('a link: its strength is edited through /size and its removal is core\'s remove', () => {
    const model = approved().model!
    const i = model.links.findIndex((l) => l.size?.edit != null)
    useLaneInspector.getState().open({ kind: 'link', id: linkIdOf(model, i) })
    mount()
    expect(screen.getByTestId('lane-inspector-strength')).toHaveTextContent('no strength yet')
    expect(screen.getByTestId('inspector-figure-typed'), 'the strength is changed in the Value row').toBeInTheDocument()
    expect(screen.queryByTestId('lane-inspector-size')).toBeNull()
    expect(screen.getByTestId('lane-inspector-remove-link')).toBeInTheDocument()
  })

  function confidenceView(fields: Partial<ViewLink> = {}) {
    const v = approved()
    const model = v.model!
    const i = model.links.findIndex((link) => link.size?.edit != null)
    const { size: _size, confidence_edit: _edit, ...link } = model.links[i]!
    model.links[i] = {
      ...link, confidence: 'likely', remove: null,
      causal: { ...link.causal!, author: { by: 'person', text: 'Originally contributed by Ada', title: 'Ada observed this in last year’s pilot' } },
      ...fields,
    }
    useViewStore.setState({ view: v })
    useLaneInspector.getState().open({ kind: 'link', id: linkIdOf(model, i) })
    return { v, i }
  }

  it.each([{}, { confidence_edit: null }])('hides the confidence row when the edit offer is %j', (fields) => {
    confidenceView(fields)
    mount()
    expect(screen.getByTestId('lane-inspector')).toBeInTheDocument()
    expect(screen.queryByTestId('lane-link-confidence')).not.toBeInTheDocument()
  })

  it('hides the confidence row when the edit base is unavailable even with an offer', () => {
    const { v } = confidenceView({ confidence_edit: { record: 'influence' } })
    useViewStore.setState({ view: { ...v, model: { ...v.model!, edit_base: null } } })
    mount()
    expect(screen.getByTestId('lane-inspector')).toBeInTheDocument()
    expect(screen.queryByTestId('lane-link-confidence')).not.toBeInTheDocument()
  })

  it('posts the confidence on the served record, then draws Core’s re-read', async () => {
    const record = 'INFLUENCE Record / 12'
    const { v, i } = confidenceView({ confidence_edit: { record } })
    const read = { ...v, model: { ...v.model!, links: v.model!.links.map((l, j) => j === i ? { ...l, confidence: 'unsure' } : l) } }
    const fetch = vi.fn(async (url: string, init?: RequestInit) => new Response(JSON.stringify(
      url === '/api/me' ? { me: { id: v.you_id } } : init?.method === 'POST' ? { version: 9, n: 3, receipt: 'confidence:9' } : read,
    ), { status: init?.method === 'POST' ? 201 : 200 }))
    setTeamFetch(fetch as unknown as typeof globalThis.fetch)
    mount()
    const trigger = screen.getByRole('button', { name: 'How sure are you of this link?' })
    expect(trigger).toHaveAttribute('data-testid', 'lane-link-confidence-value')
    expect(trigger).toHaveAccessibleDescription('Likely')
    fireEvent.click(trigger)
    const menu = within(screen.getByRole('menu', { name: 'How sure are you of this link?' }))
    expect(menu.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual(['Likely', 'Unsure', 'Don’t know'])
    fireEvent.click(menu.getByRole('menuitemradio', { name: 'Unsure' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'How sure are you of this link?' })).toHaveAccessibleDescription('Unsure'))
    expect(fetch.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['GET', '/api/me'], ['POST', `/api/scenarios/${SID}/links/confidence`], ['GET', `/api/scenarios/${SID}/view?schema=3`],
    ])
    expect(JSON.parse(String(fetch.mock.calls[1]![1]?.body))).toEqual({ base: v.model!.edit_base, record, confidence: 'unsure', op: expect.any(String) })
  })

  it('shows the save warning while a failed re-read makes the View stale and hides the confidence control', async () => {
    const { v } = confidenceView({ confidence_edit: { record: 'influence' } })
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/me') return new Response(JSON.stringify({ me: { id: v.you_id } }))
      if (init?.method === 'POST') return new Response('{"version":9,"n":3,"receipt":"confidence:9"}', { status: 201 })
      return new Response('{"error":"The View is unavailable."}', { status: 503 })
    })
    setTeamFetch(fetch as unknown as typeof globalThis.fetch)
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'How sure are you of this link?' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Unsure' }))

    const alert = await within(screen.getByTestId('lane-inspector')).findByRole('alert')
    expect(alert.textContent).toBe(SAVED_NOT_SHOWN)
    expect(useViewStore.getState().stale).toBe(true)
    expect(screen.queryByTestId('lane-link-confidence-value')).toBeNull()
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/me', `/api/scenarios/${SID}/links/confidence`, `/api/scenarios/${SID}/view?schema=3`,
    ])
  })

  it('shows Core’s confidence refusal verbatim and keeps the served links[].confidence value', async () => {
    const { v } = confidenceView({ confidence_edit: { record: 'influence' } })
    const words = 'That link’s confidence cannot be changed.'
    stub.answer = { status: 400, body: { error: words } }
    mount()
    const trigger = screen.getByRole('button', { name: 'How sure are you of this link?' })
    expect(trigger).toHaveAccessibleDescription('Likely')
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Unsure' }))

    const alert = await within(screen.getByTestId('lane-inspector')).findByRole('alert')
    expect(alert.textContent).toBe(words)
    expect(screen.getByTestId('lane-link-confidence-value')).toHaveAccessibleDescription('Likely')
    expect(useViewStore.getState().view).toBe(v)
    expect(stub.calls.map(({ path }) => path)).toEqual(['/api/me', `/api/scenarios/${SID}/links/confidence`])
    expect(stub.posts()[0]!.body).toMatchObject({ confidence: 'unsure' })
  })

  it.each([false, true])('shows the confidence author beside the value and keeps the contribution (Olumi %s)', async (olumi) => {
    const name = olumi ? 'Olumi' : 'Bea'
    confidenceView({ confidence_edit: { record: 'influence' }, confidence_by: { name, olumi } })
    mount()
    const value = screen.getByTestId('lane-link-confidence-value')
    const author = screen.getByTestId('lane-link-confidence-by')
    expect(value.parentElement).toContainElement(author)
    expect(author).toHaveTextContent(`Set by ${name}`)
    expect(author.querySelector('[data-olumi-mark]') !== null).toBe(olumi)
    const contribution = screen.getByTestId('lane-inspector-source')
    expect(contribution).toHaveTextContent('Originally contributed by Ada')
    fireEvent.pointerEnter(contribution)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Ada observed this in last year’s pilot')
    expect(screen.getByTestId('lane-link-confidence')).not.toHaveTextContent(/chance|switch.point|size/i)
  })
  it('while Olumi\'s change is held the Value row cannot save, says why in core\'s words, and nothing is sent', () => {
    useViewStore.setState({ view: { ...approved(), model: { ...approved().model!, edit_base: null } } as never })
    useLaneInspector.getState().open({ kind: 'card', id: 'slow_ramp' })
    mount()
    fireEvent.change(screen.getByTestId('inspector-figure-chance'), { target: { value: '20%' } })
    expect(screen.getByTestId('inspector-figure-set')).toBeDisabled()
    expect(screen.getByTestId('inspector-figure-held')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('inspector-figure-set'))
    expect(screen.queryByTestId('lane-edit-form')).toBeNull()
    expect(stub.posts()).toHaveLength(0)
  })
  // Keep the figure’s explicit attribution visible, with supporting detail folded.
  describe('C6 core\'s provenance sentence prints once', () => {
    const SAID = 'Olumi estimated this from the two sources you gave'
    const withCard = (over: Record<string, unknown>) => {
      const v = approved(), m = v.model!
      const q = { ...m.cards.find((c) => c.family === 'quantity')!, id: 'est', heading: 'Estimate', olumi: { glyph: 'O', title: SAID }, author: { by: 'person', text: 'Yours', title: 'Yours' },
        figure: { text: '5,000', title: 'A figure', edit: null }, ...over }
      useViewStore.setState({ view: { ...v, model: { ...m, cards: [...m.cards, q] } } as never })
    }
    const times = (el: Element, w: string): number => el.textContent!.split(w).length - 1
    it('keeps the source visible and keeps supporting detail folded', () => {
      withCard({ detail: 'A card with its own account.' })
      useLaneInspector.getState().open({ kind: 'card', id: 'est' })
      mount()
      const box = screen.getByTestId('lane-inspector')
      expect(screen.getByTestId('lane-inspector-value-source')).toHaveTextContent(SAID)
      expect([times(box, SAID), screen.queryByTestId('lane-inspector-source')]).toEqual([1, null])
      cleanup(); useLaneInspector.setState({ current: null })
      withCard({ detail: `${SAID}. More.`, figure: { text: '5,000', title: 'A figure', edit: null } })
      useLaneInspector.getState().open({ kind: 'card', id: 'est' })
      mount()
      expect(screen.getByTestId('lane-inspector-value-source')).toHaveTextContent(SAID)
      expect(screen.getByTestId('lane-inspector-from').querySelector('button')).toHaveAttribute('aria-expanded', 'false')
    })
    it('pinned: the figure\'s own sentence is not printed again when the detail already holds it', () => {
      withCard({ detail: 'It is A figure, as given.' })
      useLaneInspector.getState().open({ kind: 'card', id: 'est' })
      mount()
      expect(screen.queryByTestId('lane-inspector-figure-said'), 'the detail holds it').toBeNull()
      cleanup(); useLaneInspector.setState({ current: null })
      withCard({ detail: 'Something else.' })
      useLaneInspector.getState().open({ kind: 'card', id: 'est' })
      mount()
      expect(screen.getByTestId('lane-inspector-figure-said'), 'CONTRAST: a sentence the detail does not hold is drawn').toHaveTextContent('A figure')
    })
  })
  describe('a card with a held proposal', () => {
    const changeTitle = 'An invented change\nvalue 10 → 12'
    const author = { by: 'person' as const, text: 'Ana’s figure', title: 'Set by Ana' }
    const figureEdit = { prompt: 'New figure for pending estimate', ask: 'Enter an annual amount.' }
    const withCard = (change?: { glyph: string; title: string; kind: 'added' | 'changed' } | null) => {
      const v = approved(), m = v.model!
      const q: ViewCard = {
        ...m.cards.find((c) => c.family === 'quantity')!,
        id: 'pending_est',
        heading: 'Pending estimate',
        figure: { text: '£12,000/year', title: 'An invented figure', edit: figureEdit },
        author,
        change: change ?? null,
      }
      if (change === undefined) Reflect.deleteProperty(q, 'change')
      useViewStore.setState({ view: { ...v, model: { ...m, cards: [...m.cards, q] } } })
      return q
    }

    const expectEditorAndAuthor = () => {
      // GRAPH-EDITING-v2.md:22 — the editable field and its authorship stay in the sheet.
      const sheet = within(screen.getByTestId('lane-inspector'))
      expect(sheet.getByTestId('inspector-figure-typed')).toHaveAccessibleName(figureEdit.prompt)
      expect(sheet.getByTestId('lane-inspector-author')).toHaveTextContent(author.text)
    }

    it('shows the change glyph and both title lines in the pinned sheet', () => {
      withCard({ glyph: '↻', title: changeTitle, kind: 'changed' })
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      const pinnedChange = screen.getByTestId('lane-inspector-change')
      expect(pinnedChange, 'the pinned box identifies a changed card').toHaveAttribute('data-change-kind', 'changed')
      expect(pinnedChange.textContent, 'the pinned box shows the glyph and preserves both title lines').toBe(`↻ ${changeTitle}`)
      expectEditorAndAuthor()
    })

    it('shows the addition glyph and title for an added card', () => {
      withCard({ glyph: '+', title: 'An invented addition', kind: 'added' })
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      const change = screen.getByTestId('lane-inspector-change')
      expect(change, 'the box identifies an added card').toHaveAttribute('data-change-kind', 'added')
      expect(change.textContent, 'the box shows the addition glyph and its title').toBe('+ An invented addition')
      expectEditorAndAuthor()
    })

    it('omits the change mark when it is null', () => {
      withCard(null)
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      expect(screen.queryByTestId('lane-inspector-change'), 'a null change produces no change line').toBeNull()
      // GRAPH-EDITING-v2.md:52 — “the sheet drops its repeated header lines but keeps its authorship marks”.
      expect(screen.queryByTestId('lane-inspector-figure')).toBeNull()
      expectEditorAndAuthor()
    })

    it('keeps the title when the change key is absent', () => {
      withCard()
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      expect(screen.queryByTestId('lane-inspector-change'), 'an absent change key produces no change line').toBeNull()
      expect(screen.getByTestId('lane-inspector-title'), 'the older card still shows its title').toHaveTextContent('Pending estimate')
      // GRAPH-EDITING-v2.md:52 — “the sheet drops its repeated header lines but keeps its authorship marks”.
      expect(screen.queryByTestId('lane-inspector-figure')).toBeNull()
      expectEditorAndAuthor()
    })

    it.each([['null', null], ['absent', undefined]] as const)('keeps the figure on the face when change is %s', (_label, change) => {
      const card = withCard(change)
      const { container } = render(<SimpleFace card={card} model={useViewStore.getState().view!.model} noted={false} />)
      expect(within(container).getByTestId(`face-value-${card.id}`)).toHaveTextContent('£12,000/year')
    })
  })
  it('closes when the item is no longer in the model', async () => {
    useLaneInspector.getState().open({ kind: 'card', id: 'gone' })
    mount()
    await waitFor(() => expect(screen.queryByTestId('lane-inspector')).toBeNull())
  })
})
