# Details sheet

Click a card or link to pin its sheet. The sheet holds the editable fields, authorship and actions. The board has its own read-only hover note.

**Status: built.** Still to do: the value row's buttons are 28 and 32px, while the Edit form's are 44px. The Editing page records the wider editing model.

## Anatomy

- **Frame**: 280px wide, `radius-lg` (14px), a `border-default` hairline, `bg-panel`, `shadow-2`, `p-3` and `gap-3`, with `viewPanelBody` text. Its height is capped at 60% of the window, and it sits on layer 60.
- **Heading**: the editable card name in `panelHeader`. Card and figure authorship stay visible, with marks for held Olumi changes.
- **Close**: a 28px square.
- **Body**: `space-y-3`. Row labels are `viewPanelMeta`, 64px wide. “Where this comes from” starts folded with `py-2.5`.
- **Value row**: `grid gap-2`. Enter saves a direct edit. “Try without saving” is a separate secondary action. When opened from “Try a figure”, the row offers only Try and Enter runs the what-if. The draft, base version and receipt follow the field across the face and sheet. An unmeasured bound opens its target’s field in the sheet from both board views.
- **Actions**: `VIEW_CHIP_CLASS` chips plus a More icon button.

## Behaviour

- Placed by `placeBeside`: beside the card, or below or above it, never covering it, and 8px from every edge.
- Escape cancels an active edit and restores focus as soon as its opener is visible. Reopening the same title or value field restores its draft until a different edit starts. With no active edit, Escape closes the sheet and clears the selection.

## Code

- `src/olumiView/v12/edit/LaneInspector.tsx`
- `src/olumiView/v12/inspect/ValueRow.tsx`
- `src/olumiView/v12/edit/placeBeside.ts`
- `src/olumiView/v12/edit/inspectorStore.ts`
- `src/olumiView/v12/edit/editorStore.ts`

This preview is a static rendition at UI `9aa1b195`, with example content.
