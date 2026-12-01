# Tabs

The Olumi lane's right-hand tab order is Olumi, Analysis, Check (Reasoning), Compare, Stress-test, Model and Team.

Compare appears once the scenario has two approved versions. Until then, Model carries the existing note about what approval is needed.

**Status: built.**

## Anatomy

- **Strip** has a minimum height of 45px and up to seven tabs.
- **Tab** is a 44px-high `role="tab"` button in `viewPanelMeta`. Unselected tabs use their registry icon.
- **Selected**: `SELECTED`. The tab gets an `h-8` pill, `rounded-full`, with a 1px `text-header` ring, `bg-panel-hover`, and `text-header` at 500, and it shows its label.
- **Focus**: a 2px ring in `text-header`.

The expanded strip uses one tab stop. Left and Right move focus and selection through the visible tabs, wrapping at either end. Home and End select the first and last visible tabs. The collapsed rail keeps visible tabs in natural tab order.

## Code

- `src/canvas/components/workspaceShell/WorkspaceShellTabStrip.tsx`
- `src/canvas/components/workspaceShell/shellContract.ts`
- `src/styles/selected.ts` (`SELECTED`)

This preview is a static rendition at UI `9aa1b195`.
