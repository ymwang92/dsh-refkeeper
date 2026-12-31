import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { aliasValues, emptyAliasTable, loadAliasTable } from '../src/core/aliases.ts'

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'refkeeper-alias-'))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function writeAliasFile(dir: string, value: string): Promise<string> {
  const refsDir = join(dir, 'refs')
  await mkdir(refsDir, { recursive: true })
  const file = join(refsDir, 'aliases.json')
  await writeFile(file, value, 'utf8')
  return file
}

const validAliasSource = JSON.stringify({
  version: 1,
  titles: {
    'Ａ  注意力机制研究': ['Attention mechanisms', 'Attention models'],
    'English title': 'Titre anglais',
  },
  authors: { '张三': 'Zhang, San' },
  containers: { '中文期刊': 'Journal of Examples' },
})

describe('workspace alias tables', () => {
  it('loads string and array aliases in both directions with NFKC/space/case normalization', async () => {
    await withTempDir(async (dir) => {
      await writeAliasFile(dir, validAliasSource)
      const table = await loadAliasTable(dir)

      expect(aliasValues(table, 'titles', 'a 注意力机制研究')).toEqual([
        'Attention mechanisms',
        'Attention models',
      ])
      expect(aliasValues(table, 'titles', '  attention   mechanisms ')).toEqual(['Ａ  注意力机制研究'])
      expect(aliasValues(table, 'titles', 'TITRE ANGLAIS')).toEqual(['English title'])
      expect(aliasValues(table, 'authors', 'Zhang, San')).toEqual(['张三'])
      expect(aliasValues(table, 'containers', '中文期刊')).toEqual(['Journal of Examples'])
    })
  })

  it.each([
    ['missing file', undefined],
    ['damaged JSON', '{ not-json'],
    ['wrong version', JSON.stringify({ version: 2, titles: {}, authors: {}, containers: {} })],
    ['wrong structure', JSON.stringify({ version: 1, titles: [], authors: {}, containers: {} })],
  ])('returns an empty table for %s', async (_name, contents) => {
    await withTempDir(async (dir) => {
      if (contents !== undefined) await writeAliasFile(dir, contents)
      expect(await loadAliasTable(dir)).toEqual(emptyAliasTable)
    })
  })

  it('ignores invalid entries and does not modify the alias file', async () => {
    await withTempDir(async (dir) => {
      const source = JSON.stringify({
        version: 1,
        titles: {
          '': 'empty key',
          '   ': 'blank key',
          'invalid value': 42,
          'empty value': '',
          'usable array': ['First alias', '', 7, 'Second alias'],
        },
        authors: {},
        containers: {},
      })
      const file = await writeAliasFile(dir, source)

      const table = await loadAliasTable(dir)

      expect(aliasValues(table, 'titles', 'invalid value')).toEqual([])
      expect(aliasValues(table, 'titles', 'empty value')).toEqual([])
      expect(aliasValues(table, 'titles', 'usable array')).toEqual(['First alias', 'Second alias'])
      expect(await readFile(file, 'utf8')).toBe(source)
    })
  })

  it('does not write a file when the configured table is absent', async () => {
    await withTempDir(async (dir) => {
      const table = await loadAliasTable(dir)
      expect(table).toEqual(emptyAliasTable)
      await expect(readFile(join(dir, 'refs', 'aliases.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    })
  })

  it('uses an empty table for each required section with the wrong shape', async () => {
    await withTempDir(async (dir) => {
      await writeAliasFile(dir, JSON.stringify({ version: 1, titles: {}, authors: {} }))
      expect(await loadAliasTable(dir)).toEqual(emptyAliasTable)
    })
  })
})
