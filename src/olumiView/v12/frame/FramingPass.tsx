import { useState } from 'react'
import { typedPressIdOf } from '../../../canvas/conversation/actionRegistry'
import { askAi, askAiStage } from '../../../canvas/conversation/askAi'
import { revealOlumiSurface } from '../../../canvas/conversation/revealOlumi'
import { useCanvasStore } from '../../../canvas/store'
import { typography } from '../../../styles/typography'
import type { View } from '../../client'
import { OkIcon } from '../../look/icons'
import { useViewStore } from '../../store'
import { moveKey, takeMove, useViewChat } from '../../ViewChat'

const METHOD = 'pre_mortem'
const ASK = 'Ask for a pre-mortem'
const BUTTON = `${typography.viewPanelHeading} min-h-8 rounded-md px-2 text-text-header focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header`

export function FramingPass({ view }: { view: View }): JSX.Element | null {
  const [skipped, setSkipped] = useState(false)
  const askPress = useCanvasStore(s => typedPressIdOf('pre_mortem', askAiStage(s)))
  const sid = useViewStore((s) => s.sid)
  const busy = useViewChat((s) => s.busy)
  const gone = useViewChat((s) => s.gone)
  // Core view.ts hands the latest active reply to session.ts withMove. The panel keeps
  // the reply's own words. The sheet uses its typed move and a short action label.
  let answerIndex = view.chat.length - 1
  while (answerIndex >= 0 && view.chat[answerIndex]?.answer == null) answerIndex--
  const reply = view.chat[answerIndex]
  const next = reply?.answer?.next
  const served = reply && next?.newest && next.move === METHOD && (sid === null || gone !== moveKey(sid, reply.id, METHOD))
    ? { turn: reply.id, next }
    : null
  if (skipped || (served === null && askPress === undefined)) return null

  const start = () => {
    if (served === null) {
      if (askAi({ intent: 'pre-mortem', pressId: askPress }) === 'sent') setSkipped(true)
      return
    }
    revealOlumiSurface()
    void takeMove(served.turn, served.next).then((sent) => { if (sent) setSkipped(true) })
  }
  return (
    <section className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-panel-border bg-panel px-3 py-2" data-testid="frame-pass"
      data-view={served === null ? undefined : `chat.${answerIndex}.answer.next.move`}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="inline-flex shrink-0 text-text-light"><OkIcon id="method-mark" size={14} decorative inherit /></span>
        <h2 className={`${typography.viewPanelHeadline} m-0 text-text-header`}>Sharpen the frame</h2>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || (served !== null && sid === null)} className={`${BUTTON} border border-panel-border hover:bg-panel-hover disabled:text-text-light`} onClick={start}>
          {served === null ? ASK : 'Start pre-mortem'}
        </button>
        <button type="button" className={`${BUTTON} hover:bg-panel-hover`} onClick={() => setSkipped(true)}>Skip</button>
      </div>
    </section>
  )
}
