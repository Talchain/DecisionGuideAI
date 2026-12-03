/** V12 details panel: core's own words for the item, only the edits core takes (each through the one form and its route), no "Take out of comparison" (no core route). */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ToastProvider } from '../../../../canvas/ToastContext'
import { useCanvasStore } from '../../../../canvas/store'
import { LaneEditingLayer } from '../LaneEditingLayer'
import { useLaneInspector } from '../inspectorStore'
import { DETAILS_H } from '../placeBeside'
import { linkIdOf, QUESTION } from '../../../layout'
import type { ViewCard, ViewLink } from '../../../client'
import { useViewStore } from '../../../store'
import { SimpleFace } from '../../SimpleFace'
import { SID, approved, install, uninstall, type Stub } from './harness'
import { causal, disputed, link, questions, restsOn, source, target, worked, worthChecking } from './boardNoteFixtures'

let stub: Stub
// Surfaces step 5: the lane's panel (a figure, a risk's size and a link's strength are changed in its Value row); the older look's panel keeps its buttons (oneFigureEditor.spec.tsx S5-C2).
beforeEach(() => { vi.stubEnv('VITE_OLUMI_CORE', '1'); stub = install() })
afterEach(() => { cleanup(); uninstall(); vi.unstubAllEnvs(); useLaneInspector.setState({ current: null }) })
// The layer draws the details panel and the one small form its buttons open (in the panel's place: one thing open at a time).
const mount = () => render(<ToastProvider><LaneEditingLayer /></ToastProvider>)

