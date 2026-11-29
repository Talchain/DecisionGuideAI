import type { ReactNode } from 'react'

export interface PanelToolProps {
  picker?: ReactNode
  actions?: ReactNode
  children: ReactNode
}

export function PanelTool({ picker, actions, children }: PanelToolProps) {
  return (
    <div data-ds="panel-tool" className="grid min-w-0 gap-5 px-4 py-3">
      {(picker != null || actions != null) && (
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">{picker}</div>
          {actions != null && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  )
}
