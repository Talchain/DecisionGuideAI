import { useEffect, useId, useRef, useState } from 'react'
import { typography } from '../../../styles/typography'
import { VIEW_CHIP_OUTLINE_CLASS } from '../../../v5/blocks/chipClass'
import type { ViewCard, ViewModel } from '../../client'
import { QUESTION } from '../../layout'
import { Hover } from '../../look/Hover'
import { ICONS, OkIcon } from '../../look/icons'
import { placeFloat } from '../../look/placeFloat'
import { OlumiMark, PersonMark } from '../cards/marks'
import { useEscapeLayer } from '../edit/escapeLayers'

type Whose = 'olumi' | 'mixed' | 'theirs'
type Premise = { at: string; text: string; words?: string | null; wordsAt: string; whose?: Whose; authorAt: string }

function Provenance({ whose, words }: { whose: Whose; words?: string | null }): JSX.Element {
  return (
    <>
      {whose === 'theirs' ? null : <OlumiMark words={words ?? 'Olumi'} />}
      {whose === 'olumi' ? null : <PersonMark words={words ?? 'Person'} />}
    </>
  )
}

function premisesOf(card: ViewCard): Premise[] {
  const rests = card.rests_on ?? []
  const seen = new Set<string>()
  // Core view.ts projects drawing.ts's rests_on and adds provenance to its drawn premises.
  const premises = (card.premises ?? []).flatMap((p, i): Premise[] => {
    if (!p.text.trim() || (p.id != null && seen.has(p.id))) return []
    if (p.id != null) seen.add(p.id)
    const source = rests.find((r) => r.id === p.id)
    const at = `${card.id}.premises.${i}`
    return [{
      at: `${at}.text`, text: p.text, words: p.title, wordsAt: `${at}.title`,
      whose: source?.whose ?? (p.olumi == null ? undefined : 'olumi'),
      authorAt: source === undefined ? `${at}.olumi.title` : `${card.id}.rests_on.${source.id}.whose`,
    }]
  })
  for (const r of rests) {
    if (!r.label?.trim() || seen.has(r.id)) continue
    seen.add(r.id)
    const at = `${card.id}.rests_on.${r.id}`
    premises.push({ at: `${at}.label`, text: r.label, words: r.author, wordsAt: `${at}.author`, whose: r.whose, authorAt: `${at}.whose` })
  }
  const priority = (p: Premise) => p.whose === 'olumi' || p.whose === 'mixed' ? 0 : 1
  return premises.sort((a, b) => priority(a) - priority(b))
}

const ICON_ROW = 'flex min-w-0 flex-nowrap items-start gap-2'
const DETAIL = `${typography.viewPanelBody} grid min-w-0 gap-1 border-t border-panel-border pt-1 text-text-body`
const EFFECT_ROW = 'flex min-w-0 flex-nowrap items-center gap-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-header'
const CHECK_LABEL = 'To check'

function RouteChecks({ premises, observations }: { premises: Premise[]; observations: { at: string; text: string }[] }): JSX.Element {
  const id = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const popover = panel.current
    if (popover === null) return
    const toggle = (event: Event) => {
      if ((event as ToggleEvent).newState === 'closed') {
        setOpen(false)
        return
      }
      const anchor = opener.current
      if (anchor !== null) placeFloat(popover, { element: anchor },
        { x: '--ok-change-x', y: '--ok-change-y', height: '--ok-change-h' }, 'self')
    }
    popover.addEventListener('toggle', toggle)
    return () => popover.removeEventListener('toggle', toggle)
  }, [])
  useEscapeLayer(open, () => {
    panel.current?.hidePopover?.()
    setOpen(false)
    opener.current?.focus({ preventScroll: true })
  })

  return (
    <div className="mt-auto" data-frame="checks">
      <button ref={opener} type="button" className={VIEW_CHIP_OUTLINE_CLASS} aria-expanded={open} aria-controls={id} aria-haspopup="dialog"
        {...{ popovertarget: id }} onClick={() => setOpen((shown) => !shown)}>
        <OkIcon id="method-have_true" size={14} decorative testid="method-have_true" />
        {CHECK_LABEL} {premises.length + observations.length}
      </button>
      <div ref={panel} id={id} {...{ popover: 'auto' }} role="dialog" aria-label={CHECK_LABEL} hidden={!open}
        className={`ok-float ok-change-preview w-80 max-w-full overflow-auto ${typography.viewPanelBody} text-text-body`}>
        {open && (
          <ul className="m-0 grid list-none gap-2 p-0">
            {premises.map((premise) => (
              <li key={premise.at} className={ICON_ROW}>
                <Hover className="min-w-0 break-words" words={premise.words} wordsAt={premise.wordsAt} data-view={premise.at}>{premise.text}</Hover>
                {premise.whose === undefined ? null : <span className="inline-flex shrink-0 gap-1" data-view={premise.authorAt}><Provenance whose={premise.whose} words={premise.words} /></span>}
              </li>
            ))}
            {observations.map(({ at, text }) => <li key={at} className="break-words" data-frame="observation" data-view={at}>{text}</li>)}
          </ul>
        )}
      </div>
    </div>
  )
}

