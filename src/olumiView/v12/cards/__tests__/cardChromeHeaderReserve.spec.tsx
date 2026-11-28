import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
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
const editOnly = studio.model!.cards.find((card) => card.id === 'member_mood')!
const editAndPerson = studio.model!.cards.find((card) => card.id === 'class_fee')!
const oneControl = 'calc(1 * var(--ok-chrome-control-size) + 2 * var(--ok-gap-tight))'
const twoControls = 'calc(2 * var(--ok-chrome-control-size) + 3 * var(--ok-gap-tight))'

let restoreFixture: () => void
beforeEach(() => {
  const { sid, view, at } = useViewStore.getState()
  const { me } = useMe.getState()
  const { lodRung } = useCanvasStore.getState()
  const level = levelOf(null)
  restoreFixture = () => {
    setDefaultLevel(level)
    useCanvasStore.setState({ lodRung })
    useViewStore.setState({ sid, view, at })
    useMe.setState({ me })
  }
  setDefaultLevel('simple')
  useCanvasStore.setState({ lodRung: 'full' })
  useViewStore.setState({ sid: studio.id, view: { ...studio, proposal: null }, at: null })
  useMe.setState({ me: { id: studio.you_id, name: studio.you } })
})

afterEach(() => {
  cleanup()
  restoreFixture()
  vi.unstubAllEnvs()
})

function draw(card: typeof editOnly, width: number, olumiLook = true) {
  vi.stubEnv('VITE_OLUMI_CORE', olumiLook ? '1' : '0')
  const props = {
    id: card.id, type: 'viewCard', data: { card, width }, selected: false, dragging: false,
    zIndex: 0, isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0,
    selectable: true, deletable: false, draggable: false,
  } as NodeProps
  const drawn = render(<ReactFlowProvider><CoreCard {...props} /></ReactFlowProvider>)
  return { ...drawn, header: drawn.getByTestId('node-header-row') }
}

it.each([
  { layout: 'a repeated card with its own title line', card: editOnly, width: 260 },
  { layout: 'a wide goal sharing the title line', card: { ...editOnly, family: 'goal' }, width: 460 },
])('reserves one edit control at rest on $layout', ({ card, width }) => {
  const { container, header, getByTestId } = draw(card, width)
  expect(container.querySelector('.ok-card-chrome')?.contains(getByTestId(`view-figure-edit-${card.id}`))).toBe(true)
  expect(header.style.paddingRight).toBe(oneControl)
})

it('reserves two controls when the edit cue and person mark share the corner', () => {
  const { header } = draw(editAndPerson, 260)
  expect(header.style.paddingRight).toBe(twoControls)
})

it('caps the title minimum at the header content width in the Olumi look', () => {
  const olumi = draw(editOnly, 260)
  expect(olumi.header.style.paddingRight).toBe(oneControl)
  const olumiMinWidth = olumi.header.querySelector<HTMLElement>(':scope > .flex-1')?.style.minWidth
  olumi.unmount()

  const older = draw(editOnly, 260, false)
  const olderMinWidth = older.header.querySelector<HTMLElement>(':scope > .flex-1')?.style.minWidth
  expect(olderMinWidth).toMatch(/^\d+px$/)
  expect(olumiMinWidth).toBe(`min(${olderMinWidth}, 100%)`)
})

it('leaves the header without a chrome reserve when there are no controls', () => {
  const { container, header } = draw({ ...editOnly, figure: null }, 260)
  expect(container.querySelector('.ok-card-chrome')).toBeNull()
  expect(header.style.paddingRight).toBe('')
})

it('keeps the older look without a chrome reserve', () => {
  const { container, header } = draw(editAndPerson, 260, false)
  expect(container.querySelector('.ok-card-chrome')).toBeNull()
  expect(header.style.paddingRight).toBe('')
})
