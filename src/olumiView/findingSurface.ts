/**
 * The Olumi panel and question card draw Core's `run.finding` only when named here.
 *  - 'panel': the Olumi tab is fronted, either an option has a calculated result or the Frame is shown, and the newest answered reply draws no lead.
 *  - 'question': otherwise, on the question card.
 *  - null: Core sends no finding, or the panel owns the fact and already draws it in its newest lead.
 */
import { create } from 'zustand'
import { newestLeadDrawn } from './early'
import { useViewStore } from './store'
import { findingOf, hasAnyResult } from './v12/contract'
import { useFrameShown } from './v12/frame/useFrameStage'
import type { View } from './client'

export type FindingSurface = 'panel' | 'question'

/** Whether the dock is open on its Olumi tab with no overlay panel over it. Published by the dock, the only place that knows. */
export const useDockFrontsOlumi = create<{ fronted: boolean; set: (fronted: boolean) => void }>((set) => ({ fronted: false, set: (fronted) => set({ fronted }) }))

export const findingSurfaceOf = (view: Pick<View, 'model' | 'chat' | 'draft' | 'turn'> | null, ui: { olumiFronted: boolean; frameShown: boolean }): FindingSurface | null => {
  if (findingOf(view?.model) === null) return null
  if (ui.olumiFronted && (hasAnyResult(view?.model) || ui.frameShown)) return newestLeadDrawn(view) === null ? 'panel' : null
  return 'question'
}

export const useFindingSurface = (): FindingSurface | null => {
  const view = useViewStore((s) => s.view)
  const olumiFronted = useDockFrontsOlumi((s) => s.fronted)
  const frameShown = useFrameShown()
  return findingSurfaceOf(view, { olumiFronted, frameShown })
}
