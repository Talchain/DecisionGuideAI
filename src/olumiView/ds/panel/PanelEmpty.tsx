import { chipTextChrome, quietActionChrome } from '../../../styles/controls'
import { lookType } from '../../../styles/typography'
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
      <Hover data-ds="panel-empty" words={detail ?? reason} className={`${lookType.meta} line-clamp-2 text-text-light`}>
        {reason}
      </Hover>
    )
  }

  return (
    <div data-ds="panel-empty" className="grid justify-items-start gap-2">
      <p className={`${lookType.body} m-0 text-text-body`}>{reason}</p>
      {action && <button type="button" className={`${chipTextChrome} ${lookType.controlCompact} ${quietActionChrome}`} onClick={action.onPress}>{action.label}</button>}
    </div>
  )
}