describe('details panel', () => {
  describe('card note rows in the pinned Sheet', () => {
    const pin = (patch: Partial<ViewCard> = {}, links: ViewLink[] = []) => {
      const view = approved(), model = view.model!
      const base = model.cards.find((card) => card.family === 'quantity')!
      const from = { ...base, ...source, detail: '', figure: null, worked: undefined, worth_checking: [], disputed: [], ...patch }
      const to = { ...base, id: link.to, heading: target.text, badge: { ...base.badge!, records: ['target-record'] } }
      useViewStore.setState({ view: { ...view, model: { ...model, cards: [from, to], links, question: { ...model.question, text: 'Scenario question' }, questions } } })
      useLaneInspector.getState().open({ kind: 'card', id: from.id })
      mount()
      return within(screen.getByTestId('lane-inspector'))
    }

    const openFold = (sheet: ReturnType<typeof within>, label: string) => {
      const toggle = sheet.getByRole('button', { name: label })
      fireEvent.click(toggle)
      return within(document.getElementById(toggle.getAttribute('aria-controls')!)!)
    }

    it('adds both outgoing effect variants to the connection without repeating its name', () => {
      const edges = useCanvasStore.getState().edges
      useCanvasStore.setState({ edges: [{ id: 'drawn-effect', source: link.from, target: link.to }] })
      try {
        const sheet = pin({}, [
          { ...link, causal },
          { ...link, to: 'target-record', causal: { ...causal, text: '' } },
          { ...link, to: QUESTION, causal: { ...causal, text: 'Core’s effect on the question' } },
        ])
        const connections = within(sheet.getByTestId('lane-inspector-connections'))
        const name = connections.getByText('Target heading', { exact: true })
        const row = within(name.closest('li')!)
        expect(row.getByText('Core’s causal words', { exact: true })).toBeVisible()
        expect(row.getByRole('img', { name: 'Increases' })).toBeVisible()
        expect(connections.getAllByText('Target heading', { exact: true })).toHaveLength(1)
        expect(connections.getByText('Scenario question', { exact: true }).closest('li')).toContainElement(connections.getByText('Core’s effect on the question', { exact: true }))
      } finally {
        cleanup()
        useCanvasStore.setState({ edges })
      }
    })

    it.each([
      ['theirs', ['A person’s figure']],
      ['olumi', ['Olumi']],
      ['mixed', ['A person’s figure', 'Olumi']],
    ] as const)('shows the exact rests-on label with %s attribution', (whose, marks) => {
      const fold = openFold(pin({ rests_on: restsOn(whose) }), 'Rests on')
      expect(fold.getByText('Original label', { exact: true })).toBeVisible()
      expect(fold.getAllByRole('listitem')).toHaveLength(1)
      expect(fold.getAllByRole('img').map((mark) => mark.getAttribute('aria-label'))).toEqual(marks)
    })

    it('shows the exact check, scoped question, and working labels in order', () => {
      const sheet = pin({ worth_checking: worthChecking, worked, disputed })
      const check = openFold(sheet, 'To check')
      expect(check.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Check the source'])
      const openQuestions = openFold(sheet, 'Open questions')
      expect(openQuestions.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Who checked this?'])
      const working = openFold(sheet, 'Working')
      expect(working.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Units per month', 'Contract length', 'Volume'])
      const disputes = openFold(sheet, 'Disputes')
      expect(disputes.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Open dispute'])
    })
  })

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
    it('scrolls the entire sheet when the placed height leaves no room for the open provenance fold', () => {
      let resize = () => {}
      vi.stubGlobal('ResizeObserver', class {
        constructor(private readonly callback: () => void) {}
        observe(element: Element) {
          if (element.getAttribute('data-testid') === 'lane-inspector') resize = this.callback
        }
        disconnect() {}
      })
      try {
        const lastLine = 'The last line of the provenance.'
        withCard({ detail: 'The account starts here.', reason: null, author: { by: 'person', text: 'Yours', title: lastLine } })
        useLaneInspector.getState().open({ kind: 'card', id: 'est' })
        mount()
        const sheet = screen.getByTestId('lane-inspector')
        const fold = screen.getByTestId('lane-inspector-from')
        const actions = screen.getByTestId('lane-inspector-actions')
        fireEvent.click(within(fold).getByRole('button', { name: 'Where this comes from' }))
        expect(within(fold).getByText(lastLine)).toBeVisible()

        const header = screen.getByRole('button', { name: 'Close details' }).parentElement!
        Object.defineProperty(header, 'offsetHeight', { value: 40 })
        Object.defineProperty(actions, 'offsetHeight', { value: 32 })
        let height = 240
        Object.defineProperty(sheet, 'clientHeight', { get: () => height })
        act(resize)
        const body = sheet.querySelector('.overflow-y-auto')
        expect(body).toContainElement(within(fold).getByText(lastLine))
        expect(body).not.toContainElement(actions)

        height = 64
        sheet.style.setProperty(DETAILS_H, `${height}px`)
        act(resize)
        expect(sheet).toHaveClass('overflow-y-auto')
        expect(sheet.querySelector('.overflow-y-auto')).toBeNull()
        expect(sheet).toContainElement(header)
        expect(sheet).toContainElement(within(fold).getByText(lastLine))
        expect(sheet).toContainElement(actions)
        expect(actions).toContainElement(screen.getByTestId('lane-inspector-more'))

        height = 240
        sheet.style.removeProperty(DETAILS_H)
        act(resize)
        expect(sheet.querySelector('.overflow-y-auto')).toBe(body)
        expect(sheet).not.toHaveClass('overflow-y-auto')
      } finally {
        cleanup()
        vi.unstubAllGlobals()
      }
    })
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
    const withCard = (change?: ViewCard['change'], values: ViewCard['values'] = null) => {
      const v = approved(), m = v.model!
      const q: ViewCard = {
        ...m.cards.find((c) => c.family === 'quantity')!,
        id: 'pending_est',
        heading: 'Pending estimate',
        figure: { text: '£12,000/year', title: 'An invented figure', edit: figureEdit },
        author,
        change: change ?? null,
        values,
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

    it('draws the change icon from its kind and preserves both title lines', () => {
      withCard({ glyph: '+', title: changeTitle, kind: 'changed' })
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      const pinnedChange = screen.getByTestId('lane-inspector-change')
      expect(pinnedChange, 'the pinned box identifies a changed card').toHaveAttribute('data-change-kind', 'changed')
      expect(within(pinnedChange).getByTestId('lane-inspector-change-changed-icon')).toHaveAttribute('aria-hidden', 'true')
      expect(pinnedChange.textContent).toBe(changeTitle)
      expectEditorAndAuthor()
    })

    it('draws the addition icon from its kind and preserves its title', () => {
      withCard({ glyph: '↻', title: 'An invented addition', kind: 'added' })
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      const change = screen.getByTestId('lane-inspector-change')
      expect(change, 'the box identifies an added card').toHaveAttribute('data-change-kind', 'added')
      expect(within(change).getByTestId('lane-inspector-change-added-icon')).toHaveAttribute('aria-hidden', 'true')
      expect(change.textContent).toBe('An invented addition')
      expectEditorAndAuthor()
    })

    it('draws a changed icon beside the if-approved title even without a card change', () => {
      const title = 'if approved; now £10,000/year'
      const option = approved().model!.cards.find((c) => c.family === 'option')!
      withCard(null, [{ option: option.id, text: '£12,000/year', p10: 11000, p50: 12000, p90: 13000, if_absent: [], olumi: true, if_approved: { glyph: '↻', title } }])
      useLaneInspector.getState().open({ kind: 'card', id: 'pending_est' })
      mount()
      const mark = screen.getByTestId('lane-inspector-if-approved')
      const icon = within(mark).getByTestId('lane-inspector-if-approved-icon')
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(icon.querySelector('svg')).toHaveAttribute('width', '14')
      expect(mark.textContent).toBe(title)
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
