import { useLayoutEffect } from 'react'
import { create } from 'zustand'
import { useWrites } from '../../../olumiCore/team/writes'

export type ConnectionStep =
  | { step: 'drag'; pointer: number }
  | { step: 'target'; anchor: HTMLElement | { x: number; y: number } }
  | { step: 'sign'; to: string; fromLabel: string; toLabel: string; anchor: HTMLElement | { x: number; y: number } }

export type Connection = ConnectionStep & { sid: string; base: number; from: string }

type Editor = { key: string; host: string; writeKey: string; opener?: HTMLElement; connection?: Connection }
type Draft = {
  values: Record<string, string>
  error?: string | null
  receipt?: string | null
  trying?: boolean
}

type State = {
  active: Editor | null
  focusReturn: Editor | null
  lastKey: string | null
  drafts: Readonly<Record<string, Draft>>
  start: (editor: Editor) => boolean
  release: (restore?: boolean) => void
  update: (key: string, patch: Partial<Draft>) => void
  forget: (key: string) => void
}

export const EMPTY_DRAFT: Draft = { values: {} }
export const editorBusy = (active = useLaneEditor.getState().active): boolean =>
  active !== null && useWrites.getState().sending[active.writeKey] === true

export const useLaneEditor = create<State>()((set, get) => ({
  active: null,
  focusReturn: null,
  lastKey: null,
  drafts: {},
  start: (active) => {
    if (editorBusy()) return false
    // Closing an edit keeps its draft. Only starting a different field retires it.
    set((state) => ({
      active,
      focusReturn: null,
      lastKey: active.key,
      drafts: state.lastKey === active.key ? state.drafts : {},
    }))
    return true
  },
  release: (restore = false) => {
    const { active } = get()
    if (active === null) return
    set({ active: null, focusReturn: restore && active.opener !== undefined ? active : null })
  },
  update: (key, patch) => set((state) => state.lastKey === key ? {
    drafts: { ...state.drafts, [key]: { ...(state.drafts[key] ?? EMPTY_DRAFT), ...patch } },
  } : state),
  forget: (key) => set((state) => {
    if (!(key in state.drafts)) return state
    const { [key]: removed, ...drafts } = state.drafts
    return { drafts }
  }),
}))

/** The opener is revealed by the same commit that closes the editor. */
export function useEditorFocusReturn(host: string, key: string): void {
  const returning = useLaneEditor((state) => {
    const pending = state.focusReturn
    return pending?.host === host && pending.key === key ? pending : null
  })
  useLayoutEffect(() => {
    if (returning === null || useLaneEditor.getState().focusReturn !== returning) return
    useLaneEditor.setState({ focusReturn: null })
    if (returning.opener?.isConnected) returning.opener.focus({ preventScroll: true })
  }, [returning])
}
