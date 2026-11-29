/**
 * The Model tab on the core lane (DL 4 Nov, R2): the legacy outline's groups, drawn from core's View, every word core's; a row's press puts
 * its card in front through the canvas's own focus. Fixture: the european View from the wire. Bound by identity (each row by its card id).
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import { tipOf, tipOnFocus } from './tipHelpers'
import { ICONS, duplicateIconIds } from '../look/icons'
import type { View } from '../client'
import { drawKindOf, linkEndHeading, modelGroupsOf } from '../layout'
import { MODEL_OUTLINE_LABELS } from '../ViewModelTab'
import { ViewModelTab } from '../ViewModelTab'
import { MODEL_ROW_LABELS } from '../model/ModelCardRow'
import { useViewStore } from '../store'
import { resetModelTab, useModelTab } from '../model/state'
import { linkEndPath, linkRowOf } from '../model/targets'
import { authorKeyOf } from '../model/premises'
import { registerFocusHelpers } from '../../canvas/utils/focusHelpers'
import { MODEL_GROUP_TITLE, MODEL_TAB_GOAL_GROUP_TITLE } from '../../canvas/domain/vocabulary'

const view: View = JSON.parse(readFileSync(path.resolve('src/olumiView/golden/european.view.json'), 'utf8'))
const model = view.model!
const switchArm = (root: HTMLElement, key: 'plain' | 'expert') => {
  const picker = within(root).getByRole('radiogroup', { name: view.model_words.detail })
  return within(picker).getByRole('radio', { name: view.model_words[key] })
}
beforeEach(() => useViewStore.setState({ view }))
afterEach(() => { cleanup(); useViewStore.setState({ view: null }); try { localStorage.clear() } catch { /* none */ } resetModelTab() })

