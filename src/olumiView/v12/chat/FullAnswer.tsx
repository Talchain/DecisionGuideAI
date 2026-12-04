import { useId, useState, type ReactNode } from 'react'
import { FoldChevron } from '../../look/FoldChevron'
import { lookType } from '../../../styles/typography'

export const FULL_ANSWER = 'Full answer'
export const quietChatLink = `${lookType.controlCompact} inline-flex max-w-full items-center gap-1 rounded-sm text-left text-text-light no-underline disabled:opacity-60 hover:text-text-header focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header`

export function FullAnswer({ children, preview, lead }: { children: ReactNode; preview?: ReactNode; lead?: (open: boolean) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      {lead?.(open)}
      {open ? null : preview}
      <div className="space-y-2" data-testid="view-reply-full">
        <button type="button" className={quietChatLink} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <FoldChevron open={open} />{FULL_ANSWER}
        </button>
        <div id={id} hidden={!open} className="space-y-3" data-testid="view-reply-full-body">{children}</div>
      </div>
    </>
  )
}
