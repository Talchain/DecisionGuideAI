/** V12 details panel: core's own words for the item, only the edits core takes (each through the one form and its route), no "Take out of comparison" (no core route). */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ToastProvider } from '../../../../canvas/ToastContext'
import { setPagePerson } from '../../../../olumiCore/team/api'
import { useCanvasStore } from '../../../../canvas/store'
import type { OlumiAttention } from '../../../../canvas/utils/olumiAttention'
import { useAnswersAsks, useViewChat } from '../../../ViewChat'
import { LaneEditingLayer } from '../LaneEditingLayer'
import { useLaneInspector } from '../inspectorStore'
import { DETAILS_H } from '../placeBeside'
import { linkIdOf, QUESTION } from '../../../layout'
import type { View, ViewCard, ViewLink } from '../../../client'
import { useViewStore } from '../../../store'
import { SimpleFace } from '../../SimpleFace'
import { SID, approved, install, uninstall, type Stub } from './harness'
import { causal, disputed, link, questions, restsOn, source, target, worked, worthChecking } from './boardNoteFixtures'

let stub: Stub
// Surfaces step 5: the lane's panel (a figure, a risk's size and a link's strength are changed in its Value row); the older look's panel keeps its buttons (oneFigureEditor.spec.tsx S5-C2).
beforeEach(() => { vi.stubEnv('VITE_OLUMI_CORE', '1'); stub = install() })
afterEach(() => { cleanup(); uninstall(); setPagePerson(null); vi.unstubAllEnvs(); useLaneInspector.setState({ current: null }) })
// The layer draws the details panel and the one small form its buttons open (in the panel's place: one thing open at a time).
const mount = () => render(<ToastProvider><LaneEditingLayer /></ToastProvider>)

