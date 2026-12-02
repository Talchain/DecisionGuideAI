export function runtimeImports(file: string, source: string): string[]
export function cyclesOf(graph: Map<string, string[]>, scope?: string): string[][]
export function loopIn(graph: Map<string, string[]>, comp: string[]): string[]
export function buildGraph(files: string[], read: (f: string) => string): Map<string, string[]>
export const LEAVES: readonly string[]
export const FORBIDDEN: ReadonlyArray<{ from: string; to: string }>
export function forbiddenEdges(file: string, source: string, files: Set<string>): Array<{ from: string; to: string }>
