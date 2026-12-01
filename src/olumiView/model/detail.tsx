/**
 * ONE PRESS AWAY: A ROW'S DETAIL (Paul 7 Nov: the advanced detail "toggled off with an expert view or in
 * progressive disclosure"). The crafted tab's detail region (legacy `ModelDetailRegion.tsx`), in its order and rendered only where it has
 * something to say: what the person can do here, whose it is, what it is linked to, then (Expert) the science behind its figure.
 *
 * Every model word is core's, drawn verbatim under its View path; headings and buttons are core’s `model_words`.
 */
import { canRenameCard } from '../v12/edit/renameCard'
import { isOlumiCoreLane } from '../../olumiCore/lane'
import { type ReactNode } from 'react'
import { typography } from '../../styles/typography'
import { ACTION_FOCUS } from '../../components/results/analysisNew/panelSurfaces'
import { focusNodeById } from '../../canvas/utils/focusHelpers'
import { OkIcon, type IconId } from '../look/icons'
import { Hover, HoverButton } from '../look/Hover'
import type { ViewCard, ViewLink, ViewModel } from '../client'
import { useViewStore } from '../store'
import { linkEndHeading, linkIdOf, linkIndexOf, resolveLinkControl } from '../layout'
import { authorAnyOf } from './author'
import { useModelWords, openEditor, useModelEdit } from './editing'
import { RECIPE } from './editors'
import { useModelTab } from './state'
import { linkEndPath, linksOf, strengthCardOf, targetCardOf } from './targets'
import { AskOlumi, RemoveLink } from './structure'

const SECTION = `${typography.viewPanelMeta} m-0 mb-1 text-text-light`
/** A registry icon beside words, in the quiet grey (decorative: the words beside it are its name, and a button around it is the one keyboard stop). */
const icon = (id: IconId): ReactNode => <OkIcon id={id} size={14} decorative inherit className="flex-none text-text-light" />

function Section({ title, children, at }: { title: string; children: ReactNode; at: string }) {
  return <section aria-label={title} data-model-detail-section={at}><h4 className={SECTION}>{title}</h4>{children}</section>
}

/** A detail action, as the crafted tab's group actions were: a quiet text action with its icon, never a boxed chip. A label that is a
 *  model word (a link end's heading) carries its View path. */
function Action({ icon, label, onPress, at, path }: { icon: ReactNode; label: string; onPress: () => void; at: string; path?: string }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onPress() }} className={RECIPE.action} data-model-action={at}>
      {icon}<span data-view={path}>{label}</span>
    </button>
  )
}

/**
 * Whose the card is, in core's words (`cards[].author`); before core sent it, Olumi's own mark's words where core gave one. Olumi's and
 * partly Olumi's carry core's own glyph: the card's mark, else core's key entry for that kind; none is drawn where core gives none.
 */
function Whose({ card, expert, keyEntries }: { card: ViewCard; expert: boolean; keyEntries: ViewModel['key'] }) {
  const W = useModelWords()!
  const a = authorAnyOf(card)
  if (a === null && card.olumi === null) return null
  const glyph = card.olumi?.glyph ?? (a === null ? null : keyEntries.find((k) => k.id === (a.by === 'mixed' ? 'partly_olumi' : 'olumi'))?.glyph ?? null)
  const mark = a?.by === 'person' ? icon('person-mark')
    : a?.by === 'brief' ? icon('brief')
      : glyph === null ? null : <span aria-hidden="true" className="w-3.5 flex-none text-center text-text-light">{glyph}</span>
  return (
    <Section title={W.whose} at="whose">
      <p className="m-0 flex items-baseline gap-1.5 text-text-body">
        {mark}
        {a === null ? <span data-view={`${card.id}.olumi.title`}>{card.olumi!.title}</span> : <span data-view={`${card.id}.author.text`}>{a.text}</span>}
      </p>
      {expert && a !== null && a.title !== '' ? <p className={`${typography.viewPanelMeta} m-0 mt-0.5 break-words pl-5 text-text-light`} data-view={`${card.id}.author.title`}>{a.title}</p> : null}
    </Section>
  )
}

/** The lines that start or end at this card, each pressing to the card at its other end, with core's mark for its kind or sign; Expert adds
 *  its strength. A line's removal and strength editor are on its own row in Relationships. */
