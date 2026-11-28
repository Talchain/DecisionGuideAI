import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { ReactFlowProvider, useStoreApi } from '@xyflow/react'
import { useLayoutEffect } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { VIEW_CARD } from '../../../olumiView/canvas'
import { CanvasViewportControls } from '../CanvasViewportControls'

function Seed({ count, right }: { count: number; right: boolean }) {
  const store = useStoreApi()
  useLayoutEffect(() => {
    store.setState({
      width: 1000, height: 700, transform: [0, 0, 1],
      nodes: Array.from({ length: count }, (_, i) => ({
        id: String(i), type: VIEW_CARD, position: { x: right ? 1000 : 300, y: right ? 100 : 660 },
        data: {}, measured: { width: 100, height: 100 },
      })),
    })
  }, [count, right, store])
  return null
}

function draw(count: number, right = false) {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  render(
    <ReactFlowProvider>
      <Seed count={count} right={right} />
      <CanvasViewportControls onZoomIn={vi.fn()} onZoomOut={vi.fn()} onZoomReset={vi.fn()}
        onFitView={vi.fn()} onAutoArrange={vi.fn()} moreCards={{ onPress: vi.fn(), edge: false }} />
    </ReactFlowProvider>,
  )
  return within(screen.getByRole('toolbar', { name: 'Viewport controls' }))
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

it.each([
  [3, false, '3 more cards below', 'view-below-cue'],
  [1, true, '1 more card to the right', 'view-right-cue'],
] as const)('shows the count %d with a full accessible name and tooltip', async (count, right, words, testId) => {
  const toolbar = draw(count, right)
  const chip = toolbar.getByRole('button', { name: words })
  expect(chip).toBe(toolbar.getByTestId(testId))
  expect(chip.textContent).toBe(String(count))
  act(() => chip.focus())
  expect(await screen.findByRole('tooltip')).toHaveTextContent(words)
})

it('omits both chips when every card is in view', () => {
  const toolbar = draw(0)
  expect(toolbar.queryByRole('button', { name: /more cards? (below|to the right)/ })).toBeNull()
})
