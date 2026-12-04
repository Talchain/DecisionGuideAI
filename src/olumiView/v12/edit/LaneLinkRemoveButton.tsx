import { LOOK_CHIP_OUTLINE_CLASS } from '../../../v5/blocks/chipClass'
import { useModelEdit } from '../../model/editing'
import type { ViewLink } from '../../client'
import { OkIcon } from '../../look/icons'
import { HoverButton } from '../../look/Hover'
import { openLinkRemoval } from './structuralEdits'
import { resolveLinkControl } from '../../layout'
import { useViewStore } from '../../store'

export function LaneLinkRemoveButton({ edge, link }: { edge: string; link: ViewLink }): JSX.Element | null {
  const { base } = useModelEdit()
  const control = { id: edge, link }
  const canRemove = useViewStore((s) => {
    const authority = resolveLinkControl(s.view?.model, control)
    return authority.ok && authority.link.remove != null
  })
  if (base === null || !canRemove) return null
  return (
    <HoverButton type="button" data-link-for={edge} words="Review what depends on this link before removing it"
      className={`nodrag nopan pointer-events-auto ${LOOK_CHIP_OUTLINE_CLASS}`} onClick={(e) => {
        e.stopPropagation()
        openLinkRemoval(control, e.currentTarget)
      }}>
      <OkIcon id="remove-link" size={14} decorative inherit />Remove link
    </HoverButton>
  )
}
