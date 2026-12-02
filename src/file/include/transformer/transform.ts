import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

import { load } from 'js-yaml'

import { createTranspileError, ErrorType } from '../../../utils/error.js'
import { sourceLines } from '../source-lines.js'

import { serializeDataModule } from './data-module.js'
import { getDeclaredClasses, validateClassExportConflict } from './detect-class.js'
import { parseExportsFromCoffee } from './parse-exports.js'
import { replaceAnchor } from './replace-anchor.js'
import { wrapInClosureAndAssign } from './wrap-closure.js'

import type { IncludeContext, ModuleMeta } from '../cache.js'
import type { SourceLine } from '../source-lines.js'

const handleCoffee = async (meta: ModuleMeta, content: string, ctx: IncludeContext) => {
  const { source, id } = meta
  const replaced = await replaceAnchor(source, sourceLines(source, content), ctx)
  const parsed = parseExportsFromCoffee(replaced.lines, source)
  const classes = getDeclaredClasses(parsed.codeLines)
  const names = new Set<string>()
  for (const { text } of parsed.exportNamed) {
    const name = text
      .split(':', 1)
      .at(0)
      ?.trim()
      .replace(/^(['"])(.*)\1$/, '$2')
    if (name) names.add(name)
  }
  if (parsed.exportDefault.length) names.add('default')
  validateClassExportConflict(source, classes.size > 0, names.size > 0)

  meta.dependencies = replaced.dependencies
  if (classes.size) {
    meta.exports = { kind: 'class', names: classes }
    meta.lines = parsed.codeLines
    return
  }
  if (names.size) meta.exports = { kind: 'coffee', names }
  meta.lines = wrapInClosureAndAssign(parsed, id, ctx.salt)
}

const handleData = (source: string, content: string, ext: string, salt: string, id: number) => {
  try {
    const value: unknown = ext === '.yaml' ? load(content) : JSON.parse(content)
    return [{ text: serializeDataModule(value ?? null, salt, id) }]
  } catch (cause) {
    const format = ext === '.yaml' ? 'YAML' : 'JSON'
    const error = createTranspileError(
      ErrorType.FILE_ERROR,
      `failed to parse ${format} module '${source}'`,
      `Ensure the file contains valid ${format} data that can be represented in AutoHotkey`,
    )
    error.cause = cause
    throw error
  }
}

const processFile = async (meta: ModuleMeta, ctx: IncludeContext) => {
  const { source, id } = meta
  const content = (await readFile(source, 'utf8')).replace(/^\uFEFF/, '')
  const ext = extname(source)
  if (ext === '.coffee') return handleCoffee(meta, content, ctx)
  if (ext === '.ahk') {
    meta.exports = { kind: 'ahk' }
    meta.lines = [{ text: '```' }, ...sourceLines(source, content), { text: '```' }]
    return
  }
  if (ext === '.json' || ext === '.yaml') {
    meta.lines = handleData(source, content, ext, ctx.salt, id)
    return
  }
  throw createTranspileError(
    ErrorType.FILE_ERROR,
    `unsupported file type for transformation: '${source}'`,
    `Use .coffee, .ahk, .json, or .yaml files`,
  )
}

export const transformAll = async (ctx: IncludeContext) => {
  // Map iteration also visits dependencies discovered during transformation.
  for (const meta of ctx.cache.values()) await processFile(meta, ctx)
}

/** Validate explicit exports and drop bindings whose classes or raw AHK are already in scope. */
export const filterImportBindings = (ctx: IncludeContext, lines: SourceLine[]): SourceLine[] =>
  lines.filter(({ importBinding, origin }) => {
    if (!importBinding) return true
    const { source, member } = importBinding
    const exports = ctx.cache.get(source)?.exports
    if (!exports) return true

    const valid = exports.kind === 'ahk' ? member !== 'default' : exports.names.has(member)
    if (!valid) {
      const missing = member === 'default' ? 'no default export' : `no export named '${member}'`
      const error = createTranspileError(
        ErrorType.UNSUPPORTED,
        `module '${source}' has ${missing}${origin ? ` (imported at ${origin.file}:${origin.line})` : ''}`,
        `Import a declared export`,
        origin?.line,
      )
      if (origin) Object.assign(error, { sourceFile: origin.file, sourceLine: origin.line })
      throw error
    }
    return exports.kind === 'coffee'
  })
