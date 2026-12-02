import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useLaneInspector } from '../../edit/inspectorStore'
import { ROW_WORDS_MAX, RowWords } from '../marks'

afterEach(() => {
  cleanup()
  act(() => { useLaneInspector.setState({ current: null }) })
})

// PH lifecycle (A2-A3 L83321, DL option a): a long row's whole words are a board pop-up like the folded marks, on the same lifecycle.
const words = `${'Core’s whole sentence about this row, said once and never cut. '.repeat(3)}`.slice(0, ROW_WORDS_MAX + 20)

it('PH RowWords: Escape closes the whole words, and another surface opening closes them', () => {
  render(<RowWords words={words} at="c1.rows.0" />)
  const press = screen.getByRole('button', { name: words })
  fireEvent.click(press)
  expect(screen.getByRole('note')).toHaveTextContent(words)
  fireEvent.keyDown(press, { key: 'Escape' })
  expect(screen.queryByRole('note')).toBeNull()

  fireEvent.click(press)
  expect(screen.getByRole('note')).toBeInTheDocument()
  act(() => { useLaneInspector.getState().open({ kind: 'card', id: 'c1' }) })
  expect(screen.queryByRole('note')).toBeNull()
})
