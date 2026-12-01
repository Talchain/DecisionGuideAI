import { typography } from '../../../styles/typography'
import type { View, ViewCard, ViewModel } from '../../client'
import { drawnLeadOf, earlyOf, floorShown } from '../../early'
import { useDockFrontsOlumi } from '../../findingSurface'
import { QUESTION } from '../../layout'
import { Hover } from '../../look/Hover'
import { OkIcon } from '../../look/icons'
import { OlumiMark, PersonMark } from '../cards/marks'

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
  // Core view.ts projects drawing.ts's rests_on and adds provenance to its drawn premises.
  const premises = (card.premises ?? []).flatMap((p, i): Premise[] => {
    if (!p.text.trim()) return []
    const source = rests.find((r) => r.id === p.id)
    const at = `${card.id}.premises.${i}`
    return [{
      at: `${at}.text`, text: p.text, words: p.title, wordsAt: `${at}.title`,
      whose: source?.whose ?? (p.olumi == null ? undefined : 'olumi'),
      authorAt: source === undefined ? `${at}.olumi.title` : `${card.id}.rests_on.${source.id}.whose`,
    }]
  })
  for (const r of rests) {
    if (!r.label?.trim()) continue
    const at = `${card.id}.rests_on.${r.id}`
    premises.push({ at: `${at}.label`, text: r.label, words: r.author, wordsAt: `${at}.author`, whose: r.whose, authorAt: `${at}.whose` })
  }
  const priority = (p: Premise) => p.whose === 'olumi' || p.whose === 'mixed' ? 0 : 1
  const seen = new Set<string>()
  return premises.sort((a, b) => priority(a) - priority(b)).filter((p) => {
    if (seen.has(p.text)) return false
    seen.add(p.text)
    return true
  })
}

// Core's next-test.ts also supplies the reply's withheld-result wording. Yield a verbatim
// observation to the fronted panel when it already says it in a lead or an unfolded answer.
function panelSays(view: View): string[] {
  const floor = floorShown(view)
  return [
    ...floor.flatMap((turn) => turn.lead == null ? [turn.text] : [turn.lead.opening, ...turn.lead.points]),
    ...view.chat.flatMap((turn) => {
      const answer = turn.answer
      if (answer == null) return []
      const lead = drawnLeadOf(turn, null)
      const next = answer.next.text.map((p) => 'text' in p ? p.text : '').join('')
      if (lead != null) return [lead.opening, ...lead.points, next]
      return [earlyOf(turn) ?? '', answer.answer.map((p) => 'text' in p ? p.text : '').join(''), next]
    }),
  ]
}

const ROW = 'flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 break-words'
const DETAIL = `${typography.viewPanelBody} grid gap-1 border-t border-panel-border pt-2 text-text-body`

function RouteCard({ card, model, panelWords }: { card: ViewCard; model: ViewModel; panelWords: string[] }): JSX.Element {
  const sets = card.sets ?? []
  const effects = model.links.flatMap((link, i) => link.from === card.id && link.role === 'effect' ? [{ link, i }] : [])
  const premises = premisesOf(card)
  const observations = new Set<string>()

  return (
    <li className="grid min-w-0 content-start gap-2 rounded-lg border border-panel-border bg-panel px-3 py-2" data-testid={`frame-route-${card.id}`}>
      <h4 className={`${typography.viewPanelHeadline} m-0 flex min-w-0 items-start gap-2 text-text-header`}>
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
              <div key={set.id} className={ROW}>
                <span data-view={`${at}.label`}>{set.label}</span>
                <Hover words={set.figure.title} wordsAt={`${at}.figure.title`} data-view={`${at}.figure.text`}>{set.figure.text}</Hover>
                <span className="inline-flex gap-1" data-view={`${at}.whose`}><Provenance whose={set.whose} words={set.author} /></span>
              </div>
            )
          })}
          {effects.map(({ link, i }) => {
            const at = `model.links.${i}`
            const target = model.cards.find((c) => c.id === link.to)
            return (
              <div key={i} className={ROW} data-view={`${at}.role`}>
                <OkIcon id="model-link-to" size={14} decorative />
                {link.causal?.text?.trim() ? <span data-view={`${at}.causal.text`}>{link.causal.text}</span> : <>
                  {target != null ? <span data-view={`${target.id}.heading`}>{target.heading}</span>
                    : link.to === QUESTION ? <span data-view="model.question.text">{model.question.text}</span> : null}
                  {link.label ? <span data-view={`${at}.label`}>{link.label}</span> : null}
                  {link.effect == null ? null : <Hover words={link.effect.title} wordsAt={`${at}.effect.title`} data-view={`${at}.effect.text`}>{link.effect.text}</Hover>}
                </>}
              </div>
            )
          })}
        </div>
      )}
      {premises.length === 0 ? null : (
        <ul aria-label="Assumptions to challenge" className={`${DETAIL} m-0 list-none px-0 pb-0`} data-frame="assumptions">
          {premises.map((premise) => (
            <li key={premise.at} className={ROW}>
              {premise.whose === undefined ? null : <span className="inline-flex gap-1" data-view={premise.authorAt}><Provenance whose={premise.whose} words={premise.words} /></span>}
              <Hover className="min-w-0" words={premise.words} wordsAt={premise.wordsAt} data-view={premise.at}>{premise.text}</Hover>
            </li>
          ))}
        </ul>
      )}
      {/* Core view.ts nextTestFor supplies rows[].next_test through next-test.ts. */}
      {card.rows?.map((row, i) => {
        const text = row.kind === 'none' ? row.next_test : undefined
        if (!text?.trim() || observations.has(text) || panelWords.some((words) => words.includes(text))) return null
        observations.add(text)
        return <p key={i} className={`${DETAIL} m-0 break-words`} data-frame="observation" data-view={`${card.id}.rows.${i}.next_test`}>{text}</p>
      })}
    </li>
  )
}

export function FrameRoutes({ view, model, routes, heading }: {
  view: View; model: ViewModel; routes: ViewCard[]; heading: string
}): JSX.Element | null {
  const panelFronted = useDockFrontsOlumi((s) => s.fronted)
  if (routes.length === 0) return null
  const panelWords = panelFronted ? panelSays(view) : []
  return (
    <section className="grid min-w-0 gap-2">
      <h3 className={`${typography.viewPanelHeading} m-0 text-text-header`}>{heading}</h3>
      <ul className="m-0 grid list-none grid-cols-2 items-start gap-2 p-0" data-testid="frame-routes" data-view="model.cards">
        {routes.map((card) => <RouteCard key={card.id} card={card} model={model} panelWords={panelWords} />)}
      </ul>
    </section>
  )
}
