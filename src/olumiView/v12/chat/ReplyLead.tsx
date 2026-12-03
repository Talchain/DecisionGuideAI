import '../../look/olumiLook.css'
import type { ReactNode } from 'react'
import { typography } from '../../../styles/typography'
import type { LeadAction, ReplyLead as Lead } from '../../early'
import type { ViewTurn } from '../../client'
import { richText } from './richText'
import { useViewStore } from '../../store'
import { recordReach, showRecord } from '../showInWorkspace/show'
import { pressCard } from '../../reasoning/tabRing'
import { OkIcon } from '../../look/icons'
import { Hover, HoverButton } from '../../look/Hover'
import { FullAnswer } from './FullAnswer'
import { quietChatLink } from './ConversationHistory'

export { FULL_ANSWER } from './FullAnswer'

/** Card actions reuse the workspace handler. A world action carries Core’s words and basis in the full answer. */
function ActionLine({ a, at }: { a: LeadAction; at: string }) {
  const on = a.on
  const found = useViewStore((st) => 'finding' in on && st.view?.model?.cards.some((c) => c.id === on.finding))
  if ('world' in on) {
    return (
      <li className="ok-lead-action" data-lead-action="world">
        <OkIcon id="olumi-contributes" size={14} decorative /><span className="ok-lead-action-words" data-view={`${at}.text`}>{a.text}</span>
        <p className={`${typography.viewPanelMeta} text-text-light m-0 ok-lead-action-basis`} data-view={`${at}.basis`}>{a.basis}</p>
      </li>
    )
  }
  // A finding is reached through the card it rests on, as the finding line's own figure link does; one whose id matches no card is words alone with the basis Tip (never another finding's figure).
  const named = 'record' in on ? on.record : on.finding
  const id = 'record' in on || found === true ? named : null
  if (id === null) return <li className="ok-lead-action" data-lead-action="plain"><Hover words={a.basis} className="ok-lead-action-words" data-view={`${at}.text`}>{a.text}</Hover></li>
  const words = <span className="ok-lead-action-words" data-view={`${at}.text`}>{a.text}</span>
  return (
    <li className="ok-lead-action" data-lead-action="card">
      <HoverButton words={a.basis} type="button" className={`${quietChatLink} nodrag`} data-lead-action-card={id}
        onClick={() => { if (recordReach(id) === 'show') void showRecord(id); else pressCard(id) }}><OkIcon id="show-in-workspace" size={14} inherit decorative />{words}</HoverButton>
    </li>
  )
}

type Next = NonNullable<ViewTurn['answer']>['next']

export function ReplyMoveLink({ next, at, busy, onPress }: { next: Next; at: string; busy: boolean; onPress: () => void }) {
  return (
    <button type="button" className={quietChatLink} data-testid="view-reply-next-move" data-move={next.move} disabled={busy} onClick={onPress}>
      <OkIcon id="move-tap" size={14} inherit decorative />
      <span data-view={`${at}.answer.next.label`}>{next.label}</span>
    </button>
  )
}

/** Choose one executable action for the compact reply. Other served actions stay in the full answer. */
export function LeadActions({ lead, at, move, children }: { lead: Lead | null; at: string; move?: ReactNode; children: (detail: ReactNode) => ReactNode }) {
  const actions = lead?.actions
  const primary = useViewStore((st) => actions?.findIndex(({ on }) =>
    'record' in on || ('finding' in on && st.view?.model?.cards.some((c) => c.id === on.finding))) ?? -1)
  const selected = move == null ? primary : -1
  const list = (resting: boolean) => {
    const items = actions?.map((a, i) => (i === selected) === resting ? <ActionLine key={i} a={a} at={`${at}.lead.actions.${i}`} /> : null)
    return items?.some(Boolean) ? <ul className="m-0 list-none space-y-2 p-0" data-testid="view-reply-lead-actions">{items}</ul> : null
  }
  return <>{children(list(false))}{move ?? list(true)}</>
}

export function ReplyLead({ lead, at, promote = false, keep, children }: { lead: Lead; at: string; promote?: boolean; keep?: ReactNode; children?: ReactNode }) {
  const opening = (open: boolean) => open && keep == null ? null : (
    <div className="space-y-2" data-testid="view-reply-lead">
      {open ? null : <>
        {promote && children != null && lead.status !== undefined ? <p className={`${typography.viewPanelMeta} m-0 text-text-light`} data-testid="view-lead-status" data-view={`${at}.lead.status`}>{lead.status}</p> : null}
        <p className={`m-0 ${typography.viewPanelHeadline} text-text-header`} data-view={`${at}.lead.opening`} data-reply-opening="">{richText(lead.opening)}</p>
        {lead.points.length === 0 ? null : (
          <ul data-reply-list="" data-testid="view-reply-lead-points">
            {lead.points.map((p, i) => <li key={i} className="relative before:absolute before:-left-3 before:top-[7px] before:h-1 before:w-1 before:rounded-full before:content-['']" data-view={`${at}.lead.points.${i}`}>{richText(p)}</li>)}
          </ul>
        )}
      </>}
      {keep}
    </div>
  )
  return children == null ? opening(false) : <FullAnswer lead={opening}>{children}</FullAnswer>
}
