/**
 * The bakery View supplies two links with effect wording on the line. Their board notes read the causal fields.
 */
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Position, ReactFlowProvider } from '@xyflow/react'
import type { View } from '../client'
import { applied } from '../v12/links/__tests__/applied'
import { ViewLinkEdge } from '../../canvas/edges/ViewLinkEdge'
import { EdgeLabelLayer } from './edgeLabelLayer'
import { focusedLinkOf, useViewFocusLink } from '../canvas'
import { BOARD_NOTE_DELAY } from '../look/Tip'

const model = (JSON.parse(readFileSync(path.resolve('src/olumiView/golden/bakery.view.json'), 'utf8')) as View).model!
afterEach(() => { cleanup(); useViewFocusLink.setState({ id: null }); vi.useRealTimers(); vi.unstubAllEnvs() })
/** The edge with only the props it reads (React Flow passes the rest). */
const Edge = ViewLinkEdge as unknown as (p: Record<string, unknown>) => JSX.Element
// R25 (2A): strength words show while the link is selected (or focused, or an end card active); these rows read a selected link.
const edge = (i: number, selected = true) => render(
  <ReactFlowProvider><EdgeLabelLayer><svg>
    <Edge id={`l${i}`} source={model.links[i]!.from} target={model.links[i]!.to} sourceX={0} sourceY={0} targetX={100} targetY={100}
      sourcePosition={Position.Bottom} targetPosition={Position.Top} data={{ link: model.links[i]!, i }} selected={selected} />
  </svg></EdgeLabelLayer></ReactFlowProvider>,
).container

describe('a link core sizes says its strength on the line', () => {
  const sized = model.links.flatMap((l, i) => (l.effect != null ? [i] : []))
  it('bakery: each effect draws its words and the note reads the causal wording and author', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '1')
    expect(sized.length).toBe(2)
    for (const i of sized) {
      const link = model.links[i]!
      const t = edge(i).querySelector(`[data-view="links.${i}.effect.text"]`)
      expect(t?.textContent, `links.${i}`).toBe(link.effect!.text)
      expect(t?.getAttribute('title'), `links.${i}`).toBeNull()
      vi.useFakeTimers()
      fireEvent.pointerEnter(t!)
      act(() => { vi.advanceTimersByTime(BOARD_NOTE_DELAY) })
      const note = screen.getByTestId('board-note')
      expect(note.querySelector(`[data-view="links.${i}.causal.text"]`)?.textContent).toBe(link.causal!.text)
      expect(note.querySelector(`[data-view="links.${i}.causal.author.text"]`)?.textContent).toBe(link.causal!.author!.text)
      expect(note.querySelector(`[data-view="links.${i}.effect.title"]`)?.textContent).toBe(link.effect!.title)
      vi.useRealTimers()
      cleanup()
    }
  })
  it('the rendering contract: on every golden, every link core sizes draws its effect words', () => {
    let n = 0
    for (const g of ['app-launch', 'bakery', 'european', 'pricing', 'proposal', 's_ce285b3617bb', 'studio']) {
      const m = (JSON.parse(readFileSync(path.resolve('src/olumiView/golden', `${g}.view.json`), 'utf8')) as View).model!
      m.links.forEach((l, i) => {
        if (l.effect == null) return
        n += 1
        const c = render(<ReactFlowProvider><EdgeLabelLayer><svg><Edge id={`l${i}`} source={l.from} target={l.to} sourceX={0} sourceY={0} targetX={100} targetY={100}
          sourcePosition={Position.Bottom} targetPosition={Position.Top} data={{ link: l, i }} selected /></svg></EdgeLabelLayer></ReactFlowProvider>).container
        expect(c.querySelector(`[data-view="links.${i}.effect.text"]`)?.textContent, `${g} links.${i}`).toBe(l.effect.text)
        cleanup()
      })
    }
    expect(n).toBeGreaterThan(0)
  })
  it('R3 (DL 4 Nov: "…week" clipped under a card): the words on a line are in React Flow\'s label layer, above a resting card, never in the edge\'s own SVG under the cards', () => {
    const i = sized[0]!, c = edge(i)
    const t = c.querySelector(`[data-view="links.${i}.effect.text"]`)!
    expect(t.closest('.react-flow__edgelabel-renderer')).not.toBeNull()
    expect(t.closest('svg')).toBeNull()
    expect(Number(applied(t.closest('[data-view-link-words]')!).zIndex), 'the words stand above a resting card by the class').toBeGreaterThan(0)
  })
  it('R25 (plan v3 item 7, Paul\'s 2A): at rest a sized link keeps its sign but not its strength words; selecting it shows them', () => {
    const i = sized[0]!
    expect(edge(i, false).querySelector(`[data-view="links.${i}.effect.text"]`)).toBeNull()
    cleanup()
    expect(edge(i, true).querySelector(`[data-view="links.${i}.effect.text"]`)?.textContent).toBe(model.links[i]!.effect!.text)
  })
  it('catch (DL 7 Nov: words on keyboard focus alone): a link with focus, not selected, says its strength; another link\'s focus does not', () => {
    const i = sized[0]!
    useViewFocusLink.setState({ id: `l${i}` })
    expect(edge(i, false).querySelector(`[data-view="links.${i}.effect.text"]`)?.textContent).toBe(model.links[i]!.effect!.text)
    cleanup()
    useViewFocusLink.setState({ id: 'some-other-link' })
    expect(edge(i, false).querySelector(`[data-view="links.${i}.effect.text"]`)).toBeNull()
  })
  it('the canvas reads which link has focus from React Flow\'s focusable edge wrapper; focus anywhere else is no link', () => {
    const host = document.createElement('div')
    host.innerHTML = '<svg><g class="react-flow__edge" data-id="a->b:plain" tabindex="0"><path></path></g></svg><button>x</button>'
    expect(focusedLinkOf(host.querySelector('g.react-flow__edge'))).toBe('a->b:plain')
    expect(focusedLinkOf(host.querySelector('path'))).toBe('a->b:plain')
    expect(focusedLinkOf(host.querySelector('button'))).toBeNull()
    expect(focusedLinkOf(null)).toBeNull()
  })
  it('CONTRAST: a link with no effect draws no strength words', () => {
    const plain = model.links.findIndex((l) => l.effect == null && l.kind !== 'reason')
    expect(edge(plain).querySelector('[data-view$=".effect.text"]')).toBeNull()
  })
})
