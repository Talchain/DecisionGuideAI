import { controls, toolbarButtonChrome } from '../../styles/controls'
import { HIT_44 } from '../../styles/hitArea'
import { typography, lookType } from '../../styles/typography'
import { TOOLBAR_ICON_SIZE } from './icons'

const TOOLBAR_SURFACE = 'rounded-md border border-panel-border bg-panel shadow-2'
export const TOOLBAR_SHELL = `${TOOLBAR_SURFACE} p-1`
export const TOOLBAR_BAR = `${TOOLBAR_SHELL} flex items-center`
export const TOOLBAR_RAIL = `${TOOLBAR_SHELL} flex flex-col items-center`
export const TOOLBAR_TRAY = `ok-float pointer-events-auto flex min-h-0 max-h-[min(52vh,28rem)] flex-col`
export const TOOLBAR_BAR_SEPARATOR = 'mx-1 my-1 w-px shrink-0 self-stretch bg-panel-border'
export const TOOLBAR_RAIL_SEPARATOR = 'mx-1 my-1 h-px shrink-0 self-stretch bg-panel-border'

export const TOOLBAR_FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header focus-visible:ring-offset-2'
const STATES = [
  'bg-transparent hover:bg-panel-hover hover:text-text-body active:bg-panel-border',
  'aria-disabled:opacity-50 aria-disabled:text-text-light aria-disabled:hover:bg-transparent aria-disabled:hover:text-text-light',
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true])]:bg-panel-hover',
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true])]:ring-1',
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true])]:ring-text-header',
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true])]:text-text-header',
]
const STATE_FOCUS = [
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true]):not(:focus-visible)]:ring-inset',
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true]):active]:bg-panel-border',
  '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true]):focus-visible]:ring-2',
]
const OLDER_STATE_TYPE = '[&:is([aria-pressed=true],[aria-checked=true],[aria-expanded=true])]:font-medium'
const STATE = [...STATES, OLDER_STATE_TYPE, ...STATE_FOCUS].join(' ')
const LOOK_STATE = [...STATES, ...STATE_FOCUS].join(' ')
const FACE_BASE = `toolbar-face inline-flex shrink-0 items-center justify-center whitespace-nowrap ${TOOLBAR_FOCUS}`
const BUTTON_CHROME = `${FACE_BASE} ${controls.toolbarButtonChrome}`
const GEOMETRY = `${BUTTON_CHROME} h-[30px] min-w-[30px]`
const FACE = `${GEOMETRY} ${STATE}`
// The shared track is flush. Expand across the track, and use the face's own extent along the track.
const BAR_HIT = HIT_44.replace('after:w-11', 'after:w-full')
const RAIL_HIT = HIT_44.replace('after:h-11', 'after:h-full')
const ICON_FACE = `${BUTTON_CHROME} ${TOOLBAR_ICON_SIZE} ${STATE} px-0`
const LABEL = 'gap-1.5 px-2 text-text-body'

export const TOOLBAR_ICON = `${ICON_FACE} ${BAR_HIT} text-text-light`
export const TOOLBAR_COUNTED_ICON = `${FACE} ${BAR_HIT} gap-1 px-1 text-text-light`
export const TOOLBAR_LABEL = `${FACE} ${BAR_HIT} ${LABEL}`
export const TOOLBAR_RAIL_ICON = `${ICON_FACE} ${RAIL_HIT} text-text-light`
export const TOOLBAR_RAIL_COUNTED_ICON = `${FACE} ${RAIL_HIT} gap-1 px-1 ${typography.viewPanelMeta} text-text-light`
export const OLDER_TOOLBAR_RAIL_ICON = `${FACE_BASE} ${TOOLBAR_ICON_SIZE} rounded-sm ${STATE} ${RAIL_HIT} text-text-light`
export const TOOLBAR_ACTION = `${GEOMETRY} ${BAR_HIT} gap-1.5 px-2 aria-disabled:opacity-50`
export const TOOLBAR_STATUS = `inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap px-2 ${typography.viewPanelMeta} text-text-body`
export const TOOLBAR_TITLE = `${typography.viewPanelHeadline} text-text-header`

const LOOK_CHROME = `${FACE_BASE} ${toolbarButtonChrome}`
const LOOK_FACE = `${LOOK_CHROME} h-[30px] min-w-[30px] ${LOOK_STATE}`
const LOOK_ICON_FACE = `${LOOK_CHROME} ${TOOLBAR_ICON_SIZE} ${LOOK_STATE} px-0`

export const LOOK_TOOLBAR_ICON = `${LOOK_ICON_FACE} ${BAR_HIT} ${lookType.controlCompact} text-text-light`
export const LOOK_TOOLBAR_COUNTED_ICON = `${LOOK_FACE} ${BAR_HIT} ${lookType.controlCompact} gap-1 px-1 text-text-light`
export const LOOK_TOOLBAR_LABEL = `${LOOK_FACE} ${BAR_HIT} ${lookType.controlCompact} ${LABEL}`
export const LOOK_TOOLBAR_RAIL_ICON = `${LOOK_ICON_FACE} ${RAIL_HIT} ${lookType.controlCompact} text-text-light`
export const LOOK_TOOLBAR_RAIL_COUNTED_ICON = `${LOOK_FACE} ${RAIL_HIT} gap-1 px-1 ${lookType.controlCompact} text-text-light`
export const LOOK_TOOLBAR_ACTION = `${LOOK_CHROME} h-[30px] min-w-[30px] ${BAR_HIT} ${lookType.controlCompact} gap-1.5 px-2 aria-disabled:opacity-50`
export const LOOK_TOOLBAR_STATUS = `inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap px-2 ${lookType.meta} text-text-body`
export const LOOK_TOOLBAR_TITLE = `${lookType.heading} text-text-header`
