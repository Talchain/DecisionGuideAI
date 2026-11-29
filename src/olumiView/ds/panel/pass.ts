import type { HTMLAttributes } from 'react'

/** DOM attributes a caller may pass through to a part's root: handlers, aria, tab order and data hooks. Never a class or style. */
export type PanelPass = Omit<HTMLAttributes<HTMLElement>, 'className' | 'style' | 'children' | 'title'>
  & { [k: `data-${string}`]: string | number | boolean | undefined }