describe('Olumi’s note in a card Sheet', () => {
  const view = approved()
  const a = view.model!.cards.find((card) => card.family === 'option')!
  const b = view.model!.cards.find((card) => card.id !== a.id)!
  const hold: OlumiAttention = {
    nodeIds: [a.id], edgeIds: [], turnId: 'note-turn', modelVersion: null, caveat: null,
    note: { title: 'Check the timing', body: 'How long will training take?', why: ['Training changes the time available for delivery.'] },
  }
  const targetA = { kind: 'card', id: a.id } as const
  const section = () => screen.getByTestId('lane-inspector-note')
  const answer = () => within(section()).getByRole('textbox', { name: 'Your answer' })
  const why = () => within(section()).getByText('Why').closest('details')!

  let canvas: ReturnType<typeof useCanvasStore.getState>
  let chat: ReturnType<typeof useViewChat.getState>
  beforeEach(() => {
    canvas = useCanvasStore.getState()
    chat = useViewChat.getState()
    useViewChat.setState({ busy: false })
    useViewStore.setState({ view: { ...view, model: { ...view.model!, cards: view.model!.cards.map((c) => c.id === a.id
      ? { ...c, worth_checking: worthChecking }
      : c) } } })
    useCanvasStore.setState({
      nodes: [a, b].map((card) => ({ id: card.id, position: { x: 0, y: 0 }, data: { label: card.heading } })),
      olumiAttention: hold,
    })
  })
  afterEach(() => {
    cleanup()
    useCanvasStore.setState({ nodes: canvas.nodes, selection: canvas.selection, olumiAttention: canvas.olumiAttention })
    useViewChat.setState(chat)
  })

  it('puts the live note first in A’s Sheet, immediately before To check', () => {
    useLaneInspector.getState().open(targetA)
    mount()
    expect(section().parentElement?.firstElementChild).toBe(section())
    expect(section().nextElementSibling).toBe(screen.getByTestId('lane-inspector-to-check'))
    expect(within(section()).getByText(hold.note!.title!)).toBeVisible()
    expect(within(section()).getByText(hold.note!.body)).toBeVisible()
  })

  it('shows no note in B’s Sheet while A is held', () => {
    useLaneInspector.getState().open({ kind: 'card', id: b.id })
    mount()
    expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-box-card', b.id)
    expect(screen.queryByTestId('lane-inspector-note')).toBeNull()
    expect(useCanvasStore.getState().olumiAttention).toBe(hold)
  })

  // Independent sends through the same writer must use different words to avoid the duplicate-send window.
  it.each([
    ['B selected', 'Three weeks'],
    ['no selection', 'Four weeks'],
  ] as const)('sends the answer about A with %s', async (selection, words) => {
    function AnswerAsks() { useAnswersAsks(); return null }
    const selected = selection === 'B selected' ? [b.id] : []
    useCanvasStore.getState().selectNodes(selected)
    useLaneInspector.getState().show({ kind: 'details', target: targetA, section: 'note' })
    render(<ToastProvider><AnswerAsks /><LaneEditingLayer /></ToastProvider>)
    expect(section()).toHaveFocus()
    expect([...useCanvasStore.getState().selection.nodeIds]).toEqual(selected)
    fireEvent.change(answer(), { target: { value: words } })
    fireEvent.click(within(section()).getByRole('button', { name: 'Send your answer to Olumi' }))
    await waitFor(() => expect(stub.posts()).toEqual([{
      method: 'POST', path: `/api/scenarios/${SID}/messages`,
      body: { about: a.id, text: words, op: expect.any(String) },
    }]))
    await waitFor(() => expect(useViewChat.getState().busy).toBe(false))
  })

  it('dismisses the hold and note section while leaving the Sheet open', () => {
    useLaneInspector.getState().open(targetA)
    mount()
    fireEvent.click(within(section()).getByRole('button', { name: 'Dismiss note' }))
    expect(useCanvasStore.getState().olumiAttention).toBeNull()
    expect(screen.queryByTestId('lane-inspector-note')).toBeNull()
    expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-box-card', a.id)
  })

  it('resets the answer and Why for a replacement hold on the same card', () => {
    useLaneInspector.getState().open(targetA)
    mount()
    fireEvent.change(answer(), { target: { value: 'My unfinished answer' } })
    const openedWhy = why()
    openedWhy.open = true
    fireEvent(openedWhy, new Event('toggle'))
    expect(answer()).toHaveValue('My unfinished answer')
    expect(why()).toHaveAttribute('open')

    act(() => useCanvasStore.getState().setOlumiAttention({ ...hold, note: { ...hold.note!, body: 'How long did the pilot take?' } }))
    expect(within(section()).getByText('How long did the pilot take?')).toBeVisible()
    expect(answer()).toHaveValue('')
    expect(why()).not.toHaveAttribute('open')
  })
})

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

    it('opens the exact relationship from a card with parallel connections', () => {
      const edges = useCanvasStore.getState().edges
      const links = [
        { ...link, title: 'Direct effect', causal },
        { ...link, title: 'Second effect', causal },
      ]
      const graph = { links }
      useCanvasStore.setState({ edges: links.map(({ from, to }, i) => ({
        id: linkIdOf(graph, i), source: from, target: to,
      })) })
      try {
        const sheet = pin({}, links)
        fireEvent.click(sheet.getByRole('button', { name: 'Inspect link: Second effect' }))
        expect(useLaneInspector.getState().current).toMatchObject({
          kind: 'details',
          target: { kind: 'link', id: linkIdOf(graph, 1) },
        })
        expect(screen.getByTestId('lane-inspector')).toHaveAttribute('data-kind', 'link')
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

describe('a route’s Sheet', () => {
  const fx: View = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/r5/effects.view3.json'), 'utf8'))
  const base = fx.model!.cards.find((c) => c.family === 'goal')!
  const card = (over: Record<string, unknown>): ViewCard => ({
    ...base, olumi: null, bound: null, author: null, premises: [], rests_on: [], rows: [], figure: null, ...over,
  } as ViewCard)
  const OLUMI = { glyph: '◆', title: 'Proposed by Olumi' }
  const route = card({ id: 'opt_a', family: 'option', heading: 'Carry on as now', olumi: OLUMI })
  const mine = card({ id: 'aim_mine', family: 'goal', heading: 'Pay back within 12 months', author: { by: 'person', text: 'Your words', title: '' } })
  const limit = card({ id: 'lim_cap', family: 'limit', heading: 'Spend cap', bound: { text: 'at most £5,000', title: 'at most £5,000', measured: true, olumi: OLUMI }, author: { by: 'person', text: 'Olumi’s wording of what you said', title: '' } })
  const testText = 'One missing input: an answer to ‘How long does training take?’'
  const nextRow = (text: string) => ({ kind: 'none', aim_id: mine.id, text: 'Not calculated', title: 'Not calculated', next_test: text })
  const viewOf = (cards: ViewCard[], over: Record<string, unknown> = {}): View => ({ ...fx, model: { ...fx.model!, cards, ...over } } as View)
  const show = (id: string) => useLaneInspector.getState().show({ kind: 'details', target: { kind: 'card', id }, section: 'check' })
  const pin = (view: View, id = route.id) => {
    stub = install(view)
    useViewStore.setState({ sid: view.id })
    show(id)
    mount()
    return screen.getByTestId('lane-inspector')
  }
  const checks = () => screen.getByTestId('lane-inspector-to-check')
  const changes = () => screen.getByTestId('lane-inspector-connections')

  it('shows the missing-path sentence once in the Sheet for Buy route software', () => {
    const breakEven: View = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/break-even/break-even-approved.view3.json'), 'utf8'))
    const option = breakEven.model!.cards.find((c) => c.heading === 'Buy route software')!
    const sheet = pin(breakEven, option.id)
    expect(within(sheet).getByTestId('lane-inspector-basis')).toHaveTextContent(option.headline!.title)
    expect(sheet.textContent?.match(/Nothing in the model yet says how/g)).toHaveLength(1)
  })

  describe('the served wait editor', () => {
    const wait = {
      id: 'wait_training_hours', text: '‘Effect of X’', title: 'Not sized yet.',
      answer: false, unknown: null, edit: { prompt: 'How many hours?', ask: 'Type the number of hours.' },
    }
    const figure = { text: 'Not sized yet', title: 'Training input still needed' }
    const set = { id: wait.id, lever: 'factor', label: 'Effect of X', figure, whose: 'theirs', author: null } as const
    const option: ViewCard = { ...route, sets: [
      set,
      { id: 'wait_training_hours_extra', lever: 'factor', label: 'Preparation hours', figure, whose: 'theirs', author: null },
    ] }
    const view = viewOf([option], {
      run: { ...fx.model!.run!, waits_on: { head: 'The result is waiting', label: 'Still to size', text: 'Waiting for', items: [wait] } },
    })
    const editLabel = 'Give a figure for Effect of X'

    // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): the matching wait opens in To check while both settings stay in Changes.
    it('offers the matching wait’s editor and leaves both set rows intact as it opens', () => {
      pin(view)
      const toggle = within(checks()).getByRole('button', { name: 'To check' })
      const button = within(checks()).getByRole('button', { name: editLabel })
      expect(within(checks()).getAllByRole('button')).toEqual([toggle, button])
      expect(button).toHaveAttribute('aria-label', editLabel)
      expect(within(button).getByTestId(`sheet-check-glyph-${wait.id}`)).toBeInTheDocument()
      expect(button).toHaveTextContent(/^$/)
      const label = within(changes()).getByText(set.label)
      const row = label.closest('li')!
      const value = within(row).getByText(figure.text)
      const provenance = row.querySelector(`[data-view="${option.id}.sets.0.whose"]`)
      const children = [label, value, provenance]
      expect(Array.from(row.children)).toEqual(children)
      for (const hover of [label, value]) {
        expect(hover).toHaveAttribute('tabindex', '0')
        expect(hover).not.toContainElement(button)
      }
      const unmatched = within(changes()).getByText('Preparation hours').closest('li')!
      expect(unmatched.closest('[data-connections]')).toHaveAttribute('data-connections', 'Changes')
      expect(within(unmatched).queryByRole('button')).toBeNull()

      const waitRow = button.closest('[data-check-wait]')!
      const waitLabel = within(waitRow as HTMLElement).getByText(set.label)
      expect(waitLabel.nextElementSibling).toBe(within(checks()).getByTestId(`sheet-check-give-${wait.id}`))
      fireEvent.click(button)
      const field = within(checks()).getByRole('textbox', { name: wait.edit.prompt })
      expect(field).toHaveFocus()
      const form = field.closest('form')
      expect(form?.parentElement).toBe(waitRow)
      expect(waitLabel.nextElementSibling).toBe(form)
      expect(row).not.toContainElement(field)
      expect(Array.from(row.children)).toEqual(children)
      expect(unmatched).toBeVisible()
    })

    // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): the same wait editor posts by Core’s record id from the Sheet.
    it('posts typed 10 to the record id from Core’s run.waits_on.items[].id', async () => {
      setPagePerson(view.you_id)
      pin(view)
      fireEvent.click(within(checks()).getByRole('button', { name: editLabel }))
      fireEvent.change(within(checks()).getByRole('textbox', { name: wait.edit.prompt }), { target: { value: '10' } })
      fireEvent.click(within(checks()).getByRole('button', { name: 'Set figure' }))
      await waitFor(() => expect(within(checks()).getByRole('button', { name: editLabel })).toBeInTheDocument())
      expect(stub.posts()).toEqual([{
        method: 'POST', path: `/api/scenarios/${view.id}/edit`,
        body: { base: view.model!.edit_base, quantity: wait.id, typed: '10', op: expect.any(String) },
      }])
    })

    it('uses the Sheet’s Value row when it already edits the wait record', () => {
      const withValue = { ...option, id: wait.id, figure: { ...figure, edit: wait.edit }, rows: [nextRow(testText)] } as ViewCard
      pin(viewOf([withValue], { run: view.model!.run }), wait.id)
      expect(screen.getByRole('textbox', { name: wait.edit.prompt })).toBeVisible()
      expect(within(checks()).queryByRole('button', { name: editLabel })).toBeNull()
    })
  })

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): To check is the open first fold, using Core order, with settings and effects in Changes.
  it('shows the served premises, provenance, next test and worth-checking line in one first fold', () => {
    const option = card({
      ...route,
      headline: { state: 'chance', text: 'About 51% chance', rank: 1 },
      sets: [{ id: 's1', lever: 'factor', label: 'People on the team', figure: { text: '2 people', title: '2 people' }, whose: 'olumi', author: 'Olumi’s estimate' }],
      premises: [{ id: 'p1', text: 'Existing capacity', olumi: null, title: 'Team’s figure' },
        { id: 'p2', text: 'Training takes time', olumi: OLUMI, title: 'Olumi’s estimate' }],
      rests_on: [{ id: 'm', label: 'Shared training range', whose: 'mixed', author: 'A shared estimate' },
        { id: 'p1', label: 'Existing capacity', whose: 'theirs', author: 'Team’s figure' }],
      rows: [nextRow(testText)], worth_checking: worthChecking,
    })
    const baseLink: ViewLink = { ...fx.model!.links[0]!, causal: null, effect: null }
    const links: ViewLink[] = [
      { ...baseLink, from: route.id, to: mine.id, role: 'effect', label: 'More cover' },
      { ...baseLink, from: route.id, to: limit.id, role: 'reason', label: 'Unrelated reason' },
      { ...baseLink, from: limit.id, to: route.id, role: 'effect', label: 'Incoming effect' },
    ]
    const emptyRoute = card({ id: 'opt_b', family: 'option', heading: 'Try a pilot' })
    const sheet = pin(viewOf([option, emptyRoute, mine, limit], { links }))
    expect(checks().parentElement!.firstElementChild).toBe(checks())
    const toggle = within(sheet).getByRole('button', { name: 'To check' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(checks().parentElement).toHaveFocus()
    const list = within(within(checks()).getByRole('list'))
    expect(list.getAllByRole('listitem').map((item) => item.textContent))
      .toEqual(['Existing capacity', 'Training takes time', 'Shared training range', testText, 'Check the source'])
    const training = list.getByText('Training takes time')
    expect(training).toHaveAttribute('data-view', 'opt_a.premises.1.text')
    expect(training.closest('li')?.querySelector('[data-olumi-mark]')).toBeInTheDocument()
    const mixed = list.getByText('Shared training range')
    expect(mixed).toHaveAttribute('data-view', 'opt_a.rests_on.m.label')
    expect(mixed.closest('li')?.querySelectorAll('[data-olumi-mark], [data-person-mark]')).toHaveLength(2)
    const existing = list.getByText('Existing capacity')
    expect(existing.closest('li')?.querySelector('[data-person-mark]')).toBeInTheDocument()
    const observation = list.getByText(testText)
    expect(observation).toHaveAttribute('data-view', 'opt_a.rows.0.next_test')
    expect(observation.closest('li')?.querySelector('[data-olumi-mark], [data-person-mark]')).toBeNull()
    expect(sheet).not.toHaveTextContent(/\bPremise\b/i)

    const connected = within(changes())
    expect(connected.getByText('People on the team')).toHaveAttribute('data-view', 'opt_a.sets.0.label')
    expect(connected.getByText('2 people')).toHaveAttribute('data-view', 'opt_a.sets.0.figure.text')
    expect(connected.getByText('People on the team')).toHaveClass('min-w-0', 'break-words')
    expect(connected.getByText('2 people')).toHaveClass('min-w-0', 'break-words')
    expect(changes().querySelector('[data-view="opt_a.sets.0.whose"] [data-olumi-mark]')).toBeInTheDocument()
    expect(changes().querySelectorAll('[data-connected]')).toHaveLength(1)
    expect(connected.getByText(mine.heading)).toBeVisible()
    expect(changes()).not.toHaveTextContent(/More cover|Unrelated reason|Incoming effect/)

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(training).not.toBeVisible()
    act(() => { show(option.id) })
    expect(within(checks()).getByRole('button', { name: 'To check' })).toHaveAttribute('aria-expanded', 'true')
    act(() => { show(emptyRoute.id) })
    expect(screen.queryByTestId('lane-inspector-to-check')).toBeNull()
  })

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): next tests remain attributed by route after the Sheet switches cards.
  it('shows each route’s served next test regardless of chat or floor text', () => {
    const floorText = 'Ask a second team how long the same training takes.'
    const first = fx.chat[0]!
    const turn = {
      ...first, said: 'An example brief.',
      answer: { ...first.answer!, answer: [{ text: `We could check this. ${testText}` }], why: [], lead: undefined,
        next: { ...first.answer!.next, move: 'other_method', label: 'Confirm timing', text: [{ text: 'Ask the team about timing.' }] } },
    } as View['chat'][number]
    const option = card({ ...route, rows: [nextRow(testText), nextRow(floorText), nextRow(testText)] })
    const other = card({ ...route, id: 'opt_b', rows: [nextRow(testText)] })
    pin({
      ...viewOf([option, other]),
      chat: [turn],
      floor: [{ job: 42, at: '2026-12-01T12:00:00Z', by: 'Person', by_id: 'person', said: 'What else?', text: floorText }],
    })
    const firstPanel = checks()
    expect(within(firstPanel).getByText(testText)).toHaveAttribute('data-view', 'opt_a.rows.0.next_test')
    expect(within(firstPanel).getByText(floorText)).toHaveAttribute('data-view', 'opt_a.rows.1.next_test')
    act(() => { show(other.id) })
    expect(firstPanel).not.toBeInTheDocument()
    expect(within(checks()).queryByText(floorText)).toBeNull()
    expect(within(checks()).getByText(testText)).toHaveAttribute('data-view', 'opt_b.rows.0.next_test')
  })

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): distinct served ids keep identical wording and Core’s order across sources.
  it('keeps identical premise text on different records in order by id', () => {
    const sameText = 'Training takes time'
    const option = card({
      ...route,
      premises: [
        { id: 'z-theirs', text: 'A staff member is available', title: 'Staffing', olumi: null },
        { id: 'z-olumi', text: sameText, title: 'First estimate', olumi: OLUMI },
        { id: 'a-olumi', text: sameText, title: 'Second estimate', olumi: OLUMI },
        { id: 'a-theirs', text: 'Training can start in May', title: 'Timing', olumi: null },
      ],
      rests_on: [
        { id: 'z-olumi', label: 'This repeats the premise by id', whose: 'olumi', author: 'First estimate' },
        { id: 'm', label: 'Training sessions are shared', whose: 'mixed', author: 'Shared estimate' },
        { id: 'z-theirs', label: 'A staff member is available', whose: 'theirs', author: 'Staffing' },
        { id: 'a-theirs', label: 'Training can start in May', whose: 'theirs', author: 'Timing' },
      ],
    })
    pin(viewOf([option]))
    const assumptions = within(within(checks()).getByRole('list'))
    expect(assumptions.getAllByText(sameText).map((entry) => entry.getAttribute('data-view')))
      .toEqual(['opt_a.premises.1.text', 'opt_a.premises.2.text'])
    expect(assumptions.getAllByRole('listitem').map((item) => item.textContent))
      .toEqual(['A staff member is available', sameText, sameText, 'Training can start in May', 'Training sessions are shared'])
  })

  // CHANGED BY DESIGN (Frame route → Sheet, Paul 3 Dec): direction and verbatim effect words are visible in Connections, grouped by target.
  it('shows the direction, causal words and effect-title fallback in Changes', () => {
    const causalText = 'More time spent on training reduces the hours available to handle incoming work in the first month.'
    const baseLink: ViewLink = { ...fx.model!.links[0]!, from: route.id, to: mine.id, role: 'effect', causal: null, effect: null }
    const links: ViewLink[] = [
      { ...baseLink, direction: 'raises', causal: {
        sign: 'decreases', of: 'choosing_from', target: mine.heading, disputed: false, author: null, text: causalText,
        strength: { state: 'in_words', figure: null, low: null, likely: null, high: null, unit: null, per: null, share: null, relative_to: null },
      }, effect: { text: 'Unused effect text', title: 'Unused fallback', figure: '2' } },
      { ...baseLink, direction: 'lowers', to: limit.id, label: 'More cover', effect: { text: 'Two extra shifts', title: 'Expected cover', figure: '2' } },
      { ...baseLink, direction: 'depends', to: QUESTION },
      { ...baseLink, direction: undefined, to: mine.id },
    ]
    pin(viewOf([route, mine, limit], { links }))
    const rows = within(changes()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    const [aim, cap, question] = rows.map((row) => within(row))
    expect(aim.getByText(mine.heading)).toBeVisible()
    expect(cap.getByText(limit.heading)).toBeVisible()
    expect(question.getByText(fx.model!.question.text)).toBeVisible()
    const marks = [aim.getByRole('img', { name: 'Increases' }), cap.getByRole('img', { name: 'Decreases' }),
      question.getByRole('img', { name: 'To' }), aim.getByRole('img', { name: 'To' })]
    for (const mark of marks) {
      expect(mark).toHaveClass('flex-none')
      expect(mark.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    }
    expect(aim.getByText(causalText)).toHaveAttribute('data-view', 'links.0.causal.text')
    expect(cap.getByText('Expected cover')).toHaveAttribute('data-view', 'links.1.effect.title')
    expect(changes()).not.toHaveTextContent(/Two extra shifts|More cover|Unused fallback|Unused effect text/)
  })
})
