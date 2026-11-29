import { controls } from '../../../styles/controls'
import { typography } from '../../../styles/typography'
import { Hover } from '../../look/Hover'

export interface PanelEmptyProps {
  scope: 'cell' | 'section' | 'tool'
  reason: string
  detail?: string
  action?: { label: string; onPress: () => void }
}

export function PanelEmpty({ scope, reason, detail, action }: PanelEmptyProps) {
  if (reason === '') return null

  if (scope === 'cell') {
    return (
      <Hover data-ds="panel-empty" words={detail ?? reason} className={`${typography.viewPanelMeta} line-clamp-2 text-text-light`}>
        {reason}
      </Hover>
    )
  }

  return (
    <div data-ds="panel-empty" className="grid justify-items-start gap-2">
      <p className={`${typography.viewPanelBody} m-0 text-text-body`}>{reason}</p>
      {action && <button type="button" className={controls.quietAction} onClick={action.onPress}>{action.label}</button>}
    </div>
  )
}
