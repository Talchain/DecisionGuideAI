import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { ICONS, OkIcon } from '../../look/icons'
import { isMenuOpen, subscribeMenuOpen } from '../../look/menuArbiter'
import { useAnchoredTip } from '../../look/Tip'
import type { BoardNoteLine } from './boardNoteLines'
import { useLaneEditor } from './editorStore'
import { anySurfaceOpen, useLaneInspector } from './inspectorStore'
import { useEscapeLayer } from './escapeLayers'

// Some sheets, such as the canvas key and worked steps, have local open state.
const SHEETS = '[role="dialog"], [role="menu"], .ok-float:not([role="tooltip"], [role="status"], [role="alert"], .ok-chat-float)'
const canOpenNote = (): boolean => !Array.from(document.querySelectorAll(SHEETS))
  .some((element) => element.closest('[hidden], [aria-hidden="true"], details:not([open])') === null)

export function useBoardNote(id: string | undefined, lines: readonly BoardNoteLine[] | undefined, legacy?: string) {
  const editing = useLaneEditor((s) => s.active !== null)
  const sheet = useLaneInspector(anySurfaceOpen)
  const menu = useSyncExternalStore(subscribeMenuOpen, isMenuOpen, isMenuOpen)
  const rows = useMemo(() => lines?.map(({ marks, ...line }) => ({
    ...line,
    mark: marks?.map((mark) => <span key={mark} role="img" aria-label={ICONS[mark].hover}><OkIcon id={mark} size={14} decorative /></span>),
  })), [lines])
  const tip = useAnchoredTip(legacy, id === undefined ? 'peek' : undefined, undefined, undefined, rows,
    id === undefined ? undefined : { id, blocked: editing || sheet || menu, canOpen: canOpenNote })
  const shown = id !== undefined && tip.describedBy !== undefined
  const dismiss = useRef(tip.dismiss)
  dismiss.current = tip.dismiss
  useEscapeLayer(shown, tip.dismiss)
  useLayoutEffect(() => {
    if (!shown) return
    const check = () => { if (!canOpenNote()) dismiss.current() }
    const observer = new MutationObserver(check)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'role', 'aria-hidden'] })
    check()
    return () => observer.disconnect()
  }, [shown])
  return tip
}
