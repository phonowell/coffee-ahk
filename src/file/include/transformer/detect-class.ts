/** Class detection and validation logic. */

import { ErrorType, TranspileError } from '../../../utils/error.js'
import { joinLines } from '../source-lines.js'
import { codeLineMask } from '../utils.js'

import type { Context } from '../../../types/index.js'
import type { SourceLine } from '../source-lines.js'

/** Create minimal Context for class/export conflict errors */
const createFileContext = (): Pick<Context, 'token'> => ({
  token: ['', '', { first_line: 0, last_line: 0 }] as Context['token'],
})

/** Check if code contains class declarations. */
export const getDeclaredClasses = (lines: SourceLine[]): Set<string> => {
  const mask = codeLineMask(joinLines(lines))
  const names = new Set<string>()
  for (const [index, { text }] of lines.entries()) {
    if (!mask.at(index)) continue
    const name = /^\s*class\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)/u.exec(text)?.at(1)
    if (name) names.add(name)
  }
  return names
}

/**
 * Validate that class and export don't coexist in the same module.
 * Throws error if both are present.
 */
export const validateClassExportConflict = (
  file: string,
  hasClass: boolean,
  hasExport: boolean,
): void => {
  if (hasClass && hasExport) {
    throw new TranspileError(
      createFileContext() as Context,
      ErrorType.FILE_ERROR,
      `module contains both class and export: '${file}'`,
      `Separate class definitions and exports into different modules`,
    )
  }
}
