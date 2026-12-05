import { revealOlumiSurface } from '../../../canvas/conversation/revealOlumi'
import { lookType } from '../../../styles/typography'
import { LOOK_CHIP_OUTLINE_CLASS } from '../../../v5/blocks/chipClass'
import type { View } from '../../client'
import { sessionOf } from '../../layout'
import { OkIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { askMethod, takeMove, useViewChat, Words } from '../../ViewChat'
import { ActionStep } from '../ActionStep'
import { actionOf, actionTargetOf, offeredMove } from '../actions'

export function FramingPass({ view }: { view: View }): JSX.Element | null {
  const sid = useViewStore((s) => s.sid)
  const busy = useViewChat((s) => s.busy)
  const gone = useViewChat((s) => s.gone)
  const methods = sessionOf(view)?.methods ?? []
  const action = actionOf(view)
  const showsAction = action !== null && actionTargetOf(view, action) !== null
  const preferredIndex = showsAction ? -1 : [methods.findIndex((method) => method.first), methods.findIndex((method) => method.id === 'find_first'), 0]
    .find((index) => index >= 0 && index < methods.length) ?? -1
  const preferred = methods[preferredIndex]
  // The one predicate (v12/actions offeredMove), so the Frame shows exactly the move the chat would (frameShowsMove hides it there); it is the last turn's.
  // Where Core serves an action, it is drawn here instead and no move is offered.
  const move = offeredMove(view, sid, gone ?? null)
  const answerIndex = view.chat.length - 1
  if (!showsAction && (view.proposal !== null || (move === null && preferred === undefined))) return null

  const launch = (method: string) => {
    revealOlumiSurface()
    void askMethod(method)
  }

  return (
    <section className="grid min-w-0 gap-3 rounded-lg border border-emphasis bg-panel p-[var(--space-3)]" data-testid="frame-pass">
      <h2 className={`${lookType.heading} m-0 flex items-center gap-2 text-text-header`}>
        <OkIcon id="olumi-mark" decorative />What to check next
      </h2>
      {showsAction ? <ActionStep view={view} at="frame" /> : move !== null ? <>
        <p className={`${lookType.body} m-0 whitespace-pre-wrap break-words text-text-header`}><Words parts={move.next.text} at={`chat.${answerIndex}.answer.next.text`} /></p>
        <button type="button" disabled={busy || sid === null} className={`${LOOK_CHIP_OUTLINE_CLASS} justify-self-start`}
          data-view={`chat.${answerIndex}.answer.next.label`} onClick={() => { revealOlumiSurface(); void takeMove(move.turn, move.next) }}>{move.next.label}</button>
      </> : preferred === undefined ? null : (
        <button type="button" disabled={busy || sid === null} className={`${LOOK_CHIP_OUTLINE_CLASS} justify-self-start`}
          data-view={`session.methods.${preferredIndex}.text`} onClick={() => launch(preferred.id)}>{preferred.text}</button>
      )}
      {methods.length === 0 ? null : <details className={lookType.meta}>
        <summary className="cursor-pointer text-text-body">All coaching tools</summary>
        <ul className="m-0 mt-2 grid list-none gap-1 p-0">
          {methods.map((method, index) => (
            <li key={method.id}>
              <button type="button" disabled={busy || sid === null} data-view={`session.methods.${index}.text`}
                className={`${LOOK_CHIP_OUTLINE_CLASS} text-left`} onClick={() => launch(method.id)}>{method.text}</button>
            </li>
          ))}
        </ul>
      </details>}
    </section>
  )
}
