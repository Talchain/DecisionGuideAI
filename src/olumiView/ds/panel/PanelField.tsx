import type { ComponentPropsWithoutRef } from 'react'
import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'

export interface PanelFieldProps extends ComponentPropsWithoutRef<'input'> {
  label: string
  /** The label is read by assistive technology only (a search field with a placeholder). */
  hideLabel?: boolean
}

export function PanelField({ label, hideLabel = false, className, ...inputProps }: PanelFieldProps) {
  return (
    <label data-ds="panel-field" className="grid min-w-0 gap-1">
      <span className={hideLabel ? 'sr-only' : `${typography.viewPanelMeta} text-text-light`}>{label}</span>
      <input {...inputProps}
        className={`${controls.editableField} ${typography.viewPanelBody} text-text-body focus-visible:ring-2 focus-visible:ring-text-header${className ? ` ${className}` : ''}`} />
    </label>
  )
}
