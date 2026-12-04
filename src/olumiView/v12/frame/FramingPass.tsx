import { useState } from 'react'
import { revealOlumiSurface } from '../../../canvas/conversation/revealOlumi'
import { lookType } from '../../../styles/typography'
import { LOOK_CHIP_CLASS, LOOK_CHIP_OUTLINE_CLASS } from '../../../v5/blocks/chipClass'
import type { View } from '../../client'
import { sessionOf } from '../../layout'
import { OkIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { askMethod, moveKey, takeMove, useViewChat } from '../../ViewChat'
import { FIRST_FOR_YOUR_GOAL } from '../actionsMenu'

const PRE_MORTEM = 'pre_mortem'

export function FramingPass({ view }: { view: View }): JSX.Element | null {
  const [selected, setSelected] = useState<string | null>(null)
  const [closed, setClosed] = useState(false)
  const sid = useViewStore((s) => s.sid)
  const busy = useViewChat((s) => s.busy)
  const gone = useViewChat((s) => s.gone)

  const methods = sessionOf(view)?.methods ?? []
  const current = Math.max(0, methods.findIndex((method) => method.id === selected))
  const step = methods[current]
  if (closed || step === undefined) return null

  const following = methods[current + 1]

  // Core's newest answered turn can carry the typed pre-mortem move.
  let answerIndex = view.chat.length - 1
  while (answerIndex >= 0 && view.chat[answerIndex]?.answer == null) answerIndex--
  const reply = view.chat[answerIndex]
  const next = reply?.answer?.next
  const served = step.id === PRE_MORTEM && reply && next?.newest && next.move === PRE_MORTEM
    && (sid === null || gone !== moveKey(sid, reply.id, PRE_MORTEM))
    ? { turn: reply.id, next }
    : null

  const start = () => {
    revealOlumiSurface()
    if (served === null) void askMethod(step.id)
    else void takeMove(served.turn, served.next).then((sent) => { if (sent) setClosed(true) })
  }
  const advance = () => {
    if (following === undefined) setClosed(true)
    else setSelected(following.id)
  }

  return (
    <section className="mt-auto grid min-w-0 gap-3 rounded-lg border border-emphasis bg-panel p-[var(--space-3)]" data-testid="frame-pass"
      data-view="session.methods">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${lookType.heading} m-0 flex items-center gap-2 text-text-header`}>
          <OkIcon id="olumi-mark" decorative />
          <span>Sharpen the frame <span className={`${lookType.meta} text-text-light`}>· {current + 1} of {methods.length}</span></span>
        </h2>
        <div className="flex flex-wrap items-center gap-1">
          {methods.map((method, index) => (
            <button key={method.id} type="button"
              aria-pressed={method.id === step.id}
              aria-description={method.first ? FIRST_FOR_YOUR_GOAL : undefined}
              data-first={method.first ? '' : undefined} data-view={`session.methods.${index}.text`}
              className={`${LOOK_CHIP_CLASS} aria-pressed:bg-panel-hover data-[first]:shadow-[inset_0_-2px_var(--border-emphasis)]`} onClick={() => setSelected(method.id)}>
              {method.text}
            </button>
          ))}
        </div>
      </div>
      <p className={`${lookType.body} m-0 whitespace-pre-wrap break-words text-text-header`}
        data-view={`session.methods.${current}.text`}>{step.text}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || sid === null} className={LOOK_CHIP_OUTLINE_CLASS} onClick={start}
          data-view={served === null ? `session.methods.${current}.id` : `chat.${answerIndex}.answer.next.move`}>Start</button>
        <button type="button" className={LOOK_CHIP_CLASS} onClick={advance}>Skip</button>
        <button type="button" className={`${LOOK_CHIP_CLASS} ml-auto`} onClick={advance}>
          {following === undefined ? 'Next' : `Next: ${following.text}`}
        </button>
      </div>
    </section>
  )
}