function Links({ model, card, expert }: { model: ViewModel; card: ViewCard; expert: boolean }) {
  const W = useModelWords()!
  const lines = linksOf(model, card.id)
  if (lines.length === 0) return null
  return (
    <Section title={W.links} at="links">
      <ul className="m-0 list-none space-y-0.5 p-0">
        {lines.map(({ l, i }) => {
          const out = l.from === card.id, other = out ? l.to : l.from
          return (
            <li key={i}>
              <HoverButton words={l.title} type="button" onClick={(e) => { e.stopPropagation(); focusNodeById(other) }} data-model-detail-link={`links.${i}`}
                className={`flex w-full items-start gap-1.5 rounded-sm py-1 text-left text-text-body hover:text-text-header ${ACTION_FOCUS}`}>
                <span role="img" aria-label={out ? W.to : W.from} className="mt-1 flex-none text-text-light">
                  {icon(out ? 'model-link-to' : 'model-link-from')}
                </span>
                <span className="min-w-0 flex-1 break-words">
                  <span data-view={linkEndPath(model, other)}>{linkEndHeading(model, other)}</span>
                  {l.label !== '' ? <span className="text-text-light">{' '}<span data-view={`links.${i}.label`}>{l.label}</span></span> : null}
                  {expert && l.effect != null ? <Hover words={l.effect.title} focusable={false} className={`${typography.viewPanelMeta} block tabular-nums text-text-light`} data-view={`links.${i}.effect.text`}>{l.effect.text}</Hover> : null}
                </span>
              </HoverButton>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

/** Expert: what would change an option's chance most, in core's words (its driver); the figure's own reading is the row's Expert line. */
function Science({ card }: { card: ViewCard }) {
  const W = useModelWords()!
  if (card.driver === null) return null
  return (
    <Section title={W.whatWouldChange} at="science">
      <Hover as="p" words={card.driver.title} className={`${typography.viewPanelMeta} m-0 break-words text-text-body`} data-view={`${card.id}.driver.text`}>{card.driver.text}</Hover>
    </Section>
  )
}

export function CardDetail({ model, card }: { model: ViewModel; card: ViewCard }) {
  const W = useModelWords()!
  const expert = useModelTab((s) => s.expert)
  const { base } = useModelEdit()
  const canEdit = base !== null
  const target = canEdit ? targetCardOf(model, card) : null
  return (
    <div id={`model-detail-${card.id}`} role="region" aria-label={card.heading} className="mb-2 ml-8 mr-2 mt-0.5 space-y-2.5" data-model-detail={card.id}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); useModelTab.getState().close(card.id) } }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5" data-model-actions={card.id}>
        {canEdit && card.figure?.edit != null ? <Action at="figure" icon={icon('edit')} label={W.changeFigure} onPress={() => openEditor({ row: card.id, what: 'figure', quantity: card.id })} /> : null}
        {target === null ? null : <Action at="target" icon={icon('edit')} label={card.family === 'limit' ? W.changeLimit : W.changeTarget} onPress={() => openEditor({ row: card.id, what: 'figure', quantity: target.id })} />}
        {canEdit && (!isOlumiCoreLane() || canRenameCard(card)) ? <Action at="rename" icon={icon('model-rename')} label={W.rename} onPress={() => openEditor({ row: card.id, what: 'rename' }, card.heading)} /> : null}
        <Action at="canvas" icon={icon('show-in-workspace')} label={W.showOnCanvas} onPress={() => focusNodeById(card.id)} />
      </div>
      <AskOlumi at={`change:${card.id}`} label={W.askChange} draft={W.askChangeDraft[card.id]!} />
      <Whose card={card} expert={expert} keyEntries={model.key} />
      <Links model={model} card={card} expert={expert} />
      {expert ? <Science card={card} /> : null}
    </div>
  )
}

/** A link's detail: its two ends (each pressing to its card), and where core offers it, its strength's editor (its row shows the
 *  strength while open, so the action names something on screen in Plain too) and its removal. */
export function LinkDetail({ model, link, row }: { model: ViewModel; link: ViewLink; row: string }) {
  const W = useModelWords()!
  const { base } = useModelEdit()
  const lane = isOlumiCoreLane()
  const i = linkIndexOf(model, link)
  const control = i === -1 ? null : { id: linkIdOf(model, i), link }
  const committed = useViewStore((s) => s.view?.model)
  const allowsEdit = !lane || (control !== null && resolveLinkControl(committed, control).ok)
  const strength = base === null || !allowsEdit ? null : strengthCardOf(model, link)
  return (
    <div id={`model-detail-${row}`} role="region" aria-label={`${linkEndHeading(model, link.from)} → ${linkEndHeading(model, link.to)}`} className="mb-2 ml-8 mr-2 mt-1 space-y-3" data-model-detail={row}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); useModelTab.getState().close(row) } }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5" data-model-actions={row}>
        {strength === null ? null : <Action at="strength" icon={icon('edit')} label={W.changeStrength} onPress={() => {
          if (lane) {
            const current = useViewStore.getState().view?.model
            if (current == null || control === null) return
            const authority = resolveLinkControl(current, control)
            if (!authority.ok || strengthCardOf(current, authority.link)?.id !== strength.id) return
          }
          openEditor({ row, what: 'figure', quantity: strength.id })
        }} />}
        <Action at="from" icon={icon('model-link-from')} label={linkEndHeading(model, link.from)} path={linkEndPath(model, link.from)} onPress={() => focusNodeById(link.from)} />
        <Action at="to" icon={icon('model-link-to')} label={linkEndHeading(model, link.to)} path={linkEndPath(model, link.to)} onPress={() => focusNodeById(link.to)} />
      </div>
      {base === null || !allowsEdit ? null : <RemoveLink link={link} row={row} control={control} />}
    </div>
  )
}
