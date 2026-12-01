# Editing

This page records the current editing paths and the delivery order Paul approved. The original coverage audit was checked against `9aa1b195`.

## What a person can do today

The table is drawn from the audit's coverage matrix.

- **Directly** means a typed edit that saves at once.
- **Through Olumi** means the person asks in chat, or uses a prefilled request, and Olumi proposes a change for them to approve, where Core can express it.

| Element | Directly | Through Olumi | Not possible |
|---|---|---|---|
| Framing question | | Change it (Frame: Ask Olumi to change it) | Edit or delete the banner itself |
| Aim or limit | Rename it; change its target or bound figure; connect another card to it; remove an offered link | Its measure, comparator, unit or time reading; add or delete; change direction | Turn an aim into a limit (add the other one instead) |
| Option | Rename; add one; connect it to another card; remove an offered link | Delete; rule out or restore; set what it changes; change direction | Change its kind; type over its chance |
| Factor or input | Rename; change the figure, between a point and a range; add a standalone figure; connect cards; set an eligible link's strength; remove an offered link | Restate its unit; delete; reverse links; make it a setting; add workings | Convert it to another kind at will |
| Calculated result | Rename; edit its inputs; connect cards; remove an offered formula part | Revise its workings; delete | Type over the result |
| Risk | Rename; set its chance and size; add a risk to a figure | Change what it affects or how it works; delete | Change its kind |
| Claim or note | Add one, attached or standalone; keep Olumi's words | Revise its text (a direct rename can be refused); delete | Change its kind |
| Open question | Add one | Restate it; delete | Edit or delete Olumi's coaching questions as cards |
| Link | Drag a handle or use Connect to… to add a link where Core accepts it; set an eligible strength; remove it where Core offers removal | Reverse it; change its sign, ends or confidence; edit its wording | |
| Folded group | Remove one identified line | | Edit the group as a whole (edit its members instead) |
| Option setting | Change its backing figure where that figure is editable | Change what it sets, to which value and when; add, re-point or remove it | Change the setting line's sign or strength |
| Your own figure in Team | Give a new contribution | | Update, withdraw or undo a figure already given |

**Undo** takes back one level of your own latest direct edit, while it is still the newest version and no proposal is pending. It does not take back an approved Olumi proposal or a private contribution, and there is no saved redo.

Checked in code:

- The board has no Delete key (`deleteKeyCode` is null).

## Graph editing step A

Paul approved step A on 30 November 2026. Resting on a card or focusing it with the keyboard shows a read-only note with served context. A click pins the sheet, which keeps authorship and the folded source. Click an editable figure or use F2 or a double-click on the title to edit on the card. The same field uses one draft, base version and write path on the board and in the sheet. Enter saves a direct edit. “Try a figure” opens the field for a what-if only. Escape cancels the active edit, retains the typed draft and restores focus when its opener is visible.

## Graph editing step C1

Link creation is built in source for L44 or later. The person picks the direction and Core saves the link without a strength. The board redraws from the new View, including Core's explanation if the link leaves an earlier chance uncalculated. The existing saved undo uses the label and version Core offers for the person's latest edit.

## The editing model

Paul approved the first two delivery stages on 23 November 2026 (Open decisions, rows 6 and 7).

**Select an element, and its sheet holds everything about it that can be edited.**

- The sheet's heading edits the element's name or text.
- Its value, unit, settings, connections and workings are rows in the sheet. Clicking a field edits it in place.
- Every other way into an edit goes to the same field on the same record: the card pencil, the card ⋯ menu, a right-click, the Model tab, Frame and results in the panel.
- Making a link opens the direction picker on the board.
- A folded group opens a list of its records, so the person can pick one.
- A calculated result shows its inputs and workings and is clearly read-only.
- A private figure says whose it is and whether it has been revealed.

**Rules for editing.**

- Click or Enter pins the sheet, and Tab reaches its fields.
- Shift+F10 and ⋯ offer the same actions.
- Delete opens the same dependency review as the menu does.
- Escape cancels the current edit and returns focus.
- Direct edits can save with Enter or run a what-if with the separate Try button. When the opener says “Try a figure”, the button and Enter both run the what-if on a copy.
- To keep a tried change, use “Ask Olumi to propose”. It fills the composer for the person to review and send. The shared model changes when the resulting proposal card is approved.
- An unfinished title or value draft survives closing and reopening the same field, a change of selection and recoverable errors. Starting a different edit clears it.
- **Undo.**
  - Every new direct change ships with its undo, reachable from its receipt and through Cmd/Ctrl+Z.
  - Undo keeps teammates' later work and authorship intact.
- **Core.** Core checks the person, base, references and units on every write. It mints the ids and saves atomically.

## Delivery order

| Step | What a person gets | Status |
|---|---|---|
| 1. Make today's edits coherent | One rename editor, one Add menu and one link-removal confirmation. Frame and Model rows open the exact field. | Built for the lane. Graph editing step A adds direct figure and title editing and a shared editor state. |
| 2. Change the model's structure directly | Draw and reconnect links. Delete cards with their dependencies shown. Change a card's kind where that is valid. | C1 link creation and saved undo are built in source. |
| 3. Edit what an option does and how a result works | Option settings, unit changes with conversion, aim measures and formulas. | Needs new Core operations. |
| 4. Control your own contribution | Revise, withdraw or supersede your own private figure, and correct it after it is revealed. | Needs new Core operations. |
