import { readFile } from 'node:fs/promises'

import { createTranspileError, ErrorType } from '../utils/error.js'

import { IncludeContext } from './include/cache.js'
import { joinLines, sourceLines } from './include/source-lines.js'
import { replaceAnchor } from './include/transformer/replace-anchor.js'
import { parseExportsFromCoffee } from './include/transformer/parse-exports.js'
import { filterImportBindings, transformAll } from './include/transformer/transform.js'

import type { FileMapping } from './include/source-lines.js'

export type { FileMapping }
export type FileMappingRef = { mapping?: (FileMapping | undefined)[] }

const main = async (source: string, salt: string, mappingRef?: FileMappingRef) => {
  const ctx = new IncludeContext(salt)
  const content = await readFile(source, 'utf8')
  if (!content) {
    throw createTranspileError(
      ErrorType.FILE_ERROR,
      `include failed - source file not found or empty: '${source}'`,
      `Check file path and ensure file has content`,
    )
  }

  const entry = await replaceAnchor(source, sourceLines(source, content), ctx)
  await transformAll(ctx)
  const { codeLines } = parseExportsFromCoffee(entry.lines, source)
  const ordered = ctx.topoSort().flatMap((meta) => meta.lines ?? [])
  const lines = filterImportBindings(ctx, [...ordered, ...codeLines])

  if (mappingRef) mappingRef.mapping = lines.map(({ origin }) => origin)
  return joinLines(lines)
}

export default main
