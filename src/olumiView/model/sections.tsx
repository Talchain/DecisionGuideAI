import { isOlumiCoreLane } from '../../olumiCore/lane'
/**
 * THE PREVIOUS MODEL TAB'S SECTIONS, FED FROM CORE'S VIEW (DL brief A4, 10 Nov: Paul wants the previous Model tab back). Under the outline
 * the previous tab (`canvas/components/ModelTabBody.tsx`) drew Limits, structural issues, the model card and its audit. They read the old
 * canvas store and CEE's fields; here each draws what core's View holds, in core's words, under the previous section's own heading and in
 * its look (a plain headed section with closed `PanelSection` folds for the model card and the audit).
 * - Limits: each aim or limit card's bound (`cards[].bound`), with Olumi's mark where core marks it.
 * - Structural issues: what stops a chance being worked out (`run.shared_blockers`, `run.coverage`) and what it waits on (`run.waits_on`).
 * - Model card: what would strengthen the model (`model.sharpen`).
 * - Audit trail: the version shown and what changed in it (`view.version`), what was removed (`model.removed`), how core read each aim
 *   (`run.readings`) and Olumi's own assumptions in the run (`run.notes`). A changed record is shown as its card's heading, never its id.
 * A section core sends nothing for is not drawn (absence is drawn as absence). What the previous sections showed that core has no field
 * for is listed for the engine in BUILD-LEDGER (A4 gaps), never made up here. No model word is composed, rounded or formatted (except a shared
 * reason's link clause, layout.ts sharedBlockerText).
 */
import { chipTextChrome } from '../../styles/controls'
import type { ReactNode } from 'react'
import { lookType } from '../../styles/typography'
import { ACTION_FOCUS } from '../../components/results/analysisNew/panelSurfaces'
import { focusNodeById } from '../../canvas/utils/focusHelpers'
import type { View, ViewModel } from '../client'
import { cardsOfRecords, sharedBlockerText } from '../layout'
import { cardKind } from '../v12/fields/fields'
import { Hover } from '../look/Hover'
import { PanelSection } from '../ds/panel'

/** The previous tab's section headings (`GoalConstraintsSection` "Limits", `ModelHealthSection` "Model card"). UI words, not model words. */
export const MODEL_SECTION_LABELS = { limits: 'Limits', aimsAndLimits: 'Aims and limits', structure: 'Structural issues', card: 'Model card', audit: 'History of this model', changed: 'Changed in this version', removed: 'Removed' } as const

const uniq = (xs: readonly string[]): string[] => [...new Set(xs)]
const HEAD = `${lookType.heading} m-0 text-text-header`
const LINE = `${lookType.body} m-0 break-words text-text-body`
const QUIET = `${lookType.controlCompact} m-0 break-words text-text-light`

/** A card's heading as a way to it: pressing puts its card in front on the canvas (the outline rows' own focus). */
function CardLink({ id, children }: { id: string; children: ReactNode }) {
  return (
    <button type="button" data-model-section-card={id} onClick={() => focusNodeById(id)}
      className={`${chipTextChrome} ${lookType.controlCompact} text-left text-text-header underline-offset-2 hover:underline ${ACTION_FOCUS}`}>{children}</button>
  )
}

function Limits({ model }: { model: ViewModel }) {
  const rows = model.cards.filter((c) => c.bound != null)
  if (rows.length === 0) return null
  // An aim's target is listed here with the limits (the previous tab's section did), but never called a limit (18 Nov audit model-06): core's own
  // kind of each card (`aim`: goal or limit) decides the heading's words.
  const label = rows.every((c) => cardKind(c, model).aim === 'limit') ? MODEL_SECTION_LABELS.limits : MODEL_SECTION_LABELS.aimsAndLimits
  const contents = (
    <>
      <ul className="m-0 list-none divide-y divide-panel-border p-0">
        {rows.map((c) => (
          <li key={c.id} className="py-2.5" data-model-limit={c.id}>
            <CardLink id={c.id}>{c.heading}</CardLink>
            <p className={LINE}>
              {c.bound!.olumi ? <Hover words={c.bound!.olumi.title} className="text-text-light" data-model-limit-olumi={c.id}>{c.bound!.olumi.glyph} </Hover> : null}
              <Hover words={c.bound!.title} data-view={`model.cards.${c.id}.bound.text`}>{c.bound!.text}</Hover>
            </p>
          </li>
        ))}
      </ul>
    </>
  )
  return isOlumiCoreLane() ? (
    <PanelSection lane heading={label} aria-label={label} data-testid="view-model-limits">{contents}</PanelSection>
  ) : (
    <section aria-label={label} data-testid="view-model-limits" className="space-y-2">
      <h3 className={HEAD}>{label}</h3>
      {contents}
    </section>
  )
}

