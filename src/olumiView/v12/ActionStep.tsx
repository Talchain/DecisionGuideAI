import { lookType } from '../../styles/typography'
import { LOOK_CHIP_OUTLINE_CLASS } from '../../v5/blocks/chipClass'
import type { View } from '../client'
import { useViewStore } from '../store'
import { FigureActionWhy } from './FigureActionWhy'
import { actionDetailsOf, shownActionOf } from './actions'
import { openCardSheet } from './edit/openCardSheet'
import { useLaneInspector } from './edit/inspectorStore'

export function ActionStep({ view, at }: { view: View; at: 'frame' | 'chat' | 'card' | 'link' }): JSX.Element | null {
  const action = useViewStore(shownActionOf)
  const details = action === null ? null : actionDetailsOf(view, action)
  if (action === null || details === null) return null

  const { target, label, labelAt } = details
  const onGraph = at === 'card' || at === 'link'
  return (
    <div data-action-step="" className={`grid min-w-0 gap-1 ${at === 'card' ? 'w-full' : at === 'link' ? 'max-w-[240px] rounded-md border border-panel-border bg-panel p-2 shadow-1' : ''}`}
      onClick={onGraph ? (event) => event.stopPropagation() : undefined}>
      <p className={`${onGraph ? lookType.cardLabel : lookType.body} m-0 whitespace-pre-wrap break-words text-text-header`} data-view="action.text">{action.text}</p>
      {action.kind === 'figure' ? <FigureActionWhy action={action} /> : null}
      <button type="button" className={`${LOOK_CHIP_OUTLINE_CLASS} nodrag nopan min-w-0 max-w-full justify-self-start break-words`}
        data-view={labelAt} data-action-target={onGraph ? target.id : undefined}
        onKeyDown={(event) => { if (onGraph && (event.key === 'Enter' || event.key === ' ')) event.stopPropagation() }}
        onClick={(event) => {
          event.stopPropagation()
          const opener = event.currentTarget
          if (target.kind === 'card') openCardSheet(target.id, { opener })
          else useLaneInspector.getState().open(target, opener)
        }}>
        {label}
      </button>
    </div>
  )
}
