import { chipTextChrome } from '../../../styles/controls'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { lookType } from '../../../styles/typography'
import { TeamApiError } from '../../../olumiCore/team/api'
import { focusNodeById } from '../../../canvas/utils/focusHelpers'
import type { View, ViewCard, ViewModel, ViewRow } from '../../client'
import { CardWords } from '../../SelectedRename'
import { coreHoverValueOf } from '../../previous/CoreCard'
import { FigureEdit } from '../../FigureEdit'
import { PanelEmpty, PanelField, PanelPicker, PanelRow, PanelSection, PanelTable, PanelTool } from '../../ds/panel'
import { Hover } from '../../look/Hover'
import { resultFigureCardsOf } from './stressFigures'
import { pressCard, ringFrom } from '../../reasoning/tabRing'
import { chanceForDots } from '../../resultRange'
import { optionCards, sharedBlockerText } from '../../layout'
import { shownModel, useViewStore } from '../../store'
import { optionLetters } from '../cards/letters'
import { LetterChip } from '../cards/marks'
import { figureRange } from '../contract'
import { cardOfRecord } from '../lenses/layers'
import { ChanceDots } from '../scale/ChanceDots'
import { RangeBar } from '../scale/RangeBar'
import { focusAssumption, useFocusSubject } from '../../focus/subject'
import { useStoredFocusSubject } from '../../focus/state'
import { stressTrialKey, tryStressValue, useStressTrials, type StressTrialPreview, type StressTrialScope, type TrialStep } from './stressTrials'
import { WhatIfSlider, useWhatIfBase, whatIfInputOf } from './WhatIfSlider'
import { recordReach, showRecord } from '../showInWorkspace/show'
import { Compare } from '../../WhatIfCompare'
import { isAnswering, say, useViewChat } from '../../ViewChat'
import { AskAbout } from '../ask/AskAbout'
import './stress-test.css'

export const STRESS_STEPS = { low: 'Lower values', saved: 'As saved', high: 'Higher values' } as const

export const STRESS_WORDS = {
  figure: 'Figure',
  values: 'Figure values',
  empty: 'Stress-testing needs a worked-out chance first.',
  held: 'Stress-test starts once a version is approved.',
  unavailable: 'The latest results could not be read.',
  details: 'How these were worked out',
  other: 'Olumi tested this against another figure',
  none: 'Olumi names no figure for this option here',
  savedLabel: 'As saved',
  tryValue: 'Try a value',
  try: 'Try',
  trying: 'Trying…',
  trialUnavailable: 'This trial could not be read.',
  fill: 'Fill figure',
} as const

type BaseStep = keyof typeof STRESS_STEPS
type Step = BaseStep | TrialStep
type ChanceRow = Extract<ViewRow, { kind: 'chance' }>
type OptionReading = { option: ViewCard; row: ChanceRow }
type DriverFigure = { record: string; label: string; card: ViewCard; ordinal?: number }

const STEPS: readonly BaseStep[] = ['low', 'saved', 'high']
const RING_SOURCE = 'tool-stress'
const META = `${lookType.meta} text-text-light`
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header'
const MOTION = 'motion-safe:transition-colors motion-safe:duration-fast'
const DOT_MOTION = 'motion-safe:[&_[data-chance-dot]]:transition-colors motion-safe:[&_[data-chance-dot]]:duration-fast'
const TICK_MOTION = 'motion-safe:[&_.ok-scale-tried]:transition-[left] motion-safe:[&_.ok-scale-tried]:duration-fast'
const SUBMIT = `${chipTextChrome} ${lookType.controlCompact} ${FOCUS} ${MOTION} border border-panel-border text-text-header hover:bg-panel-hover disabled:text-text-light`
const INSUFFICIENT = 'Insufficient input'

