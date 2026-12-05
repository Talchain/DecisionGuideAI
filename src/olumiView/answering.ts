import type { View } from './client'

/** A turn on the scenario on screen is being answered in core (core API v1.28: the View's `turn`); Send waits until it has answered. */
export const isAnswering = (view: View | null): boolean => view?.turn?.status === 'answering'
