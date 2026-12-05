/** The Results tab draws the selected aim and keeps the longer reading behind one fold. */
import { useMemo, useState } from 'react'
import type { ViewModel } from '../client'
import { PanelPicker, PanelRow, PanelSection, PanelTool } from '../ds/panel'
import { FigureEdit } from '../FigureEdit'
import { shownModel, useViewStore } from '../store'
import { WhatIfShown } from '../ViewChances'
import { StateStrip, useTabState } from '../reasoning/StateStrip'
import { comparedGroupsOf, notesBesideTiming } from '../layout'
import { ChanceChart } from './ChanceChart'
import { LikelyOutcome } from './LikelyOutcome'
import { cardOf, chartGroupsOf, limitGroupsOf, tabStateOf } from './pick'
import { FailureAfterYours, TippingPerOption } from './AnalysisReaders'
import { WhatMovesIt } from './WhatMovesIt'
import { checkItemsOf } from '../check/items'
import { CHECK_WORDS } from '../check/words'
import { AskAbout } from '../v12/ask/AskAbout'
import { JointChance } from '../v12/joint/JointChance'
import { OptionRow } from './OptionRow'
import { COMMITMENT_WORDS } from '../reasoning/TowardsCommitment'
import { displayedDissent } from '../reasoning/dissent'
import { useReasoningFocus } from '../reasoning/focusRequest'
import { useUIStore } from '../../stores/uiStore'
import { lookType } from '../../styles/typography'
import { useAnchoredTip } from '../look/Tip'
import { GlyphMark, Hover } from '../look/Hover'

/** The tab's own chrome: the fold that holds core's long reading. */
export const ANALYSIS_WORDS = { why: 'Why this reading' } as const

/** One of core's notes, verbatim; its longer words (`title`), when core sends them, through the one Tip on pointer and on keyboard focus. */
function NoteLine({ n, i }: { n: NonNullable<ViewModel['run']>['notes'][number]; i: number }) {
  const longer = n.title !== '' && n.title !== n.text ? n.title : undefined
  const { handlers, tip, describedBy } = useAnchoredTip(longer, undefined, undefined, `run.notes.${i}.title`)
  return (
    <>
      <li tabIndex={longer === undefined ? undefined : 0} aria-describedby={describedBy} data-view={`run.notes.${i}.text`} {...handlers}>{n.text}</li>
      {tip}
    </>
  )
}

/** One of core's timing assumptions (`run.timing`), its whole sentence verbatim ("Olumi's timing assumption, not your figure: 'X' is 1 to 4 months."); core sends no title or mark for it. */
function TimingLine({ t, i }: { t: NonNullable<ViewModel['run']>['timing'][number]; i: number }) {
  return <li data-timing={t.quantity} data-view={`run.timing.${i}.text`}>{t.text}</li>
}

function visibleReadingItems(model: ViewModel) {
  const run = model.run ?? null
  const timing = (run?.timing ?? []).map((t, i) => ({ t, i })).filter(({ t }) => t.text !== '')
  // Only a timing line that is drawn may suppress a note.
  const kept = new Set(run === null ? [] : notesBesideTiming({ ...run, timing: timing.map(({ t }) => t) }))
  const notes = (run?.notes ?? []).map((n, i) => ({ n, i })).filter(({ n }) => n.text !== '' && kept.has(n))
  return { notes, timing }
}

function LeavesOut({ notes, timing }: ReturnType<typeof visibleReadingItems>) {
  if (notes.length === 0 && timing.length === 0) return null
  return (
    <section data-testid="analysis-leaves-out">
      <ul className="ok-an-notes" data-olumi-look-portal="">
        {timing.map(({ t, i }) => <TimingLine key={t.quantity} t={t} i={i} />)}
        {notes.map(({ n, i }) => <NoteLine key={i} n={n} i={i} />)}
      </ul>
    </section>
  )
}

/** Each limit, then each option's state against it (core's `state_text`), with its reading and any condition on hover;
 *  a press goes to the option's card. */