function TrialForm({ scope, pending = false, isCurrent, onTrial, onPreview }: {
  scope: StressTrialScope; pending?: boolean; isCurrent: () => boolean
  onTrial?: (step: TrialStep) => void; onPreview?: (preview: StressTrialPreview | null) => void
}) {
  const [typed, setTyped] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [trying, setTrying] = useState(false)
  const inFlight = useRef(false)
  const busy = pending || trying
  const fallback = onPreview === undefined ? STRESS_WORDS.trialUnavailable : INSUFFICIENT

  async function submit() {
    if (pending || inFlight.current || typed.trim() === '' || !isCurrent()) return
    inFlight.current = true
    if (onPreview !== undefined) setTrying(true)
    onPreview?.(null)
    setNotice(null)
    try {
      const result = await tryStressValue(scope, typed, isCurrent, onPreview !== undefined)
      if (!isCurrent()) return
      if (result !== null && 'step' in result) {
        setTyped('')
        onTrial?.(result.step)
      } else if (result !== null && 'variant' in result) {
        setTyped('')
        onPreview?.(result)
      } else setNotice(result?.notice || fallback)
    } catch (error) {
      if (isCurrent()) setNotice(error instanceof TeamApiError && error.message ? error.message : fallback)
    } finally {
      inFlight.current = false
      if (onPreview !== undefined && isCurrent()) setTrying(false)
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void submit() }} className="grid gap-1">
      <div className="flex items-end gap-1">
        <div className="min-w-0 flex-1"><PanelField label={STRESS_WORDS.tryValue} value={typed} readOnly={busy}
          onChange={(event) => setTyped(event.target.value)} /></div>
        <button type="submit" disabled={busy || typed.trim() === ''} className={SUBMIT}>
          {busy ? STRESS_WORDS.trying : STRESS_WORDS.try}
        </button>
      </div>
      {notice !== null && <span role="status" className={`${META} whitespace-pre-wrap`}>{notice}</span>}
    </form>
  )
}

function PreMortem({ options, figure, isCurrent }: {
  options: readonly ViewCard[]; figure: string; isCurrent: () => boolean
}) {
  const [open, setOpen] = useState(false)
  const [selected, select] = useState('')
  const [attempted, setAttempted] = useState(false)
  const busy = useViewChat((state) => open && state.busy)
  const answering = useViewStore((state) => open && isAnswering(state.view))
  const notice = useViewChat((state) => attempted ? state.said : null)
  const option = options.find(({ id }) => id === selected)
  const trigger = useRef<HTMLButtonElement>(null)

  function close() {
    setOpen(false)
    select('')
    setAttempted(false)
    trigger.current?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (option === undefined || !isCurrent() || useViewChat.getState().busy || isAnswering(useViewStore.getState().view)) return
    const fields = new FormData(event.currentTarget)
    const failure = String(fields.get('failure') ?? '').trim()
    const early = String(fields.get('early') ?? '').trim()
    const check = String(fields.get('check') ?? '').trim()
    if (!failure || !early || !check) return
    setAttempted(true)
    if (await say(`Pre-mortem on ${option.heading}: failure: ${failure}; early sign: ${early}; check: ${check}`, false, null)) {
      if (isCurrent()) close()
    }
  }

  return (
    <div className="grid gap-2">
      <button ref={trigger} type="button" aria-expanded={open} className={SUBMIT} onClick={() => open ? close() : setOpen(true)}>
        Imagine it failed
      </button>
      {open && <form aria-label="Pre-mortem" className="grid gap-2" onSubmit={(event) => { void submit(event) }}>
        <label className={META}>Option
          <select value={selected} onChange={(event) => { select(event.target.value); setAttempted(false) }}
            disabled={busy} className="ml-2 max-w-full rounded-sm border border-panel-border bg-panel text-text-body">
            <option value="">Choose an option</option>
            {options.map(({ id, heading }) => <option key={id} value={id}>{heading}</option>)}
          </select>
        </label>
        {option !== undefined && <fieldset key={selected} disabled={busy} className="m-0 grid min-w-0 gap-2 border-0 p-0">
          <legend className={META}>Imagine {option.heading} failed. Think about {figure}.</legend>
          <PanelField name="failure" label="A plausible failure" required />
          <PanelField name="early" label="One early warning sign" required />
          <PanelField name="check" label="One check the team controls" required />
          <button type="submit" disabled={answering} className={SUBMIT}>Send</button>
        </fieldset>}
        {attempted && notice && <p role="status" className={META}>{notice}</p>}
      </form>}
    </div>
  )
}

