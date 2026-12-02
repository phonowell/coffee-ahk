import { stat } from 'node:fs/promises'

import { normalizePath } from 'fire-keeper'

export const findFile = async (paths: string[]): Promise<string | undefined> => {
  for (const candidate of paths) {
    const file = normalizePath(candidate)
    try {
      const info = await stat(file, { throwIfNoEntry: false })
      if (info?.isFile()) return file
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOTDIR') throw error
    }
  }
  return undefined
}
