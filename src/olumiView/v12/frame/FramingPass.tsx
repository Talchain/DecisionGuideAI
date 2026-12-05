import { revealOlumiSurface } from '../../../canvas/conversation/revealOlumi'
import { lookType } from '../../../styles/typography'
import { LOOK_CHIP_OUTLINE_CLASS } from '../../../v5/blocks/chipClass'
import type { View } from '../../client'
import { sessionOf } from '../../layout'
import { OkIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { askMethod, moveKey, moveTapDrawn, takeMove, useViewChat, Words } from '../../ViewChat'

export function FramingPass({ view }: { view: View }): JSX.Element | null {
  const sid = useViewStore((s) => s.sid)
  const busy = useViewChat((s) => s.busy)
  const gone = useViewChat((s) => s.gone)
  const methods = sessionOf(view)?.methods ?? []
  const preferredIndex = [methods.findIndex((method) => method.first), methods.findIndex((method) => method.id === 'find_first'), 0]
    .find((index) => index >= 0 && index < methods.length) ?? -1
  const preferred = methods[preferredIndex]
  let answerIndex = view.chat.length - 1
  while (answerIndex >= 0 && view.chat[answerIndex]?.answer == null) answerIndex--
  const answer = view.chat[answerIndex]
  const next = answer?.answer?.next
  // The chat's own tap predicate (moveTapDrawn), so the Frame shows the move exactly when the chat would have (ViewChat frameShowsMove hides it there).
  const move = answer !== undefined && next?.newest === true
    && moveTapDrawn(sid, next, sid !== null && gone === moveKey(sid, answer.id, next.move)) ? { turn: answer.id, next } : null
  if (view.proposal !== null || (move === null && preferred === undefined)) return null

  const launch = (method: string) => {
    revealOlumiSurface()
    void askMethod(method)
  }

  return (
    <section className="grid min-w-0 gap-3 rounded-lg border border-emphasis bg-panel p-[var(--space-3)]" data-testid="frame-pass">
      <h2 className={`${lookType.heading} m-0 flex items-center gap-2 text-text-header`}>
        <OkIcon id="olumi-mark" decorative />What to check next
      </h2>
      {move !== null ? <>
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
