import { lookType } from '../../styles/typography'
import type { View } from '../client'

type FigureAction = Extract<NonNullable<View['action']>, { kind: 'figure' }>

const lineClass = `${lookType.meta} m-0 whitespace-pre-wrap break-words text-text-light`

export function FigureActionWhy({ action }: { action: FigureAction }): JSX.Element | null {
  const aimLine = action.aim_line ?? null
  const tipping = action.tipping ?? null
  if (aimLine === null) return null

  return (
    <div className="grid min-w-0 gap-1">
      <p className={lineClass} data-view="action.aim_line">{aimLine}</p>
      {tipping === null ? null : <p className={lineClass} data-view="action.tipping.line">{tipping.line}</p>}
    </div>
  )
}
