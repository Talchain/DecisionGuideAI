# Review line

The "What you said" line in the panel. It counts the figures from what the person said that the model does not hold yet, and opens to show them.

**Status: built.**

## Anatomy

- **Box**: `rounded-md` (12px), a `border-default` hairline, `bg-panel`, `p-3` and `space-y-3`, with `viewPanelBody` text.
- **Summary**: one plain `text-body` line, "N figures not in your model yet". When nothing is missing, it reads "N figures from what you said".
- **Toggle**: the green `VIEW_CHIP_PRIMARY_CLASS`, reading "Review" or "Hide figures", plus a ghost remove button.
- **Open body**: a top hairline, `pt-3` and `space-y-4`.
- **Gap sentences**: under the heading "Not in your model yet" in `viewPanelHeading`, then the person's own words in `space-y-3`, with `leading-6` and a dashed `border-field` underline at a 4px offset.
- **Record rows**: divided by hairlines, each `py-2.5`, holding a 14px kind marker (dashed for an assumption), the heading and the figure on the right in tabular `text-light`. A row shows its card on the board.

## Code

- `src/olumiView/v12/chat/IntakeSheet.tsx`

This preview is a static rendition at UI `9aa1b195`, with example content.

## Change lists

The proposal, saved version review and card change preview use the same aim-first list. Sections stay open and show a kind marker and count in this order: Aim, Options, Risks, Factors, Links, Other. A row shows the full model heading and a person or Olumi mark where Core supplies attribution. Link rows use the names of their endpoints. When the current View cannot resolve a record, its Core change text is shown verbatim.

A brief-derived review opens with a single quote and names its writer when Core identifies them. A row can unfold to show distinct detail, such as a before-and-after value. Detail that exactly matches the brief already shown is omitted. The groups, separators and typography use the shared design tokens.

Proposal reviews keep row checkboxes, Core's bulk selection, dependency reasons, optional link omissions and refusal feedback. The card chip opens the changes associated with its folded record IDs. Its preview also offers the existing board disclosure action.

The chip popover uses the same placement as tips to open beside its chip, taking nearby cards and open panels into account.

The shared list lives in `src/olumiView/v12/changes/ChangeList.tsx`.
