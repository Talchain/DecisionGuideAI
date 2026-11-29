import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useCanvasStore } from '../../../../canvas/store'
import { useMe } from '../../../../olumiCore/me'
import type { View } from '../../../client'
import { CoreCard } from '../../../previous/CoreCard'
import { useViewStore } from '../../../store'
import { levelOf, setDefaultLevel } from '../../simpleStore'

vi.mock('../../../../lib/supabase', () => ({ getSessionIdentity: async () => ({ userId: null, accessToken: null }), supabase: {} }))
vi.mock('@xyflow/react', async () => ({ ...(await vi.importActual<object>('@xyflow/react')), Handle: () => null }))

const studio = JSON.parse(readFileSync('src/olumiView/fixtures/cardface/studio.view3.json', 'utf8')) as View
const look = readFileSync('src/olumiView/look/olumiLook.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const setupFixture = () => {
  const { sid, view, at } = useViewStore.getState()
  const { me } = useMe.getState()
  const { lodRung } = useCanvasStore.getState()
  const level = levelOf(null)
  setDefaultLevel('simple')
  useCanvasStore.setState({ lodRung: 'full' })
  useViewStore.setState({ sid: studio.id, view: studio, at: null })
  useMe.setState({ me: { id: studio.you_id, name: studio.you } })
  return () => {
    setDefaultLevel(level)
    useCanvasStore.setState({ lodRung })
    useViewStore.setState({ sid, view, at })
    useMe.setState({ me })
  }
}

let restoreFixture: () => void
beforeEach(() => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  restoreFixture = setupFixture()
})
afterEach(() => {
  cleanup()
  restoreFixture()
  vi.unstubAllEnvs()
})

function draw(id: string) {
  const card = useViewStore.getState().view!.model!.cards.find((card) => card.id === id)!
  return render(
    <div className="olumi-look">
      {/* React Flow supplies this wrapper and its selected class on the board. */}
      <div className="react-flow__node">
        <ReactFlowProvider>
          <CoreCard {...({ id, type: 'viewCard', data: { card }, selected: false, dragging: false, zIndex: 0, isConnectable: false,
            positionAbsoluteX: 0, positionAbsoluteY: 0, selectable: true, deletable: false, draggable: false } as NodeProps)} />
        </ReactFlowProvider>
      </div>
    </div>
  )
}

it('puts the class fee pencil before the person mark in the footer', () => {
  const { container, getByTestId } = draw('class_fee')
  const foot = container.querySelector('[data-simple-foot]')!
  expect(foot).toContainElement(getByTestId('view-figure-edit-class_fee'))
  expect(foot.lastElementChild).toHaveAttribute('data-card-author-mark', 'person')
  expect(foot.lastElementChild?.querySelector('[data-person-mark]')).not.toBeNull()
})

it('puts the unsized figure pencil and Olumi authorship in the footer', () => {
  const { container, getByTestId } = draw('member_mood')
  const foot = container.querySelector('[data-simple-foot]')!
  expect(foot).toHaveClass('ml-auto', 'ok-card-gap-stack')
  expect(foot).toContainElement(getByTestId('view-figure-edit-member_mood'))
  expect(foot.lastElementChild?.querySelector('[data-olumi-mark]')).not.toBeNull()
})

it('keeps footer authorship when the figure has no edit or pending proposal', () => {
  const model = studio.model!
  const cards = model.cards.map((card) => card.id === 'member_mood'
    ? { ...card, figure: { ...card.figure!, edit: null } }
    : card)
  useViewStore.setState({ view: { ...studio, proposal: null, model: { ...model, cards } } })

  const { container } = draw('member_mood')
  const foot = container.querySelector('[data-simple-foot]')!
  expect(foot.querySelector('[data-card-author-mark="olumi"]')).not.toBeNull()
  expect(foot.querySelector('[data-figure-edit-wrap]')).toBeNull()
})

it('keeps the resting footer pencil visible and in the tab order', async () => {
  const user = userEvent.setup()
  const { container, getByTestId } = draw('class_fee')
  const pencil = getByTestId('view-figure-edit-class_fee')
  const restingRule = look.match(/[^{}]*\[data-card-action\]:not\([^{}]+\{[^{}]+\}/)![0]
  const stylesheet = document.createElement('style')
  stylesheet.textContent = restingRule
  container.prepend(stylesheet)

  expect(pencil).toBeVisible()
  const tabStops = container.querySelectorAll('button, [tabindex="0"]').length
  for (let i = 0; i < tabStops && document.activeElement !== pencil; i++) await user.tab()
  expect(pencil).toHaveFocus()
})

it('uses the same Simple footer placement and edit gate for editable, read-only and held figures', () => {
  const id = 'class_fee'
  const model = studio.model!
  const editable = draw(id)
  const header = editable.getByTestId('node-header-row')
  const foot = editable.container.querySelector('[data-simple-foot]')!
  expect(foot).toContainElement(editable.getByTestId(`view-figure-edit-${id}`))
  expect(foot.querySelector('[data-person-mark]')).not.toBeNull()
  expect(header.querySelector('[data-figure-edit-wrap], [data-person-mark]')).toBeNull()
  expect(editable.container.querySelector('.ok-card-chrome')).toBeNull()
  editable.unmount()

  useViewStore.setState({ view: { ...studio, model: { ...model, edit_base: null } } })
  const readOnly = draw(id)
  expect(readOnly.container.querySelector('[data-figure-edit-wrap]')).toBeNull()
  expect(readOnly.container.querySelector('[data-simple-foot] [data-person-mark]')).not.toBeNull()
  readOnly.unmount()

  const proposal: NonNullable<View['proposal']> = {
    id: 41, base: model.edit_base, heading: 'Olumi proposes a change', on: 'on version 1',
    removed: null, problem: null, marks: [], changes: [], groups: null, from: null,
  }
  const cards = model.cards.map((card) => card.id === id ? { ...card, figure: { ...card.figure!, edit: null } } : card)
  useViewStore.setState({ view: { ...studio, proposal, model: { ...model, cards, edit_base: null } } })
  const held = draw(id)
  expect(held.container.querySelector('[data-simple-foot] [data-card-edit-cue]')).toContainElement(held.getByTestId(`view-figure-aside-edit-${id}`))
  held.unmount()

  useViewStore.setState({ at: 1 })
  expect(draw(id).container.querySelector('[data-figure-edit-wrap]')).toBeNull()
})
