import { typography } from '../../../styles/typography'
import type { ViewCard, ViewModel } from '../../client'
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

const ROW = 'flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 break-words'
const ICON_ROW = 'flex min-w-0 flex-nowrap items-start gap-2'
const DETAIL = `${typography.viewPanelBody} grid gap-1 border-t border-panel-border pt-2 text-text-body`

function RouteCard({ card, model }: { card: ViewCard; model: ViewModel }): JSX.Element {
  const sets = card.sets ?? []
  const effects = model.links.flatMap((link, i) => link.from === card.id && link.role === 'effect' ? [{ link, i }] : [])
  const premises = premisesOf(card)
  const observations = new Set<string>()

  return (
    <li className="grid min-w-0 content-start gap-2 rounded-lg border border-panel-border bg-panel px-3 py-2" data-testid={`frame-route-${card.id}`}>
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
              <div key={i} className={ICON_ROW} data-view={`${at}.role`}>
                <OkIcon id="model-link-to" size={14} decorative />
                <span className="min-w-0 flex-1 break-words">
                  {link.causal?.text?.trim() ? <span data-view={`${at}.causal.text`}>{link.causal.text}</span> : <>
                    {target != null ? <span data-view={`${target.id}.heading`}>{target.heading}</span>
                      : link.to === QUESTION ? <span data-view="model.question.text">{model.question.text}</span> : null}
                    {link.label ? <> <span data-view={`${at}.label`}>{link.label}</span></> : null}
                    {link.effect == null ? null : <> <Hover words={link.effect.title} wordsAt={`${at}.effect.title`} data-view={`${at}.effect.text`}>{link.effect.text}</Hover></>}
                  </>}
                </span>
              </div>
            )
          })}
        </div>
      )}
      {premises.length === 0 ? null : (
        <ul aria-label="Assumptions to challenge" className={`${DETAIL} m-0 list-none px-0 pb-0`} data-frame="assumptions">
          {premises.map((premise) => (
            <li key={premise.at} className={ICON_ROW}>
              {premise.whose === undefined ? null : <span className="inline-flex shrink-0 gap-1" data-view={premise.authorAt}><Provenance whose={premise.whose} words={premise.words} /></span>}
              <Hover className="min-w-0 flex-1 break-words" words={premise.words} wordsAt={premise.wordsAt} data-view={premise.at}>{premise.text}</Hover>
            </li>
          ))}
        </ul>
      )}
      {/* Core view.ts nextTestFor supplies rows[].next_test through next-test.ts. */}
      {card.rows?.map((row, i) => {
        const text = row.kind === 'none' ? row.next_test : undefined
        if (!text?.trim() || observations.has(text)) return null
        observations.add(text)
        return <p key={i} className={`${DETAIL} m-0 break-words`} data-frame="observation" data-view={`${card.id}.rows.${i}.next_test`}>{text}</p>
      })}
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
      <ul className="m-0 grid list-none grid-cols-2 items-start gap-2 p-0" data-testid="frame-routes" data-view="model.cards">
        {routes.map((card) => <RouteCard key={card.id} card={card} model={model} />)}
      </ul>
    </section>
  )
}
