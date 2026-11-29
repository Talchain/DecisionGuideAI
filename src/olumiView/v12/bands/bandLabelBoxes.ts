import { create } from 'zustand'
import type { Box } from '../links/router'

interface BandLabelBoxesState {
  boxes: Box[]
  put(boxes: readonly Box[]): void
}

export const useBandLabelBoxes = create<BandLabelBoxesState>((set, get) => ({
  boxes: [],
  put: (measured) => {
    const boxes = [...measured].sort((a, b) => a.id.localeCompare(b.id))
    const current = get().boxes
    if (current.length === boxes.length && current.every((a, i) => {
      const b = boxes[i]!
      return a.id === b.id && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
    })) return
    set({ boxes })
  },
}))
