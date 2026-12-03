import type { ViewCard, ViewLink, ViewModel } from '../../../client'

export const source = { id: 'from', heading: 'Source heading', rests_on: [] } as unknown as ViewCard
export const target = { text: 'Target heading', at: 'to.heading' }
export const link = { from: 'from', to: 'to', title: '', causal: null } as ViewLink
export const causal = { text: 'Core’s causal words', sign: 'increases' } as NonNullable<ViewLink['causal']>
export const restsOn = (whose: NonNullable<ViewCard['rests_on']>[number]['whose']): ViewCard['rests_on'] => [
  { id: 'a', whose, label: 'Original label' }, { id: 'b', whose },
]
export const disputed = [{ line: 'Open dispute' }, {}] as ViewCard['disputed']
export const worthChecking = [{ text: 'Check the source' }, {}] as ViewCard['worth_checking']
export const questions = [
  { about: 'from', text: 'Who checked this?' }, { about: 'to', text: 'Other question' }, { about: null, text: 'General question' }, { about: 'from' },
] as ViewModel['questions']
export const worked = { steps: [{ label: 'Units per month', coefficient: { label: 'Contract length' } }, { label: 'Volume' }, { coefficient: {} }] } as ViewCard['worked']
