import { readFile } from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'

const TYPE_ATTRIBUTE = /^(?:fontSize|fontWeight|lineHeight|font-size|font-weight|line-height)$/
const TYPE_UTILITY = /(?:^|:)!?(?:text-(?:xs|sm|base|lg|xl|[2-9]xl)(?:\/.+)?|text-\[(?:length:|(?:calc\()?[-+]?\d+(?:\.\d+)?(?:px|rem|em)\b).*\](?:\/.+)?|leading-(?:[\w.-]+|\[[^\s]+\])|font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[\d+\]))!?$/
const CLASS_RECIPE = /(?:^|_)CLASS(?:ES)?(?:_|$)|^class(?:Names?|es)?$|Class(?:Names?|es|Recipes)?$/
const TYPE_DECLARATION = /^(?:font-size|font-weight|line-height)$/
const TYPE_VARIABLE = /^var\(--type-(?:body|heading|meta|tabular|card-title|card-figure|card-label|action|control|control-compact)-(?:size|line|weight)\)$/

export async function readLookManifest(root) {
  const manifest = path.join(root, 'olumiView/look/newLookFiles.ts')
  let text
  try {
    text = await readFile(manifest, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return new Map()
    throw error
  }
  const source = ts.createSourceFile(manifest, text, ts.ScriptTarget.Latest, true)
  const declaration = source.statements.find(ts.isVariableStatement)?.declarationList.declarations[0]
  const list = declaration?.initializer
  if (declaration?.name.getText(source) !== 'newLookFiles' || !list || !ts.isAsExpression(list) || !ts.isArrayLiteralExpression(list.expression)) {
    throw new Error(`Expected a literal newLookFiles array in ${manifest}`)
  }
  return new Map(list.expression.elements.map((entry) => {
    const scope = JSON.parse(entry.getText(source))
    return [scope.file, scope]
  }))
}

export function scanLookType(file, text, scope) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const hits = []
  const legacyRanges = []
  const recipes = new Map()
  const read = new Set()
  const selectors = new Set(Array.isArray(scope.branch) ? scope.branch : [scope.branch ?? 'source'])
  const sourceExcept = 'source-except:@look-type-older'
  const olderMarker = selectors.has(sourceExcept) ? '@look-type-older' : scope.olderMarker
  const olderComment = olderMarker === undefined ? null : `/* ${olderMarker} */`
  const older = new Set(scope.older)
  const legacyImports = new Set()
  const matched = new Set()
  const add = (node, token) => hits.push({ token, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line })

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const bindings = statement.importClause?.namedBindings
    const names = scope.legacyImports?.[statement.moduleSpecifier.text]
    if (!names || !bindings || !ts.isNamedImports(bindings)) continue
    for (const binding of bindings.elements) {
      if (names.includes((binding.propertyName ?? binding.name).text)) legacyImports.add(binding.name.text)
    }
  }

  function selected(node) {
    if (ts.isSourceFile(node)) {
      const selector = selectors.has('source') ? 'source' : sourceExcept
      if (!selectors.has(selector)) return false
      matched.add(selector)
      return true
    }
    const name = node.name?.text
    const declaration = name && (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && `declaration:${name}`
    if (declaration && selectors.has(declaration)) {
      matched.add(declaration)
      return true
    }
    if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) return false
    const opening = ts.isJsxElement(node) ? node.openingElement : node
    const id = opening.attributes.properties.find((attribute) =>
      ts.isJsxAttribute(attribute) && attribute.name.getText(source) === 'data-testid')
    if (!id?.initializer || !ts.isStringLiteral(id.initializer)) return false
    const selector = `testid:${id.initializer.text}`
    if (!selectors.has(selector)) return false
    matched.add(selector)
    return true
  }

  const lookRanges = []
  function collect(node, inLook = false) {
    const start = node.getStart(source)
    const name = node.name?.text
    // Only explicit older selectors can exclude a subtree, regardless of its condition.
    if (older.has(name) || (olderComment !== null && text.slice(node.getFullStart(), start).trimEnd().endsWith(olderComment))) {
      legacyRanges.push([start, node.end])
      return
    }
    const matches = selected(node)
    if (matches && !inLook) lookRanges.push([start, node.end])
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      recipes.set(name, recipes.has(name) ? undefined : node.initializer)
    }
    ts.forEachChild(node, (child) => collect(child, inLook || matches))
  }
  collect(source)
  for (const selector of selectors) {
    if (!matched.has(selector)) throw new Error(`Unknown look-type selector "${selector}" in ${file}`)
  }
  const contains = (ranges, offset) => ranges.some(([start, end]) => offset >= start && offset < end)
  const explicitlyOlder = (offset) => contains(legacyRanges, offset)
  const isLegacy = (offset) => !contains(lookRanges, offset) || explicitlyOlder(offset)

  function classValue(node) {
    if (!node || read.has(node) || explicitlyOlder(node.getStart(source))) return
    read.add(node)
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      for (const item of node.text.split(/\s+/)) if (TYPE_UTILITY.test(item)) add(node, item)
    } else if (ts.isIdentifier(node)) {
      if (legacyImports.has(node.text)) add(node, node.text)
      else classValue(recipes.get(node.text))
    } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const owner = node.expression.getText(source)
      const member = node.name?.text ?? node.argumentExpression?.text
      if (owner === 'typography' && member !== 'lookType' && isLegacy(node.getStart(source))) add(node, node.getText(source))
      if (owner === 'TYPE' || (owner === 'controls' && /^(?:chipText|chipIcon|quietAction|toolbarButtonChrome)$/.test(member ?? ''))) {
        add(node, node.getText(source))
      }
    } else if (ts.isCallExpression(node)) {
      const name = node.expression.getText(source)
      if (name === 'typo') {
        add(node, 'typo()')
        node.arguments.forEach(classValue)
      } else if (/^(?:clsx|cn|classNames|classnames|twMerge|Object\.freeze)$/.test(name)) node.arguments.forEach(classValue)
      else if (name.endsWith('.join')) classValue(node.expression.expression)
    } else if (ts.isConditionalExpression(node)) {
      classValue(node.whenTrue)
      classValue(node.whenFalse)
    } else if (ts.isTaggedTemplateExpression(node) && node.tag.getText(source) === 'String.raw') {
      classValue(node.template)
    } else if (ts.isTemplateExpression(node) || ts.isTemplateSpan(node) || ts.isArrayLiteralExpression(node) ||
      ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) ||
      ts.isJsxExpression(node) || ts.isObjectLiteralExpression(node) || ts.isBinaryExpression(node)) {
      ts.forEachChild(node, classValue)
    } else if (ts.isPropertyAssignment(node)) {
      classValue(node.initializer)
    }
  }

  function visit(node) {
    const offset = node.getStart(source)
    if (explicitlyOlder(offset)) return
    if (isLegacy(offset)) {
      ts.forEachChild(node, visit)
      return
    }
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(source)
      if (/^class(?:Name|Names)?$/.test(name)) classValue(node.initializer)
      if (TYPE_ATTRIBUTE.test(name)) add(node, name)
    }
    if (ts.isPropertyAssignment(node) && TYPE_ATTRIBUTE.test(node.name.text ?? '')) add(node, node.name.text)
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && node.expression.getText(source) === 'typography') {
      const member = node.name?.text ?? node.argumentExpression?.text
      if (member !== 'lookType') add(node, node.getText(source))
    }
    if ((ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) && CLASS_RECIPE.test(node.name.text ?? '')) classValue(node.initializer)
    if (file === 'olumiView/v12/lenses/LayerCanvasStyle.tsx' && ts.isTemplateMiddle(node)) {
      for (const [, property, value] of node.text.matchAll(/(?:[;{]|^)\s*(font-size|font-weight|line-height)\s*:\s*([^;{}]+)/g)) {
        if (!lookCssValue(value.trim(), property)) add(node, `${property}: ${value.trim()}`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return { hits, isLegacy }
}

export function lookCssValue(value, property) {
  const suffix = property === 'font-size' ? 'size' : property === 'font-weight' ? 'weight' : 'line'
  const read = /^calc\((var\(--type-[\w-]+\)) \* var\(--o-s(?:, 1)?\)\)$/.exec(value)?.[1] ?? value
  return TYPE_VARIABLE.test(read) && read.endsWith(`-${suffix})`)
}

export const lookTypeProperty = (property) => TYPE_DECLARATION.test(property)
