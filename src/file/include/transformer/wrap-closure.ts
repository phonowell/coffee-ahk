import { MODULE_PREFIX } from '../../../constants.js'

import type { ParsedExports } from './parse-exports.js'
import type { SourceLine } from '../source-lines.js'

const exportReturn = ({ exportDefault, exportNamed }: ParsedExports): SourceLine[] => {
  if (!exportDefault.length && !exportNamed.length) return []
  const defaultLines = exportDefault.map((line, index) => ({
    ...line,
    text: `  ${index === 0 ? 'default: ' : ''}${line.text}`,
  }))
  const namedLines = exportNamed.map((line) => ({
    ...line,
    text: `  ${line.text.includes(':') ? line.text : `${line.text}: ${line.text}`}`,
  }))
  return [{ text: 'return {' }, ...defaultLines, ...namedLines, { text: '}' }]
}

export const wrapInClosureAndAssign = (
  parsed: ParsedExports,
  id: number,
  salt: string,
): SourceLine[] => {
  const body = [...parsed.codeLines, ...exportReturn(parsed)]
  const header = `${MODULE_PREFIX}_${salt}_${id} =`
  if (!body.length) return [{ text: `${header} {}` }]
  return [{ text: `${header} do ->` }, ...body.map((line) => ({ ...line, text: `  ${line.text}` }))]
}
