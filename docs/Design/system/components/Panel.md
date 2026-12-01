# Panel

Use these shared parts for the right-hand panel in the Olumi lane. Import them from `src/olumiView/ds/panel`. Each root carries a `data-ds="panel-…"` attribute.

## Anatomy

| Part | Props | Use |
|---|---|---|
| `PanelTool` | `picker?`, `actions?`, `children` | The tab body: the panel measure (`PANEL_MEASURE`, 440px), Reasoning's padding (16px sides, 12px top and bottom; `flush` when a wrapper already pads it) and Section gaps. Either header slot adds a row with the picker on the left and actions on the right. |
| `PanelSection` | `heading`, `count?`, `fold?`, `marker?`, `meta?`, `children` | An h3 and a body with Stack gaps. A marker leads the title, the count follows it and meta sits to the side. Set `fold` to `open` or `closed` for a fold with that initial state. |
| `PanelRow` | `lead?`, `label`, `value?`, `action?`, `words?`, `onPress?`, `selected?` | A single item with a leading mark, label and right-aligned tabular value. Supply `words` for Hover. With `onPress`, the whole row is a button and its slots take non-interactive content. Put a separate action in a static row. |
| `PanelTable` | `caption`, `columns` with `key`, `label` and `align?`, `rows` with `key`, `lead?` and `cells` | Compare the same fields across items. Name the table with its caption and key each row's cells by column key. A lead adds a shared first column. Use `align="end"` for figures. |
| `PanelTile` | `icon?`, `heading`, `meta?`, `subjects?`, `selected?`, `onPress?`, `words?` | A bordered button tile for a compact item such as a check. Pass subject letters for the shared letter chips and `words` for Hover. Give interactive tiles an `onPress` callback. |
| `PanelTileGrid` | `children` | Lay out tiles in two columns with Stack gaps. |
| `PanelEmpty` | `scope`, `reason`, `detail?`, `action?` with `label` and `onPress` | A cell shows the reason with optional Hover detail. A section or tool shows one reason paragraph and can offer one quiet action. An empty reason leaves the slot empty. |
| `PanelPicker` | `label`, `items` with `key`, `lead?` and `text`, `pressed`, `onPress`, `kind` | Use `multi` for independent chips and `single` for one active chip. Use `segmented` for a radiogroup with one tab stop and arrow keys that move focus and selection. Update `pressed` when the picker calls `onPress`. |
| `PanelSelect` | `label`, `value`, `options` with `key` and `text`, `onChange` | A field button for one choice from a menu. Pass the selected key as `value`. The lane Menu handles navigation, selection and Escape. |
| `PanelField` | `label` and input props | A visible label and a field for typed input. Pass native input props for its type, value, bounds and events. |

## Unknowns

**In the panel, an unknown is its reason in words, never a dashed box.** This amends [principle 5](../README.md#principles) for the panel only. Pass the reason from the caller.

## Wiring

- `PanelTool`, `PanelSection`, `PanelRow` and `PanelTile` pass DOM attributes through to their root: handlers, aria, `tabIndex` and `data-*` hooks. They never take a class or a style. Parts name their heading `heading`, never `title`, so no source reads as a native title.
- `PanelSection` takes `open` and `onToggle` when the caller owns the fold state. `variant="quiet"` is the inline fold inside running content ("+3 more", a reply's history): a meta-size toggle line, no heading; the chevron sits on the first line of a wrapping heading. It replaces native `<details>` in the panel.
- `PanelTileGrid as="ul"` holds list items.
- `PanelPicker buttonRef` hands each button to the caller for focus moves.

## Shared actions

- Check (Reasoning) has the coaching answer box. Analysis links into Check for follow-up.
- Olumi’s pending proposal is reviewed, approved or set aside in the proposal card in chat. Analysis and Model each use a quiet `PanelRow` to open it.
- Model uses `PanelEmpty` for the existing Compare note until the scenario has two approved versions.
