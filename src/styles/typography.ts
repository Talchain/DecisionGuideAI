/**
 * Olumi Typography System (Design System v5)
 *
 * Single font family: Inter for all text.
 * Full specification: docs/Design/Olumi_Design_System_v5.md
 *
 * Usage:
 * import { typography } from '@/styles/typography'
 * <h2 className={typography.h2}>Heading</h2>
 */

/**
 * ⭐⭐ THE CANVAS TYPE SIZES, AS NUMBERS, BECAUSE GEOMETRY HAS TO READ THEM.
 *
 * ⛔ WHY THIS EXISTS — a dated, measured regression rather than a tidy-up.
 * #1527 (12 Sep 2026) raised canvas type: nodeTitle 12 -> 14, nodeLabel 11 -> 12,
 * **edgeLabel 10 -> 11**. The geometry that clears space for that text did NOT
 * move with it, because it could not see it: `edgeLabelCollision.ts` carried
 * `const LABEL_DECLARED_FONT_PX = 10 // typography.edgeLabel` — a HAND-COPY with
 * a comment asserting the very mirror that had gone stale (CLAUDE.md trap 12).
 *
 * The consequences were both live on staging for two days:
 *  · the label BOX stayed 160 graph units while its text grew 10%, so strength
 *    labels truncated — the founder's report was *"Moder… est."*, where his own
 *    captures from before #1527 read *"Moderate boost (uncertain)"* in full
 *  · the box's HEIGHT reservation was computed from a 10px font, so the collision
 *    resolver under-cleared every dodge by the same 10%
 *
 * ⇒ **Geometry now DERIVES from these numbers, and a guard REDs if they stop
 * agreeing with the class strings below.**
 *
 * ⚠ THE CLASS STRINGS CANNOT DERIVE FROM THESE, AND I TRIED. Tailwind's scanner
 * reads SOURCE TEXT: an arbitrary-value class built by template interpolation is
 * invisible to it, the rule is never generated, and the size silently falls back
 * to inherited. **The fix would have shipped dark.** So this is doctrine's other
 * half — derive where you can, and where you cannot, MAKE THE MIRROR FAIL LOUD.
 */
export const CANVAS_TYPE_PX = {
  // ⭐⭐ CONTRACT v3.1 CARD TYPE (Paul, 29 Sep 2026: "pixel perfect with the
  // design artefact" — supersedes the 27 Sep "three sizes" ruling on the card):
  // `.node h3{font-size:13px}`, `.node.wide h3{font-size:14px}`,
  // `.node .own-value strong{font-size:13px}`.
  nodeTitle: 13,
  nodeTitleWide: 14,
  /**
   * ⭐⭐ THE NODE'S OWN RECORDED QUANTITY — question 2 of the card anatomy.
   *
   * The node design system's governing anatomy is "what is this -> WHAT DOES THE
   * MODEL RECORD, AND WHO PUT IT THERE -> the useful next step", and every board
   * draws that middle answer at the SAME class as the title on a compact card
   * (`t14 num` beside `t14`), rising to 18px when expanded.
   *
   * Shipped inverted it: a 12px value under a 14px title, and 11px on the
   * decision card. The card's own number was the smallest thing on it.
   *
   * ⚠ THIS IS THE MECHANISM BEHIND "THE CARDS LOOK EMPTY" and it is NOT a space
   * problem. Measured at the counter-scale bound, raising these rows costs
   * +5.5px on the factor and risk cards and +8.25px on the decision card,
   * against 45-64px of slack before anything reflows. They were not short of
   * room; they were short of WEIGHT on the one element the anatomy exists to
   * foreground.
   *
   * ⚠ An earlier version of this cited a "34px under target" figure from the
   * design board. That board is NOT in this repo, so the number is unverifiable
   * from here — review said so and was right. The slack above is measurable in
   * the tree and says the same thing without borrowing authority from a document
   * a reader cannot open.
   */
  nodeValue: 13,
  nodeLabel: 11, // 27 Sep 2026: three type sizes on the graph (14 / 11 / 10)
  edgeLabel: 11,
} as const

