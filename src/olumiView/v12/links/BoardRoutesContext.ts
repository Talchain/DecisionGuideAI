import { createContext } from 'react'
import type { Blocked, Route } from './router'

export type BoardRoutes = Map<string, Route | Blocked>

export const BoardRoutesContext = createContext<BoardRoutes | null | undefined>(undefined)
