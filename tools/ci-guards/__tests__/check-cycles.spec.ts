import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildGraph, cycleBaselineIssues, cyclesOf, forbiddenEdges, LEAVES, loopIn, runtimeImports, trackedSourceFiles } from '../check-cycles.mjs'

describe('cycle guard', () => {
  it('counts value imports and re-exports, never type-only imports or dynamic import()', () => {
    const source = [
      "import { a } from './a'",
      "import type { B } from './b'",
      "import { type C } from './c'",
      "import D, { type E } from './d'",
      "export { f } from './f'",
      "export type { G } from './g'",
      "const lazy = () => import('./h')",
    ].join('\n')
    expect(runtimeImports('src/olumiView/x.ts', source)).toEqual(['./a', './d', './f'])
  })

  it('finds a cycle through the scope, its shortest loop, and ignores cycles outside it', () => {
    const graph = new Map([
      ['src/olumiView/look/icons.tsx', ['src/olumiView/look/Tip.tsx']],
      ['src/olumiView/look/Tip.tsx', ['src/olumiView/v12/edit/inspectorStore.ts']],
      ['src/olumiView/v12/edit/inspectorStore.ts', ['src/olumiView/look/icons.tsx']],
      ['src/canvas/a.ts', ['src/canvas/b.ts']],
      ['src/canvas/b.ts', ['src/canvas/a.ts']],
    ])
    const cycles = cyclesOf(graph)
    expect(cycles).toHaveLength(1)
    expect(cycles[0]!.filter((f: string) => LEAVES.includes(f))).toHaveLength(3)
    // The loop starts at the component's first in-scope file in sorted order ('Tip.tsx' sorts before 'icons.tsx').
    expect(loopIn(graph, cycles[0]!)).toEqual(['src/olumiView/look/Tip.tsx', 'src/olumiView/v12/edit/inspectorStore.ts', 'src/olumiView/look/icons.tsx', 'src/olumiView/look/Tip.tsx'])
  })

  it('Tip never imports the editor store, not even for a type (the copy-scope walk follows type imports)', () => {
    const files = new Set(['src/olumiView/look/Tip.tsx', 'src/olumiView/v12/edit/inspectorStore.ts', 'src/olumiView/look/surfaceOpen.ts'])
    expect(forbiddenEdges('src/olumiView/look/Tip.tsx', "import { anySurfaceOpen } from '../v12/edit/inspectorStore'", files))
      .toEqual([{ from: 'src/olumiView/look/Tip.tsx', to: 'src/olumiView/v12/edit/inspectorStore.ts' }])
    expect(forbiddenEdges('src/olumiView/look/Tip.tsx', "import type { S } from '../v12/edit/inspectorStore'", files)).toHaveLength(1)
    expect(forbiddenEdges('src/olumiView/look/Tip.tsx', "import { useSurfaceOpen } from './surfaceOpen'", files)).toEqual([])
  })

  it('L49 fix: with the store resolving links from the leaf, the loop is gone', () => {
    const graph = new Map([
      ['src/olumiView/look/Tip.tsx', ['src/olumiView/v12/edit/inspectorStore.ts']],
      ['src/olumiView/v12/edit/inspectorStore.ts', ['src/olumiView/linkIds.ts']],
      ['src/olumiView/linkIds.ts', []],
      ['src/olumiView/layout.ts', ['src/olumiView/linkIds.ts', 'src/olumiView/look/Tip.tsx']],
    ])
    expect(cyclesOf(graph)).toEqual([])
  })

  it.each([false, true])('C1: FigureEdit and FrameRoutes share no cycle (types = %s)', (types) => {
    const figureEdit = 'src/olumiView/FigureEdit.tsx'
    const frameRoutes = 'src/olumiView/v12/frame/FrameRoutes.tsx'
    const graph = buildGraph(trackedSourceFiles(), (file) => readFileSync(file, 'utf8'), { types })
    expect(graph.has(figureEdit)).toBe(true)
    expect(graph.has(frameRoutes)).toBe(true)
    expect(cyclesOf(graph).some((component) => component.includes(figureEdit) && component.includes(frameRoutes))).toBe(false)
  })

  it('C2: reports new and removed cycle members even when the number of files stays the same', () => {
    const shared = 'src/olumiView/shared.ts'
    const removed = 'src/olumiView/removed.ts'
    const added = 'src/olumiView/added.ts'
    const canvas = 'src/canvas/panel.ts'
    const graph = new Map([
      [shared, [removed, added]],
      [removed, []],
      [added, [canvas]],
      [canvas, [shared]],
    ])
    expect(cycleBaselineIssues(cyclesOf(graph), [removed, shared])).toEqual([
      { file: added, rule: 'R-new-cycle' },
      { file: removed, rule: 'R-shrunk' },
    ])
  })
})
