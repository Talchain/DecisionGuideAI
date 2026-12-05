import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CheckList } from '../check/CheckList'
import { checkNeedsOf } from '../check/items'
import { focusAssumption } from '../focus/subject'
import { useStoredFocusSubject } from '../focus/state'
import { linkEndHeading, sharedBlockerText, sharedLinksClause } from '../layout'
import { ModelSections } from '../model/sections'
import { viewOf } from '../port/__tests__/viewAt'
import { useViewStore } from '../store'
import { FramePage } from '../v12/frame/FramePage'
import { StressTest } from '../v12/tools/StressTest'
import { ViewChances } from '../ViewChances'

const trustLink = 'isolation_trust_link'
const readinessLink = 'isolation_readiness_link'
const blockerPath = '[data-view="run.shared_blockers.0.text"]'

function fixture() {
  const view = viewOf('golden/app-launch')
  const model = view.model!
  const blocker = model.run!.shared_blockers![0]!
  blocker.links = [trustLink]
  const from = linkEndHeading(model, 'option_isolate')
  const to = linkEndHeading(model, 'protect_user_trust')
  return { view, model, blocker, namedLink: `the link from ‘${from}’ to ‘${to}’` }
}

afterEach(() => {
  cleanup()
  useStoredFocusSubject.setState({ subject: null })
  useViewStore.setState(useViewStore.getInitialState())
  vi.unstubAllEnvs()
})

it('h1 names one link using the headings of the drawn line', () => {
  const { model, blocker, namedLink } = fixture()
  const clause = ` It also rests on ${namedLink}, which is in words, never calculated: an assumption to test.`
  expect(sharedLinksClause(model, blocker)).toBe(clause)
  expect(sharedBlockerText(model, blocker)).toBe(blocker.text + clause)
})

it('h2 names two links in blocker ID order with the plural clause', () => {
  const { model, blocker, namedLink } = fixture()
  const from = linkEndHeading(model, 'option_isolate')
  const to = linkEndHeading(model, 'readiness_margin')
  const otherLink = `the link from ‘${from}’ to ‘${to}’`
  expect(sharedLinksClause(model, { ...blocker, links: [readinessLink, trustLink] })).toBe(
    ` It also rests on ${otherLink} and ${namedLink}, which are in words, never calculated: an assumption to test.`,
  )
})

it('h3 returns no clause when no link can be named', () => {
  const { model } = fixture()
  expect(sharedLinksClause(model, {})).toBe('')
  expect(sharedLinksClause(model, { links: [] })).toBe('')
  expect(sharedLinksClause(model, { links: ['undrawn-relation'] })).toBe('')

  const cards = model.cards.map((card) => card.id === 'protect_user_trust' ? { ...card, heading: '' } : card)
  expect(sharedLinksClause({ ...model, cards }, { links: [trustLink] })).toBe('')
})

it('r1 shows the named link above the options in ViewChances', () => {
  const { model, blocker, namedLink } = fixture()
  render(<ViewChances model={model} />)
  const paragraph = screen.getAllByTestId('view-run-shared-blocker')[0]!
  // showing blocker.text here instead turns this red
  expect(paragraph.textContent).toContain(namedLink)
  expect(paragraph.querySelector(blockerPath)?.textContent).toBe(blocker.text)
})

it('r2 shows the named link in the expanded Check blocker tile', () => {
  const { view, model, blocker, namedLink } = fixture()
  expect(checkNeedsOf(model).find((item) => item.key === 'blocks:0')).toMatchObject({
    short: blocker.text,
    after: sharedLinksClause(model, blocker),
  })
  useViewStore.setState({ sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  const { container } = render(<CheckList model={model} view={view} sid={view.id} />)
  fireEvent.click(container.querySelector('[data-check-item="blocks:0"]')!)
  const bound = container.querySelector(blockerPath)
  // showing blocker.text here instead turns this red
  expect(bound?.closest('p')?.textContent).toContain(namedLink)
  expect(bound?.textContent).toBe(blocker.text)
})

it('r3 shows the named link in the Model structural issues', () => {
  const { view, model, namedLink } = fixture()
  const { container } = render(<ModelSections model={model} version={view.version} />)
  // showing blocker.text here instead turns this red
  expect(container.querySelector('[data-model-structure="blocked"] li')?.textContent).toContain(namedLink)
})

it('r4 shows the named link above the routes in Frame', () => {
  const { view, blocker, namedLink } = fixture()
  vi.stubEnv('VITE_OLUMI_CORE', '1')
  useViewStore.setState({ sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  const { container } = render(<FramePage view={view} onClose={vi.fn()} />)
  const bound = container.querySelector(blockerPath)
  // showing blocker.text here instead turns this red
  expect(bound?.closest('p')?.textContent).toContain(namedLink)
  expect(bound?.textContent).toBe(blocker.text)
})

it('r5 shows the named link when a shared blocker stops an assumption trial in Stress-test', () => {
  const { view, model, namedLink } = fixture()
  useViewStore.setState({ sid: view.id, view, status: 'ready', error: null, stale: false, at: null })
  focusAssumption('feared_review_rating')
  render(<StressTest model={model} view={view} />)
  // showing blocker.text here instead turns this red
  expect(screen.getByRole('status').textContent).toContain(namedLink)
})
