/**
 * Is a canvas surface open (the inspector's one surface, or any local board sheet)? inspectorStore writes this; Tip reads it to silence board
 * notes while a surface is open (s2-behaviour). A LEAF (zustand only): the tip layer must not import the editor store, whose imports reach the
 * panels (L49: Tip → inspectorStore put the results panels into the Reasoning tab's copy scope and closed the icons cycle).
 */
import { create } from 'zustand'

export const useSurfaceOpen = create<{ readonly open: boolean }>()(() => ({ open: false }))