/**
 * The right-hand panel's measure (line length): every panel tab body, Reasoning's own (AnalysisNewTabBody) and Compare's, so the tabs read
 * as one panel (shell contract, the `self` surfaces). The panel parts' PanelTool applies it.
 */
export const PANEL_MEASURE = 'max-w-[440px]'

/** The reading measure for the Summary page. */
export const SUMMARY_MEASURE = 'max-w-[820px]'

/* Decision 13 (Paul, 4 Dec): one body size, hierarchy by weight. The new look reads type ONLY from here. */
export const lookType = {
  body: 'text-[14px] leading-[20px] font-normal font-sans',
  heading: 'text-[14px] leading-[20px] font-semibold font-sans',
  meta: 'text-[12px] leading-[16px] font-normal font-sans',
  tabular: 'text-[14px] leading-[20px] font-normal font-sans tabular-nums',
  cardTitle: 'text-[length:calc(14px*var(--canvas-label-scale,1))] leading-[calc(20px*var(--canvas-label-scale,1))] font-semibold font-sans',
  cardFigure: 'text-[length:calc(14px*var(--canvas-label-scale,1))] leading-[calc(20px*var(--canvas-label-scale,1))] font-semibold font-sans tabular-nums',
  cardLabel: 'text-[length:calc(12px*var(--canvas-label-scale,1))] leading-[calc(16px*var(--canvas-label-scale,1))] font-normal font-sans',
  action: 'text-[14px] leading-[20px] font-semibold font-sans',
  control: 'text-[14px] leading-[20px] font-normal font-sans',
  controlCompact: 'text-[12px] leading-[16px] font-normal font-sans',
} as const

/** Declared pixel values read by layout. The lookType spec pins these to the literal classes. */
export const LOOK_CARD_LABEL_PX = 12
export const LOOK_BODY_LINE_PX = 20

