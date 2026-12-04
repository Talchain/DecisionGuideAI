import { Fragment, forwardRef, useEffect, useId, useState } from 'react'
import { controls } from '../../../styles/controls'
import { lookType, typography } from '../../../styles/typography'
import { FoldChevron } from '../../look/FoldChevron'
import { Menu, MenuItem, MenuLabel } from '../../look/Menu.tsx'
import type { PanelPass } from './pass'

export interface PanelSelectProps extends Omit<PanelPass, 'onChange'> {
  newLook?: boolean
  id?: string
  label: string
  value: string
  options: { key: string; text: string; disabled?: boolean; group?: string }[]
  onChange: (key: string) => void
  disabled?: boolean
}

export const PanelSelect = forwardRef<HTMLButtonElement, PanelSelectProps>(function PanelSelect(
  { newLook = true, id, label, value, options, onChange, disabled, onClick, onKeyDown, 'aria-describedby': describedBy, ...pass }, ref,
) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const valueId = useId()
  const selected = options.find(({ key }) => key === value)
  const description = [selected ? valueId : undefined, describedBy].filter(Boolean).join(' ')
  const open = anchor !== null
  const unavailable = disabled || options.length === 0

  useEffect(() => {
    if (unavailable) setAnchor(null)
  }, [unavailable])

  return (
    <>
      <button ref={ref} id={id} aria-label={label} {...pass} type="button" data-ds="panel-select"
        aria-describedby={description || undefined} aria-haspopup="menu" aria-expanded={open}
        disabled={unavailable}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented && !unavailable) setAnchor(open ? null : event.currentTarget)
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented || unavailable || event.key !== 'ArrowDown') return
          event.preventDefault()
          setAnchor(event.currentTarget)
        }}
        className={`${controls.editableField} ${newLook ? lookType.control : /* @look-type-older */ typography.viewPanelBody} flex min-w-0 items-center justify-between gap-1 text-left text-text-body focus-visible:ring-2 focus-visible:ring-text-header`}>
        <span id={valueId} className="min-w-0 break-words">{selected?.text}</span>
        <FoldChevron open={open} className="text-text-light" />
      </button>
      {anchor && (
        <Menu newLookType={newLook} anchor={anchor} label={label} look="lane" iconColumn={false} onClose={() => setAnchor(null)}>
          {options.map(({ key, text, disabled: held, group }, index) => (
            <Fragment key={key}>
              {group !== undefined && group !== options[index - 1]?.group && <MenuLabel>{group}</MenuLabel>}
              <MenuItem id={key} label={text} checked={key === value} disabled={held} onSelect={() => { if (!unavailable && key !== value) onChange(key) }} />
            </Fragment>
          ))}
        </Menu>
      )}
    </>
  )
})
