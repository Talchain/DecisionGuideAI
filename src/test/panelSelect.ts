import { fireEvent, screen, within } from '@testing-library/react'

export function chooseFrom(trigger: HTMLElement, text: string): void {
  fireEvent.click(trigger)
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: text }))
}
