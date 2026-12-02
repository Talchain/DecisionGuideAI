import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { typography } from '../../../styles/typography'
import { VIEW_CHIP_OUTLINE_CLASS } from '../../../v5/blocks/chipClass'
import type { ViewCard, ViewModel } from '../../client'
import { FigureEdit, giveFigureLabel } from '../../FigureEdit'
import { QUESTION } from '../../layout'
import { Hover } from '../../look/Hover'
import { ICONS, OkIcon } from '../../look/icons'
import { KIND_SHAPE } from '../../look/kindShape'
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
const CHECK_POSITION = { x: '--ok-change-x', y: '--ok-change-y', height: '--ok-change-h' }
type SetOpenRoute = (id: string | null) => void

function RouteChecks({ routeId, open, setOpenRoute, premises, observations }: {
  routeId: string; open: boolean; setOpenRoute: SetOpenRoute
  premises: Premise[]; observations: { at: string; text: string }[]
}): JSX.Element {
  const id = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = useCallback(() => {
    setOpenRoute(null)
    opener.current?.focus({ preventScroll: true })
  }, [setOpenRoute])

  useEscapeLayer(open, close)
  useLayoutEffect(() => {
    const anchor = opener.current
    const sheet = panel.current
    if (!open || anchor === null || sheet === null) return
    const doc = anchor.ownerDocument
    const win = doc.defaultView
    if (win === null) return
    const scroller = anchor.closest('.overflow-y-auto')
    placeFloat(sheet, { element: anchor }, CHECK_POSITION, 'self')
    sheet.focus({ preventScroll: true })

    // The sheet is placed once, beside its chip. Scrolling the Frame or resizing the window closes it, so it never floats away from the chip or over the dock.
    const dismiss = () => close()
    const onOutsidePress = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node) || anchor.contains(target) || sheet.contains(target)) return
      // Preserve the restored focus through the press. The outside control can still receive its click.
      event.preventDefault()
      close()
    }
    scroller?.addEventListener('scroll', dismiss, { passive: true })
    win.addEventListener('scroll', dismiss, { passive: true })
    win.addEventListener('resize', dismiss)
    doc.addEventListener('pointerdown', onOutsidePress, true)
    return () => {
      scroller?.removeEventListener('scroll', dismiss)
      win.removeEventListener('scroll', dismiss)
      win.removeEventListener('resize', dismiss)
      doc.removeEventListener('pointerdown', onOutsidePress, true)
    }
  }, [open, close])

  return (
    <div className="mt-auto" data-frame="checks">
      <button ref={opener} type="button" className={VIEW_CHIP_OUTLINE_CLASS} aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog"
        onClick={() => { if (open) close(); else setOpenRoute(routeId) }}>
        <OkIcon id="method-have_true" size={14} decorative testid="method-have_true" />
        {CHECK_LABEL} {premises.length + observations.length}
      </button>
      {open && (
        <div ref={panel} id={id} role="dialog" aria-label={CHECK_LABEL} tabIndex={-1}
          className={`ok-float fixed z-10 left-[var(--ok-change-x)] top-[var(--ok-change-y)] w-80 max-w-[calc(100vw-32px)] max-h-[min(var(--ok-change-h,100vh),calc(100vh-32px))] overflow-auto ${typography.viewPanelBody} text-text-body`}>
          <ul className="m-0 grid list-none gap-2 p-0">
            {premises.map((premise) => (
              <li key={premise.at} className={ICON_ROW}>
                <Hover className="min-w-0 break-words" words={premise.words} wordsAt={premise.wordsAt} data-view={premise.at}>{premise.text}</Hover>
                {premise.whose === undefined ? null : <span className="inline-flex shrink-0 gap-1" data-view={premise.authorAt}><Provenance whose={premise.whose} words={premise.words} /></span>}
              </li>
            ))}
            {observations.map(({ at, text }) => <li key={at} className="break-words" data-frame="observation" data-view={at}>{text}</li>)}
          </ul>
        </div>
      )}
    </div>
  )
}

function RouteCard({ card, model, checksOpen, setOpenRoute }: {
  card: ViewCard; model: ViewModel; checksOpen: boolean; setOpenRoute: SetOpenRoute
}): JSX.Element {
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
        <span aria-hidden="true" className={`size-[9px] shrink-0 self-center ${KIND_SHAPE.option}`} data-view={`${card.id}.family`} />
        <span className="min-w-0 flex-1 break-words" data-view={`${card.id}.heading`}>{card.heading}</span>
        {card.olumi == null ? null : <span data-view={`${card.id}.olumi.title`}><OlumiMark words={card.olumi.title} /></span>}
      </h4>
      {sets.length === 0 && effects.length === 0 ? null : (
        <div className={DETAIL} data-frame="changes">
          {/* Core drawing.ts builds the option sets and effect links, projected by view.ts. */}
          {sets.map((set, i) => {
            const at = `${card.id}.sets.${i}`
            const wait = model.run?.waits_on?.items.find((w) => w.id === set.id && w.edit !== null)
            const contents = (
              <>
                <Hover className="min-w-0 break-words" words={set.label} wordsAt={`${at}.label`} data-view={`${at}.label`}>{set.label}</Hover>
                <Hover className="min-w-0 break-words" words={set.figure.title} wordsAt={`${at}.figure.title`} data-view={`${at}.figure.text`}>{set.figure.text}</Hover>
                <span className="inline-flex shrink-0 gap-1" data-view={`${at}.whose`}><Provenance whose={set.whose} words={set.author} /></span>
              </>
            )
            if (wait === undefined || wait.edit === null) {
              return <div key={set.id} className="flex min-w-0 flex-nowrap items-center gap-1">{contents}</div>
            }
            return (
              <div key={set.id} className="flex min-w-0 flex-wrap items-center gap-1 [&>form]:basis-full" data-frame="set">
                <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1">{contents}</div>
                <FigureEdit id={wait.id} edit={wait.edit} place="frame" label={giveFigureLabel(set.label)} glyph words={false} />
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
                <span className="min-w-0 flex-1 break-words" data-view={headingAt}>{heading}</span>
              </Hover>
            )
          })}
        </div>
      )}
      {premises.length + observations.length > 0 && (
        <RouteChecks routeId={card.id} open={checksOpen} setOpenRoute={setOpenRoute} premises={premises} observations={observations} />
      )}
    </li>
  )
}

export function FrameRoutes({ model, routes, heading }: {
  model: ViewModel; routes: ViewCard[]; heading: string
}): JSX.Element | null {
  const [openRoute, setOpenRoute] = useState<string | null>(null)
  if (routes.length === 0) return null
  return (
    <section className="grid min-w-0 gap-2">
      <h3 className={`${typography.viewPanelHeading} m-0 text-text-header`}>
        {heading}{' '}<span className={`${typography.viewPanelMeta} font-normal text-text-light`}>{routes.length}</span>
      </h3>
      <ul className="m-0 grid list-none grid-cols-2 items-stretch gap-2 p-0" data-testid="frame-routes" data-view="model.cards">
        {routes.map((card) => <RouteCard key={card.id} card={card} model={model} checksOpen={openRoute === card.id} setOpenRoute={setOpenRoute} />)}
      </ul>
    </section>
  )
}
