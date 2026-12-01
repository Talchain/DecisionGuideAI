/**
 * Where core's `run.finding` is drawn (S4, 19 Nov: "nothing is said twice"). The Olumi panel and the question card draw it only when named here.
 * The Frame never draws the finding. When the Olumi panel is off screen, the question card owns it.
 *  - 'panel': the Olumi tab is on screen, some option has a calculated result (without one the finding is a status the reply and the aim card already say),
 *    and the newest answered reply draws no lead. Where it draws one, that lead is the same fact in the panel's own place: NO surface draws the finding
 *    (S4 22:4xZ, url3c visual: the question card repeated it beside the lead).
 *  - 'question': otherwise, on the question card.
 *  - null: core sends no finding.
 */
import { create } from 'zustand'
import { newestLeadDrawn } from './early'
import { useViewStore } from './store'
import { findingOf, hasAnyResult } from './v12/contract'
import type { View } from './client'

export type FindingSurface = 'panel' | 'question'

/** Whether the dock is open on its Olumi tab with no overlay panel over it. Published by the dock, the only place that knows. */
export const useDockFrontsOlumi = create<{ fronted: boolean; set: (fronted: boolean) => void }>((set) => ({ fronted: false, set: (fronted) => set({ fronted }) }))

export const findingSurfaceOf = (view: Pick<View, 'model' | 'chat' | 'draft' | 'turn'> | null, ui: { olumiFronted: boolean }): FindingSurface | null => {
  if (findingOf(view?.model) === null) return null
  // While the Olumi tab is on screen and an option has a result, the panel owns this fact: it draws the finding, or nothing where its newest lead already says it.
  if (ui.olumiFronted && hasAnyResult(view?.model)) return newestLeadDrawn(view) === null ? 'panel' : null
  return 'question'
}

export const useFindingSurface = (): FindingSurface | null => {
  const view = useViewStore((s) => s.view)
  const olumiFronted = useDockFrontsOlumi((s) => s.fronted)
  return findingSurfaceOf(view, { olumiFronted })
}
