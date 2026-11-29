import { useId, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import './panel-table.css'

export interface PanelTableProps {
  caption: string
  columns: { key: string; label: ReactNode; align?: 'start' | 'end' }[]
  rows: { key: string; lead?: ReactNode; cells: Record<string, ReactNode> }[]
}

export function PanelTable({ caption, columns, rows }: PanelTableProps) {
  const captionId = useId()
  const hasLead = rows.some(({ lead }) => lead != null)
  const labelled = columns.some(({ label }) => label != null && label !== '')

  return (
    <div className="min-w-0 max-w-full overflow-x-auto">
      <div role="table" aria-labelledby={captionId} data-ds="panel-table" className="panel-table w-full min-w-0">
        <span id={captionId} className="sr-only">{caption}</span>
        {labelled && <div role="row" className={`${typography.viewPanelMeta} text-text-light`}>
          {hasLead && <div role="columnheader" />}
          {columns.map(({ key, label, align }) => (
            <div key={key} role="columnheader" className={align === 'end' ? 'text-end' : 'text-start'}>{label}</div>
          ))}
        </div>}
        {rows.map(({ key, lead, cells }) => (
          <div key={key} role="row" className={`${typography.viewPanelBody} rounded-sm text-text-body hover:bg-panel-hover`}>
            {hasLead && <div role="cell">{lead}</div>}
            {columns.map(({ key: columnKey, align }) => (
              <div key={columnKey} role="cell" className={align === 'end' ? 'text-end' : 'text-start'}>
                {cells[columnKey]}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
