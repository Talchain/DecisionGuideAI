import { useState } from 'react'
import { revealOlumiSurface } from '../../../canvas/conversation/revealOlumi'
import { typography } from '../../../styles/typography'
import { VIEW_CHIP_CLASS, VIEW_CHIP_PRIMARY_CLASS } from '../../../v5/blocks/chipClass'
import type { View } from '../../client'
import { sessionOf } from '../../layout'
import { HoverButton } from '../../look/Hover'
import { ICONS, OkIcon, sessionMethodIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { askMethod, moveKey, takeMove, useViewChat } from '../../ViewChat'

const PRE_MORTEM = 'pre_mortem'
const STEP_IDS = ['success', 'right_question', 'have_true', 'else_do', PRE_MORTEM] as const

export function FramingPass({ view }: { view: View }): JSX.Element | null {
  const [selected, setSelected] = useState<string | null>(null)
  const [closed, setClosed] = useState(false)
  const sid = useViewStore((s) => s.sid)
  const busy = useViewChat((s) => s.busy)
  const gone = useViewChat((s) => s.gone)

  const methods = sessionOf(view)?.methods ?? []
  const steps = STEP_IDS.flatMap((id) => {
    const index = methods.findIndex((method) => method.id === id)
    const method = methods[index]
    return method === undefined ? [] : [{ method, index, icon: sessionMethodIcon(id) }]
  })
  const current = Math.max(0, steps.findIndex(({ method }) => method.id === selected))
  const step = steps[current]
  if (closed || step === undefined) return null

  const following = steps[current + 1]

  // Core's newest answered turn can carry the typed pre-mortem move.
  let answerIndex = view.chat.length - 1
  while (answerIndex >= 0 && view.chat[answerIndex]?.answer == null) answerIndex--
  const reply = view.chat[answerIndex]
  const next = reply?.answer?.next
  const served = step.method.id === PRE_MORTEM && reply && next?.newest && next.move === PRE_MORTEM
    && (sid === null || gone !== moveKey(sid, reply.id, PRE_MORTEM))
    ? { turn: reply.id, next }
    : null

  const start = () => {
    revealOlumiSurface()
    if (served === null) void askMethod(step.method.id)
    else void takeMove(served.turn, served.next).then((sent) => { if (sent) setClosed(true) })
  }
  const advance = () => {
    if (following === undefined) setClosed(true)
    else setSelected(following.method.id)
  }

  return (
    <section className="grid min-w-0 gap-3 rounded-lg border border-panel-border bg-panel p-4" data-testid="frame-pass"
      data-view="session.methods">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${typography.viewPanelHeading} m-0 flex items-center gap-2 text-text-header`}>
          <OkIcon id="method-mark" size={14} decorative />
          <span>Sharpen the frame <span className={`${typography.viewPanelMeta} text-text-light`}>· {current + 1} of {steps.length}</span></span>
        </h2>
        <div className="flex flex-wrap items-center gap-1">
          {steps.map(({ method, icon }) => (
            <HoverButton key={method.id} type="button" words={ICONS[icon].hover} aria-label={ICONS[icon].hover}
              aria-pressed={method.id === step.method.id}
              className={`${VIEW_CHIP_CLASS} aria-pressed:bg-panel-hover`} onClick={() => setSelected(method.id)}>
              <OkIcon id={icon} size={14} decorative inherit />
            </HoverButton>
          ))}
        </div>
      </div>
      <p className={`${typography.viewPanelHeadline} m-0 whitespace-pre-wrap break-words text-text-header`}
        data-view={`session.methods.${step.index}.text`}>{step.method.text}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || sid === null} className={VIEW_CHIP_PRIMARY_CLASS} onClick={start}
          data-view={served === null ? `session.methods.${step.index}.id` : `chat.${answerIndex}.answer.next.move`}>Start</button>
        <button type="button" className={VIEW_CHIP_CLASS} onClick={advance}>Skip</button>
        <button type="button" className={`${VIEW_CHIP_CLASS} ml-auto`} onClick={advance}>
          {following === undefined ? 'Next' : `Next: ${ICONS[following.icon].hover}`}
        </button>
      </div>
    </section>
  )
}
