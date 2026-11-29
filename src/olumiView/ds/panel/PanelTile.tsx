import type { ComponentProps, ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { Hover } from '../../look/Hover'
import { LetterChip } from '../../v12/cards/marks'
import type { PanelPass } from './pass'

export interface PanelTileProps extends PanelPass {
  icon?: ReactNode
  heading: ReactNode
  meta?: ReactNode
  subjects?: string[]
  selected?: boolean
  onPress?: () => void
  words?: ComponentProps<typeof Hover>['words']
}

export function PanelTile({ icon, heading: title, meta, subjects, selected, onPress, words, ...pass }: PanelTileProps) {
  return (
    <Hover {...pass} as="button" type="button" data-ds="panel-tile" words={words} onClick={onPress}
      disabled={onPress === undefined} aria-pressed={selected}
      className="grid min-w-0 content-start gap-1 rounded-md border border-panel-border bg-panel p-3 text-left hover:bg-panel-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header aria-pressed:bg-panel-hover">
      {icon}
      <span className={`${typography.viewPanelBody} line-clamp-2 text-text-header`}>{title}</span>
      {meta != null && <span className={`${typography.viewPanelMeta} text-text-light`}>{meta}</span>}
      {subjects && subjects.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {[...new Set(subjects)].map((letter) => <LetterChip key={letter} letter={letter} />)}
        </span>
      )}
    </Hover>
  )
}

export function PanelTileGrid({ children, as: As = 'div' }: { children: ReactNode; as?: 'div' | 'ul' }) {
  return <As data-ds="panel-tile-grid" className="m-0 grid list-none grid-cols-2 gap-2 p-0">{children}</As>
}
