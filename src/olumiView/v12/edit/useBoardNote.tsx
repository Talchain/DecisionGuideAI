import { useMemo, useSyncExternalStore } from 'react'
import { ICONS, OkIcon } from '../../look/icons'
import { isMenuOpen, subscribeMenuOpen } from '../../look/menuArbiter'
import { useAnchoredTip } from '../../look/Tip'
import type { BoardNoteLine } from './boardNoteLines'
import { useLaneEditor } from './editorStore'
import { anySurfaceOpen, useLaneInspector } from './inspectorStore'
import { useEscapeLayer } from './escapeLayers'

export function useBoardNote(id: string | undefined, lines: readonly BoardNoteLine[] | undefined, legacy?: string) {
  const editing = useLaneEditor((s) => s.active !== null)
  const sheet = useLaneInspector(anySurfaceOpen)
  const menu = useSyncExternalStore(subscribeMenuOpen, isMenuOpen, isMenuOpen)
  const rows = useMemo(() => lines?.map(({ marks, markAt, ...line }) => ({
    ...line, markAt,
    mark: marks?.map((mark) => <span key={mark} data-view={markAt} role="img" aria-label={ICONS[mark].hover}><OkIcon id={mark} size={14} decorative /></span>),
  })), [lines])
  const tip = useAnchoredTip(legacy, id === undefined ? 'peek' : undefined, undefined, undefined, rows,
    id === undefined ? undefined : { id, blocked: editing || sheet || menu })
  const shown = id !== undefined && tip.describedBy !== undefined
  useEscapeLayer(shown, tip.dismiss)
  return tip
}
