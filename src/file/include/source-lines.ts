export type FileMapping = {
  file: string
  line: number
  lines: readonly string[]
}

export type SourceLine = {
  text: string
  origin?: FileMapping
  importBinding?: { source: string; member: string }
}

export const sourceLines = (file: string, content: string): SourceLine[] => {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/)
  return lines.map((text, index) => ({ text, origin: { file, line: index + 1, lines } }))
}

export const joinLines = (lines: SourceLine[]): string => lines.map(({ text }) => text).join('\n')
