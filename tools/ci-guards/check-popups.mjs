#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import postcss from 'postcss'
import ts from 'typescript'

const ROOT = 'src/olumiView/'
// `:(glob)` makes `**/` match zero directories too, so files directly in src/olumiView/ are scanned.
const TRACKED = [`:(glob)${ROOT}**/*.tsx`, `:(glob)${ROOT}**/*.css`]
const ALLOW = new Map([
  ['look/Tip.tsx', 'Renders tooltips with their own delayed dismissal.'],
  ['v12/edit/EditForm.tsx', 'Renders the form owned by inspectorStore’s one surface, with Escape handled by LaneEditingLayer.'],
  ['v12/edit/LaneInspector.tsx', 'Renders the details owned by inspectorStore’s one surface and closes them through the store.'],
  ['port/ChatFloat.tsx', 'The same conversation moves between dock and window, with capture-phase Escape docking it from the window or page body.'],
  ['v12/bands/IdeaPanel.tsx', 'Canvas selection owns the kept-idea panel, and Close deselects its card.'],
])
const REQUIRE = new Set([
  'v12/cards/marks.tsx',
  'v12/detailed/marks.tsx',
  'look/WorkedSteps.tsx',
  'strategy/overview/StrategyOverviewOpener.tsx',
  'v12/chat/ChatFootRow.tsx',
  'v12/edit/LaneEditingLayer.tsx',
  'v12/edit/useBoardNote.tsx',
  // F1a moved To check into the route's Sheet, so FrameRoutes no longer owns a popup.
  'v12/frame/FrameStage.tsx',
  'v12/lenses/LensesMenu.tsx',
  'v12/team/CommitForm.tsx',
  'v12/views/CompareViewsStage.tsx',
])

/** Every path the guard keys a rule on. A key no tracked file matches (a rename or split) is a hit, never a silent loss of protection. */
export const GUARDED = [...REQUIRE, ...ALLOW.keys()]
export function staleKeys(tracked) {
  const have = new Set(tracked)
  return GUARDED.filter((key) => !have.has(`${ROOT}${key}`))
}

// As in panel-parts, keep quoted text and preserve offsets when masking comments.
const SOURCE_TOKENS = /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`|\\.|(\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)/g
const CSS_TOKENS = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|(\/\*[\s\S]*?\*\/)/g
const ALLOW_MARKER = /^\s*\*?\s*popups-allow:[ \t]+([\w-]+)[ \t]+(\S.*)$/

function maskComments(source, allowances, tokens) {
  return source.replace(tokens, (token, comment, offset) => {
    if (!comment) return token

    if (comment.includes('popups-allow:')) {
      const firstLine = source.slice(0, offset).split('\n').length
      const body = comment.startsWith('//') ? comment.slice(2) : comment.slice(2, -2)
      for (const [index, line] of body.split('\n').entries()) {
        const marker = line.trimEnd().match(ALLOW_MARKER)
        if (marker) allowances.set(`${firstLine + index}:${marker[1]}`, marker[2])
      }
    }

    return comment.replace(/[^\r\n]/g, ' ')
  })
}

// Match the two adjacent attributes in selectors, skipping quoted attribute values.
const FRAME_SELECTOR = /(\[\s*role\s*=\s*(['"])group\2\s*\]\[\s*aria-label\s*\])|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\./g
// Class recipes can live in a string or template outside the JSX that uses them.
const FLOAT_CLASS = /(?:^|\s)ok-float(?=\s|$)/
const MARK_GLYPH = /[✎↻＋✓✗]/g

export function violations(path, source) {
  if (!/^src\/olumiView\/(?:.+\/)?[^/]+\.(tsx|css)$/.test(path) || path.split('/').includes('__tests__')) return []

  const file = path.slice(ROOT.length)
  const css = path.endsWith('.css')
  const allowances = new Map()
  const masked = maskComments(source, allowances, css ? CSS_TOKENS : SOURCE_TOKENS)
  const hits = new Map()
  const report = (rule, line) => {
    if (!allowances.has(`${line - 1}:${rule}`)) hits.set(`${line}:${rule}`, { line, rule })
  }

  if (css) {
    postcss.parse(masked, { from: path }).walkRules((rule) => {
      const selector = rule.raws.selector?.raw ?? rule.selector
      for (const match of selector.matchAll(FRAME_SELECTOR)) {
        if (match[1]) report('R-frame', rule.source.start.line + selector.slice(0, match.index).split('\n').length - 1)
      }
    })
  } else {
    const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const lineAt = (offset) => tree.getLineAndCharacterOfPosition(offset).line + 1
    const glyphs = /^v12\/(cards|detailed)\//.test(file) || file === 'v12/edit/LaneInspector.tsx'
    const surfaces = new Set()
    let hasHook = false

    const visit = (node) => {
      if (ts.isCallExpression(node)) {
        const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression
        if (ts.isIdentifier(callee) && (callee.text === 'useLocalBoardSheet' || callee.text === 'useEscapeLayer')) hasHook = true
      }
      if (ts.isJsxAttribute(node) && node.name.getText(tree) === 'role') {
        const value = node.initializer && ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer
        if (value && ts.isStringLiteralLike(value) && value.text === 'dialog') surfaces.add(lineAt(node.getStart(tree)))
      }
      if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
        const start = node.getStart(tree)
        const endsWithExpression = ts.isTemplateHead(node) || ts.isTemplateMiddle(node)
        const literal = node.getText(tree).slice(1, endsWithExpression ? -2 : -1)
        const match = FLOAT_CLASS.exec(literal) ?? FLOAT_CLASS.exec(node.text)
        if (match) {
          const offset = start + 1 + match.index + match[0].length - 'ok-float'.length
          surfaces.add(lineAt(offset))
        }
      }
      if (glyphs && ts.isJsxText(node)) {
        const start = node.getFullStart()
        const words = source.slice(start, node.end)
        const marks = words.trim() === '+' ? /\+/g : MARK_GLYPH
        for (const mark of words.matchAll(marks)) report('R-glyph', lineAt(start + mark.index))
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)

    if (!hasHook && !ALLOW.has(file)) {
      for (const line of surfaces) report('R-lifecycle', line)
    }
    if (!hasHook && REQUIRE.has(file)) {
      // The hook can disappear from a file with no surface literal. Anchor to its first statement.
      report('R-require', lineAt(tree.statements[0]?.getStart(tree) ?? tree.end))
    }
  }

  return [...hits.values()].sort((a, b) => a.line - b.line)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', ...TRACKED], { encoding: 'utf8' })
  let hits = 0
  const files = new Set(tracked.split('\0').filter((file) => file && !file.split('/').includes('__tests__')))
  for (const key of staleKeys(files)) {
    console.log(`${ROOT}${key} R-stale`)
    hits++
  }
  for (const file of files) {
    for (const { line, rule } of violations(file, readFileSync(file, 'utf8'))) {
      console.log(`${file}:${line} ${rule}`)
      hits++
    }
  }
  console.log(`popups: ${hits} hits`)
  if (hits > 0) process.exitCode = 1
}
