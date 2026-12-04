import type { ReactNode } from 'react'
import { PANEL_MEASURE } from '../../../styles/typography'
import type { PanelPass } from './pass'

export interface PanelToolProps extends PanelPass {
  picker?: ReactNode
  actions?: ReactNode
  children: ReactNode
  testId?: string
  /** The tab sits in a wrapper that already pads it (a `padding: 'shell'` surface, or a padded body): no padding of its own. Otherwise
   *  Reasoning's own: 16px sides, 12px top and bottom. */
  flush?: boolean
  lane?: boolean
}

export function PanelTool({ picker, actions, children, testId, flush = false, lane = false, ...pass }: PanelToolProps) {
  return (
    <div {...pass} data-ds="panel-tool" data-testid={testId} className={`mx-auto grid grid-cols-1 w-full min-w-0 ${PANEL_MEASURE} ${lane ? 'gap-4' : 'gap-5'}${flush ? '' : lane ? ' p-3' : ' px-4 py-3'}`}>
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
