import { MODULE_PREFIX } from '../../../constants.js'
import { pickImport } from '../source-resolver.js'
import { joinLines } from '../source-lines.js'
import { codeLineMask } from '../utils.js'

import type { IncludeContext } from '../cache.js'
import type { SourceLine } from '../source-lines.js'

export const replaceAnchor = async (source: string, lines: SourceLine[], ctx: IncludeContext) => {
  const result: SourceLine[] = []
  const dependencies = new Set<string>()
  const { cache, salt } = ctx
  const mask = codeLineMask(joinLines(lines))

  for (const [i, line] of lines.entries()) {
    if (!mask.at(i) || !/^import\s/.test(line.text)) {
      result.push(line)
      continue
    }

    const importInfo = await pickImport(source, line.text)
    const { default: defaultImport, named: namedImports, path } = importInfo
    dependencies.add(path)

    const meta = cache.get(path) ?? { dependencies: [], id: ctx.nextId(), source: path }
    cache.set(path, meta)
    const binding = `${MODULE_PREFIX}_${salt}_${meta.id}`

    const bindings = namedImports.map((name) => ({ name, member: name }))
    if (defaultImport) bindings.unshift({ name: defaultImport, member: 'default' })
    for (const { name, member } of bindings) {
      result.push({
        ...line,
        text: `${name} = ${binding}.${member}`,
        importBinding: { source: path, member },
      })
    }
  }

  return { lines: result, dependencies: [...dependencies] }
}
