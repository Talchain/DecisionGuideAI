/**
 * The crafted Reasoning panel's own parts (Reasoning V2 prototype, `prototype/ReasoningPanelV3.tsx`), ported onto the olumi-core lane with
 * the R25 type roles (12 metadata, 14 reading) and the panel's action and icon tiers (`analysisNew/panelSurfaces.ts`):
 * - `ZoneTitle`: the zone's h3 (`ChallengeCard`'s `.section-title` row), its acts slot at the row's far end;
 * - `SectionRow`: `SectionShell`'s closed row (an icon box, the title, the count, the chevron), the one disclosure treatment for depth;
 * - `Door`: `ReasoningSignals`' "Assumptions and evidence" door (`action('disclose')`, a rotating chevron, the label), closed at rest;
 * - `SignalRow`: `pre-analysis-v3/sharpen/SignalRow`'s grid (a 16px mark column, the line, an end slot), at the crafted row's smaller
 *   reading size (12px, under the zone's 14px question), so the question stays the zone's one focus.
 * A closed region is unmounted, never hidden, so a reader never walks what a sighted reader cannot see (`DisclosureRow`'s rule). Every
 * open or closed region carries `data-disclosure`, so the audit reads it as disclosure. Nothing here words a model value: the labels are
 * the tab's own (`REASONING_LABELS`), the counts are how many rows are drawn, and every row's words come in from the caller.
 */
import { chipTextChrome } from '../../styles/controls'
import { useId, useState, type ComponentType, type ReactNode } from 'react'
import { lookType } from '../../styles/typography'
import { ACTION_FOCUS, icon } from '../../components/results/analysisNew/panelSurfaces'
import { PanelSection } from '../ds/panel'
import { Hover } from '../look/Hover'
import { FoldChevron } from '../look/FoldChevron'

type Glyph = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>

/** A zone's heading, with its acts (if any) at the row's far end, as the crafted ChallengeCard's title row. */
export function ZoneTitle({ children, acts = null, testId }: { children: string; acts?: ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3">
      <h3 className={`${lookType.heading} m-0 text-text-header`} data-testid={testId}>{children}</h3>
      {acts}
    </div>
  )
}

/** How many rows a disclosure holds: structure (a count of what is drawn), never a View value. */
function Count({ n, testId }: { n: number; testId?: string }) {
  return n > 0 ? <span className={`${lookType.meta} shrink-0 tabular-nums text-text-light`} data-count data-testid={testId}>{n}</span> : null
}

/**
 * The crafted section row (`SectionShell`): heading wraps the button (the accordion pattern), an icon in a 24px box, the title, the count
 * and a chevron on the right; the region under it, unmounted while closed.
 */
export function SectionRow({ title, Icon, count, defaultOpen = false, testId, children }: { title: string; Icon?: Glyph; count: number; defaultOpen?: boolean; testId: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  const region = useId()
  return (
    <section aria-label={title} data-testid={`view-reasoning-${testId}`} data-disclosure={open ? 'open' : 'closed'}>
      <h3 className="m-0">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={open ? region : undefined} data-testid={`view-reasoning-${testId}-toggle`}
          className={`${chipTextChrome} ${lookType.controlCompact} flex w-full items-center gap-3 text-left hover:opacity-80 ${ACTION_FOCUS}`}>
          {Icon === undefined ? null : <span className="flex h-6 w-6 shrink-0 items-center justify-center"><Icon className={`${icon('row')} text-text-light`} aria-hidden={true} /></span>}
          <span className={`${lookType.heading} min-w-0 flex-1 text-text-header`}>{title}</span>
          <Count n={count} testId={`view-reasoning-${testId}-count`} />
          <FoldChevron open={open} className="text-text-light" />
        </button>
      </h3>
      {open ? <div id={region} className="space-y-2 pb-2 pt-1" data-testid={`view-reasoning-${testId}-region`}>{children}</div> : null}
    </section>
  )
}

/** The crafted "Assumptions and evidence" door (`ReasoningSignals`, closed at rest): a quiet disclose act, its region under it. */
export function Door({ label, labelAt, count, testId, children }: { label: string; labelAt?: string; count: number; testId: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const region = useId()
  return (
    <PanelSection lane aria-label={label} data-testid={`view-reasoning-${testId}`} data-disclosure={open ? 'open' : 'closed'}
      heading={<button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={open ? region : undefined} data-testid={`view-reasoning-${testId}-toggle`}
        className={`${chipTextChrome} ${lookType.controlCompact} ${ACTION_FOCUS} inline-flex items-center gap-2 text-left text-text-body hover:text-text-header`}>
        <FoldChevron open={open} className="text-text-light" />
        <span data-view={labelAt}>{label}</span>
        <Count n={count} />
      </button>}
      bodyProps={open ? { id: region, 'data-testid': `view-reasoning-${testId}-region` } : { hidden: true }}>
      {open ? children : null}
    </PanelSection>
  )
}

/**
 * A long line held to two lines at rest, with the crafted ChallengeCard's own "More" / "Less" text act beside it (its body clamp, Paul's
 * 30 Sep cut-back). Short lines are drawn whole with no act. The clamp is disclosure, never a cut: the region says so (`data-disclosure`),
 * and the whole line is one press away and on hover. `long` is the caller's measure of the line (a length, never a value).
 */
export function Clamped({ long, labels, children, testId, lines = 2 }: { long: boolean; labels: { more: string; less: string }; children: ReactNode; testId: string; lines?: 1 | 2 }) {
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  if (!long) return <>{children}</>
  return (
    <span className="block min-w-0" data-disclosure={open ? 'open' : 'closed'} data-testid={testId}>
      {/* `line-clamp-2` brings its own display (-webkit-box); a `block` beside it would win and undo the clamp. */}
      <span id={bodyId} className={open ? 'block' : lines === 1 ? 'line-clamp-1' : 'line-clamp-2'}>{children}</span>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={bodyId} className={`${chipTextChrome} ${lookType.controlCompact} ${ACTION_FOCUS} inline-flex items-center gap-1 text-text-body hover:text-text-header`} data-testid={`${testId}-more`}>
        {open ? labels.less : labels.more}
      </button>
    </span>
  )
}

/** One row in the crafted SignalRow grid: core's mark in the 16px column, the line, and an end slot (core's Olumi mark). */
export function SignalRow({ mark, children, end = null, words, ...data }: { mark: ReactNode; children: ReactNode; end?: ReactNode; words?: string } & Record<`data-${string}`, string>) {
  return (
    <div className={`${lookType.meta} grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-2 py-1`} {...data}>
      <span className="text-center text-text-light" aria-hidden="true">{mark}</span>
      <Hover as="p" words={words} className="m-0 min-w-0 text-text-body">{children}</Hover>
      {end === null ? <span aria-hidden="true" /> : <span className="shrink-0">{end}</span>}
    </div>
  )
}
