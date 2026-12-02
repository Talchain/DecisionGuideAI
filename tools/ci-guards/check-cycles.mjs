#!/usr/bin/env node
// Runtime import cycles that pass through src/olumiView (L49: Tip → inspectorStore → layout → … → icons / FrameRoutes left modules half-initialised,
// so 83 spec files failed to load). Type-only imports and dynamic import() are not edges: neither runs at module init.
// Usage: node tools/ci-guards/check-cycles.mjs   (exit 1 on any cycle touching src/olumiView)
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const SCOPE = 'src/olumiView/'
/**
 * Low-level modules every panel imports (the icon registry and its tips, the surface stores, link ids). One of these inside a cycle means a panel
 * can run before them at module init (L49: ICONS read while icons.tsx was still loading). The repo has an older cycle cluster through
 * src/olumiView (150 files at L48 6536749da); it is reported, not failed, until it is broken up. These files must stay outside it.
 */
export const LEAVES = [
  'src/olumiView/look/icons.tsx',
  'src/olumiView/look/Tip.tsx',
  'src/olumiView/look/Hover.tsx',
  'src/olumiView/v12/edit/inspectorStore.ts',
  'src/olumiView/v12/edit/editorStore.ts',
  'src/olumiView/v12/edit/escapeLayers.ts',
  'src/olumiView/linkIds.ts',
  'src/olumiView/look/surfaceOpen.ts',
]
const EXTS = ['.ts', '.tsx', '.mts', '.js', '.jsx']

/** Edges that must never exist, type-only imports included (the Reasoning tab's copy-scope walk follows those too). L49: Tip → inspectorStore. */
export const FORBIDDEN = [{ from: 'src/olumiView/look/Tip.tsx', to: 'src/olumiView/v12/edit/' }]
export function forbiddenEdges(file, source, files) {
  const rules = FORBIDDEN.filter((r) => r.from === file)
  if (rules.length === 0) return []
  const all = ts.preProcessFile(source, true, true).importedFiles.map((i) => resolve(file, i.fileName, files)).filter(Boolean)
  return rules.flatMap((r) => all.filter((t) => t.startsWith(r.to)).map((t) => ({ from: file, to: t })))
}

/** The module specifiers a file imports at runtime (value imports and re-exports). */
export function runtimeImports(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out = []
  for (const node of tree.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause
      if (clause?.isTypeOnly) continue
      // `import { type A, type B } from` with no default and no value names is erased.
      const named = clause?.namedBindings
      if (clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly)) continue
      out.push(node.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (node.isTypeOnly) continue
      const named = node.exportClause
      if (named && ts.isNamedExports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly)) continue
      out.push(node.moduleSpecifier.text)
    }
  }
  return out
}

/** Relative specifiers only: package imports cannot close a cycle inside src. */
function resolve(from, spec, files) {
  if (!spec.startsWith('.')) return null
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec))
  const stripped = base.replace(/\.(js|jsx|ts|tsx|mjs)$/, '')
  for (const cand of [base, ...EXTS.map((e) => stripped + e), ...EXTS.map((e) => `${stripped}/index${e}`)]) if (files.has(cand)) return cand
  return null
}

/** Strongly connected components with more than one file (or a self-import) that contain a file in scope. */
export function cyclesOf(graph, scope = SCOPE) {
  let index = 0
  const idx = new Map(), low = new Map(), on = new Set(), stack = [], out = []
  const strong = (v) => {
    // Iterative Tarjan: the import graph is deep enough to overflow recursion.
    const work = [[v, 0]]
    idx.set(v, index); low.set(v, index); index++; stack.push(v); on.add(v)
    while (work.length > 0) {
      const frame = work[work.length - 1]
      const [node, i] = frame
      const next = graph.get(node) ?? []
      if (i < next.length) {
        frame[1]++
        const w = next[i]
        if (!idx.has(w)) { idx.set(w, index); low.set(w, index); index++; stack.push(w); on.add(w); work.push([w, 0]) }
        else if (on.has(w)) low.set(node, Math.min(low.get(node), idx.get(w)))
        continue
      }
      work.pop()
      if (work.length > 0) { const parent = work[work.length - 1][0]; low.set(parent, Math.min(low.get(parent), low.get(node))) }
      if (low.get(node) === idx.get(node)) {
        const comp = []
        let w
        do { w = stack.pop(); on.delete(w); comp.push(w) } while (w !== node)
        const self = comp.length === 1 && (graph.get(node) ?? []).includes(node)
        if ((comp.length > 1 || self) && comp.some((f) => f.startsWith(scope))) out.push(comp.sort())
      }
    }
  }
  for (const v of graph.keys()) if (!idx.has(v)) strong(v)
  return out
}

/** One shortest import loop through a component, for the report. */
export function loopIn(graph, comp) {
  const inComp = new Set(comp)
  const start = comp.find((f) => f.startsWith(SCOPE)) ?? comp[0]
  const prev = new Map([[start, null]])
  const queue = [start]
  while (queue.length > 0) {
    const v = queue.shift()
    for (const w of graph.get(v) ?? []) {
      if (!inComp.has(w)) continue
      if (w === start) { const loop = [v]; let p = prev.get(v); while (p) { loop.unshift(p); p = prev.get(p) } return [...loop, start] }
      if (!prev.has(w)) { prev.set(w, v); queue.push(w) }
    }
  }
  return [start]
}

export function buildGraph(files, read) {
  const set = new Set(files)
  const graph = new Map()
  for (const f of files) graph.set(f, [...new Set(runtimeImports(f, read(f)).map((s) => resolve(f, s, set)).filter(Boolean))])
  return graph
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', ':(glob)src/**/*.ts', ':(glob)src/**/*.tsx'], { encoding: 'utf8' })
    .split('\0').filter((f) => f && !f.endsWith('.d.ts') && !f.split('/').includes('__tests__') && existsSync(f))
  const graph = buildGraph(tracked, (f) => readFileSync(f, 'utf8'))
  const cycles = cyclesOf(graph)
  let hits = 0
  for (const comp of cycles) {
    const leaves = LEAVES.filter((f) => comp.includes(f))
    console.log(`cycle cluster (${comp.length} files)${leaves.length > 0 ? `: LEAF IN CYCLE ${leaves.join(', ')}` : ', no leaf'}: ${loopIn(graph, comp).join(' → ')}`)
    hits += leaves.length
  }
  for (const f of LEAVES) if (!graph.has(f)) { console.log(`${f} R-stale (no tracked file)`); hits++ }
  const trackedSet = new Set(tracked)
  for (const { from } of FORBIDDEN) {
    if (!trackedSet.has(from)) { console.log(`${from} R-stale (no tracked file)`); hits++; continue }
    for (const e of forbiddenEdges(from, readFileSync(from, 'utf8'), trackedSet)) { console.log(`${e.from} → ${e.to} R-forbidden-edge`); hits++ }
  }
  console.log(`cycles: ${hits} leaf hits`)
  if (hits > 0) process.exitCode = 1
}
