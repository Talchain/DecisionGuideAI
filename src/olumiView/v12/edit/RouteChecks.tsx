import type { ViewCard, ViewModel } from '../../client'
import { PanelSection } from '../../ds/panel'
import { FigureEdit, giveFigureLabel } from '../../FigureEdit'
import { Hover } from '../../look/Hover'
import { ICONS } from '../../look/icons'
import { useAnchoredTip } from '../../look/Tip'
import { OlumiMark, PersonMark } from '../cards/marks'
import { worthCheckingNoteLines } from './boardNoteLines'

type Check = {
  at: string
  text: string
  words?: string | null
  wordsAt?: string
  whose?: 'olumi' | 'mixed' | 'theirs'
  author?: string | null
  authorAt?: string
}

function premisesOf(card: ViewCard): Check[] {
  const rests = card.rests_on ?? []
  const seen = new Set<string>()
  const premises = (card.premises ?? []).flatMap((p, i): Check[] => {
    if (!p.text.trim() || (p.id != null && seen.has(p.id))) return []
    if (p.id != null) seen.add(p.id)
    const source = rests.find((r) => r.id === p.id)
    const at = `${card.id}.premises.${i}`
    return [{
      at: `${at}.text`, text: p.text, words: p.title, wordsAt: `${at}.title`,
      whose: source?.whose ?? (p.olumi == null ? undefined : 'olumi'),
      author: source?.author ?? p.title ?? p.olumi?.title,
      authorAt: source === undefined ? `${at}.olumi.title` : `${card.id}.rests_on.${source.id}.whose`,
    }]
  })
  for (const r of rests) {
    if (!r.label?.trim() || seen.has(r.id)) continue
    seen.add(r.id)
    const at = `${card.id}.rests_on.${r.id}`
    premises.push({ at: `${at}.label`, text: r.label, words: r.author, wordsAt: `${at}.author`, whose: r.whose, author: r.author, authorAt: `${at}.whose` })
  }
  return premises
}

export function RouteChecks({ card, model, label, open }: {
  card: ViewCard
  model: ViewModel | null
  label: string
  open: boolean
}): JSX.Element | null {
  const tip = useAnchoredTip(ICONS['method-have_true'].hover)
  const seen = new Set<string>()
  const observations = (card.rows ?? []).flatMap((row, i): Check[] => {
    const text = row.kind === 'none' ? row.next_test : undefined
    if (!text?.trim() || seen.has(text)) return []
    seen.add(text)
    return [{ at: `${card.id}.rows.${i}.next_test`, text }]
  })
  const lines: Check[] = [...premisesOf(card), ...observations, ...worthCheckingNoteLines(card)]
  const waits = (card.sets ?? []).flatMap((set) => {
    // The Sheet's own Value row already owns this edit when Core serves it on this card.
    if (set.id === card.id && card.figure?.edit != null) return []
    const wait = model?.run?.waits_on?.items.find((w) => w.id === set.id && w.edit != null)
    return wait?.edit == null ? [] : [{ id: wait.id, edit: wait.edit, label: set.label }]
  })
  if (lines.length === 0 && waits.length === 0) return null
  return (
    <PanelSection lane variant="quiet" fold={open ? 'open' : 'closed'} heading={label} data-testid="lane-inspector-to-check"
      toggle={{ ...tip.handlers, 'aria-describedby': tip.describedBy }}>
      {tip.tip}
      {lines.length === 0 ? null : (
        <ul className="m-0 grid list-none gap-2 p-0 text-text-body" data-testid="lane-inspector-check-lines">
          {lines.map(({ at, text, words, wordsAt, whose, author, authorAt }) => (
            <li key={at} className="flex min-w-0 items-start gap-2">
              <Hover className="min-w-0 whitespace-pre-wrap break-words" words={words} wordsAt={wordsAt} data-view={at}>{text}</Hover>
              {whose === undefined ? null : (
                <span className="inline-flex shrink-0 gap-1" data-view={authorAt}>
                  {whose === 'theirs' ? null : <OlumiMark words={author ?? 'Olumi'} />}
                  {whose === 'olumi' ? null : <PersonMark words={author ?? 'Person'} />}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {waits.map((wait) => (
        <div key={wait.id} className="flex min-w-0 flex-wrap items-center gap-1 text-text-body [&>form]:basis-full" data-check-wait={wait.id}>
          <span className="min-w-0 break-words">{wait.label}</span>
          <FigureEdit id={wait.id} edit={wait.edit} place="sheet-check" label={giveFigureLabel(wait.label)} inPlace glyph words={false} />
        </div>
      ))}
    </PanelSection>
  )
}