function RouteCard({ card, model }: { card: ViewCard; model: ViewModel }): JSX.Element {
  const sets = card.sets ?? []
  const effects = model.links.flatMap((link, i) => link.from === card.id && link.role === 'effect' ? [{ link, i }] : [])
  const premises = premisesOf(card)
  const seen = new Set<string>()
  // Core view.ts nextTestFor supplies rows[].next_test through next-test.ts.
  const observations = (card.rows ?? []).flatMap((row, i) => {
    const text = row.kind === 'none' ? row.next_test : undefined
    if (!text?.trim() || seen.has(text)) return []
    seen.add(text)
    return [{ at: `${card.id}.rows.${i}.next_test`, text }]
  })

  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-lg border border-panel-border bg-panel px-3 py-2" data-testid={`frame-route-${card.id}`}>
      <h4 className={`${typography.viewPanelHeadline} ${ICON_ROW} m-0 text-text-header`}>
        <span className="inline-flex shrink-0" data-view={`${card.id}.family`}><OkIcon id="option" size={14} decorative /></span>
        <span className="min-w-0 flex-1 break-words" data-view={`${card.id}.heading`}>{card.heading}</span>
        {card.olumi == null ? null : <span data-view={`${card.id}.olumi.title`}><OlumiMark words={card.olumi.title} /></span>}
      </h4>
      {sets.length === 0 && effects.length === 0 ? null : (
        <div className={DETAIL} data-frame="changes">
          {/* Core drawing.ts builds the option sets and effect links, projected by view.ts. */}
          {sets.map((set, i) => {
            const at = `${card.id}.sets.${i}`
            return (
              <div key={set.id} className="flex min-w-0 flex-nowrap items-center gap-1">
                <Hover className="min-w-0 truncate" words={set.label} wordsAt={`${at}.label`} data-view={`${at}.label`}>{set.label}</Hover>
                <Hover className="min-w-0 truncate" words={set.figure.title} wordsAt={`${at}.figure.title`} data-view={`${at}.figure.text`}>{set.figure.text}</Hover>
                <span className="inline-flex shrink-0 gap-1" data-view={`${at}.whose`}><Provenance whose={set.whose} words={set.author} /></span>
              </div>
            )
          })}
          {effects.map(({ link, i }) => {
            const at = `model.links.${i}`
            const isQuestion = link.to === QUESTION
            const target = model.cards.find((c) => c.id === link.to)
            const heading = isQuestion ? model.question.text : target?.heading
            const headingAt = isQuestion ? 'model.question.text' : target && `${target.id}.heading`
            // The sign describes the target's measure. The registry gives every direction the same grey.
            const glyph = link.direction === 'raises' ? 'link-raises' : link.direction === 'lowers' ? 'link-lowers' : 'model-link-to'
            const causal = link.causal?.text?.trim() ? link.causal.text : undefined
            return (
              <Hover as="div" key={i} className={EFFECT_ROW} data-view={`${at}.role`} role="group"
                aria-label={[ICONS[glyph].hover, heading].filter(Boolean).join(' ')}
                words={causal ?? link.effect?.title} wordsAt={`${at}.${causal === undefined ? 'effect.title' : 'causal.text'}`}
                onKeyDown={(event) => { if (event.key === 'Escape' && event.currentTarget.hasAttribute('aria-describedby')) event.preventDefault() }}>
                <OkIcon id={glyph} size={14} decorative testid={glyph} />
                <span className="min-w-0 flex-1 truncate" data-view={headingAt}>{heading}</span>
              </Hover>
            )
          })}
        </div>
      )}
      {premises.length + observations.length > 0 && <RouteChecks premises={premises} observations={observations} />}
    </li>
  )
}

export function FrameRoutes({ model, routes, heading }: {
  model: ViewModel; routes: ViewCard[]; heading: string
}): JSX.Element | null {
  if (routes.length === 0) return null
  return (
    <section className="grid min-w-0 gap-2">
      <h3 className={`${typography.viewPanelHeading} m-0 text-text-header`}>{heading}</h3>
      <ul className="m-0 grid list-none grid-cols-2 items-stretch gap-2 p-0" data-testid="frame-routes" data-view="model.cards">
        {routes.map((card) => <RouteCard key={card.id} card={card} model={model} />)}
      </ul>
    </section>
  )
}