function AssumptionTest({ model, view, record }: { model: ViewModel; view: View; record: string }) {
  const base = useWhatIfBase(view)
  const panel = useRef<HTMLDivElement>(null)
  const run = model.run
  const aim = run?.most_likely?.aim_id ?? model.cards.find((card) => card.family === 'goal')?.id
  const ranked = run?.find_out?.find((group) => group.aim === aim)?.figures
  const first = ranked?.[0]
  const card = model.cards.find((item) => item.id === record && item.family === 'quantity')
  const options = useMemo(() => optionCards(model), [model])

  async function focusRankedFigure(id: string) {
    focusAssumption(id)
    const focus = useStoredFocusSubject.getState().subject
    if (recordReach(id) === 'show') {
      await showRecord(id)
      if (panel.current === null || useStoredFocusSubject.getState().subject !== focus || recordReach(id) !== 'card') return
    }
    focusNodeById(id)
  }

  return (
    <div ref={panel} data-form="TT-stress" data-testid="tool-stress" className="grid min-w-0 gap-3">
      {first && <PanelSection heading="Worth finding out">
        <button type="button" className={SUBMIT} onClick={() => { void focusRankedFigure(first.id) }}>{first.label}</button>
      </PanelSection>}
      <AssumptionTrial key={stressTrialKey({ sid: view.id, base: view.version?.id ?? 0, record }) + (base === null ? ':held' : '')}
        model={model} sid={view.id} base={base} record={record} card={card}
        aim={aim} rankedFigure={ranked?.find((figure) => figure.id === record)} options={options} />
    </div>
  )
}

type RankedFigure = NonNullable<NonNullable<ViewModel['run']>['find_out']>[number]['figures'][number]

function AssumptionTrial({ model, sid, base, record, card, aim, rankedFigure, options }: {
  model: ViewModel; sid: string; base: number | null; record: string; card?: ViewCard
  aim?: string; rankedFigure?: RankedFigure; options: readonly ViewCard[]
}) {
  const mounted = useRef(false)
  const [preview, setPreview] = useState<StressTrialPreview | null>(null)
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  function isCurrent() {
    const now = useViewStore.getState()
    const focus = useStoredFocusSubject.getState().subject
    return mounted.current && focus?.kind === 'assumption' && focus.sid === sid && focus.id === record && now.sid === sid && now.at === null
      && now.view !== null && now.view.version?.id === base && now.view.model?.edit_base === base && now.view.proposal === null
      && !now.stale && now.error === null
  }

  const label = card?.heading ?? rankedFigure?.label
  const figure = card?.figure
  const valueSource = card === undefined ? null : coreHoverValueOf(card)?.source
  const run = model.run
  const wait = run?.waits_on?.items.find((item) => item.id === record)
  const ask = run?.ask?.about.includes(record) ? run.ask.text : undefined
  const linked = model.questions?.find((item) => item.about === record && item.text.trim())?.text
    ?? model.trial_questions?.find((item) => item.id === record && item.title.trim())?.title
  const tipping = run?.tipping?.find((tip) => tip.aim === aim && tip.figure.id === record)
  const setting = rankedFigure?.set_by[0]?.label
    ?? options.find((option) => option.sets?.some((item) => item.id === record))?.heading
  const unsized = figure == null || figure.state === 'waits' || (figure.text === '' && figure.range == null)
  const missing = base === null || unsized || figure?.edit == null || 'route' in figure.edit || !!ask || run?.all_withheld === true
  const sharedBlocker = run?.all_withheld ? run.shared_blockers?.find((item) => item.aim_id === aim) : undefined
  const blocker = [ask, wait?.title, wait?.unknown, wait?.text, unsized ? figure?.title : null,
    sharedBlocker === undefined ? null : sharedBlockerText(model, sharedBlocker),
    run?.all_withheld ? run.waits_on?.head : null, linked]
    .find((words) => words?.trim())
  const evidence = linked ?? (setting === undefined
    ? `What observed value or credible bounds can the team find for ${label}?`
    : `What amount does the team intend for ${label} if you pursue ${setting}?`)
  const showEvidence = !missing || evidence !== blocker
  const shown = preview === null || base === null ? null : { ...preview, sid, base, quantity: record }

  if (label === undefined) return <p role="status" className={META}>{INSUFFICIENT}</p>
  return (
    <>
      <PanelSection heading={label}>
        {card === undefined ? null : <CardWords id={record} card={card}
          ids={{ author: 'assumption-author', basis: 'assumption-basis' }} />}
        {valueSource && valueSource !== card?.author?.text && <span className={META}>{valueSource}</span>}
        {missing || base === null
          ? <p role="status" className={`${META} whitespace-pre-wrap`}>{blocker ?? INSUFFICIENT}</p>
          : <TrialForm scope={{ sid, base, record }} isCurrent={isCurrent} onPreview={setPreview} />}
      </PanelSection>
      {!missing && shown !== null && <PanelSection heading="What-if · Nothing saved">
        <p className={META}>{shown.variant.edits.find((edit) => edit.quantity === record)?.words}</p>
        <Compare model={model} shown={shown} />
      </PanelSection>}
      {(showEvidence || tipping?.line) && <PanelSection heading="What to check">
        {showEvidence && <p className="m-0">{evidence}</p>}
        {tipping?.line && <p className="m-0">{tipping.line} Which side of that boundary does your evidence support?</p>}
      </PanelSection>}
      {base !== null && options.length > 0 && <PreMortem options={options} figure={label} isCurrent={isCurrent} />}
    </>
  )
}

