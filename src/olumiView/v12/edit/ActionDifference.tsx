import { differencesKey, readDifferences, type Difference } from '../../../olumiCore/team/differences'
import type { View } from '../../client'
import { useViewStore } from '../../store'
import { useRevealedDifferences } from '../views/SimpleSummary'
import { DiffCard } from '../views/WhereWeDiffer'

export function ActionDifference({ sid, view, difference }: {
  sid: string
  view: View
  difference: Pick<Difference, 'record' | 'goal'>
}): JSX.Element | null {
  const data = useRevealedDifferences(sid, view, { currentOnly: true })
  if (data === null || data.gated) return null
  const d = data.differences.find(({ record, goal }) => record === difference.record && goal === difference.goal)
  if (d === undefined) return null

  return (
    <DiffCard key={`${d.record}|${d.goal}`} sid={sid} view={view} data={data} d={d}
      onWrote={async () => {
        await readDifferences(sid, differencesKey(sid, view))
        return useViewStore.getState().refresh()
      }} />
  )
}
