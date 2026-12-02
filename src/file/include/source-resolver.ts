// Source path resolution functions
import { getDirname, read } from 'fire-keeper'

import { createTranspileError, ErrorType } from '../../utils/error.js'
import { findFile } from '../path.js'

import { listExt } from './utils.js'

export const getSource = async (source: string, path: string): Promise<string> => {
  const isFile = path.startsWith('.')
  const isInListExt = listExt.some((ext) => path.endsWith(ext))

  const base = isFile ? getDirname(source) : './node_modules'
  const candidates = isInListExt ? [path] : [`${path}.coffee`, `${path}/index.coffee`]
  const group = candidates.map((candidate) => `${base}/${candidate}`)
  const firstResult = await findFile(group)
  if (firstResult) return firstResult

  // Relative imports never fall back to node_modules resolution
  if (isFile) {
    throw createTranspileError(
      ErrorType.FILE_ERROR,
      `cannot resolve module '${path}' imported from '${source}'`,
      `Check the file exists (tried: ${group.join(', ')})`,
    )
  }

  const pkg = await read<{ main: string }>(`./node_modules/${path}/package.json`)
  if (!pkg?.main) {
    throw createTranspileError(
      ErrorType.FILE_ERROR,
      `cannot resolve package '${path}' imported from '${source}'`,
      `Install the package and check its package.json 'main' field`,
    )
  }

  const secondResult = await findFile([`./node_modules/${path}/${pkg.main}`])
  if (!secondResult) {
    throw createTranspileError(
      ErrorType.FILE_ERROR,
      `resolved package main '${pkg.main}' not found for '${path}' imported from '${source}'`,
      `Check package.json main field points to existing file`,
    )
  }

  return secondResult
}

export const pickImport = async (
  source: string,
  line: string,
): Promise<{ default: string; named: string[]; path: string }> => {
  const match = /^import\s+(?:(.+?)\s+from\s+)?(['"])(.*?)\2\s*(?:#.*)?$/.exec(line)
  const importClause = match?.at(1)?.trim() ?? ''
  const path = match?.at(3)
  if (!path) {
    throw createTranspileError(
      ErrorType.SYNTAX_ERROR,
      `invalid import in '${source}'\n  Line: ${line}`,
      `Use a quoted module path`,
    )
  }

  // 检测不支持的 import 语法
  if (/^\*\s+as\s+/.test(importClause)) {
    throw createTranspileError(
      ErrorType.UNSUPPORTED,
      `unsupported syntax "import * as" in '${source}'\n  Line: ${line}`,
      `Use named imports instead: import { foo, bar } from './module'`,
    )
  }
  if (/{[^}]*\w+\s+as\s+\w+/.test(importClause)) {
    throw createTranspileError(
      ErrorType.UNSUPPORTED,
      `unsupported syntax "import { foo as bar }" in '${source}'\n  Line: ${line}`,
      `Use direct names without aliases: import { foo } from './module'`,
    )
  }
  if (/{[^}]*\w+\s*:\s*\w+/.test(importClause)) {
    throw createTranspileError(
      ErrorType.UNSUPPORTED,
      `unsupported syntax "import { a: b }" in '${source}'\n  Line: ${line}`,
      `Use direct names without aliases: import { a } from './module'`,
    )
  }

  const bindings = /^(?:([^\s,{}]+)\s*,\s*)?\{([^}]*)\}$/.exec(importClause)
  const defaultImport = bindings ? (bindings.at(1) ?? '') : importClause
  const named = (bindings?.at(2) ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  return { default: defaultImport, named, path: await getSource(source, path) }
}