export const typography = {
  // Display (Hero)
  display: 'text-5xl font-bold font-sans leading-tight tracking-tight',

  // Headings - Inter (Olumi v1.2 aligned)
  h1: 'text-5xl font-semibold font-sans leading-tight',     // 48px
  h2: 'text-3xl font-semibold font-sans leading-tight',     // 30px (close to 32px)
  h3: 'text-2xl font-semibold font-sans leading-snug',      // 24px
  h4: 'text-xl font-medium font-sans leading-snug',         // 20px
  h5: 'text-lg font-medium font-sans leading-snug',         // 18px

  // Body - Inter (Olumi v1.2: Body is 16px)
  bodyLarge: 'text-lg font-sans leading-relaxed',           // 18px
  body: 'text-base font-sans leading-relaxed',              // 16px (guideline)
  bodySmall: 'text-sm font-sans leading-normal',            // 14px (minimum)

  // UI Elements - Inter (Olumi v1.2: Label is 14px)
  label: 'text-sm font-medium font-sans leading-normal',    // 14px (guideline)
  labelSmall: 'text-xs font-medium font-sans leading-normal', // 12px (badges only)
  caption: 'text-xs font-sans leading-normal',              // 12px (badges/chips)

  // Interactive - Inter
  button: 'text-sm font-medium font-sans leading-none',   // 14px
  buttonSmall: 'text-xs font-medium font-sans leading-none', // 12px
  link: 'text-sm font-medium font-sans underline hover:no-underline',

  // Specialized
  code: 'text-xs font-mono leading-normal',
  tabular: 'text-sm font-sans leading-normal tabular-nums', // 14px

  // Canvas/Graph - Inter (smaller for dense UI)
  //
  // ⭐ THE DECLARED SIZES BELOW ARE 12 / 11 / 10, AND THEY ARE WHAT THE USER
  // ACTUALLY SEES (17 Aug 2026 wired the counter-scale that made that true).
  //
  // ⚠ THIS COMMENT READ "DS v5 §2.3 ... 13 / 11 / 10" UNTIL 1 Sep 2026, FOUR
  // LINES ABOVE A TOKEN DECLARING 12px. #1088 moved the title to 12px
  // deliberately (the derivation is in the block on `nodeTitle` below) and did
  // not amend the sentence describing it — so the file contradicted itself, and
  // two visual specs that had copied the 13 threw on it. A comment that names a
  // number the code beside it does not use is the hand-maintained mirror at the
  // top of CLAUDE.md, at the shortest possible range.
  //
  // ⚠ DS v5 §2.3 ITSELF STILL SAYS 13px/semibold. The DOCUMENT is now the stale
  // half — rowed for the design-system owner, not edited from here.
  //
  // Canvas labels are DOM inside React Flow's viewport transform, which scales
  // glyphs. A post-draft graph clamps at the `LABEL_LEGIBLE_ZOOM` floor of 0.50,
  // so these three tokens were rendering at 6.5 / 5.5 / 5.0px — against §2.4's
  // 10px canvas floor, and past the point where the §2.4 small-font guardrail
  // (10–11px only for non-essential metadata) means anything at all.
  //
  // `--canvas-label-scale` is the counter-scale, written onto the React Flow
  // root by `CanvasLabelScaleSync` as `1 / zoom` across the legible band. The
  // `var(…, 1)` fallback is load-bearing: OUTSIDE that subtree the property is
  // unset, so every non-canvas use of these tokens resolves to exactly the same
  // font-size it had before this change. Derivation and bounds:
  // `src/canvas/utils/zoomLegibility.ts`.
  // ⭐ `font-medium`, not `font-semibold` (1 Sep 2026). At 13px on a card the
  // heavier weight read as a heading on every node at once, so nothing on the
  // board had emphasis — twenty shouting labels are twenty quiet ones. Medium
  // holds the hierarchy against the 11px body while letting the numbers and the
  // type glyph carry the emphasis instead.
  /**
   * ⭐ 13px → 11px (1 Sep 2026, Paul: "we haven't reduced the size of the font
   * or the weight at all to make it easier to fit more information and less
   * overwhelming").
   *
   * MEASURED CAUSE. On deployed `7d717c13` a node title rendered at **26px**
   * (13 declared × the counter-scale of 2) inside a **288px** card. That is
   * roughly 18 characters a line, so real titles ran to 3, 4 and 5 lines and
   * SIX of eighteen were clipped. The card was not too small; the type was too
   * big for it.
   *
   * ⛔ 12px, AND THE REASON IT IS NOT 11 IS THE BAND *BELOW* THE FLOOR.
   *
   * Rendered size is `declared × scale × zoom` and the scale is capped at
   * `1 / LABEL_LEGIBLE_ZOOM` = 2. At and above the floor the two cancel, so
   * rendered size equals DECLARED size and anything ≥ 10px satisfies Design
   * System v5 §2.4. That reasoning alone picks 11px, and I did pick 11px first.
   *
   * It is wrong just below the floor, where the cap has bitten and the zoom
   * keeps falling: rendered = declared × 2 × zoom. At zoom 0.45 —
   * inside the graceful-degradation band the product deliberately enters, and a
   * band where TITLES STILL RENDER — that is 11 × 2 × 0.45 = **9.9px**, under
   * the floor. 12px gives 10.8px and stays over it.
   *
   * Caught by `zoomLegibility.counterScale.spec.ts`'s "degrades gracefully
   * below the floor rather than falling off a cliff", which pins that exact
   * band. The cheaper reading was to call sub-floor text acceptable because the
   * product is already showing a "zoomed out" banner there — but a banner
   * explains a state, it does not license shipping type the design system
   * forbids. 12px costs ~8% of the width win instead of ~18% and needs no
   * argument.
   *
   * Effect: ~18% more characters a line at the same card width, and the card
   * itself narrows (see `NODE_TITLE_WIDEST_WORD_PX`, re-derived with it), so
   * more cards fit a row and the graph gets shorter — which is the same
   * laptop-legibility problem from the other end.
   *
   * ⚠ WEIGHT DELIBERATELY UNCHANGED at 500. It is the only thing separating a
   * title from a metric value once both are near the floor size; dropping it to
   * 400 would buy no space and cost the hierarchy.
   */
  /**
   * ⭐⭐ RAISED TO THE DESIGN SYSTEM'S OWN FLOOR (12 Sep 2026) — 14/12/11, and
   * every one of the three is now an EXISTING token's size rather than a
   * bespoke canvas number: 14 = `label`/`bodySmall` (this file's stated
   * "14px minimum"), 12 = `caption`, 11 = `panelMeta`. The canvas was the only
   * surface in the product rendering below its own declared floor, and it did
   * so at three sizes that existed nowhere else.
   *
   * ⚠⚠ THE 12px ABOVE WAS A COMPENSATION, NOT A PREFERENCE — read the history
   * above before reverting this. A lane measured titles CLIPPING at 13px in a
   * 288px card and concluded "the card was not too small; the type was too big
   * for it". That was true GIVEN THE CARD IT HAD.
   *
   * ⛔ AND THE CAUSAL STORY THIS NOTE FIRST GAVE FOR *WHY* THE CARD COULD NOT
   * GROW IS WITHDRAWN. It said the budget "was sized for a screen the camera
   * could not fill", blaming `AUTO_FIT_MAX_ZOOM = 1`, and that this change
   * "lands WITH that chain repaired". Both halves are wrong:
   *
   *   · the fit ceiling is UNCHANGED in behaviour. The mechanism that would
   *     discriminate a degenerate box from a valid one is landed DORMANT and
   *     fails closed — see `zoomLegibility.ts`. Nothing about the camera was
   *     repaired here, and a note claiming otherwise would send the next reader
   *     looking for a behaviour that does not exist.
   *   · the budget was never a camera problem. It sat below the width at which
   *     an eight-wide tier stops splitting, so three shipped starters laid out
   *     PORTRAIT in a LANDSCAPE pane and were fitted on their HEIGHT. No camera
   *     change can repair a portrait box.
   *
   * What actually moved: `CANONICAL_LAYOUT_WIDTH` 1185 -> 1482 (the packing
   * cliff) and `NODE_CARD_MAX_W` 320 -> 336 (bounded by the first-view guard,
   * not by the budget).
   *
   * ⭐ AND THE CLIPPING CLAIM IS MEASURED IN A REAL BROWSER, not counted in
   * characters. `e2e/visual/nodeLabelFit.visual.spec.ts` at the 14px ramp:
   *
   *   compressed-branch measure 236px vs the widest of 194 corpus words
   *   ("Cannibalization") needing 203.12px at max scale — 32.88px of margin
   *
   * An earlier version of this note estimated "~24 characters a line" and
   * reasoned from it. That was the wrong instrument twice over: character count
   * is not width (the spec's own negative control measured a 16-letter word
   * NARROWER than a 13-letter one), and the bound that matters is the widest
   * UNBREAKABLE RUN at max counter-scale, which no character estimate reaches.
   *
   * ⛔ RAISING THIS WITHOUT THE CARD WIDTH IS STILL THE THING NOT TO DO — the
   * two constants are one decision — but the card could NOT go as wide as the
   * type wanted. 400 was tried and `firstViewFraming.visual.spec.ts` refuted
   * it: the options row rides the same stride, and at 1280x800 an option
   * landed under the Outputs dock on 4 of the 5 starters. 336 passes, 360
   * fails. The margin above is what makes 14px safe at 336 anyway.
   *
   * ⭐ AND IT IS SAFER BELOW THE LEGIBILITY FLOOR, which is the band the 12px
   * argument turned on. Rendered = declared x 2 x zoom; at zoom 0.45,
   * 14 x 2 x 0.45 = 12.6px against Design System v5 §2.4's 10px floor, where
   * 12px gave 10.8px. `zoomLegibility.counterScale.spec.ts` pins that band.
   *
   * ⚠ WEIGHT STILL 500, for the reason the previous note gives: it is the only
   * thing separating a title from a metric value, and size alone no longer is.
   */
  // ⛔ THESE STAY LITERAL STRINGS. Tailwind's scanner reads SOURCE TEXT, so an
  // arbitrary-value class built by template interpolation is INVISIBLE to it and
  // the rule is never generated — the size would silently fall back to inherited
  // and the fix would ship dark. `CANVAS_TYPE_PX` above is the number these must
  // agree with, and `canvasTypeGeometryAgrees.spec.ts` REDs if they drift.
  //
  // ⭐ LINE-HEIGHT 1.25 (`leading-tight`) — contract v3.1 `.node h3{line-height:
  // 1.25}` (delta RHY-08). It was `leading-snug` (1.375): a 19.25px line at 14px,
  // so a two-line title spent 3.5px a line on leading the contract does not
  // have. Heights only SHRINK (every card's title block, measured from the DOM
  // by the layout), widths are untouched, and 1.25 still clears the font's
  // ascent + descent, so a clamped title does not clip its descenders.
  //
  // ⭐ TRACKING -0.08px — contract `.node h3{letter-spacing:-.08px}`, on EVERY
  // card title (`.node.wide h3` overrides only the size). Counter-scaled like
  // the size beside it, so it reads -0.08px on screen across the legible band
  // rather than halving at the landing zoom. Widths only narrow.
  // `cardTitleTracking.contract.spec.tsx` binds it to the title element.
  nodeTitle: 'text-[length:calc(13px*var(--canvas-label-scale,1))] tracking-[calc(-0.08px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.3]',
  // The Question and Goal (`.node.wide h3{font-size:14px}`): the same token one
  // step up, the anchors' only type difference from a repeated card.
  nodeTitleWide: 'text-[length:calc(14px*var(--canvas-label-scale,1))] tracking-[calc(-0.08px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.3]',
  // ⚠ 14px WRITTEN OUT, NOT INTERPOLATED FROM CANVAS_TYPE_PX. This file's own
  // header records why: Tailwind's scanner reads SOURCE TEXT, so an
  // arbitrary-value class built by template interpolation is never generated and
  // the size silently falls back to inherited — the fix would ship dark. The
  // mirror is deliberate and `canvasTypeGeometryAgrees.spec.ts` is what makes it
  // fail loud — the same guard named six lines above, spelled correctly.
  // Contract `.node .own-value{font-size:13px;line-height:1.3}`.
  nodeValue: 'text-[length:calc(13px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.3] tabular-nums',
  // ⭐ 11px since 27 Sep 2026 (Paul: "limit us to a maximum of three font sizes"):
  // the graph's type is 14 (title, value), 11 (body, labels) and 10 (marks, meta).
  // Contract `.node .row-meta{font-size:11px;line-height:1.35}` (was
  // `leading-snug`, 1.375: 15.1px a line against the design's 14.85).
  // ⭐ 1.5, not the contract's 1.35 (Paul, 1 Oct 2026: "They're all really cramped up, with no spacing between
  // different lines"). Line-height is relative, so the space between lines scales with the counter-scaled text;
  // the fixed-px margins around it did not, which is what made a zoomed-out card read cramped.
  nodeLabel: 'text-[length:calc(11px*var(--canvas-label-scale,1))] font-sans leading-[1.5]',
  edgeLabel: 'text-[length:calc(11px*var(--canvas-label-scale,1))] font-sans leading-[1.5]',
  // ⭐ Vision spec (23 Oct, Paul): "chance headline 20 px semibold" — an option card's chance of meeting the goal, CEE's
  // own display string. Counter-scaled like every canvas token. Not in CANVAS_TYPE_PX: no geometry reserves it by number.
  nodeHeadline: 'text-[length:calc(20px*var(--canvas-label-scale,1))] font-semibold font-sans leading-[1.2] tabular-nums',
  // ⭐ v3.1 `.prov` — every card SOURCE MARK (`est.`, `brief`, a person's glyph,
  // "no source"): 10px, weight 400, line-height 1. The weight is part of the
  // token on purpose: a mark sits INSIDE a `nodeValue` line (weight 500) and
  // must never inherit it, or `est.` reads as part of the figure (served
  // `eec722ab`). Declared here, the typography authority, so the one component
  // that renders marks (`EstimateMarker.tsx`) carries no raw weight of its own.
  nodeMark: 'text-[length:calc(10px*var(--canvas-small-label-scale,1))] font-normal font-sans not-italic leading-none',

  // Results Panel — strict 3-size system (Brief 5.5 §2.1 lock)
  // Only these three tokens should be used inside src/components/results/
  // and src/canvas/components/pre-analysis/.
  //
  // ⚠ THE 32px DISPLAY TOKEN WAS RETIRED ON 2026-08-31, AND IT SHOULD NOT COME
  // BACK. It existed for one thing — a headline win probability, set larger
  // than anything else on the panel. That is the anchoring bias Olumi's own
  // alignment principle names: the largest type in the product, first on
  // screen, on a number computed partly from values Olumi invented rather than
  // the user. It was rejected twice in design and shipped anyway, as the sole
  // consumer of this token, until `AtAGlance` was changed to lead with the
  // producer's own sentence instead. A panel that needs a bigger size than
  // `panelHeader` is a panel promoting a number; say it in words instead.
  // ⭐ R25 (Paul 7 Nov): THREE SIZES ON THE OLUMI-CORE LANE'S CANVAS, BY ROLE (scale A: 12 metadata / 14 reading / 18 headline). The lane's
  // View cards and links use these; the legacy canvas keeps its node* tokens, whose px the legacy row budgets derive from (CANVAS_TYPE_PX).
  // Counter-scaled like every canvas token. Literal px, never interpolated (the header's Tailwind-scanner warning).
  viewTitle: 'text-[length:calc(14px*var(--canvas-label-scale,1))] tracking-[calc(-0.08px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.3]',
  viewValue: 'text-[length:calc(14px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.3] tabular-nums',
  viewLabel: 'text-[length:calc(12px*var(--canvas-label-scale,1))] font-sans leading-[1.5]',
  viewHeadline: 'text-[length:calc(18px*var(--canvas-label-scale,1))] font-medium font-sans leading-[1.2] tabular-nums',
  // R25 (Paul 7 Nov, scale A by role; PL 7 Nov: lane-only): the olumi-core lane's panel, chat and tabs. The shared panel*/chat* tokens
  // keep their legacy sizes for the legacy surfaces that read them.
  viewPanelMeta: 'text-[12px] font-sans leading-4',               // 12/16 — metadata (V12 spec §1: secondary and meta, --text-light by the caller)
  viewPanelHeading: 'text-xs font-medium font-sans leading-4',   // 12/500/16 — a block's one heading (colour --text-header by the caller)
  viewPanelBody: 'text-xs font-sans leading-[18px]',              // 12/18 — reading text, the chat included (V12 spec §1, 16 Nov: 14px was too big for the panel)
  viewPanelTabular: 'text-xs font-sans leading-[18px] tabular-nums', // 12/18 — numbers in columns
  viewPanelHeadline: 'text-sm font-medium font-sans leading-5', // 14/500/20 — the panel's lead sentence (Paul 22 Nov: 18 px read 'way too big' for a sentence; 18 stays for short titles)
  panelHeader: 'text-sm font-medium font-sans leading-snug',      // 14px/500 — section titles, winner name, key emphasis (Paul, 30 Sep: 600 dominated the panel)
  panelBody: 'text-xs font-sans leading-relaxed',                 // 12px — body text, descriptions, bullets, card content
  panelMeta: 'text-[11px] font-sans leading-snug',                // 11px — badges, pills, axis labels, tertiary metadata
  chatMeta: 'text-xs font-sans leading-4',                     // 12px — the AI chat panel's LABELS: badges, timestamps, captions, markers

  /**
   * 12px + tabular figures — the panel's NUMERIC body.
   *
   * ⚠ WHY THIS TOKEN HAD TO EXIST. The panel scale had no tabular variant, so
   * every surface showing aligned numbers reached for `tabular` (14px) — the
   * only tabular token there was. Measured on the deployed Model tab: that put
   * **65 text nodes at 14px regular**, i.e. header-sized body text, and it is
   * the single largest reason that panel reads as an undifferentiated wall
   * while Analysis (New) — which uses only panel tokens — does not.
   *
   * Same size and weight as `panelBody`; the ONLY difference is
   * `tabular-nums`, so digits share an advance width and columns of numbers
   * line up. Use it wherever a number sits in a column; use `panelBody`
   * everywhere else.
   */
  panelTabular: 'text-xs font-sans leading-relaxed tabular-nums',  // 12px — numbers in columns

  /**
   * 14px + medium weight — a question one visible notch quieter than
   * `panelHeader` (14px/600). Same size, because DS v5 §2.2's three-size rule
   * is about SIZE, not name; the distinction the panel needs here is WEIGHT,
   * which §2.4 bans as a raw override on an existing token, so the weight gets
   * its own name instead (design-audit-20260925, gap TYPE-2).
   *
   * Token declared here for `panelSurfaces.ts`'s ownership reasons even though
   * this bundle's owned files carry no consumer yet — the challenge-question
   * call site (`ChallengeCard.tsx`) belongs to a different bundle.
   */
  panelQuestion: 'text-sm font-normal font-sans leading-snug',    // 14px, weight 400 — one step under panelHeader's 500 (Paul, 30 Sep: titles too dominating)

  // ⭐ THE AI CHAT PANEL HAS THREE SIZES: 14 / 13 / 12 (Paul, 28 Sep 2026, chosen
  // over 16/14/12 to keep the narrow panel's space). It replaces "24 hero, 14
  // prose/headings, 12 the rest" of 27 Sep, which was not what rendered: the
  // panel mounts the thread `compact`, so every reply was panelBody, 12px, the
  // same size as its labels, beside an 11px meta and a 24px hero (4 sizes).
  //   14  headings: panelHeader (500), panelQuestion (400), the welcome line (weights since 30 Sep)
  //   13  everything the user READS: replies, the user's own messages, card
  //       text, the composer, "Details" (chatBody)
  //   12  labels only: badges, timestamps, captions, markers (chatMeta)
  // The chat column (src/canvas/conversation, src/v5/blocks, the composer and
  // the panel hosts) uses chat* tokens; panelBody/panelMeta stay for the other
  // tabs. Census-enforced: tests/ci-guards/conversation-type-census.spec.ts.
  chatBody: 'text-[13px] font-sans leading-relaxed',             // 13px — AI chat panel reading text
  // chatProse is the LEGACY full-page chat's prose (DraftChat, not compact).
  chatProse: 'text-sm font-sans leading-relaxed',                // 14px — legacy chat message prose

  // Utility
  screenReaderOnly: 'sr-only',
} as const

export type TypographyKey = keyof typeof typography

/**
 * Helper to combine typography with additional classes
 */
export function typo(key: TypographyKey, additional?: string): string {
  return additional ? `${typography[key]} ${additional}` : typography[key]
}
