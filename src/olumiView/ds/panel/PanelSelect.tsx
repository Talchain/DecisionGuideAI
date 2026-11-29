import { useId, useState } from 'react'
import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'
import { FoldChevron } from '../../look/FoldChevron'
import { Menu, MenuItem } from '../../look/Menu.tsx'

export interface PanelSelectProps {
  label: string
  value: string
  options: { key: string; text: string }[]
  onChange: (key: string) => void
}

export function PanelSelect({ label, value, options, onChange }: PanelSelectProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const valueId = useId()
  const selected = options.find(({ key }) => key === value)
  const open = anchor !== null

  return (
    <>
      <button type="button" data-ds="panel-select" aria-label={label}
        aria-describedby={selected ? valueId : undefined} aria-haspopup="menu" aria-expanded={open}
        disabled={options.length === 0}
        onClick={(event) => setAnchor(open ? null : event.currentTarget)}
        className={`${controls.editableField} ${typography.viewPanelBody} flex items-center justify-between gap-1 text-left text-text-body focus-visible:ring-2 focus-visible:ring-text-header`}>
        <span id={valueId} className="min-w-0 break-words">{selected?.text}</span>
        <FoldChevron open={open} className="text-text-light" />
      </button>
      {anchor && (
        <Menu anchor={anchor} label={label} look="lane" iconColumn={false} onClose={() => setAnchor(null)}>
          {options.map(({ key, text }) => (
            <MenuItem key={key} id={key} label={text} checked={key === value} onSelect={() => onChange(key)} />
          ))}
        </Menu>
      )}
    </>
  )
}
