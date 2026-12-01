/**
 * The Olumi panel, Frame and question card draw Core's `run.finding` only when named here.
 *  - 'panel': the Olumi tab is fronted, an option has a calculated result and the newest answered reply draws no lead.
 *  - 'frame': the Frame stands over the canvas and no option has a calculated result.
 *  - 'question': otherwise, on the question card.
 *  - null: Core sends no finding, or the fronted results panel already draws the fact in its newest lead.
 */
import { create } from 'zustand'
import { newestLeadDrawn } from './early'
import { useViewStore } from './store'
import { findingOf, hasAnyResult } from './v12/contract'
import { useFrameShown } from './v12/frame/useFrameStage'
import type { View } from './client'

export type FindingSurface = 'panel' | 'frame' | 'question'

/** Whether the dock is open on its Olumi tab with no overlay panel over it. Published by the dock, the only place that knows. */
export const useDockFrontsOlumi = create<{ fronted: boolean; set: (fronted: boolean) => void }>((set) => ({ fronted: false, set: (fronted) => set({ fronted }) }))

export const findingSurfaceOf = (view: Pick<View, 'model' | 'chat' | 'draft' | 'turn'> | null, ui: { olumiFronted: boolean; frameShown: boolean }): FindingSurface | null => {
  if (findingOf(view?.model) === null) return null
  const hasResult = hasAnyResult(view?.model)
  // While the Olumi tab is on screen and an option has a result, the panel owns this fact: it draws the finding, or nothing where its newest lead already says it.
  if (ui.olumiFronted && hasResult) return newestLeadDrawn(view) === null ? 'panel' : null
  return ui.frameShown && !hasResult ? 'frame' : 'question'
}

export const useFindingSurface = (): FindingSurface | null => {
  const view = useViewStore((s) => s.view)
  const olumiFronted = useDockFrontsOlumi((s) => s.fronted)
  const frameShown = useFrameShown()
  return findingSurfaceOf(view, { olumiFronted, frameShown })
}
