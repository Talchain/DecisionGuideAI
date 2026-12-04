import { PanelSection } from '../../ds/panel'
/**
 * The Kept ideas sheet lists the scenario's ideas with their stored provenance and existing actions.
 * The foot chip owns the disclosure and its label.
 */
import { OkIcon } from '../../look/icons'
import { lookType } from '../../../styles/typography'
import { useViewStore } from '../../store'
import { ideaMethodOf, keptIdeasOf, type KeptIdea } from '../ideas'
import type { View } from '../../client'
import { UseAsActionButton } from '../team/CommitForm'

export const olumisIdea = (method: string | null): string => (method === null ? 'Olumi’s idea' : `Olumi’s idea, from ${method}`)

/** The provenance lines of one idea: whose idea it is and where from, then who kept it. */
export function provenanceOf(view: View, idea: KeptIdea): string[] {
  const keeper = idea.keptBy === null ? null : idea.keptBy.id === view.you_id ? 'kept by you' : `kept by ${idea.keptBy.name}`
  return [...(idea.olumis ? [olumisIdea(ideaMethodOf(view, idea))] : []), ...(keeper === null ? [] : [keeper])]
}

export function KeptIdeas(): JSX.Element | null {
  const view = useViewStore((s) => s.view)
  const ideas = keptIdeasOf(view)
  if (view === null || ideas.length === 0) return null
  return (
    <PanelSection lane>
      <ul className={`${lookType.body} m-0 list-none space-y-2 p-0`} data-testid="view-kept-ideas">
        {ideas.map((i) => (
          <li key={i.id} className="flex items-start gap-2" data-testid="view-kept-idea" data-idea={i.id}>
            <span className="inline-grid h-[1lh] shrink-0 place-items-center">
              <OkIcon id="idea-keep" size={14} decorative />
            </span>
            <div>
              <p data-testid="view-kept-idea-text">{i.text}</p>
              <p className={`${lookType.meta} text-text-light`} data-testid="view-kept-idea-from">{provenanceOf(view, i).join(' · ')}</p>
              <UseAsActionButton text={i.text} />
            </div>
          </li>
        ))}
      </ul>
    </PanelSection>
  )
}
