/**
 * Compute the reserved area at the right edge for the OutputsDock —
 * `vw - dock.left` captures the dock's width AND any right-edge gap
 * (e.g. `right: 12px`). The OutputsDock is the only element in the app
 * with this aria-label, so the selector is unambiguous.
 *
 * Returns 0 when the dock element is absent (FF-off path) or has zero
 * size (defensive — e.g. hidden via CSS). No half-viewport guard:
 * narrow viewports legitimately place a right-anchored dock with
 * `dock.left < vw/2`, and the inset must still be reserved so the
 * floating panel doesn't drift under it.
 */
export function measureDockInset(): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 0
  const dock = document.querySelector('aside[aria-label="Outputs dock"]') as HTMLElement | null
  if (!dock) return 0
  const rect = dock.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return 0
  const inset = window.innerWidth - rect.left
  return inset > 0 ? inset : 0
}
