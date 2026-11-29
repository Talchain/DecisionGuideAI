import type { ComponentPropsWithoutRef } from 'react'
import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'

export interface PanelFieldProps extends ComponentPropsWithoutRef<'input'> {
  label: string
}

export function PanelField({ label, className, ...inputProps }: PanelFieldProps) {
  return (
    <label data-ds="panel-field" className="grid min-w-0 gap-1">
      <span className={`${typography.viewPanelMeta} text-text-light`}>{label}</span>
      <input {...inputProps}
        className={`${controls.editableField} ${typography.viewPanelBody} text-text-body focus-visible:ring-2 focus-visible:ring-text-header${className ? ` ${className}` : ''}`} />
    </label>
  )
}
