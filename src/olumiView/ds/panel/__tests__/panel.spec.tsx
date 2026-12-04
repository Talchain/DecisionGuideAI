import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CANVAS_LAYER_CLASS } from '../../../../canvas/layers'
import { PanelEmpty, PanelField, PanelPicker, PanelRow, PanelSection, PanelSelect, PanelTable, PanelTile, PanelTileGrid, PanelTool } from '..'

beforeEach(() => {
  vi.stubEnv('VITE_OLUMI_CORE', '1')
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

describe('shared panel parts', () => {
  it('uses one shrinkable track for the tool grid', () => {
    const { container } = render(<PanelTool>Model factors</PanelTool>)
    expect(container.firstElementChild).toHaveClass('grid', 'grid-cols-1')
  })

  it.each(['section', 'quiet'] as const)('uses one shrinkable track on every %s grid', (variant) => {
    const { container, rerender } = render(<PanelSection heading="Factors" variant={variant} fold="closed" open={false}>Demand</PanelSection>)
    const expectTracks = (count: number) => {
      const grids = container.querySelectorAll('.grid')
      expect(grids).toHaveLength(count)
      for (const grid of grids) expect(grid).toHaveClass('grid-cols-1')
    }
    expectTracks(1)
    rerender(<PanelSection heading="Factors" variant={variant} fold="closed" open>Demand</PanelSection>)
    expectTracks(2)
  })

  it('uses one lane inset, a 16px section stack, a 4px header gap and 8px body gaps', () => {
    const { getByTestId } = render(
      <PanelTool lane testId="lane-tool">
        <PanelSection lane heading="Factors" count={2} action={<button>Close</button>} foot={<p>Source</p>} data-testid="lane-section">
          <p>Demand</p><p>Capacity</p>
        </PanelSection>
        <PanelSection lane data-testid="lane-section-two">Evidence</PanelSection>
      </PanelTool>,
    )
    const tool = getByTestId('lane-tool')
    const section = getByTestId('lane-section')
    expect(tool).toHaveClass('p-3', 'gap-4')
    expect(section).toHaveClass('gap-1', 'w-full')
    expect(section).not.toHaveClass('p-3')
    expect(section.querySelector('[data-panel-header]')).toContainElement(screen.getByRole('button', { name: 'Close' }))
    expect(section.querySelector('[data-panel-body]')).toHaveClass('gap-2')
    expect(section.querySelector('[data-panel-body]')?.children).toHaveLength(2)
    expect(section.querySelector('[data-panel-foot]')).toHaveTextContent('Source')
    expect(getByTestId('lane-section-two').querySelector('[data-panel-header]')).toBeNull()
  })

  it('renders the tool header only when a slot is supplied', () => {
    const { container, rerender } = render(<PanelTool><p>Model factors</p></PanelTool>)
    const tool = container.querySelector('[data-ds="panel-tool"]')!
    expect(tool.children).toHaveLength(1)

    rerender(<PanelTool picker={<button>All factors</button>} actions={<button>Add factor</button>}><p>Model factors</p></PanelTool>)
    const header = tool.firstElementChild as HTMLElement
    expect(within(header).getByRole('button', { name: 'All factors' })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: 'Add factor' })).toBeInTheDocument()
    expect(tool.children).toHaveLength(2)
  })

  it.each(['open', 'closed'] as const)('toggles a section starting %s', (fold) => {
    render(<PanelSection heading="Factors" count={0} fold={fold} marker="1" meta="In this model">Demand</PanelSection>)
    const heading = screen.getByRole('heading', { level: 3, name: /1.*Factors.*0/ })
    expect(heading.closest('section')).toHaveAttribute('data-ds', 'panel-section')
    expect(screen.getByText('In this model')).toBeVisible()
    const toggle = within(heading).getByRole('button')
    const body = screen.getByText('Demand')
    expect(toggle).toHaveAttribute('aria-controls', body.id)
    expect(toggle).toHaveAttribute('aria-expanded', String(fold === 'open'))
    expect(body).toHaveProperty('hidden', fold === 'closed')

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', String(fold !== 'open'))
    expect(body).toHaveProperty('hidden', fold === 'open')
    fireEvent.click(toggle)
    expect(body).toHaveProperty('hidden', fold === 'closed')
  })

  it('renders a heading and its content directly when a section does not fold', () => {
    render(<PanelSection heading="Factors">Demand</PanelSection>)
    expect(screen.getByRole('heading', { name: 'Factors', level: 3 })).toBeVisible()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('Demand')).toBeVisible()
  })

  it('renders a pressed row or a static row with its own action', () => {
    const onPress = vi.fn()
    const { rerender } = render(<PanelRow lead="A" label="Demand" value="40%" onPress={onPress} selected />)
    const row = screen.getByRole('button', { name: /Demand/ })
    expect(row).toHaveAttribute('data-ds', 'panel-row')
    expect(row).toHaveAttribute('aria-pressed', 'true')
    expect(within(row).getByText('40%')).toHaveClass('text-right', 'tabular-nums')
    fireEvent.click(row)
    expect(onPress).toHaveBeenCalledOnce()

    rerender(<PanelRow label="Demand" action={<button>Inspect</button>} />)
    const action = screen.getByRole('button', { name: 'Inspect' })
    expect(action.closest('[data-ds="panel-row"]')?.tagName).toBe('DIV')
  })

  it('names a table from its hidden caption and renders headers, leads and cells in order', () => {
    render(<PanelTable caption="Chances in this model"
      columns={[{ key: 'option', label: 'Option' }, { key: 'chance', label: 'Chance', align: 'end' }]}
      rows={[
        { key: 'a', lead: 'A', cells: { chance: '40%', option: 'Expand' } },
        { key: 'b', cells: { option: 'Wait', chance: '35%' } },
      ]} />)
    const table = screen.getByRole('table', { name: 'Chances in this model' })
    expect(table).toHaveAttribute('data-ds', 'panel-table')
    expect(table).toHaveAttribute('data-cols', '3')
    expect(within(table).getByText('Chances in this model')).toHaveClass('sr-only')
    const [header, first, second] = within(table).getAllByRole('row')
    expect(within(header).getByRole('columnheader', { name: 'Option' })).toBeInTheDocument()
    expect(within(header).getByRole('columnheader', { name: 'Chance' })).toHaveClass('text-end')
    expect(within(first).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['A', 'Expand', '40%'])
    expect(within(second).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['', 'Wait', '35%'])
  })

  it('counts only the drawn columns when there is no lead', () => {
    render(<PanelTable caption="Factors" columns={[{ key: 'factor', label: 'Factor' }]}
      rows={[{ key: 'demand', cells: { factor: 'Demand' } }]} />)
    const table = screen.getByRole('table', { name: 'Factors' })
    expect(table).toHaveAttribute('data-cols', '1')
    expect(table).not.toHaveAttribute('data-lead')
  })

  it('shares grid tracks across rows and wraps words as space requires', () => {
    const css = readFileSync('src/olumiView/ds/panel/panel-table.css', 'utf8')
    expect(css).toMatch(/\.panel-table > \[role='row'\] \{\s*display: grid;\s*grid-column: 1 \/ -1;\s*grid-template-columns: subgrid;/)
    expect(css).toMatch(/overflow-wrap:\s*anywhere\s*;/)
    expect(css).not.toMatch(/display:\s*table\b/)
  })

  it('renders selectable tiles and their subject letters in a two-column grid', () => {
    const onPress = vi.fn()
    render(<PanelTileGrid><PanelTile heading="Check demand" subjects={['A', 'B']} selected={false} onPress={onPress} /></PanelTileGrid>)
    const tile = screen.getByRole('button', { name: /Check demand/ })
    expect(tile).toHaveAttribute('data-ds', 'panel-tile')
    expect(tile).toHaveAttribute('aria-pressed', 'false')
    expect(tile.parentElement).toHaveAttribute('data-ds', 'panel-tile-grid')
    expect(tile.parentElement).toHaveClass('grid-cols-2')
    expect(Array.from(tile.querySelectorAll('[data-letter-chip]'), (chip) => chip.textContent)).toEqual(['A', 'B'])
    fireEvent.click(tile)
    expect(onPress).toHaveBeenCalledOnce()
  })

  it('renders cell, section and tool reasons as words and omits empty reasons', () => {
    const onPress = vi.fn()
    const action = { label: 'Add evidence', onPress }
    const { container, rerender } = render(<PanelEmpty scope="cell" reason="No estimate yet" detail="Demand is uncertain" action={action} />)
    const cell = screen.getByText('No estimate yet')
    expect(cell.tagName).toBe('SPAN')
    expect(cell).toHaveAttribute('data-ds', 'panel-empty')
    expect(cell).toHaveAttribute('tabindex', '0')
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelector('[class*="dashed"]')).toBeNull()

    for (const scope of ['section', 'tool'] as const) {
      rerender(<PanelEmpty scope={scope} reason="No estimate yet" action={action} />)
      const paragraph = screen.getByText('No estimate yet')
      expect(paragraph.tagName).toBe('P')
      expect(paragraph.parentElement).toHaveAttribute('data-ds', 'panel-empty')
      expect(screen.getAllByRole('button')).toHaveLength(1)
      expect(container.querySelector('[class*="dashed"]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: action.label }))
    }
    expect(onPress).toHaveBeenCalledTimes(2)
    rerender(<PanelEmpty scope="tool" reason="" action={action} />)
    expect(container).toBeEmptyDOMElement()
  })

  const items = [{ key: 'a', text: 'Plain' }, { key: 'b', text: 'Expert' }]

  it.each(['multi', 'single'] as const)('labels a %s picker and reports presses', (kind) => {
    const onPress = vi.fn()
    render(<PanelPicker label="Model detail" items={items} pressed={['a']} kind={kind} onPress={onPress} />)
    const picker = screen.getByRole('group', { name: 'Model detail' })
    expect(picker).toHaveAttribute('data-ds', 'panel-picker')
    expect(within(picker).getByRole('button', { name: 'Plain', pressed: true })).toBeInTheDocument()
    fireEvent.click(within(picker).getByRole('button', { name: 'Expert', pressed: false }))
    expect(onPress).toHaveBeenCalledWith('b')
  })

  it('puts an optional source path on the picker item text', () => {
    render(<PanelPicker label="Model detail" items={[{ key: 'a', text: 'Plain', at: 'model.detail' }, { key: 'b', text: 'Expert' }]}
      pressed={['a']} kind="single" onPress={vi.fn()} />)
    const plain = screen.getByRole('button', { name: 'Plain' })
    const expert = screen.getByRole('button', { name: 'Expert' })
    expect(within(plain).getByText('Plain', { selector: 'span' })).toHaveAttribute('data-view', 'model.detail')
    expect(within(expert).getByText('Expert', { selector: 'span' })).not.toHaveAttribute('data-view')
  })

  it('moves focus and selection with the segmented picker arrow keys', () => {
    function Example() {
      const [pressed, setPressed] = useState<string[]>([])
      return <PanelPicker label="Model detail" items={items} pressed={pressed} kind="segmented" onPress={(key) => setPressed([key])} />
    }

    render(<Example />)
    const picker = screen.getByRole('radiogroup', { name: 'Model detail' })
    expect(picker).toHaveAttribute('data-ds', 'panel-picker')
    const plain = within(picker).getByRole('radio', { name: 'Plain', checked: false })
    const expert = within(picker).getByRole('radio', { name: 'Expert', checked: false })
    expect(plain).toHaveAttribute('tabindex', '0')
    expect(expert).toHaveAttribute('tabindex', '-1')
    plain.focus()
    fireEvent.keyDown(plain, { key: 'ArrowLeft' })
    expect(expert).toHaveFocus()
    expect(expert).toHaveAttribute('aria-checked', 'true')
    expect(expert).toHaveAttribute('tabindex', '0')
    fireEvent.keyDown(expert, { key: 'ArrowDown' })
    expect(plain).toHaveFocus()
    expect(plain).toHaveAttribute('aria-checked', 'true')
    expect(expert).toHaveAttribute('aria-checked', 'false')
  })

  it('reports each picker button and clears its ref when removed', () => {
    const buttonRef = vi.fn()
    const onPress = vi.fn()
    const { unmount } = render(<PanelPicker label="Model detail" items={items} pressed={['a']}
      kind="segmented" onPress={onPress} buttonRef={buttonRef} />)
    expect(buttonRef).toHaveBeenCalledWith('a', screen.getByRole('radio', { name: 'Plain' }))
    expect(buttonRef).toHaveBeenCalledWith('b', screen.getByRole('radio', { name: 'Expert' }))

    buttonRef.mockClear()
    unmount()
    expect(buttonRef).toHaveBeenCalledWith('a', null)
    expect(buttonRef).toHaveBeenCalledWith('b', null)
  })

  it.each(['{Enter}', '[Space]', '{ArrowDown}'])('opens with %s, chooses with Enter and returns focus on Escape', async (openKey) => {
    const user = userEvent.setup()
    function Example() {
      const [value, setValue] = useState('a')
      return <PanelSelect label="Model detail" value={value} options={items} onChange={setValue} />
    }

    render(<Example />)
    const trigger = screen.getByRole('button', { name: 'Model detail' })
    expect(trigger).toHaveAttribute('data-ds', 'panel-select')
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAccessibleDescription('Plain')
    trigger.focus()
    await user.keyboard(openKey)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const menu = screen.getByRole('menu', { name: 'Model detail' })
    expect(menu).toHaveAttribute('data-olumi-menu')
    const plain = within(menu).getByRole('menuitemradio', { name: 'Plain', checked: true })
    const expert = within(menu).getByRole('menuitemradio', { name: 'Expert', checked: false })
    expect(plain).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(expert).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(plain).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(expert).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAccessibleDescription('Expert')
    expect(screen.queryByRole('menu')).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())

    await user.keyboard(openKey)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })

  it.each([
    { modal: true, layer: CANVAS_LAYER_CLASS.modalMenu },
    { modal: false, layer: CANVAS_LAYER_CLASS.contextMenu },
  ])('layers a select menu with aria-modal=$modal', ({ modal, layer }) => {
    const select = <PanelSelect label="Model detail" value="a" options={items} onChange={vi.fn()} />
    render(modal ? <div role="dialog" aria-modal="true">{select}</div> : select)
    fireEvent.click(screen.getByRole('button', { name: 'Model detail' }))
    expect(screen.getByRole('menu', { name: 'Model detail' })).toHaveClass(layer)
  })

  it('closes the select menu without changing the value when the trigger becomes disabled', () => {
    const onChange = vi.fn()
    const select = <PanelSelect label="Model detail" value="a" options={items} onChange={onChange} />
    const { rerender } = render(select)
    const trigger = screen.getByRole('button', { name: 'Model detail' })
    fireEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    rerender(<PanelSelect label="Model detail" value="a" options={items} onChange={onChange} disabled />)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(onChange).not.toHaveBeenCalled()

    rerender(select)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('blocks a disabled trigger and keeps a disabled choice from changing the value', () => {
    const onChange = vi.fn()
    const options = [{ key: '', text: 'Choose…', disabled: true }, ...items]
    const { rerender } = render(<PanelSelect label="Model detail" value="a" options={options} onChange={onChange} disabled />)
    const trigger = screen.getByRole('button', { name: 'Model detail' })
    expect(trigger).toBeDisabled()
    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.queryByRole('menu')).toBeNull()

    rerender(<PanelSelect label="Model detail" value="a" options={options} onChange={onChange} />)
    fireEvent.click(trigger)
    const held = screen.getByRole('menuitemradio', { name: 'Choose…' })
    expect(held).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(held)
    expect(onChange).not.toHaveBeenCalled()
    expect(trigger).toHaveAccessibleDescription('Plain')
  })

  it('associates an external label with the trigger and passes data and aria attributes', async () => {
    const user = userEvent.setup()
    render(
      <>
        <label htmlFor="detail">Model detail</label>
        <span id="detail-help">The level of detail to show</span>
        <PanelSelect id="detail" label="Model detail" value="a" options={items} onChange={vi.fn()}
          aria-label={undefined} aria-describedby="detail-help" data-testid="detail-trigger" />
      </>,
    )
    const trigger = screen.getByTestId('detail-trigger')
    expect(trigger).toHaveAccessibleName('Model detail')
    expect(trigger).toHaveAccessibleDescription('Plain The level of detail to show')
    await user.click(screen.getByText('Model detail'))
    expect(screen.getByRole('menu', { name: 'Model detail' })).toBeInTheDocument()
  })

  it('labels the field and passes input props through', () => {
    const onChange = vi.fn()
    render(<PanelField label="Trial value" type="number" min={0} defaultValue={10} onChange={onChange} />)
    const input = screen.getByRole('spinbutton', { name: 'Trial value' })
    expect(input.closest('label')).toHaveAttribute('data-ds', 'panel-field')
    expect(input).toHaveAttribute('min', '0')
    expect(input).toHaveValue(10)
    fireEvent.change(input, { target: { value: '12' } })
    expect(onChange).toHaveBeenCalledOnce()
  })
  it('passes data hooks through and lets the caller own a fold', () => {
    const onToggle = vi.fn()
    const { rerender } = render(<PanelSection heading="Needs" fold="closed" open={false} onToggle={onToggle} data-check-group="needs">Tile</PanelSection>)
    const section = screen.getByRole('heading', { name: /Needs/ }).closest('section')!
    expect(section).toHaveAttribute('data-check-group', 'needs')
    const toggle = within(section).getByRole('button')
    fireEvent.click(toggle)
    expect(onToggle).toHaveBeenCalledOnce()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    rerender(<PanelSection heading="Needs" fold="closed" open onToggle={onToggle} data-check-group="needs">Tile</PanelSection>)
    expect(screen.getByRole('button', { name: /Needs/ })).toHaveAttribute('aria-expanded', 'true')
    rerender(<PanelTile heading="Demand" data-check-item="k1" tabIndex={-1} />)
    expect(screen.getByRole('button', { name: /Demand/ })).toHaveAttribute('data-check-item', 'k1')
  })
  it('shows a note while closed, hooks the toggle and can hide a field label', () => {
    render(<PanelSection heading="Factors" fold="closed" note={<p>Saved</p>} toggle={{ 'data-testid': 'factors-toggle' }}>Demand</PanelSection>)
    expect(screen.getByText('Saved')).toBeVisible()
    expect(screen.getByTestId('factors-toggle')).toHaveAttribute('aria-expanded', 'false')
    cleanup()
    render(<PanelField label="Filter the model" hideLabel placeholder="Filter" />)
    expect(screen.getByRole('textbox', { name: 'Filter the model' })).toBeInTheDocument()
    expect(screen.getByText('Filter the model')).toHaveClass('sr-only')
  })
  it('draws a quiet inline fold with no heading element', () => {
    render(<PanelSection heading="+2 more" variant="quiet" fold="closed">Line</PanelSection>)
    expect(screen.queryByRole('heading')).toBeNull()
    const toggle = screen.getByRole('button', { name: /\+2 more/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByText('Line')).toBeVisible()
  })
})
