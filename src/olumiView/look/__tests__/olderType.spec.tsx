import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { menuLook } from '../menu.ts'
import { typography } from '../../../styles/typography'
import { Tip } from '../Tip'
import { SizeLabel } from '../../v12/links/LinkEnds'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const bounds = {
  x: 20, y: 20, left: 20, top: 20, right: 70, bottom: 40, width: 50, height: 20,
  toJSON: () => ({}),
} as DOMRect

describe('older look typography', () => {
  // S4 (4 Dec): the older Menu cannot render under jsdom even at 3dcd81516 (Element type undefined on an empty older Menu), so the older
  // menu is pinned at its recipe, byte for byte against 3dcd81516's OLDER_MENU.
  it('keeps the older menu recipe', () => {
    expect(menuLook(false)).toEqual({ shell: 'rounded-md border border-panel-border bg-panel py-2 shadow-2', row: `h-9 px-4 ${typography.panelBody}`, separator: 'mx-2 my-2' })
    expect(menuLook(false, true)).toEqual(menuLook(false))
  })

  it('keeps the older tooltip shell and title recipe', () => {
    vi.stubEnv('VITE_OLUMI_CORE', '0')
    render(<Tip text={'Title\nDetails'} anchorRect={bounds} />)
    const tip = screen.getByRole('tooltip')
    expect(tip.className).toBe('pointer-events-none fixed left-[var(--tip-x,0px)] top-[var(--tip-y,0px)] z-[5013] ok-tip whitespace-pre-line break-words text-[12px] font-sans leading-4 text-text-body rounded-sm border border-panel-border bg-panel shadow-1 px-2 py-1')
    expect(within(tip).getByText('Title').className).toBe('ok-tip-title')
    expect(tip).not.toHaveAttribute('data-olumi-look-portal')
  })

  it('keeps the older edge label attributes and class', () => {
    const { container } = render(<svg><SizeLabel i={0} x={10} y={10} text="size" /></svg>)
    const label = container.querySelector('text')!
    expect(label).toHaveAttribute('font-size', '12')
    expect(label).toHaveAttribute('font-weight', '400')
    expect(label).toHaveAttribute('class', 'ok-link-size-label')
  })
})