function stressReadings(model: ViewModel, focusedInput: string | undefined) {
  const aims = new Map<string, OptionReading[]>()
  const records = new Set<string>()
  for (const option of model.cards) {
    if (option.family !== 'option') continue
    for (const row of option.rows) {
      if (row.kind !== 'chance') continue
      const group = aims.get(row.aim_id) ?? []
      group.push({ option, row })
      aims.set(row.aim_id, group)
      if (row.driver != null) records.add(row.driver.figure)
    }
  }

  if (records.size > 0 && focusedInput !== undefined) records.add(focusedInput)

  // Badge records are IDs only. A folded record can take its own label from Core's results.
  const run = model.run
  const namedFigures = [
    ...(run?.rests ?? []).flatMap((rest) => rest.figures ?? []),
    ...(run?.tipping ?? []).map((tip) => tip.figure),
    ...(run?.failure ?? []).flatMap((failure) => failure.figures),
    ...(run?.find_out ?? []).flatMap((aim) => aim.figures),
  ]
  const figures: DriverFigure[] = []
  const counts = new Map<string, number>()
  let unlabelled = 0
  for (const record of records) {
    const card = cardOfRecord(model, record)
    if (card === undefined) continue
    const label = card.id === record ? card.heading : namedFigures.find((figure) => figure.id === record && figure.label)?.label
    if (!label) unlabelled += 1
    figures.push({ record, label: label || card.heading, card })
    counts.set(card.id, (counts.get(card.id) ?? 0) + 1)
  }
  const order = new Map(model.cards.map((card, index) => [card.id, index] as const))
  const recordOrder = ({ card, record }: DriverFigure) => card.id === record ? -1 : card.badge!.records.indexOf(record)
  figures.sort((a, b) => order.get(a.card.id)! - order.get(b.card.id)! || recordOrder(a) - recordOrder(b))
  const ordinals = new Map<string, number>()
  for (const figure of figures) {
    const { id } = figure.card
    if (counts.get(id)! < 2) continue
    figure.ordinal = (ordinals.get(id) ?? 0) + 1
    ordinals.set(id, figure.ordinal)
  }
  return { aims, figures, unlabelled }
}

export function StressTest({ model, view }: { model: ViewModel; view: View }) {
  const subject = useFocusSubject()
  if (subject?.kind === 'assumption') return <AssumptionTest model={model} view={view} record={subject.id} />
  const subjectId = subject?.source === 'canvas' || subject?.kind === 'card' ? subject.id : undefined
  return <DriverStressTest model={model} view={view} subjectId={subjectId} />
}