function Limits({ model }: { model: ViewModel }) {
  const groups = limitGroupsOf(model)
  if (groups.length === 0) return null
  return (
    <div className="grid grid-cols-1 gap-5" data-testid="analysis-limits">
      {groups.map((g) => (
        <PanelSection key={g.aimId} heading={<span data-view={g.aim.at}>{g.aim.text}</span>} data-limit-aim={g.aimId}>
          <ul className="m-0 list-none p-0">
            {g.rows.map(({ card, row, i }) => (
              <li key={card.id}>
                <OptionRow id={card.id} ring="analysis-limits" data-limit-option={card.id}
                  words={[
                    { text: row.title, at: `${card.id}.rows.${i}.title` },
                    { text: row.value, at: `${card.id}.rows.${i}.value` },
                    { text: row.olumi?.title ?? '', at: `${card.id}.rows.${i}.olumi.title` },
                  ]}
                  className={`${lookType.body} flex min-h-7 w-full items-baseline gap-2 px-1 py-1`}>
                  <span className="min-w-0 flex-1 text-text-header" data-view={`${card.id}.heading`}>{card.heading}</span>
                  {row.state_text == null || row.state_text === '' ? null : <span className={`${lookType.meta} shrink-0 text-text-body`} data-view={`${card.id}.rows.${i}.state_text`}>{row.state_text}</span>}
                  {row.olumi == null ? null : <GlyphMark mark={row.olumi} tip={false} className={`${lookType.meta} shrink-0 text-info`} view={`${card.id}.rows.${i}.olumi.glyph`} />}
                </OptionRow>
              </li>
            ))}
          </ul>
        </PanelSection>
      ))}
    </div>
  )
}

/**
 * Core's comparisons, each group under core's own heading for it (`compared_headings`), each line verbatim with Olumi's mark where core gives one,
 * the Run's text on hover; a kind this page does not know, or a group core gives no heading for, draws nothing.
 */
function ComparedLines({ groups }: { groups: ReturnType<typeof comparedGroupsOf> }) {
  return groups.length === 0 ? null : (
    <div data-testid="view-run-compared" className="grid grid-cols-1 gap-3">
      {groups.map(({ group, heading, lines }) => (
        <PanelSection key={group} heading={<span data-view={`run.compared_headings.${group}`}>{heading}</span>}
          data-testid={`view-run-compared-${group}`} aria-label={heading}>
          {lines.map(({ line: l, i }) => (
            <div key={l.id} data-view-fact={l.id}>
              {l.olumi === null ? null : <><GlyphMark mark={l.olumi} className="text-info" view={`run.compared.${i}.olumi.glyph`} /> </>}
              <Hover words={l.hover} wordsAt={`run.compared.${i}.hover`} data-view={`run.compared.${i}.line`}>{l.line}</Hover>
            </div>
          ))}
        </PanelSection>
      ))}
    </div>
  )
}

/** Core's notes, timing, most-likely reading and comparisons, closed at rest. */
function WhyThisReading({ model }: { model: ViewModel }) {
  const [open, setOpen] = useState(false)
  const run = model.run ?? null
  if (run === null) return null
  const ml = run.most_likely ?? null
  const mlCard = ml?.estimate == null ? null : cardOf(model, ml.estimate)
  const { notes, timing } = visibleReadingItems(model)
  const compared = comparedGroupsOf(run)
    .map((group) => ({ ...group, lines: group.lines.filter(({ line }) => line.line !== '') }))
    .filter(({ lines }) => lines.length > 0)
  if (ml == null && notes.length === 0 && timing.length === 0 && compared.length === 0) return null
  return (
    <PanelSection heading={ANALYSIS_WORDS.why} fold="closed" open={open} onToggle={() => setOpen((o) => !o)}
      data-testid="analysis-why" data-disclosure={open ? 'open' : 'closed'}>
      {!open ? null : (
        <div className={`${lookType.meta} grid gap-2 text-text-body`} data-testid="analysis-why-region">
          <LeavesOut notes={notes} timing={timing} />
          {ml == null ? null : (
            <p className="m-0" data-testid="analysis-why-most-likely">
              <Hover words={ml.title} wordsAt="run.most_likely.title" data-view="run.most_likely.text">{ml.text}</Hover>
              {mlCard?.figure?.edit == null ? null : <> <FigureEdit id={mlCard.id} edit={mlCard.figure.edit} place="analysis-likely" glyph words={false} label={`Give your figure for ${mlCard.heading}`} /></>}
            </p>
          )}
          {ml?.rests_on_text == null || ml.rests_on_text === '' ? null : <p className="m-0 text-text-light" data-view="run.most_likely.rests_on_text">{ml.rests_on_text}</p>}
          <ComparedLines groups={compared} />
        </div>
      )}
    </PanelSection>
  )
}

