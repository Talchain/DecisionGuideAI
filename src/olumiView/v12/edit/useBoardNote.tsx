import { useMemo, useState, useSyncExternalStore } from 'react'
import { isOlumiCoreLane } from '../../../olumiCore/lane'
import { ICONS, OkIcon } from '../../look/icons'
import { isMenuOpen, subscribeMenuOpen } from '../../look/menuArbiter'
import { focusRing, useAnchoredTip } from '../../look/Tip'
import type { BoardNoteLine } from './boardNoteLines'
import { useLaneEditor } from './editorStore'
import { anySurfaceOpen, useLaneInspector } from './inspectorStore'
import { useEscapeLayer } from './escapeLayers'

export function useBoardNote(id: string | undefined, lines: readonly BoardNoteLine[] | undefined, legacy?: string, cardAttribution?: string) {
  const attribution = cardAttribution ?? ''
  const suppressCardPointer = isOlumiCoreLane() && id !== undefined && cardAttribution !== undefined
  const editing = useLaneEditor((s) => s.active !== null)
  const sheet = useLaneInspector(anySurfaceOpen)
  const menu = useSyncExternalStore(subscribeMenuOpen, isMenuOpen, isMenuOpen)
  const [focused, setFocused] = useState(false)
  const rows = useMemo(() => lines?.map(({ marks, markAt, ...line }) => ({
    ...line, markAt,
    mark: marks?.map((mark) => <span key={mark} data-view={markAt} role="img" aria-label={ICONS[mark].hover}><OkIcon id={mark} size={14} decorative /></span>),
  })), [lines])
  const focusLine = useMemo(() => id !== undefined && focused && attribution !== ''
    ? [...(rows ?? []), { text: attribution, at: id }]
    : rows, [id, focused, attribution, rows])
  // Attribution can open a keyboard note by itself. Pointer entry still needs ordinary note rows.
  const tip = useAnchoredTip(legacy ?? attribution, id === undefined ? 'peek' : undefined, undefined, undefined, focusLine,
    id === undefined ? undefined : { id, blocked: editing || sheet || menu })
  const dismiss = () => { setFocused(false); tip.dismiss() }
  const shown = id !== undefined && tip.describedBy !== undefined
  useEscapeLayer(shown, dismiss)
  if (attribution === '') {
    return suppressCardPointer
      ? { ...tip, handlers: { ...tip.handlers, onPointerEnter: () => {} } }
      : tip
  }
  return {
    ...tip,
    dismiss,
    handlers: {
      ...tip.handlers,
      onFocus: (e: Parameters<typeof tip.handlers.onFocus>[0]) => {
        if (focusRing(e)) setFocused(true)
        tip.handlers.onFocus(e)
      },
      onBlur: () => { setFocused(false); tip.handlers.onBlur() },
      onPointerEnter: (e: Parameters<typeof tip.handlers.onPointerEnter>[0]) => {
        if (suppressCardPointer) return
        if (!shown) setFocused(false)
        if (rows?.length) tip.handlers.onPointerEnter(e)
      },
    },
  }
}
