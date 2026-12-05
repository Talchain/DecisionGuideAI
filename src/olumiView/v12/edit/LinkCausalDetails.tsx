import type { ReactNode } from 'react'
import { isDisputedLink } from '../contract'
import { lookType } from '../../../styles/typography'
import type { View, ViewLink, ViewModel } from '../../client'
import { PanelSection } from '../../ds/panel'
import { linkEndHeading } from '../../layout'
import { lineMarkAt, markHover } from '../../linkMarkRules'
import { ICONS, OkIcon } from '../../look/icons'
import { linkLook } from '../fields/fields'

const directionIcons = {
  raises: 'link-raises',
  lowers: 'link-lowers',
  depends: 'link-depends',
  disputed: 'link-disputed',
  unknown: 'link-unknown',
  none: 'link-none',
} as const

const causalDirections = { increases: 'raises', decreases: 'lowers', unknown: 'unknown', none: 'none' } as const
const confidenceWords = { likely: 'Likely', unsure: 'Unsure', unknown: 'Unknown' } as const
const strengthWords = { sized: 'Sized', unsized: 'No strength yet', in_words: 'In words' } as const

function Detail({ label, at, children, testid }: { label: string; at?: string; children: ReactNode; testid?: string }) {
  return <>
    <dt className={`${lookType.meta} text-text-light`}>{label}</dt>
    <dd className="m-0 min-w-0 break-words text-text-header" data-view={at} data-testid={testid}>{children}</dd>
  </>
}

function wordsOf(heading: string, lines: readonly { text?: string | null; at: string }[]) {
  const seen = new Set([heading])
  return lines.flatMap(({ text, at }) => {
    if (!text?.trim() || seen.has(text)) return []
    seen.add(text)
    return [{ text, at }]
  })
}

export function LinkCausalDetails({ view, model, link, index, shared, children }: {
  view: View | null
  model: ViewModel
  link: ViewLink
  index: number
  shared: boolean
  children: ReactNode
}) {
  const at = `links.${index}`
  const { causal, effect, size } = link
  const look = linkLook(link)
  const direction = look.source === 'view' && look.direction !== null
    ? look.direction : causal?.sign == null ? null : causalDirections[causal.sign]
  const icon = direction === null ? null : directionIcons[direction]
  const strength = size?.text || (causal?.strength == null ? null : strengthWords[causal.strength.state])
  const from = linkEndHeading(model, link.from)
  const to = linkEndHeading(model, link.to)
  const narrative = wordsOf(link.title, [
    { text: causal?.text, at: `${at}.causal.text` },
    { text: effect?.text, at: `${at}.effect.text` },
    { text: effect?.title, at: `${at}.effect.title` },
    { text: shared || size?.title === strength ? null : size?.title, at: `${at}.size.title` },
  ])
  const source = shared ? [] : wordsOf(link.title, [
    { text: causal?.author?.text, at: `${at}.causal.author.text` },
    { text: causal?.author?.title, at: `${at}.causal.author.title` },
  ])
  const mark = view?.gated ? null : lineMarkAt(view, index, link.holds)
  // Evidence concerns name whole records. An entry on the surrounding record cannot be assigned to one part.
  const holds = link.holds
  const evidence = view == null || view.gated || holds == null || holds.part
    ? [] : (view.evidence ?? []).filter((entry) => entry.concerns.includes(holds.record))
  const evidenceHeading = view?.evidence_words?.heading
  const disputed = isDisputedLink(link)
  // Core's own question about this link's record, by id (never matched by words); its View path keeps the data-view contract.
  const questionAt = holds == null || holds.part ? -1 : (model.questions ?? []).findIndex((item) => item.about === holds.record && item.text.trim() !== '')
  const question = questionAt < 0 ? null : model.questions![questionAt]!

  return <>
    <PanelSection lane>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
        {from && <Detail label="From">{from}</Detail>}
        {to && <Detail label="To">{to}</Detail>}
        {icon !== null && <Detail label="Direction" at={`${at}.${look.source === 'view' && look.direction !== null ? 'direction' : 'causal.sign'}`}>
          <span className="flex items-start gap-1">
            <OkIcon id={icon} size={14} decorative className="mt-1 shrink-0" />
            <span>{direction === 'depends' ? 'Depends on conditions' : ICONS[icon].hover}</span>
          </span>
        </Detail>}
        {causal?.disputed === true && direction !== 'disputed' && <Detail label="Review" at={`${at}.causal.disputed`}>Disputed</Detail>}
        {look.confidence !== null && <Detail label="Confidence" at={`${at}.confidence`}>{confidenceWords[look.confidence]}</Detail>}
        {!shared && strength !== null && <Detail label="Strength" at={`${at}.${size?.text ? 'size.text' : 'causal.strength.state'}`} testid="lane-inspector-strength">{strength}</Detail>}
      </dl>
      {narrative.map(({ text, at: path }) => <p key={path} className="m-0 whitespace-pre-wrap break-words text-text-body" data-view={path}>{text}</p>)}
      {shared
        ? <p className={`${lookType.meta} m-0 text-text-light`}>These connections can be viewed here. Editing is unavailable for this pair.</p>
        : children}
    </PanelSection>
    {source.length === 0 ? null : <PanelSection lane heading="Where this comes from">
      {source.map(({ text, at: path }, i) => <p key={path} className="m-0 whitespace-pre-wrap break-words text-text-body" data-view={path} data-testid={i === 0 ? 'lane-inspector-source' : undefined}>{text}</p>)}
    </PanelSection>}
    {mark === null ? null : <PanelSection lane heading="What people said">
      <p className="m-0 whitespace-pre-wrap break-words text-text-body" data-testid="lane-inspector-link-views">{markHover(mark) || mark.text}</p>
    </PanelSection>}
    {/* PL 08:57: Core's question only; without one, a neutral missing state (a status, never coaching words written here). */}
    {disputed ? <PanelSection lane heading="What to check">
      {question === null
        ? <p className={`${lookType.meta} m-0 text-text-light`} data-testid="lane-inspector-check-missing">No question yet</p>
        : <p className="m-0 whitespace-pre-wrap break-words text-text-body" data-view={`model.questions.${questionAt}.text`} data-testid="lane-inspector-check-question">{question.text}</p>}
    </PanelSection> : null}
    {evidence.length === 0 || !evidenceHeading ? null : <PanelSection lane heading={evidenceHeading}>
      <ul className="m-0 grid list-none gap-3 p-0">
        {evidence.map((entry) => <li key={entry.id} className="grid gap-1" data-testid={`lane-inspector-evidence-${entry.id}`}>
          <p className={`${lookType.meta} m-0 break-words text-text-light`}>{entry.by}{entry.stance_text ? ` · ${entry.stance_text}` : ''}</p>
          <p className="m-0 whitespace-pre-wrap break-words text-text-body">{entry.text}</p>
          {entry.source === null ? null : <p className={`${lookType.meta} m-0 break-words text-text-light`}>{entry.source}</p>}
        </li>)}
      </ul>
    </PanelSection>}
  </>
}
