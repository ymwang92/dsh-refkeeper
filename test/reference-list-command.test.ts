import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { EXPORT_EXTENSIONS, renderExport } from '../src/export/index.ts'
import { makeCiteKey } from '../src/export/citekey.ts'
import { parseStoreCommand, runStoreCommand } from '../src/host/store-command.ts'
import { coerceReference, writeStore } from '../src/store/io.ts'
import { SCHEMA_VERSION } from '../src/store/types.ts'
import type { StoredReference } from '../src/store/types.ts'

const NOW = '2026-12-15T18:00:00.000Z'
const listFormats = ['gbt-7714', 'apa', 'ieee'] as const

function reference(
  doi = '10.1234/reference-list-command',
  title = 'A reference-list command fixture',
): StoredReference {
  const value = coerceReference(
    {
      id: `doi:${doi}`,
      type: 'journalArticle',
      title,
      authors: [{ family: 'Example', given: 'Ada' }],
      year: 2024,
      containerTitle: 'Journal of Tests',
      volume: '12',
      issue: '3',
      pages: '45-52',
      identifiers: { doi },
      provenance: { capturedAt: NOW },
      verification: { status: 'manual' },
      addedAt: NOW,
      updatedAt: NOW,
    },
    NOW,
  )
  if (!value) throw new Error('reference-list command fixture did not coerce')
  return value
}