describe('the Model tab, from the View', () => {
  it('the legacy groups in order; each card in the group its canvas kind says, assumptions and conditions in none', () => {
    const groups = modelGroupsOf(model)
    expect(groups.map((g) => g.title)).toEqual([MODEL_TAB_GOAL_GROUP_TITLE, MODEL_GROUP_TITLE.options, MODEL_GROUP_TITLE.factors, MODEL_GROUP_TITLE.outcomesRisks])
    const where = new Map(groups.flatMap((g) => g.cards.map((c) => [c.id, g.id] as const)))
    for (const c of model.cards) {
      const kind = drawKindOf(c, model)
      const want = c.family === 'assumption' || c.family === 'condition' ? undefined
        : kind === 'goal' || kind === 'constraint' ? 'goal' : kind === 'option' ? 'options' : kind === 'factor' ? 'factors' : 'outcomes-risks'
      expect(where.get(c.id), c.id).toBe(want)
    }
    expect(groups.find((g) => g.id === 'options')!.cards.map((c) => c.id)).toEqual(['broader_entry', 'single_country_test', 'no_new_european_entry'])
  })

  it('drawn: the question, each card\'s heading and figure in core\'s words, every link from its card to its card', () => {
    const c = render(<ViewModelTab model={model} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    expect(c.querySelector('[data-view="model.question.text"]')?.textContent).toBe(model.question.text)
    for (const card of modelGroupsOf(model).flatMap((g) => g.cards)) {
      const row = c.querySelector(`[data-model-row="${card.id}"]`)!
      expect(row.querySelector(`[data-view="${card.id}.heading"]`)?.textContent, card.id).toBe(card.heading)
      if (card.figure !== null) expect(row.querySelector(`[data-view="${card.id}.figure.text"]`)?.textContent, card.id).toBe(card.figure.text)
    }
    const links = c.querySelectorAll('[data-model-link]')
    expect(links.length).toBe(model.links.length)
    model.links.forEach((l, i) => expect(links[i]!.textContent, `links.${i}`).toContain(`${linkEndHeading(model, l.from)} → ${linkEndHeading(model, l.to)}`))
    // CONTRAST: an assumption is not listed
    const assumption = model.cards.find((x) => x.family === 'assumption')!
    expect(c.querySelector(`[data-model-row="${assumption.id}"]`)).toBeNull()
  })

  it('catch (Model-tab port contract, 7 Nov): each aim and limit carries its target in core\'s words, Olumi\'s mark only where core gives one; a card with no target draws none', () => {
    const real = (JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/real/european-22cards.view3.json'), 'utf8')) as View).model!
    const c = render(<ViewModelTab model={real} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    const bounded = real.cards.filter((k) => k.bound !== null)
    expect(bounded.map((k) => k.family).sort()).toEqual(['goal', 'limit', 'limit'])
    for (const card of bounded) {
      const row = c.querySelector(`[data-model-row="${card.id}"]`)!
      expect(row.querySelector(`[data-view="${card.id}.bound.text"]`)?.textContent, card.id).toBe(card.bound!.text)
      expect(row.querySelector(`[data-view="${card.id}.bound.olumi.glyph"]`)?.textContent ?? null, card.id).toBe(card.bound!.olumi?.glyph ?? null)
    }
    expect(bounded.some((k) => k.bound!.olumi !== null) && bounded.some((k) => k.bound!.olumi === null)).toBe(true) // both kinds exercised
    const plain = real.cards.find((k) => k.bound === null && c.querySelector(`[data-model-row="${k.id}"]`) !== null)!
    expect(c.querySelector(`[data-model-row="${plain.id}"] [data-view$=".bound.text"]`)).toBeNull() // CONTRAST
  })

  it('a row\'s press puts its card in front, through the canvas\'s focus, by its id', () => {
    const focus = vi.fn()
    const off = registerFocusHelpers(focus, () => undefined)
    const c = render(<ViewModelTab model={model} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    fireEvent.click(c.querySelector('[data-model-row="customers"]')!)
    expect(focus).toHaveBeenCalledWith('customers')
    off()
  })
})

// The previous PoC's outline (Paul, 6 Nov side-by-side: every item expanded, no colours, no filter): the question above five closed
// headings, each with its kind's canvas shape in its family colour and its count; "Expand all" opens them; a filter opens what matches.
describe('the Model tab reads as the previous PoC\'s outline', () => {
  it('catch: closed on open, each heading its shape, colour and count; Expand all opens every group; a filter narrows by heading', () => {
    const { container: c, getByTestId, getByText } = render(<ViewModelTab model={model} />)
    expect(getByTestId('view-model-tab')).toHaveAttribute('data-ds', 'panel-tool')
    expect(c.querySelector('h3')?.textContent).toBe(MODEL_OUTLINE_LABELS.title)
    expect(c.querySelector('[data-testid="view-model-question"] [data-view="model.question.text"]')?.textContent).toBe(model.question.text)
    expect(c.querySelectorAll('[data-model-row]').length).toBe(0) // closed on open
    const groups = modelGroupsOf(model)
    for (const g of groups) {
      if (g.cards.length === 0 && g.id !== 'goal') continue
      const toggle = c.querySelector(`[data-model-group-toggle="${g.id}"]`)!
      expect(toggle.getAttribute('aria-expanded'), g.id).toBe('false')
      expect(toggle).toHaveAccessibleName(`${g.title} ${g.cards.length + (g.id === 'goal' ? 1 : 0)}`)
    }
    for (const group of c.querySelectorAll('[data-model-group]')) expect(group).toHaveAttribute('data-ds', 'panel-section')
    expect(c.querySelector('[data-model-group-toggle="options"] rect')?.getAttribute('fill')).toBe('var(--option)')
    expect(c.querySelector('[data-model-group-toggle="factors"] circle')?.getAttribute('fill')).toBe('var(--factor)')
    expect(c.querySelector('[data-model-group-toggle="goal"] polygon')?.getAttribute('fill')).toBe('var(--goal)')
    expect(c.querySelector('[data-model-group-toggle="relationships"]')).toHaveAccessibleName(`${MODEL_GROUP_TITLE.relationships} ${model.links.length}`)
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    expect(c.querySelectorAll('[data-model-row]').length).toBe(groups.reduce((n, g) => n + g.cards.length, 0))
    expect(c.querySelector('[data-testid="view-model-toggle-all"]')?.textContent).toBe(MODEL_OUTLINE_LABELS.collapse)
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    expect(c.querySelectorAll('[data-model-row]').length).toBe(0)
    // A filter: one option's heading opens its group with that row alone; words nothing carries say so.
    const option = groups.find((g) => g.id === 'options')!.cards[0]!
    fireEvent.change(c.querySelector('[data-testid="view-model-filter"]')!, { target: { value: option.heading.toUpperCase() } })
    expect([...c.querySelectorAll('[data-model-row]')].map((r) => r.getAttribute('data-model-row'))).toEqual([option.id])
    fireEvent.change(c.querySelector('[data-testid="view-model-filter"]')!, { target: { value: 'zzqx no such words' } })
    expect(c.querySelectorAll('[data-model-row]').length).toBe(0)
    expect(getByText(MODEL_OUTLINE_LABELS.none)).toBeVisible()
  })
})

// R25 (Paul 7 Nov): the crafted Model tab reinstated. Its row (ModelRowView, MODEL-1), its mark (ValueProvenanceMark) and its Insights
// disclosure (FactorInsights), every word core's, bound by identity: each premise by its card id and its place in `premises`.
describe('the crafted Model tab, from the View', () => {
  const open = () => { const c = render(<ViewModelTab model={model} />).container; fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!); return c }

  it('catch (Expert): a card\'s premises sit behind its own closed disclosure, each in core\'s words under core\'s key word for its glyph; a card with none has none', () => {
    const focus = vi.fn()
    const off = registerFocusHelpers(focus, () => undefined)
    useModelTab.getState().setExpert(true)
    const c = open()
    const card = model.cards.find((k) => k.id === 'broader_entry')!
    expect(card.premises.length).toBeGreaterThan(1)
    const toggle = c.querySelector<HTMLButtonElement>(`[data-model-premises-toggle="${card.id}"]`)!
    expect(toggle.textContent).toBe(`${MODEL_ROW_LABELS.restsOn}${card.premises.length}`)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(c.querySelector(`[data-view="${card.id}.premises.0.text"]`)).toBeNull() // closed by default
    expect(c.querySelector(`[data-model-row="${card.id}"]`)!.contains(toggle)).toBe(false) // never inside the row's button
    fireEvent.click(toggle)
    expect(focus).not.toHaveBeenCalled() // opening it does not move the canvas
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    card.premises.forEach((p, i) => {
      expect(c.querySelector(`[data-view="${card.id}.premises.${i}.text"]`)?.textContent, `premise ${i}`).toBe(p.text)
      const heading = c.querySelector(`[data-view-premise="${card.id}.premises.${i}"]`)!.closest('div')!.querySelector('[data-view-key]')
      const entry = model.key.find((k) => k.glyph === p.glyph)!
      expect(heading?.getAttribute('data-view-key'), `premise ${i}`).toBe(entry.id)
      expect(heading?.textContent, `premise ${i}`).toBe(`${entry.glyph} ${entry.text}`)
    })
    // CONTRAST: a card that rests on nothing draws no disclosure.
    const bare = model.cards.find((k) => k.id === 'starting_customers')!
    expect(bare.premises).toEqual([])
    expect(c.querySelector(`[data-model-row="${bare.id}"]`)).not.toBeNull()
    expect(c.querySelector(`[data-model-premises-toggle="${bare.id}"]`)).toBeNull()
    off()
  })

  it('Plain keeps the premises one press away, each with its glyph and core\'s words, without the Expert headings', () => {
    expect(useModelTab.getState().expert).toBe(false) // Plain on a first visit
    const c = open()
    const card = model.cards.find((k) => k.id === 'broader_entry')!
    fireEvent.click(c.querySelector(`[data-model-premises-toggle="${card.id}"]`)!)
    card.premises.forEach((p, i) => {
      const item = c.querySelector(`[data-view-premise="${card.id}.premises.${i}"]`)!
      expect(item.querySelector(`[data-view="${card.id}.premises.${i}.text"]`)?.textContent, `premise ${i}`).toBe(p.text)
      // ED-12: core's Olumi mark, where core sends one, follows the text at its own path (never inside the text's element).
      const mark = p.olumi ?? null
      expect(item.textContent, `premise ${i}`).toBe(mark === null ? `${p.glyph}${p.text}` : `${p.glyph}${p.text} ${mark.glyph}`)
      expect(item.querySelector(`[data-view="${card.id}.premises.${i}.olumi.glyph"]`)?.textContent ?? null, `premise ${i}`).toBe(mark === null ? null : mark.glyph)
    })
    expect(c.querySelector(`[data-model-premises="${card.id}"] [data-view-key]`)).toBeNull() // CONTRAST: no Expert headings
  })

  it('catch: Olumi\'s mark sits on the figure it marks, once, with core\'s hover; an unmarked figure carries none; the key names only marks on screen', () => {
    const c = open()
    const marked = model.cards.find((k) => k.figure !== null && k.olumi !== null)!
    const glyphs = c.querySelectorAll(`[data-view="${marked.id}.olumi.glyph"]`)
    expect(glyphs.length).toBe(1)
    expect(glyphs[0]!.textContent).toBe(marked.olumi!.glyph)
    expect(glyphs[0]!.getAttribute('aria-label')).toBe(marked.olumi!.title)
    expect(glyphs[0]!.parentElement!.querySelector(`[data-view="${marked.id}.figure.text"]`)).not.toBeNull() // beside its figure
    const unmarked = model.cards.find((k) => k.figure !== null && k.olumi === null)!
    // CONTRAST: absence drawn as absence. Olumi's mark only: the golden now carries `author` on every card (core a62f0899 on), so a person's figure
    // draws its own icon (role img, `data-view-author`, bound on the wire in the author test below), never Olumi's glyph.
    expect(c.querySelector(`[data-model-row="${unmarked.id}"] [data-view="${unmarked.id}.olumi.glyph"]`)).toBeNull()
    expect(c.querySelector(`[data-model-row="${unmarked.id}"] [data-view-author="${unmarked.id}"]`)?.getAttribute('data-author-by')).toBe('person')
    expect([...c.querySelectorAll('[data-testid="view-model-key"] [data-view-key]')].map((k) => k.textContent)).toEqual(
      model.key.filter((k) => k.id === 'olumi').map((k) => `${k.glyph} ${k.text}`)) // ◆ only: no card here is partly Olumi's
  })

  // The wire: core's own re-pinned golden at wip/summary a62f0899 (src/view/__tests__/golden/bakery.view3.json), which serves
  // `cards[].author`. Every card in the tab is checked by its id: a person's carries the icon named in core's words; Olumi's carries
  // core's ◆ alone; a card core gives no author carries nothing.
  it('wire (core a62f0899): each card says whose it is in core\'s words, a person\'s by its icon, Olumi\'s by core\'s ◆; none, none', async () => {
    const bakery = (JSON.parse(readFileSync(path.resolve('src/olumiView/model/fixtures/bakery-author.core-a62f0899.view3.json'), 'utf8')) as View).model!
    const c = render(<ViewModelTab model={bakery} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    type A = { by: string; text: string; title: string } | null | undefined
    const authorOf = (id: string) => (bakery.cards.find((k) => k.id === id) as unknown as { author: A }).author
    const drawn = [...c.querySelectorAll('[data-model-row]')].map((r) => r.getAttribute('data-model-row')!)
    expect(drawn.length).toBe(bakery.cards.length)
    const seen = new Set<string>()
    for (const id of drawn) {
      const a = authorOf(id), icon = c.querySelector(`[data-view-author="${id}"]`)
      seen.add(a == null ? 'none' : a.by)
      if (a != null && a.by === 'person') {
        // The hover is the one Tip (core's words, then its quote), never a native title.
        expect([icon?.getAttribute('aria-label'), icon?.hasAttribute('title'), icon?.getAttribute('data-author-by')], id).toEqual([a.text, false, 'person'])
        expect(await tipOf(icon as HTMLElement), id).toBe(`${a.text}\n${a.title}`)
      } else {
        expect(icon, id).toBeNull()
        if (a?.by === 'olumi') expect(c.querySelectorAll(`[data-view="${id}.olumi.glyph"]`).length, id).toBe(1)
      }
    }
    expect([...seen].sort()).toEqual(['olumi', 'person']) // both kinds exercised on the wire
    // A party core names is drawn as core names it, never as "the team".
    expect(c.querySelector('[data-view-author="repair_chance"]')?.getAttribute('aria-label')).toBe(authorOf('repair_chance')!.text)
  })

  // ⚠ LABELLED FIXTURE, NOT THE WIRE: core reserves `by: 'brief'` but does not emit it yet (a figure from the brief and one a member typed
  // share one stored origin until the write side records the split). Its words here are invented for the test; replace with a wire View
  // once core emits it. A shape core never sends reads as absent.
  it('FIXTURE (core reserves `brief`): the brief\'s figure carries its own icon in core\'s words; an unreadable author draws nothing', async () => {
    const withAuthor = structuredClone(model)
    const set = (id: string, author: unknown) => { (withAuthor.cards.find((k) => k.id === id) as unknown as { author: unknown }).author = author }
    set('starting_customers', { by: 'brief', text: 'From your brief', title: 'Theirs: “we have about 400 customers today”' })
    set('investment_cap', { by: 'someone', text: 'x', title: 'y' })
    set('customers', { by: 'olumi', text: 'Olumi’s estimate', title: 'Proposed by Olumi' })
    const c = render(<ViewModelTab model={withAuthor} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    const brief = c.querySelector('[data-view-author="starting_customers"]')!
    expect([brief.getAttribute('data-author-by'), brief.getAttribute('aria-label'), brief.hasAttribute('title')]).toEqual(['brief', 'From your brief', false])
    expect(await tipOf(brief as HTMLElement)).toBe('From your brief\nTheirs: “we have about 400 customers today”')
    expect(c.querySelector('[data-view-author="investment_cap"]')).toBeNull() // a shape core never sends: nothing
    expect(c.querySelector('[data-view-author="customers"]')).toBeNull() // Olumi's: core's ◆ alone, drawn once
    expect(c.querySelectorAll('[data-view="customers.olumi.glyph"]').length).toBe(1)
    // The golden gives `customer_target` a person's author: its icon is core's words (identity by id and text).
    expect(c.querySelector('[data-view-author="customer_target"]')?.getAttribute('aria-label')).toBe('The team’s figure')
    // CONTRAST: the same card with no author draws no icon
    cleanup()
    set('customer_target', null)
    const bare = render(<ViewModelTab model={withAuthor} />).container
    fireEvent.click(bare.querySelector('[data-testid="view-model-toggle-all"]')!)
    expect(bare.querySelector('[data-model-row="customer_target"]')).not.toBeNull()
    expect(bare.querySelector('[data-view-author="customer_target"]')).toBeNull()
  })
})

// R25 (Paul's finish line: no cut text). An option with no chance in this model says why in core's words; the Model tab draws them whole.
describe('the Model tab: an option row core gives no chance keeps its words whole', () => {
  it('catch: each none row of core\'s app-launch golden is drawn at its path, whole, with no clamp on it or around it', () => {
    const v: View = JSON.parse(readFileSync(path.resolve('src/olumiView/golden/app-launch.view.json'), 'utf8'))
    const c = render(<ViewModelTab model={v.model!} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    let n = 0
    for (const card of v.model!.cards.filter((k) => k.family === 'option')) {
      card.rows.forEach((r, i) => {
        if (r.kind !== 'none') return
        const words = r.text ?? r.title
        const el = c.querySelector(`[data-view="${card.id}.rows.${i}.${r.text == null ? 'title' : 'text'}"]`)
        expect(el, `${card.id}.rows.${i}`).not.toBeNull()
        expect(el!.textContent).toBe(words)
        for (let a: Element | null = el; a !== null && a !== c; a = a.parentElement) expect(a.className, `${card.id}.rows.${i}`).not.toMatch(/line-clamp|truncate/)
        n++
      })
    }
    expect(n).toBeGreaterThan(2)
  })
})


describe('the Model tab: the question at its head is drawn whole', () => {
  it('catch (R25, no cut text): the question is core\'s words whole, with no clamp on it or around it (the restyle of 3a576eb6 had cut it to two lines)', () => {
    const c = render(<ViewModelTab model={model} />).container
    const q = c.querySelector('[data-testid="view-model-question"] [data-view="model.question.text"]')!
    expect(q.textContent).toBe(model.question.text)
    for (let a: Element | null = q; a !== null && a !== c; a = a.parentElement) expect(a.className).not.toMatch(/line-clamp|truncate/)
  })
})

// UI audit of cc75a10a (7 Nov): the key names only the marks drawn; the deliberate Model-tab changes are bound by identity, so reverting
// either goes red.
describe('the key, and what the Model tab deliberately does not draw', () => {
  const keyTexts = (c: HTMLElement) => [...c.querySelectorAll('[data-testid="view-model-key"] [data-view-key]')].map((k) => k.textContent)
  const olumi = model.key.find((k) => k.id === 'olumi')!

  it('catch: on first open every group is closed and no mark is drawn, so no key; opened, the key names the marks on screen', () => {
    const c = render(<ViewModelTab model={model} />).container
    expect(c.querySelectorAll('[data-model-row]').length).toBe(0)
    expect(c.querySelector('[data-testid="view-model-key"]')).toBeNull()
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    expect(keyTexts(c)).toContain(`${olumi.glyph} ${olumi.text}`)
  })

  it('catch (UI review of ddaedeed): in every state the key is exactly the key of the rows on screen: first open, each group alone, each pair, all open, every heading as a filter', () => {
    // Two Views: the european golden (◆ only) and the hosting wire, where ◐ sits on a Factors row that is not the group's first, so a key
    // read from fewer rows or groups than are drawn (a first row, a first group) or from more (an open group's hidden cards) names the wrong marks.
    const hosting: View = JSON.parse(readFileSync(path.resolve('src/olumiView/fixtures/real/hosting.view3.json'), 'utf8'))
    for (const [name, m, words] of [['european', model, ['customers', 'investment', 'threshold']], ['hosting', hosting.model!, []]] as const) {
      cleanup()
      const c = render(<ViewModelTab model={m} />).container
      const keyIds = () => [...c.querySelectorAll('[data-testid="view-model-key"] [data-view-key]')].map((k) => k.getAttribute('data-view-key'))
      const onScreen = () => {
        const ids = new Set([...c.querySelectorAll('[data-model-row]')].map((r) => r.getAttribute('data-model-row')))
        return m.cards.filter((k) => ids.has(k.id))
      }
      const seen = new Set<string>()
      const holds = (state: string) => {
        const want = authorKeyOf(m, onScreen()).map((k) => k.id)
        expect(keyIds(), `${name}: ${state}`).toEqual(want)
        seen.add(want.join(','))
      }
      const toggle = (id: string) => fireEvent.click(c.querySelector(`[data-model-group-toggle="${id}"]`)!)
      holds('first open')
      const groups = [...c.querySelectorAll('[data-model-group-toggle]')].map((t) => t.getAttribute('data-model-group-toggle')!)
      expect(groups.length).toBeGreaterThan(3)
      for (const id of groups) { toggle(id); holds(`${id} alone`); toggle(id) }
      for (const [x, y] of groups.flatMap((g, i) => groups.slice(i + 1).map((h) => [g, h] as const))) { toggle(x); toggle(y); holds(`${x} with ${y}`); toggle(x); toggle(y) }
      fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
      holds('all open')
      for (const text of [...words, ...m.cards.map((k) => k.heading), 'zzz no such card']) {
        fireEvent.change(c.querySelector('[data-testid="view-model-filter"]')!, { target: { value: text } })
        holds(`filter "${text}"`)
      }
      // CONTRAST: the states differ in the marks they draw, so the rule is exercised, never trivially empty or trivially full.
      expect(seen.has(''), name).toBe(true)
      expect(seen.has('olumi'), name).toBe(true)
      if (name === 'hosting') expect([...seen].some((k) => k.includes('partly_olumi')) && [...seen].some((k) => k === 'olumi')).toBe(true)
    }
  })

  it('catch: a filter that hides every marked card leaves no key; one that shows a marked card brings it back', () => {
    const plain = model.cards.find((k) => k.id === 'starting_customers')!
    const marked = model.cards.find((k) => k.id === 'customers')!
    expect([plain.olumi, marked.olumi?.glyph]).toEqual([null, olumi.glyph])
    const c = render(<ViewModelTab model={model} />).container
    fireEvent.change(c.querySelector('[data-testid="view-model-filter"]')!, { target: { value: plain.heading } })
    expect([...c.querySelectorAll('[data-model-row]')].map((r) => r.getAttribute('data-model-row'))).toEqual([plain.id])
    expect(c.querySelector('[data-testid="view-model-key"]')).toBeNull()
    fireEvent.change(c.querySelector('[data-testid="view-model-filter"]')!, { target: { value: marked.heading } })
    expect(c.querySelector(`[data-model-row="${marked.id}"]`)).not.toBeNull()
    expect(keyTexts(c)).toContain(`${olumi.glyph} ${olumi.text}`)
  })

  it('catch: an option row\'s companion line shows in Plain and in Expert (Olumi\'s part stays visible to be challenged); its timing line only in Expert', () => {
    // ⚠ LABELLED FIXTURE: no golden carries a companion or timing line on a Model-tab option, so one chance row is given both.
    const withLines = structuredClone(model)
    const option = withLines.cards.find((k) => k.family === 'option' && k.rows.some((r) => r.kind === 'chance'))!
    const i = option.rows.findIndex((r) => r.kind === 'chance')
    Object.assign(option.rows[i]!, { companion: 'about 50% without it', companion_title: 'x', timing: 'by month 6', timing_title: 'y' })
    const c = render(<ViewModelTab model={withLines} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    const at = `${option.id}.rows.${i}`
    const line = (what: string) => c.querySelector(`[data-view-row="${at}"] [data-view="${at}.${what}"]`)
    expect(useModelTab.getState().expert).toBe(false)
    expect(line('companion')?.textContent).toBe('about 50% without it')
    expect(line('timing')).toBeNull()
    fireEvent.click(switchArm(c, 'expert'))
    expect(line('companion')?.textContent).toBe('about 50% without it')
    expect(line('timing')?.textContent).toBe('by month 6')
  })

  it('catch: a link\'s label is a mark after its words, on its first line; its strength (Expert) is line 2, outside that line', () => {
    // ⚠ LABELLED FIXTURE: no golden has a labelled link with a strength, so the first labelled link is given one.
    const sized = structuredClone(model)
    const k = sized.links.findIndex((l) => l.label !== '')
    sized.links[k] = { ...sized.links[k]!, effect: { text: '1.5 to 2', title: 'z', figure: 'starting_customers' } }
    const c = render(<ViewModelTab model={sized} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    const line = c.querySelector(`[data-model-link-line="${linkRowOf(sized, k)}"]`)!
    const label = line.querySelector(`[data-view="links.${k}.label"]`)!
    expect(label.textContent).toBe(sized.links[k]!.label)
    // After its words: the label's text follows the link's "to" heading, and nothing of the line follows the label.
    expect(line.textContent!.endsWith(`${linkEndHeading(sized, sized.links[k]!.to)}\u00a0${sized.links[k]!.label}`)).toBe(true)
    expect(c.querySelector(`[data-view="links.${k}.effect.text"]`)).toBeNull() // Plain: the strength is Expert's
    fireEvent.click(switchArm(c, 'expert'))
    const strength = c.querySelector(`[data-view="links.${k}.effect.text"]`)!
    expect(line.isConnected).toBe(true)
    expect(line.contains(strength)).toBe(false)
    expect(strength.className).toContain('block')
    expect(line.compareDocumentPosition(strength) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('the Model tab: every model word carries its View path', () => {
  it('catch (UI audit of 3f7817bd): each link end is drawn at its own path (its card\'s heading, or the question), its words the words there', () => {
    const c = render(<ViewModelTab model={model} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    let n = 0
    model.links.forEach((l, i) => {
      const line = c.querySelector(`[data-model-link-line="${linkRowOf(model, i)}"]`)!
      for (const end of [l.from, l.to]) {
        const path = linkEndPath(model, end)
        expect(path, `links.${i} ${end}`).toBeDefined()
        expect(line.querySelector(`[data-view="${path}"]`)?.textContent, `links.${i} ${end}`).toBe(linkEndHeading(model, end))
        n++
      }
    })
    expect(n).toBe(model.links.length * 2)
    // And in a link's detail, its two ends' actions.
    fireEvent.click(c.querySelector(`[data-model-select="${linkRowOf(model, 0)}"]`)!)
    const l = model.links[0]!
    const detail = c.querySelector(`[data-model-detail="${linkRowOf(model, 0)}"]`)!
    expect(detail.querySelector(`[data-model-action="from"] [data-view="${linkEndPath(model, l.from)}"]`)?.textContent).toBe(linkEndHeading(model, l.from))
    expect(detail.querySelector(`[data-model-action="to"] [data-view="${linkEndPath(model, l.to)}"]`)?.textContent).toBe(linkEndHeading(model, l.to))
  })

  it('Plain | Expert highlights the selected arm and moves selection and focus with arrow keys', () => {
    const c = render(<ViewModelTab model={model} />).container
    const plain = switchArm(c, 'plain')
    const expert = switchArm(c, 'expert')
    for (const arm of [plain, expert]) expect(arm).not.toHaveClass('bg-text-header')
    expect(plain).toHaveClass('bg-panel-hover')
    expect(expert).not.toHaveClass('bg-panel-hover')
    fireEvent.click(expert)
    expect(expert).toHaveClass('bg-panel-hover')
    expect(plain).not.toHaveClass('bg-panel-hover')
    fireEvent.keyDown(expert, { key: 'ArrowLeft' })
    expect(plain).toHaveFocus()
    expect(plain).toBeChecked()
    expect(plain).toHaveAttribute('tabindex', '0')
    expect(expert).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(plain, { key: 'ArrowRight' })
    expect(expert).toHaveFocus()
    expect(expert).toBeChecked()
  })
})

// PANEL SYSTEM (20 Nov, model fixer): the Model tab's hover is the one Tip, its icons are the registry's, its disclosures name what they open, and its
// filled action is the lane's green. Checked by meaning: what a hover says, who can reach it, what a toggle points at.
describe('the Model tab on the panel system', () => {
  const openAll = (expert = false) => {
    if (expert) useModelTab.getState().setExpert(true)
    const c = render(<ViewModelTab model={model} />).container
    fireEvent.click(c.querySelector('[data-testid="view-model-toggle-all"]')!)
    return c
  }

  it('no hover is a native title: every row, mark, premise, link and section, Plain and Expert, a row and a link open', () => {
    for (const expert of [false, true]) {
      const c = openAll(expert)
      const pressed = c.querySelector<HTMLElement>(`[data-model-select="${model.cards.find((k) => k.family !== 'assumption' && k.premises.length > 0)!.id}"]`)
      if (pressed !== null) fireEvent.click(pressed)
      fireEvent.click(c.querySelector(`[data-model-select="${linkRowOf(model, 0)}"]`)!)
      expect([...c.querySelectorAll('[title]')].map((e) => `${e.tagName} ${e.getAttribute('title')}`), `expert ${expert}`).toEqual([])
      cleanup(); resetModelTab()
    }
  })

  it('a card heading is its row\'s one keyboard stop and says core\'s `detail` on focus (CONTRAST: a card core gives no detail says nothing)', async () => {
    const c = openAll()
    const withDetail = model.cards.find((k) => k.detail !== '' && c.querySelector(`[data-model-select="${k.id}"]`) !== null)
    expect(withDetail, 'precondition: the fixture has a card with a detail').toBeDefined()
    const stop = c.querySelector<HTMLElement>(`[data-model-select="${withDetail!.id}"]`)!
    expect(await tipOnFocus(stop)).toBe(withDetail!.detail)
    expect(stop.querySelector('[tabindex]')).toBeNull() // no second stop inside it
  })

  it('a link row says core\'s `title` on its one stop, the line\'s button', async () => {
    const c = openAll()
    const l = model.links.findIndex((x) => x.title !== '')
    expect(l, 'precondition: a link with a title').toBeGreaterThanOrEqual(0)
    const line = c.querySelector<HTMLElement>(`[data-model-link-line="${linkRowOf(model, l)}"]`)!
    expect(await tipOnFocus(line)).toBe(model.links[l]!.title)
  })

  it('core\'s marks are keyboard stops on their own, and not inside a control (the control is then the one stop and says its own words)', async () => {
    const c = openAll()
    const marks = [...c.querySelectorAll<HTMLElement>('[data-view$=".glyph"]')].filter((m) => (m.getAttribute('aria-label') ?? '') !== '')
    expect(marks.length).toBeGreaterThan(0)
    for (const m of marks) {
      const inControl = m.closest('button, [role="button"]') !== null
      expect(m.getAttribute('tabindex') !== null, `${m.getAttribute('data-view')} inside a control: ${inControl}`).toBe(!inControl)
    }
    // Inside the figure's edit button, the pointer's rest on a mark still says core's words for the mark.
    const inButton = marks.find((m) => m.closest('[data-model-value-edit]') !== null)
    if (inButton !== undefined) expect(await tipOf(inButton)).toBe(inButton.getAttribute('aria-label'))
  })

  it('each group toggle controls its own body and Expand all names the open lists', () => {
    const c = render(<ViewModelTab model={model} />).container
    const toggles = [...c.querySelectorAll<HTMLElement>('[data-model-group-toggle]')]
    const all = c.querySelector<HTMLElement>('[data-testid="view-model-toggle-all"]')!
    const bodies = toggles.map((toggle) => {
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      const body = c.querySelector(`[id="${toggle.getAttribute('aria-controls')}"]`)!
      expect(body.parentElement).toBe(toggle.closest('[data-model-group]'))
      expect(body).toHaveAttribute('hidden')
      expect(body.querySelector('ul')).toBeNull()
      return body
    })
    expect([all.getAttribute('aria-expanded'), all.getAttribute('aria-controls')]).toEqual(['false', null])
    fireEvent.click(toggles[0]!)
    expect(bodies[0]).not.toHaveAttribute('hidden')
    expect(all.getAttribute('aria-controls')).toBe(bodies[0]!.querySelector('ul')!.id)
    expect(all.getAttribute('aria-expanded')).toBe('false') // one of several is not all
    fireEvent.click(all)
    expect(all.getAttribute('aria-expanded')).toBe('true')
    const ids = bodies.map((body) => body.querySelector('ul')!.id)
    expect(new Set(ids).size, 'each group its own list').toBe(ids.length)
    for (const id of ids) expect(c.querySelector(`ul[id="${id}"]`), id).not.toBeNull()
    expect(all.getAttribute('aria-controls')!.split(' ').sort()).toEqual([...ids].sort())
  })

  it('the registry holds one glyph per meaning with the Model tab\'s ids in it', () => {
    for (const id of ['model-relationship', 'model-link-from', 'model-link-to', 'model-rename'] as const) expect(ICONS[id], id).toBeDefined()
    expect(duplicateIconIds(ICONS)).toEqual([])
  })
})
