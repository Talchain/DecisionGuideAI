import { lookType } from '../../../styles/typography'
import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { chipTextChrome } from '../../../styles/controls'

export interface PanelPickerProps {
  label: string
  items: { key: string; lead?: ReactNode; text: string; at?: string }[]
  pressed: string[]
  onPress: (key: string) => void
  buttonRef?: (key: string, el: HTMLButtonElement | null) => void
  kind: 'multi' | 'single' | 'segmented'
}

export function PanelPicker({ label, items, pressed, onPress, buttonRef, kind }: PanelPickerProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const segmented = kind === 'segmented'
  const selectedIndex = items.findIndex(({ key }) => pressed.includes(key))

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const { key } = event
    const forwards = key === 'ArrowRight' || key === 'ArrowDown'
    const backwards = key === 'ArrowLeft' || key === 'ArrowUp'
    if (!forwards && !backwards) return

    event.preventDefault()
    event.stopPropagation()
    const offset = forwards ? 1 : -1
    const next = (index + offset + items.length) % items.length
    buttons.current[next]?.focus()
    onPress(items[next].key)
  }

  return (
    <div data-ds="panel-picker" role={segmented ? 'radiogroup' : 'group'} aria-label={label}
      className="flex flex-wrap gap-1">
      {items.map(({ key, lead, text, at }, index) => {
        const active = kind === 'multi' ? pressed.includes(key) : index === selectedIndex
        return (
          <button key={key} type="button" ref={(button) => {
            buttons.current[index] = button
            buttonRef?.(key, button)
          }}
            role={segmented ? 'radio' : undefined} aria-checked={segmented ? active : undefined}
            aria-pressed={segmented ? undefined : active}
            tabIndex={segmented ? (index === Math.max(0, selectedIndex) ? 0 : -1) : undefined}
            onKeyDown={segmented ? (event) => move(event, index) : undefined}
            onClick={() => onPress(key)}
            className={`${chipTextChrome} ${lookType.controlCompact} inline-flex items-center gap-1 border border-panel-border hover:bg-panel-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header ${active ? 'bg-panel-hover text-text-header' : 'bg-panel text-text-body'}`}>
            {lead}
            <span data-view={at}>{text}</span>
          </button>
        )
      })}
    </div>
  )
}
