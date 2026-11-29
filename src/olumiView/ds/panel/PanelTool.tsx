import type { ReactNode } from 'react'

export interface PanelToolProps {
  picker?: ReactNode
  actions?: ReactNode
  children: ReactNode
  testId?: string
}

export function PanelTool({ picker, actions, children, testId }: PanelToolProps) {
  return (
    <div data-ds="panel-tool" data-testid={testId} className="mx-auto grid w-full min-w-0 max-w-[440px] gap-5 px-4 py-3">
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