function Structure({ model }: { model: ViewModel }) {
  const run = model.run
  if (run === null) return null
  const blocked = uniq([...(run.shared_blockers ?? []).map((b) => sharedBlockerText(model, b)), ...(run.coverage ?? []).map((c) => c.text)])
  const waits = run.waits_on
  if (blocked.length === 0 && waits === null) return null
  const isCard = (id: string) => model.cards.some((c) => c.id === id)
  const contents = (
    <>
      {blocked.length === 0 ? null : (
        <ul className="m-0 list-none space-y-3 p-0" data-model-structure="blocked">
          {blocked.map((t) => <li key={t} className={LINE}>{t}</li>)}
        </ul>
      )}
      {waits === null ? null : (
        <div className="space-y-2 pt-2" data-model-structure="waits">
          <p className={QUIET}><span data-view="model.run.waits_on.head">{waits.head}</span> <span data-view="model.run.waits_on.text">{waits.text}</span></p>
          <ul className="m-0 list-none divide-y divide-panel-border p-0">
            {waits.items.map((it) => (
              <li key={it.id} className="py-2.5" data-model-waits={it.id}>
                {isCard(it.id) ? <CardLink id={it.id}>{it.text}</CardLink> : <Hover words={it.title} className={LINE}>{it.text}</Hover>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
  return isOlumiCoreLane() ? (
    <PanelSection lane heading={MODEL_SECTION_LABELS.structure} aria-label={MODEL_SECTION_LABELS.structure} data-testid="view-model-structure">{contents}</PanelSection>
  ) : (
    <section aria-label={MODEL_SECTION_LABELS.structure} data-testid="view-model-structure" className="space-y-2">
      <h3 className={HEAD}>{MODEL_SECTION_LABELS.structure}</h3>
      {contents}
    </section>
  )
}

function ModelCard({ model }: { model: ViewModel }) {
  const sharpen = model.sharpen ?? []
  if (sharpen.length === 0) return null
  return (
    <PanelSection lane={isOlumiCoreLane()} heading={MODEL_SECTION_LABELS.card} fold="closed" data-testid="view-model-card">
      <ul className="m-0 list-none space-y-3 p-0">
        {sharpen.map((s) => (
          <li key={s.id} data-model-sharpen={s.id}>
            <p className={LINE}>{s.lead} {s.emphasis}</p>
            <p className={QUIET}>{s.rationale}</p>
          </li>
        ))}
      </ul>
    </PanelSection>
  )
}

function Audit({ model, version }: { model: ViewModel; version: View['version'] }) {
  const readings = uniq((model.run?.readings ?? []).map((r) => r.text))
  const notes = uniq((model.run?.notes ?? []).map((n) => n.text))
  const removed = model.removed ?? []
  // Core names the records a version changed by id (`version.changed`); a reader is shown each one's card, by its heading, never an id.
  const changed = version == null ? [] : cardsOfRecords(model, version.changed).map((id) => model.cards.find((c) => c.id === id)!)
  if (version == null && readings.length + notes.length + removed.length === 0) return null
  return (
    <PanelSection lane={isOlumiCoreLane()} heading={MODEL_SECTION_LABELS.audit} fold="closed" data-testid="view-model-audit">
      <div className="space-y-4">
        {version == null ? null : (
          <div data-model-audit="version">
            <p className={LINE}><span data-view="version.label">{version.label}</span>{version.at_text ? <span className="text-text-light"> · <span data-view="version.at_text">{version.at_text}</span></span> : null}</p>
            {changed.length === 0 ? null : (
              <div className="space-y-2 pt-2" data-model-audit="changed">
                <p className={QUIET}>{MODEL_SECTION_LABELS.changed}</p>
                <ul className="m-0 list-none divide-y divide-panel-border p-0">{changed.map((c) => <li key={c.id} className="py-2.5" data-model-audit-changed={c.id}><CardLink id={c.id}>{c.heading}</CardLink></li>)}</ul>
              </div>
            )}
          </div>
        )}
        {removed.length === 0 ? null : (
          <div className="space-y-2">
            <p className={QUIET}>{MODEL_SECTION_LABELS.removed}</p>
            <ul className="m-0 list-none space-y-3 p-0" data-model-audit="removed">
              {removed.map((r) => <li key={r.id} className={LINE} data-model-audit-removed={r.id}>{r.heading}{r.title !== r.heading ? <span className={`${QUIET} block`}>{r.title}</span> : null}</li>)}
            </ul>
          </div>
        )}
        {readings.length === 0 ? null : (
          <ul className="m-0 list-none space-y-3 p-0" data-model-audit="readings">{readings.map((t) => <li key={t} className={LINE}>{t}</li>)}</ul>
        )}
        {notes.length === 0 ? null : (
          <ul className="m-0 list-none space-y-3 p-0" data-model-audit="notes">{notes.map((t) => <li key={t} className={QUIET}>{t}</li>)}</ul>
        )}
      </div>
    </PanelSection>
  )
}

/** The previous tab's sections under the outline, in its order: Limits, structural issues, the model card, the audit. */
export function ModelSections({ model, version }: { model: ViewModel; version: View['version'] }): JSX.Element {
  return (
    <div className="space-y-4" data-testid="view-model-sections">
      <Limits model={model} />
      <Structure model={model} />
      <ModelCard model={model} />
      <Audit model={model} version={version} />
    </div>
  )
}
