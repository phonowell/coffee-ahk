import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { describe, expect, test, vi } from 'vitest'

import transpile from '../src/index.js'

const compilerPath = (dir: string, name: string) => join(dir, name).replaceAll('\\', '/')

const withFiles = async (
  files: Record<string, string>,
  check: (compile: (file: string) => Promise<string>, dir: string) => Promise<void>,
) => {
  const dir = await mkdtemp(join(tmpdir(), 'coffee-ahk-modules-'))
  try {
    for (const [name, text] of Object.entries(files)) {
      const file = join(dir, name)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, text)
    }
    await check((file) => transpile(join(dir, file), { save: false, salt: 'modules' }), dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('file modules', () => {
  test('resolves literal paths, normalizes entry paths and prefers a sibling over index.coffee', async () => {
    await withFiles(
      {
        'from lib[1].coffee': 'export default 41 # comment on export',
        'from lib[1]/index.coffee': 'export default 99',
        'entry.coffee': 'import  choice from "./from lib[1]" # comment on import\nvalue = choice',
      },
      async (_compile, dir) => {
        const output = await transpile(`${dir}/missing/../entry.coffee`, { save: false })
        expect(output).toContain('return {default: 41}')
        expect(output).toContain('global value := choice')
        expect(output).not.toContain('return {default: 99}')
      },
    )
  })

  test.each([
    ['false.json', 'false', '{"default": false}'],
    ['zero.yaml', '0', '{"default": 0}'],
    ['empty.json', '""', '{"default": ""}'],
    ['null.json', 'null', '{"default": ""}'],
    ['string.yaml', "'#{value}'", '{"default": "#{value}"}'],
    ['backtick.json', '"`n"', '{"default": "``n"}'],
  ])('preserves %s as a data literal', async (name, input, rendered) => {
    await withFiles(
      { [name]: input, 'entry.coffee': `import value from './${name}'\nresult = value` },
      async (compile) => expect(await compile('entry.coffee')).toContain(rendered),
    )
  })

  test('preserves aligned closing braces in a multiline default export', async () => {
    await withFiles(
      {
        'lib.coffee': 'export default {\n  first: 1\n}\nexport { two: 2 }',
        'entry.coffee': "import value, { two } from './lib'\nresult = value.first + two",
      },
      async (compile) => {
        const output = await compile('entry.coffee')
        expect(output).toContain('return {default: {first: 1}, two: 2}')
      },
    )
  })

  test.each([
    ['broken.json', '{', 'JSON'],
    ['broken.yaml', 'value: [', 'YAML'],
  ])('reports a compiler error for %s', async (name, input, format) => {
    await withFiles(
      { [name]: input, 'entry.coffee': `import './${name}'\nresult = 1` },
      async (compile, dir) => {
        await expect(compile('entry.coffee')).rejects.toMatchObject({
          type: 'file-error',
          message: expect.stringContaining(
            `failed to parse ${format} module '${compilerPath(dir, name)}'`,
          ),
          cause: expect.any(Error),
        })
      },
    )
  })

  test.each([
    ['import choice from', 'no default export'],
    ['import { misspelled } from', "no export named 'misspelled'"],
  ])('checks bindings with %s', async (statement, message) => {
    await withFiles(
      {
        'lib.coffee': 'export { choice: 42 }',
        'entry.coffee': `\n${statement} './lib'\nvalue = 1`,
      },
      async (compile, dir) => {
        await expect(compile('entry.coffee')).rejects.toMatchObject({
          type: 'unsupported',
          message: expect.stringContaining(message),
          sourceFile: compilerPath(dir, 'entry.coffee'),
          sourceLine: 2,
        })
      },
    )
  })

  test('maps diagnostics to the original entry and nested export lines', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await withFiles(
        {
          'data.coffee': 'export default 1\nexport { answer: 42 }',
          'bad-entry.coffee':
            "import './data'\r\n\r\nimport choice, { answer } from './data'\r\n\r\nvalue = 1 % 2",
          'entry.coffee': "import './middle'\nvalue = 1",
          'middle.coffee': "import './broken'\nvalue = 1",
          'broken.coffee': "import './data'\n\nexport { first: 1 }\nexport { bad: 1 % 2 }",
        },
        async (compile, dir) => {
          await expect(compile('bad-entry.coffee')).rejects.toMatchObject({
            type: 'forbidden',
            sourceFile: compilerPath(dir, 'bad-entry.coffee'),
            sourceLine: 5,
          })
          expect(log).toHaveBeenCalledWith('  → 5 | value = 1 % 2')
          await expect(compile('entry.coffee')).rejects.toMatchObject({
            type: 'forbidden',
            sourceFile: compilerPath(dir, 'broken.coffee'),
            sourceLine: 4,
          })
          expect(log).toHaveBeenCalledWith('  → 4 | export { bad: 1 % 2 }')
        },
      )
    } finally {
      log.mockRestore()
    }
  })

  test('reports a cycle through nested imports', async () => {
    await withFiles(
      {
        'entry.coffee': "import './one'\nvalue = 1",
        'one.coffee': "import './two'",
        'two.coffee': "import './one'",
      },
      async (compile) => {
        await expect(compile('entry.coffee')).rejects.toThrow(/circular dependency detected/)
      },
    )
  })
})
