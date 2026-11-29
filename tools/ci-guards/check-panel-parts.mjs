#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// the panel's tab sources; add a file when it joins the panel
const PANEL_FILES = [
  'src/olumiView/v12/tools/CompareOptions.tsx',
  'src/olumiView/v12/tools/StressTest.tsx',
  'src/olumiView/check/CheckList.tsx',
  'src/olumiView/port/PortAnalysisTab.tsx',
  'src/olumiView/ViewModelTab.tsx',
  'src/olumiView/model/sections.tsx',
  'src/olumiCore/compare.tsx',
  'src/olumiCore/scenarioCompare.tsx',
  ':(glob)src/olumiCore/team/*.tsx',
  'src/olumiView/strategy/StrategyCompose.tsx',
  'src/olumiView/ViewWhatIfKey.tsx',
  'src/olumiView/v12/edit/EditForm.tsx',
  'src/olumiView/v12/edit/LaneInspector.tsx',
  'src/olumiView/ViewChat.tsx',
  'src/olumiView/ViewChances.tsx',
  ':(glob)src/olumiView/v12/chat/*.tsx',
  'src/olumiView/v12/tools/DifferTool.tsx',
  'src/olumiView/DraftingBoard.tsx',
  'src/olumiView/ViewFigureFirst.tsx',
]

const RULES = [
  ['native-select', /<select\b/],
  ['native-details', /<details\b/],
  ['dashed-track', /ok-face-mark-track|FaceMark\s+kind\s*=\s*"track"/],
  ['tab-measure', /max-w-\[440px\]/], // Use PANEL_MEASURE.
  ['hand-fold', /FOLD_SUMMARY/],
]

// Match quoted text before comments so URLs and comment-like strings stay visible.
const SOURCE_TOKENS = /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`|\\.|(\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)/g
const ALLOW_MARKER = /^\s*\*?\s*panel-parts-allow:[ \t]+([\w-]+)[ \t]+(\S.*)$/

function maskComments(source, allowances) {
  return source.replace(SOURCE_TOKENS, (token, comment, offset) => {
    if (!comment) return token

    if (comment.includes('panel-parts-allow:')) {
      const firstLine = source.slice(0, offset).split('\n').length - 1
      const body = comment.startsWith('//') ? comment.slice(2) : comment.slice(2, -2)
      for (const [index, line] of body.split('\n').entries()) {
        const marker = line.trimEnd().match(ALLOW_MARKER)
        if (marker) allowances.set(`${firstLine + index}:${marker[1]}`, marker[2])
      }
    }

    return comment.replace(/[^\r\n]/g, ' ')
  })
}

const tracked = execFileSync('git', ['ls-files', '-z', '--', ...PANEL_FILES], { encoding: 'utf8' })
let hits = 0
let allowed = 0

for (const file of new Set(tracked.split('\0').filter(Boolean))) {
  const source = readFileSync(file, 'utf8')
  const originalLines = source.split('\n')
  const allowances = new Map()
  const lines = maskComments(source, allowances).split('\n')

  for (const [index, line] of lines.entries()) {
    for (const [rule, pattern] of RULES) {
      if (!pattern.test(line)) continue

      const report = `${file}:${index + 1} ${rule} ${originalLines[index].trim()}`
      const reason = allowances.get(`${index}:${rule}`) ?? allowances.get(`${index - 1}:${rule}`)
      if (reason) {
        console.log(`${report} [allowed: ${reason}]`)
        allowed++
      } else {
        console.log(report)
        hits++
      }
    }
  }
}

console.log(`panel-parts: ${hits} hits, ${allowed} allowed`)
if (hits > 0) process.exitCode = 1