function ToReasoning({ model }: { model: ViewModel }) {
  const view = useViewStore((s) => s.view)
  const dissent = view?.collab.dissent ?? []
  const items = checkItemsOf(model, view).flatMap((group) => group.blocks.flatMap((block) => block.items))
  const first = items[0]
  const key = first?.key ?? (dissent.some(displayedDissent) ? 'commitment' : null)
  return (
    <PanelRow data-testid="analysis-to-reasoning"
      label={key === 'commitment' ? COMMITMENT_WORDS.heading : CHECK_WORDS.title}
      value={key === 'commitment' ? null : <span className={`${lookType.meta} tabular-nums text-text-light`} data-count>{items.length}</span>}
      onPress={() => {
        const { sid } = useViewStore.getState()
        useReasoningFocus.setState({ request: sid === null || key === null ? null : { sid, key } })
        useUIStore.getState().forceActivateOutputTab('analysisNew')
      }} />
  )
}

function ChanceResults({ model }: { model: ViewModel }) {
  const [aim, setAim] = useState<string | null>(null)
  const groups = chartGroupsOf(model)
  const group = groups.find((g) => g.aimId === aim) ?? groups[0]
  const run = model.run
  if (group === undefined || run == null) return null
  const lead = run.lead
  const lens = run.lenses?.findIndex((l) => l.id === 'goal') ?? -1
  return (
    <>
      {lead == null || lead === '' ? null : (
        <Hover as="h3" words={run.lenses?.[lens]?.title} wordsAt={lens < 0 ? undefined : `run.lenses.${lens}.title`}
          className={`${lookType.body} m-0 text-text-header`} data-view="run.lead">{lead}</Hover>
      )}
      {groups.length <= 1 ? null : (
        <PanelPicker kind="single" label="Aim" pressed={[group.aimId]} onPress={setAim}
          items={groups.map((g) => ({ key: g.aimId, text: g.aim.text, at: g.aim.at }))} />
      )}
      <ChanceChart model={model} group={group} />
      <LikelyOutcome model={model} group={group} />
      <WhatMovesIt model={model} />
      <TippingPerOption model={model} />
    </>
  )
}

/** The tab's body for one model. */
export function PortAnalysis({ model, stated = false }: { model: ViewModel; stated?: boolean }) {
  const state = tabStateOf(model)
  const sid = useViewStore((s) => s.sid)
  const version = useViewStore((s) => s.view?.version?.n)
  const cards = model.cards
  const jointChances = useMemo(() => version === undefined ? null : cards.map((card, index) => (
    card.family === 'option' && card.joint_chance != null
      ? <JointChance key={card.id} cards={cards} index={index} version={version} />
      : null
  )), [cards, version])
  const lead = model.run?.lead
  // Analysis shares the dock's padded wrapper with the older view.
  return (
    <PanelTool flush testId="port-analysis-tab" data-analysis-state={state}>
      <div className={`${lookType.body} empty:hidden`}><WhatIfShown model={model} labelled={!stated} /></div>
      {state === 'chance' ? <ChanceResults key={sid} model={model} /> : null}
      {/* Core can describe a withheld joint chance even when the per-aim chart is absent. */}
      {jointChances}
      <Limits model={model} />
      {state === 'chance' ? <FailureAfterYours model={model} /> : null}
      <ToReasoning model={model} />
      <WhyThisReading key={sid} model={model} />
      {state === 'chance' && lead ? <AskAbout target={null} draft={lead} /> : null}
    </PanelTool>
  )
}

/** The tab on the lane: the View's model as shown (`shownModel`: the approved one, or a held proposal's under core's heading). */
export function PortAnalysisTab() {
  const model = useViewStore(shownModel), state = useTabState(model)
  // The model's state is said once, above the tab, in the same strip the Reasoning tab draws (a held proposal, or a what-if with its way
  // back), on the same dock gutter as the tab; nothing at rest.
  return model === null ? null : <><div className="mb-3 empty:hidden"><StateStrip state={state} /></div><PortAnalysis model={model} stated={state === 'whatif'} /></>
}

export default PortAnalysisTab