function DriverStressTest({ model, view, subjectId }: { model: ViewModel; view: View; subjectId?: string }) {
  const letters = useMemo(() => optionLetters(model), [model])
  const focusedInput = model.cards.find((card) => card.id === subjectId && card.family === 'quantity')?.id
  const { aims, figures, unlabelled } = useMemo(() => stressReadings(model, focusedInput), [model, focusedInput])
  const whatIfBase = useWhatIfBase(view)
  const hasControl = (quantity: string) => whatIfBase !== null && !('reason' in whatIfInputOf(view, quantity))
  const subjectRecord = (figures.find((figure) => figure.record === subjectId) ??
    figures.find((figure) => figure.card.id === subjectId))?.record
  const [record, setRecord] = useState<string>()
  const [fallbackRecord, setFallbackRecord] = useState<string>()
  const [choice, setChoice] = useState<{ step: Step; scope?: string }>({ step: 'saved' })
  const aimHeading = useId()
  const stepButtons = useRef(new Map<string, HTMLButtonElement>())
  const subjectObserved = useRef(false)
  const held = view.proposal != null
  const selected = held ? undefined : figures.find((figure) => figure.record === record) ?? figures[0]
  const selectedRecord = selected?.record
  const base = model.edit_base ?? view.version?.id
  const scope = base == null || selectedRecord === undefined ? null
    : { sid: view.id, base, record: selectedRecord }
  const scopeKey = scope === null ? null : stressTrialKey(scope)
  const activeScope = useRef<string | null>(null)
  const history = useStressTrials((state) => scopeKey === null ? undefined : state.histories.get(scopeKey))
  const trials = history?.trials ?? []
  const selectedTrial = choice.scope === scopeKey ? trials.find((trial) => trial.step === choice.step) : undefined
  const step = selectedTrial?.step ?? (choice.scope === undefined ? choice.step : 'saved')
  const points = [
    ...STEPS.map((value) => ({ step: value, words: STRESS_STEPS[value] })),
    ...trials,
  ]
  const moving = useMemo(() => selectedRecord === undefined ? [] : [...aims].flatMap(([id, readings]) => {
    const rows = readings.filter(({ row }) => row.driver?.figure === selectedRecord)
    return rows.length === 0 ? [] : [{ id, aim: readings[0].row.aim, rows }]
  }), [aims, selectedRecord])

  useEffect(() => {
    if (record !== selectedRecord) setRecord(selectedRecord)
  }, [record, selectedRecord])
  useEffect(() => {
    if (subjectRecord !== undefined) {
      setRecord(subjectRecord)
      setChoice({ step: 'saved' })
      if (subjectObserved.current) stepButtons.current.get('saved')?.focus()
    }
    setFallbackRecord(subjectId)
    subjectObserved.current = true
  }, [subjectId, subjectRecord])
  useLayoutEffect(() => {
    activeScope.current = scopeKey
    return () => { activeScope.current = null }
  }, [scopeKey])
  useEffect(() => {
    const ids = new Set<string>()
    if (selected !== undefined) ids.add(selected.card.id)
    for (const group of moving) for (const { option } of group.rows) ids.add(option.id)
    ringFrom(RING_SOURCE, [...ids])
  }, [selected, moving])
  useEffect(() => () => ringFrom(RING_SOURCE, []), [])

  function chooseStep(value: Step) {
    const scope = value.startsWith('trial-') ? scopeKey ?? undefined : undefined
    setChoice((current) => current.step === value && current.scope === scope ? current : { step: value, scope })
  }

  const figureCard = selected !== undefined && selected.record === selected.card.id ? selected.card : undefined
  const ask = <AskAbout target={selectedTrial === undefined && model.edit_base != null ? figureCard?.id ?? null : null} />
  if (selected === undefined) {
    if (held && figures.length > 0) return <div className="grid gap-3"><PanelEmpty scope="tool" reason={STRESS_WORDS.held} />{ask}</div>
    const resultFigures = resultFigureCardsOf(model, view)
    const focusedCard = model.cards.find((card) => card.id === focusedInput)
    if (focusedCard !== undefined && whatIfBase !== null && !resultFigures.includes(focusedCard)) resultFigures.push(focusedCard)
    const canTry = whatIfBase !== null
    const chosenFigure = canTry ? resultFigures.find((card) => card.id === fallbackRecord) : undefined
    return (
      <div data-form="TT-stress" data-testid="tool-stress" data-stress-unlabelled={unlabelled}>
        {resultFigures.length === 0 ? <PanelEmpty scope="tool" reason={STRESS_WORDS.empty} />
          : <div role="list" className="grid gap-2">
            {resultFigures.map((card) => {
              const { figure } = card
              const range = figureRange(card)
              const unknown = figure == null || figure.state === 'waits' || (figure.text === '' && range === null)
              const showSlider = chosenFigure?.id === card.id && hasControl(card.id)
              return (
                <div key={card.id} role="listitem"
                  onMouseEnter={() => ringFrom(RING_SOURCE, [card.id])} onMouseLeave={() => ringFrom(RING_SOURCE, [])}
                  onFocus={() => ringFrom(RING_SOURCE, [card.id])} onBlur={() => ringFrom(RING_SOURCE, [])}>
                  <PanelRow
                    label={canTry && card.family === 'quantity'
                      ? <button type="button" aria-pressed={chosenFigure?.id === card.id}
                          className={`${lookType.heading} ${FOCUS} break-words text-left text-text-header hover:bg-panel-hover`}
                          onClick={() => { setFallbackRecord(card.id); pressCard(card.id) }}>{card.heading}</button>
                      : <span className={`${lookType.heading} break-words text-text-header`}>{card.heading}</span>}
                    value={showSlider ? undefined : unknown ? <PanelEmpty scope="cell" reason={figure?.title ?? ''} />
                      : range !== null ? <span className="inline-block w-24"><RangeBar card={card} view={model} showFlat /></span>
                      : <Hover words={figure.title} className={`${META} break-words`}>{figure.text}</Hover>}
                    action={!showSlider && unknown && figure?.edit != null
                      ? <FigureEdit id={card.id} edit={figure.edit} label={STRESS_WORDS.fill} place="tool-stress" />
                      : undefined}
                  />
                </div>
              )
            })}
          </div>}
        {chosenFigure !== undefined && <WhatIfSlider view={view} quantity={chosenFigure.id} />}
        {ask}
      </div>
    )
  }

  return (
    <div data-form="TT-stress" data-testid="tool-stress" data-stress-unlabelled={unlabelled} className="grid min-w-0 gap-3">
      <PanelPicker kind="single" label={STRESS_WORDS.figure} pressed={[selected.record]} onPress={setRecord}
        items={figures.map(({ record, label, ordinal }) => ({
          key: record,
          text: label,
          lead: ordinal === undefined ? undefined
            : <span data-stress-ordinal="" className={`${META} shrink-0 rounded-full border border-panel-border px-1`}>{ordinal}</span>,
        }))} />

      <PanelPicker kind="segmented" label={STRESS_WORDS.values} pressed={[step]}
        items={points.map(({ step, words }) => ({ key: step, text: words }))}
        onPress={(key) => chooseStep(key as Step)}
        buttonRef={(key, button) => {
          if (button === null) stepButtons.current.delete(key)
          else stepButtons.current.set(key, button)
        }} />
      {scope !== null && model.edit_base != null && moving.length > 0 && (
        <TrialForm key={scopeKey} scope={scope} pending={history?.pending === true}
          isCurrent={() => activeScope.current === scopeKey}
          onTrial={(value) => setChoice((current) => current === choice ? { step: value, scope: scopeKey ?? undefined } : current)} />
      )}

      {figureCard?.figure != null && !hasControl(selected.record) && (
        <div className={`grid auto-cols-fr grid-flow-col items-center gap-2 ${TICK_MOTION}`}>
          <RangeBar card={figureCard} view={view} tried={selectedTrial?.tried} />
          <Hover words={figureCard.figure.title} className={`${META} min-w-0 break-words`}>{figureCard.figure.text}</Hover>
        </div>
      )}
      <WhatIfSlider view={view} quantity={selected.record} />

      {[...aims].map(([aimId, readings]) => (
        <PanelSection key={aimId} heading={readings[0].row.aim}>
          <PanelTable caption={readings[0].row.aim}
            columns={[{ key: 'option', label: '' }, { key: 'reading', label: '' }]}
            rows={readings.map(({ option, row }) => {
              const driver = row.driver
              const computed = driver == null ? 'none' : driver.figure === selected.record ? 'true' : 'other'
              const saved = chanceForDots(row)
              const fact = selectedTrial?.variant.facts?.find(({ about }) =>
                about?.kind === 'chance' && about.option === option.id && about.goal === aimId)
              const chance = computed !== 'true' || driver == null ? null
                : step === 'saved' ? saved
                : step === 'low' || step === 'high' ? driver[step]
                : fact?.about?.chance ?? null
              return {
                key: option.id,
                lead: <span className="olumi-look contents" aria-hidden="true"><LetterChip letter={letters.get(option.id)!} /></span>,
                cells: {
                  option: <button type="button" onClick={() => pressCard(option.id)}
                    className={`${chipTextChrome} ${lookType.controlCompact} ${FOCUS} ${MOTION} cursor-pointer break-words text-left text-text-header hover:bg-panel-hover`}>
                    {option.heading}
                  </button>,
                  reading: computed === 'true' ? (
                    <span data-stress-computed={computed} data-stress-chance={chance ?? undefined}
                      className={`grid gap-1 ${DOT_MOTION}`}>
                      {step !== 'saved' && <span className="flex items-center gap-2">
                        <span data-stress-reading="saved"><ChanceDots chance={saved} /></span>
                        <span className={META}>{STRESS_WORDS.savedLabel}</span>
                      </span>}
                      <span className="flex items-center gap-2">
                        <span data-stress-reading="step"><ChanceDots chance={chance} /></span>
                        {step === 'saved' && <span className="min-w-0 break-words text-text-body">{row.value}</span>}
                      </span>
                    </span>
                  ) : (
                    <Hover words={STRESS_WORDS[computed]} data-stress-computed={computed}
                      className="break-words text-text-light">{row.value}</Hover>
                  ),
                },
              }
            })} />
        </PanelSection>
      ))}

      <PanelSection heading={STRESS_WORDS.details} fold="closed">
        <div className="grid gap-2">
          {moving.map(({ id, aim, rows }, index) => (
            <div key={id} role="group" aria-labelledby={`${aimHeading}-details-${index}`} className="grid gap-1">
              <h3 id={`${aimHeading}-details-${index}`} className={`${lookType.heading} m-0 text-text-header`}>{aim}</h3>
              <ul className={`${lookType.body} m-0 grid list-none gap-2 p-0 text-text-body`}>
                {rows.map(({ option, row }) => (
                  <li key={option.id} className="grid gap-1">
                    <span className={`${lookType.heading} text-text-header`}>{option.heading}</span>
                    <span>{selected.label}</span>
                    <span>{row.title}</span>
                    {step !== 'saved' && <div><div className={META}>{STRESS_WORDS.savedLabel}</div><div>{row.value}</div></div>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </PanelSection>
      {ask}
    </div>
  )
}

export function StressTestTab() {
  const view = useViewStore((state) => state.view)
  const model = useViewStore(shownModel)
  const failed = useViewStore((state) => state.status === 'error' || state.error !== null)
  const held = view?.proposal != null
  const fallback = failed ? STRESS_WORDS.unavailable
    : held ? STRESS_WORDS.held
    : view === null ? STRESS_WORDS.empty : STRESS_WORDS.unavailable
  return (
    <PanelTool testId="core-stress-tab">
      {model !== null && view !== null && !failed
        ? <StressTest model={model} view={view} />
        : <PanelEmpty scope="tool" reason={fallback} />}
    </PanelTool>
  )
}
