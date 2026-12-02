import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUARDED, staleKeys, violations } from '../check-popups.mjs'

const css = 'src/olumiView/look/olumiLook.css'
const worked = 'src/olumiView/look/WorkedSteps.tsx'
const marks = 'src/olumiView/v12/cards/marks.tsx'
const frame = ".olumi-look .react-flow__node [role='group'][aria-label] {}"
const marksKey = 'v12/cards/marks.tsx'
// From the repo root, not import.meta.url: under the jsdom environment that URL is not a file: URL.
const guard = join(process.cwd(), 'tools/ci-guards/check-popups.mjs')

describe('popup guard', () => {
  it('enforces the rule in tracked Olumi files, top level included, and excludes __tests__ and untracked files', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'popups-guard-'))
    try {
      const git = (...args: string[]) => execFileSync('git', args, { cwd })
      const write = (file: string, source: string) => {
        mkdirSync(join(cwd, dirname(file)), { recursive: true })
        writeFileSync(join(cwd, file), source)
      }
      const run = () => {
        const result = spawnSync(process.execPath, [guard], { cwd, encoding: 'utf8' })
        if (result.error) throw result.error
        return { status: result.status, out: result.stdout + result.stderr }
      }

      git('init', '--quiet')
      // Every guarded path exists, each with a real hook call, so only the rows below can fire.
      for (const key of GUARDED) write(`src/olumiView/${key}`, 'useEscapeLayer(open, close)\n')
      write(css, '.ok-card-frame {}')
      write('src/olumiView/look/__tests__/fixture.tsx', '<div role="dialog" />')
      write('src/olumiView/fixture.tsx', '<div role="dialog" />')
      git('add', '--', 'src')
      write('src/olumiView/look/untracked.tsx', '<div role="dialog" />')
      // A file directly in src/olumiView/ is scanned (S4 review: a plain `**/` pathspec skipped the top level).
      expect(run()).toEqual({ status: 1, out: 'src/olumiView/fixture.tsx:1 R-lifecycle\npopups: 1 hits\n' })
      write('src/olumiView/fixture.tsx', '<div />')
      expect(run()).toEqual({ status: 0, out: 'popups: 0 hits\n' })

      write(css, frame)
      const red = run()
      expect(red.status).toBe(1)
      expect(red.out).toContain(`${css}:1 R-frame`)
      write(css, '.ok-card-frame {}')

      // A2-A3 L83354: a guarded file renamed away leaves its key matching nothing; that is a hit, not a pass.
      git('mv', '--', `src/olumiView/${marksKey}`, 'src/olumiView/v12/cards/marksRenamed.tsx')
      expect(run()).toEqual({ status: 1, out: `src/olumiView/${marksKey} R-stale\npopups: 1 hits\n` })
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  it('names every guarded key that no tracked file matches', () => {
    const all = GUARDED.map((key) => `src/olumiView/${key}`)
    expect(staleKeys(all)).toEqual([])
    expect(staleKeys(all.filter((file) => !file.endsWith('v12/bands/IdeaPanel.tsx')))).toEqual(['v12/bands/IdeaPanel.tsx'])
  })

  it('flags both selector spellings and skips comments and declarations', () => {
    const source = [
      `/* ${frame} */`,
      `.example { content: "[role='group'][aria-label]"; }`,
      `[data-copy="[role='group'][aria-label]"] {}`,
      frame,
      '[role="group"][aria-label] {}',
    ].join('\n')
    expect(violations(css, source)).toEqual([
      { line: 4, rule: 'R-frame' },
      { line: 5, rule: 'R-frame' },
    ])
  })

  it('accepts either lifecycle hook and reports WorkedSteps when both calls are removed', () => {
    const source = readFileSync(worked, 'utf8')
    const withoutLocalSheet = source.replace(/^\s*useLocalBoardSheet\(.*\)$/m, '')
    const withoutEither = withoutLocalSheet.replace(/^\s*useEscapeLayer\(.*\)$/m, '')
    expect(violations(worked, source)).toEqual([])
    expect(violations(worked, withoutLocalSheet)).toEqual([])
    expect(violations(worked, withoutEither)).toContainEqual(expect.objectContaining({ rule: 'R-lifecycle' }))
  })

  it('flags a dialog and a class recipe without a real hook call', () => {
    const source = [
      '// useLocalBoardSheet(open, close)',
      'const note = "useEscapeLayer(open, close)"',
      'const cls = `ok-float ${extra}`',
      'const dialog = <div role="dialog" className={cls} />',
    ].join('\n')
    expect(violations('src/olumiView/look/Unrouted.tsx', source)).toEqual([
      { line: 3, rule: 'R-lifecycle' },
      { line: 4, rule: 'R-lifecycle' },
    ])
  })

  it.each(['✎', '↻', '＋', '+', '✓', '✗'])('flags %s in a JSX text child', (glyph) => {
    expect(violations(marks, `useEscapeLayer(open, close)\nconst mark = <span>${glyph}</span>`))
      .toEqual([{ line: 2, rule: 'R-glyph' }])
  })

  it('ignores glyphs in comments, attributes and expressions, and a plus within prose', () => {
    const source = 'useEscapeLayer(open, close)\nconst mark = <span title="✎ ✓ +">{/** ↻ */}{"＋"}A + B</span>'
    expect(violations(marks, source)).toEqual([])
  })

  it('requires the hook calls even when marks has no float or dialog literal', () => {
    const source = readFileSync(marks, 'utf8')
    const unrouted = source.replace(/^\s*use(?:LocalBoardSheet|EscapeLayer)\(.*\)$/gm, '')
    expect(violations(marks, source)).toEqual([])
    expect(violations(marks, unrouted).map(({ rule }) => rule)).toEqual(['R-require'])
  })

  it('honours a reason on the immediately preceding line for the named rule', () => {
    expect(violations(css, `/* popups-allow: R-frame fixture */\n${frame}`)).toEqual([])
    expect(violations(css, `/* popups-allow: R-frame */\n${frame}`)).toEqual([{ line: 2, rule: 'R-frame' }])
    expect(violations(css, `/* popups-allow: R-frame fixture */\n\n${frame}`)).toEqual([{ line: 3, rule: 'R-frame' }])
    expect(violations(marks, '// popups-allow: R-require fixture\nconst mark = <span>✎</span>'))
      .toEqual([{ line: 2, rule: 'R-glyph' }])
    expect(violations('src/olumiView/look/Unrouted.tsx', '// popups-allow: R-lifecycle fixture\nconst dialog = <div role="dialog" />')).toEqual([])
  })
})
