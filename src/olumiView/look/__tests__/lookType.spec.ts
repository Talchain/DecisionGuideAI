import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOOK_BODY_LINE_PX, LOOK_CARD_LABEL_PX, lookType } from '../../../styles/typography'
import { newLookFiles } from '../newLookFiles'

const values = {
  body: [14, 20, 400],
  heading: [14, 20, 600],
  meta: [12, 16, 400],
  tabular: [14, 20, 400],
  cardTitle: [14, 20, 600],
  cardFigure: [14, 20, 600],
  cardLabel: [12, 16, 400],
  action: [14, 20, 600],
  control: [14, 20, 400],
  controlCompact: [12, 16, 400],
} as const

describe('decision 13 typography', () => {
  it('declares one literal size, line height and weight per role', () => {
    expect(Object.keys(lookType)).toEqual(Object.keys(values))
    for (const role of Object.keys(values) as (keyof typeof values)[]) {
      const [size, line, weight] = values[role]
      const scaled = role.startsWith('card')
      const classes = [
        scaled ? `text-[length:calc(${size}px*var(--canvas-label-scale,1))]` : `text-[${size}px]`,
        scaled ? `leading-[calc(${line}px*var(--canvas-label-scale,1))]` : `leading-[${line}px]`,
        weight === 600 ? 'font-semibold' : 'font-normal',
        'font-sans',
      ]
      if (role === 'tabular' || role === 'cardFigure') classes.push('tabular-nums')
      expect(lookType[role].split(' '), role).toEqual(classes)
    }
    expect([LOOK_CARD_LABEL_PX, LOOK_BODY_LINE_PX]).toEqual([values.cardLabel[0], values.body[1]])
  })

  it('keeps the one unscaled CSS block in parity with the literal token source', () => {
    const typography = readFileSync('src/styles/typography.ts', 'utf8')
    const css = readFileSync('src/olumiView/look/olumiLook.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const source = /export const lookType = \{([^}]+)\} as const/.exec(typography)?.[1] ?? ''
    const selectors = '.olumi-look, .ok-tip, [data-olumi-look-portal]'
    const blocks = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].filter(([, , body]) => /(?:^|\s)--type-[\w-]+:/.test(body))
    expect(blocks.map(([, selector]) => selector.trim())).toEqual([selectors])
    const declarations = [...blocks[0]![2]!.matchAll(/(--type-[\w-]+): ([^;]+);/g)]
    const expected = Object.entries(lookType).flatMap(([role, classes]) => {
      expect(source).toContain(`${role}: '${classes}'`)
      const name = role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
      const size = /text-\[(?:length:calc\()?(\d+px)/.exec(classes)?.[1]
      const line = /leading-\[(?:calc\()?(\d+px)/.exec(classes)?.[1]
      return [[`--type-${name}-size`, size], [`--type-${name}-line`, line],
        [`--type-${name}-weight`, classes.includes('font-semibold') ? '600' : '400']]
    })
    expect(declarations.map(([, name, value]) => [name, value])).toEqual(expected)
    expect(newLookFiles.map((entry) => entry.file)).toContain('olumiView/look/olumiLook.css')
  })
})
