import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useViewStore } from '../../store'
import { OkIcon } from '../../look/icons'
import { LOOK_TOOLBAR_LABEL } from '../../look/toolbar'
import { useOverview } from '../../strategy/overview/useOverview'
import { useCompare } from '../views/useCompare'
import { useDockInset } from '../bands/KeyPill'
import { FramePage, FRAME_WORDS } from './FramePage'
import { useFrameShown, useFrameStage } from './useFrameStage'
import { useEscapeLayer } from '../edit/escapeLayers'

const DOCK = '[data-testid="outputs-dock"]'

/** The header's opener, beside the Strategy Overview's: pressed while the Frame stands over the canvas; drawn only with a model. */
export function FrameOpener(): JSX.Element | null {
  const has = useViewStore((s) => s.view?.model != null)
  const open = useFrameStage((s) => s.open)
  if (!has) return null
  return (
    <button type="button" aria-pressed={open} data-testid="frame-opener"
      onClick={({ currentTarget }) => {
        if (open) {
          useFrameStage.getState().hide()
          currentTarget.focus({ preventScroll: true })
          return
        }
        flushSync(() => {
          useOverview.getState().hide()
          useCompare.getState().hide()
          useFrameStage.getState().show()
        })
        currentTarget.ownerDocument.querySelector<HTMLElement>('[data-testid="frame-stage"] [data-testid="frame-question"]')?.focus({ preventScroll: true })
      }}
      className={LOOK_TOOLBAR_LABEL}>
      <OkIcon id="goal" size={14} decorative inherit />{FRAME_WORDS.question}
    </button>
  )
}

/**
 * The Frame over the canvas region only: the same box the Compare stage uses, so the dock (chat) stays visible and usable. It opens by itself
 * once per scenario load (first time a model is there); one stage at a time (the Overview or Compare opening shuts it); Esc closes it and
 * focus returns to the opener.
 */
export function FrameStage(): JSX.Element | null {
  const view = useViewStore((s) => s.view)
  const sid = useViewStore((s) => s.sid)
  const armedFor = useFrameStage((s) => s.armedFor)
  const overview = useOverview((s) => s.open)
  const compare = useCompare((s) => s.open)
  const inset = useDockInset()
  const hasModel = view?.model != null
  useEffect(() => { if (hasModel && sid !== null && armedFor !== sid) useFrameStage.getState().arm(sid) }, [hasModel, sid, armedFor])
  useEffect(() => { if (overview || compare) useFrameStage.getState().hide() }, [overview, compare])
  const shown = useFrameShown()
  const anchor = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const marker = anchor.current
    const parent = marker?.parentElement
    if (!shown || marker == null || parent == null) return

    const stage = marker.ownerDocument.createElement('div')
    stage.setAttribute('role', 'region')
    stage.setAttribute('aria-label', FRAME_WORDS.question)
    stage.dataset.testid = 'frame-stage'
    stage.className = 'absolute inset-y-0 left-0 z-[1250] overflow-hidden bg-canvas'
    const blocked = new Set<Element>()
    const syncSiblings = () => {
      const siblings = Array.from(parent.children)
      const dock = siblings.find((element) => element.matches(DOCK))
      // The dock renders earlier in ViewFlow. Put the Frame before it in DOM order so native Tab reaches it.
      const next = dock ?? marker
      if (stage.nextSibling !== next) parent.insertBefore(stage, next)
      for (const element of siblings) {
        if (element === stage || element === dock || element === marker || element.hasAttribute('inert')) continue
        element.setAttribute('inert', '')
        blocked.add(element)
      }
    }
    syncSiblings()
    const observer = new MutationObserver(syncSiblings)
    observer.observe(parent, { childList: true })
    setBox(stage)
    return () => {
      observer.disconnect()
      for (const element of blocked) element.removeAttribute('inert')
      stage.remove()
      setBox(null)
    }
  }, [shown])
  useLayoutEffect(() => { if (box !== null) box.style.right = `${inset}px` }, [inset, box])

  const close = () => {
    const opener = box?.ownerDocument.querySelector<HTMLElement>('[data-testid="frame-opener"]')
    useFrameStage.getState().hide()
    opener?.focus({ preventScroll: true })
  }
  // Escape closes it by the one shared rule (v12/edit/escapeLayers.ts): a menu or dialog over it handles its own press first.
  useEscapeLayer(shown, close)
  if (!shown) return null
  return <><span ref={anchor} hidden />{box === null ? null : createPortal(<FramePage view={view!} onClose={close} />, box)}</>
}