describe('reference-list export command integration', () => {
  let workspace = ''

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-reference-list-command-'))
  })

  afterEach(async () => {
    if (workspace !== '') await rm(workspace, { recursive: true, force: true })
    workspace = ''
  })

  it.each(listFormats)('parses %s as a single text export', (format) => {
    expect(parseStoreCommand(`export --format=${format}`)).toMatchObject({
      sub: 'export',
      format,
      formats: [format],
    })
    expect(EXPORT_EXTENSIONS[format]).toBe('txt')
  })

  it.each(listFormats)('writes %s output through the host command', async (format) => {
    const stored = reference()
    await writeStore(workspace, {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: NOW,
      references: [stored],
    })
    const relativePath = `refs/exports/reference-list-${format}.txt`

    const result = await runStoreCommand(
      `export --format=${format} --out=${relativePath} --all`,
      { workspace, now: () => NOW },
    )

    expect(result.kind).toBe('success')
    expect(result.text).toContain(`reference-list-${format}.txt`)
    const output = await readFile(join(workspace, relativePath), 'utf8')
    expect(output).toBe(renderExport(format, [stored]))
  })

  it('writes citation-ordered output through the host command', async () => {
    const alpha = reference('10.1234/alpha', 'Alpha reference')
    const beta = reference('10.1234/beta', 'Beta reference')
    const references = [alpha, beta]
    const citationText = '10.1234/beta first, then 10.1234/alpha'
    await writeStore(workspace, {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: NOW,
      references,
    })
    const relativePath = 'refs/exports/reference-list-citation-order.txt'

    const result = await runStoreCommand(
      `export --format=gbt-7714 --cite-text="${citationText}" --out=${relativePath} --all`,
      { workspace, now: () => NOW },
    )

    expect(result.kind).toBe('success')
    expect(result.text).toContain('reference-list-citation-order.txt')
    const output = await readFile(join(workspace, relativePath), 'utf8')
    expect(output).toBe(renderExport('gbt-7714', references, undefined, { citationText }))
    expect(output.indexOf('Beta reference')).toBeLessThan(output.indexOf('Alpha reference'))
  })

  it('routes citekey ordering through runStoreCommand and reads the written output', async () => {
    const alpha = reference('10.1234/alpha', 'Alpha reference')
    const beta = { ...reference('10.1234/beta', 'Beta reference'), bibtexKey: 'example2024Beta' }
    const references = [alpha, beta]
    const citationText = '\\citep[see][p. 4]{example2024Beta}'
    await writeStore(workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: NOW, references })
    const relativePath = 'refs/exports/reference-list-citekey.txt'

    const result = await runStoreCommand(
      `export --format=gbt-7714 --cite-text="${citationText}" --out=${relativePath} --all`,
      { workspace, now: () => NOW },
    )

    expect(result.kind).toBe('success')
    const output = await readFile(join(workspace, relativePath), 'utf8')
    expect(output.indexOf('Beta reference')).toBeLessThan(output.indexOf('Alpha reference'))
    expect(output.split('\n')[0]).toContain('[1]')
  })

  // HANDOFF §8.6: citation-macro formats use Unicode when no strategy is saved or explicitly supplied.
  it.each(['legacy', 'better-bibtex', 'unicode'] as const)(
    'orders generated %s keys through default gbt and macro exports',
    async (keyStrategy) => {
      const alpha = { ...reference('10.1234/alpha', 'Alpha reference'), bibtexKey: undefined }
      const beta = { ...reference('10.1234/beta', 'Beta reference'), bibtexKey: undefined }
      const key = makeCiteKey(beta, new Set(), keyStrategy)
      await writeStore(workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: NOW, references: [alpha, beta] })

      for (const format of ['gbt-7714', 'citation-macro', 'citation-macro-word'] as const) {
        const relativePath = `refs/exports/reference-list-${format}-${keyStrategy}.txt`
        const result = await runStoreCommand(
          `export --format=${format} --cite-text="\\cite{${key}}" --out=${relativePath} --all`,
          { workspace, now: () => NOW },
        )
        expect(result.kind).toBe('success')

        const output = await readFile(join(workspace, relativePath), 'utf8')
        if (format === 'gbt-7714') {
          expect(output.indexOf('Beta reference')).toBeLessThan(output.indexOf('Alpha reference'))
        } else {
          const macroLines = [
            `\\cite{${makeCiteKey(beta, new Set(), 'unicode')}}`,
            `\\cite{${makeCiteKey(alpha, new Set(), 'unicode')}}`,
          ]
          const expected = macroLines
            .map((line) => format === 'citation-macro-word' ? `{ ${line} }` : line)
            .join('\n')
          expect(output).toBe(expected)
        }
      }
    },
  )

  it('uses saved citekey settings before macro defaults and explicit options before saved settings', async () => {
    const alpha = { ...reference('10.1234/alpha', 'Alpha reference'), bibtexKey: undefined }
    const beta = { ...reference('10.1234/beta', 'Beta reference'), bibtexKey: undefined }
    await writeStore(workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: NOW, references: [alpha, beta] })
    await writeFile(join(workspace, 'refs', 'settings.json'), JSON.stringify({ citekeyStrategy: 'better-bibtex' }))
    const citationText = `\\cite{${makeCiteKey(beta, new Set(), 'unicode')}}`

    for (const format of ['citation-macro', 'citation-macro-word'] as const) {
      for (const [index, strategy] of (['better-bibtex', 'unicode'] as const).entries()) {
        const relativePath = `refs/exports/reference-list-strategy-priority-${format}-${index}.txt`
        const explicitOption = index === 0 ? '' : ` --citekey=${strategy}`
        const result = await runStoreCommand(
          `export --format=${format}${explicitOption} --cite-text="${citationText}" --out=${relativePath} --all`,
          { workspace, now: () => NOW },
        )

        expect(result.kind).toBe('success')
        const macroLines = [
          `\\cite{${makeCiteKey(beta, new Set(), strategy)}}`,
          `\\cite{${makeCiteKey(alpha, new Set(), strategy)}}`,
        ]
        const expected = macroLines
          .map((line) => format === 'citation-macro-word' ? `{ ${line} }` : line)
          .join('\n')
        expect(await readFile(join(workspace, relativePath), 'utf8')).toBe(expected)
      }
    }
  })

  it.each(['apa', 'gbt-7714'] as const)(
    'orders keyless structured author-year citations through runStoreCommand for %s',
    async (format) => {
      const alpha = {
        ...reference('10.1234/alpha', 'Alpha reference'),
        authors: [{ family: 'Alpha', given: 'Ada' }],
        year: 2020,
        bibtexKey: undefined,
      }
      const beta = {
        ...reference('10.1234/beta', 'Beta reference'),
        authors: [{ family: 'Beta', given: 'Bea' }, { family: 'Ng', given: 'C.' }, { family: 'Li', given: 'D.' }],
        year: 2024,
        bibtexKey: undefined,
      }
      const references = [alpha, beta]
      const citationText = 'Background (Beta et al., 2024), then (Alpha, 2020).'
      await writeStore(workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: NOW, references })
      const relativePath = `refs/exports/reference-list-author-year-${format}.txt`

      const result = await runStoreCommand(
        `export --format=${format} --cite-text="${citationText}" --out=${relativePath} --all`,
        { workspace, now: () => NOW },
      )

      expect(result.kind).toBe('success')
      const output = await readFile(join(workspace, relativePath), 'utf8')
      expect(output).toBe(renderExport(format, references, undefined, { citationText }))
      expect(output.indexOf('Beta reference')).toBeLessThan(output.indexOf('Alpha reference'))
    },
  )
})
