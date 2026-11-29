import type { ComponentProps, ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { Hover } from '../../look/Hover'
import type { PanelPass } from './pass'

export interface PanelRowProps extends PanelPass {
  lead?: ReactNode
  label: ReactNode
  value?: ReactNode
  action?: ReactNode
  words?: ComponentProps<typeof Hover>['words']
  wordsAt?: string
  onPress?: () => void
  selected?: boolean
}

export function PanelRow({ lead, label, value, action, words, wordsAt, onPress, selected, ...pass }: PanelRowProps) {
  return (
    <Hover {...pass} as={onPress ? 'button' : 'div'} type={onPress ? 'button' : undefined}
      data-ds="panel-row" words={words} wordsAt={wordsAt} onClick={onPress} aria-pressed={onPress ? selected : undefined}
      className={`${typography.viewPanelBody} grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-sm px-1 py-1 text-left text-text-body hover:bg-panel-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header${selected ? ' bg-panel-hover' : ''}`}>
      <span>{lead}</span>
      <span className="min-w-0 break-words">{label}</span>
      <span className="flex min-w-0 max-w-40 items-center justify-end gap-1 break-words">
        {value != null && <span className={`${typography.viewPanelTabular} text-right`}>{value}</span>}
        {action}
      </span>
    </Hover>
  )
}
