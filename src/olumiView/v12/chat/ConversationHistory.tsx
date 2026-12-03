import { useId, useState, type ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import { FoldChevron } from '../../look/FoldChevron'

export const quietChatLink = `${typography.viewPanelMeta} inline-flex max-w-full items-center gap-1 rounded-sm text-left text-text-light no-underline disabled:opacity-60 hover:text-text-header focus-visible:outline focus-visible:outline-2 focus-visible:outline-text-header`

export function ConversationHistory({ earlier, children, onOpen }: {
  earlier: readonly string[]
  children: (open: boolean, rowId: (key: string) => string) => ReactNode
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const rowId = (key: string) => `${id}-${key}`
  return (
    <>
      {earlier.length === 0 ? null : <li data-testid="view-chat-earlier">
        <button type="button" className={quietChatLink} aria-expanded={open} aria-controls={earlier.map(rowId).join(' ')}
          onClick={() => { if (!open) onOpen?.(); setOpen(!open) }}>
          <FoldChevron open={open} />Earlier turns · {earlier.length}
        </button>
      </li>}
      {children(open, rowId)}
    </>
  )
}
