import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseStoreCommand, runStoreCommand } from '../src/host/store-command.ts'
import { coerceReference, storePaths } from '../src/store/io.ts'
import { SCHEMA_VERSION } from '../src/store/types.ts'
import type { StoredReference, StoredVerificationStatus } from '../src/store/types.ts'

const NOW = '2026-12-13T12:00:00.000Z'
let workspace = ''

function reference(name: string, status: StoredVerificationStatus): StoredReference {
  const reference = coerceReference(
    {
      title: name,
      type: 'journalArticle',
      authors: [{ family: 'Example', given: 'A.' }],
      year: 2024,
      containerTitle: 'Journal of Tests',
      identifiers: { doi: `10.1000/${name.toLowerCase().replaceAll(' ', '-')}` },
    },
    NOW,
  )
  if (!reference) throw new Error(`could not create ${name} fixture`)
  return {
    ...reference,
    verification: {
      status,
      checkedAt: NOW,
      ...(status === 'verified' ? { passed: 3, sources: ['Crossref'] } : { reasons: ['fixture status'] }),
    },
  }
}

async function seed(references: readonly StoredReference[], quarantine: readonly StoredReference[]): Promise<void> {
  const paths = storePaths(workspace)
  await mkdir(paths.dir, { recursive: true })
  await writeFile(paths.refs, `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, updatedAt: NOW, references }, null, 2)}\n`)
  await writeFile(paths.quarantine, `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, updatedAt: NOW, entries: quarantine }, null, 2)}\n`)
}

afterEach(async () => {
  if (workspace !== '') await rm(workspace, { recursive: true, force: true })
  workspace = ''
})

describe('/refs audit', () => {
  it('parses text, no-uncited and JSON flags and rejects misplaced options', () => {
    expect(parseStoreCommand('audit --text "正文 [1]" --no-uncited --json')).toMatchObject({
      sub: 'audit',
      text: '正文 [1]',
      hasText: true,
      noUncited: true,
      jsonOutput: true,
    })
    expect(parseStoreCommand('audit --locale=en --json')).toMatchObject({ sub: 'audit', locale: 'en' })
    expect(parseStoreCommand('audit --no-uncited')).toEqual({ error: '--no-uncited requires --text' })
    expect(parseStoreCommand('list --json')).toEqual({ error: '--json is valid only for audit' })
    expect(parseStoreCommand('audit --locale=fr')).toEqual({ error: '--locale must be zh or en' })
    expect(parseStoreCommand('list --locale=en')).toEqual({ error: '--locale is valid only for audit' })
  })

  it('summarizes both stores and reports citation mismatches without modifying either file', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-audit-'))
    const main = [reference('Verified', 'verified'), reference('Warning', 'warning')]
    const quarantine = [reference('Quarantined', 'quarantined')]
    await seed(main, quarantine)
    const paths = storePaths(workspace)
    const before = [await readFile(paths.refs, 'utf8'), await readFile(paths.quarantine, 'utf8')]

    const result = await runStoreCommand('audit --text "[1, 4]" --json', { workspace, now: () => NOW })
    expect(result.kind).toBe('success')
    if (result.kind !== 'success') throw new Error(result.text)
    const output = JSON.parse(result.text) as {
      summary: { total: number; verified: number; warning: number; quarantined: number }
      issues: { kind: string; citation: string }[]
      report: string
    }

    expect(output.summary).toMatchObject({ total: 3, verified: 1, warning: 1, quarantined: 1 })
    expect(output.issues.map(({ kind, citation }) => [kind, citation])).toEqual([
      ['cited-but-missing', '4'],
      ['in-library-not-cited', '2'],
      ['in-library-not-cited', '3'],
    ])
    expect(output.report).toContain('编号 4')
    expect([await readFile(paths.refs, 'utf8'), await readFile(paths.quarantine, 'utf8')]).toEqual(before)
  })

  it('supports a summary-only JSON response and suppresses uncited notices on request', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-audit-'))
    await seed([reference('Verified', 'verified')], [])
    const summaryOnly = await runStoreCommand('audit --json', { workspace, now: () => NOW })
    expect(summaryOnly.kind).toBe('success')
    if (summaryOnly.kind !== 'success') throw new Error(summaryOnly.text)
    expect(JSON.parse(summaryOnly.text)).toMatchObject({
      summary: { total: 1, verified: 1 },
      issues: [],
    })

    const withText = await runStoreCommand('audit --text "[1]" --no-uncited --json --locale=en', { workspace, now: () => NOW })
    expect(withText.kind).toBe('success')
    if (withText.kind !== 'success') throw new Error(withText.text)
    const english = JSON.parse(withText.text) as { report: string }
    expect(english.report).toContain('Citation consistency')
    expect(english.report).toContain('No inconsistency found between the body and reference list.')
    expect(english.report).not.toContain('文献共')

    const englishIssues = await runStoreCommand('audit --text "[2]" --json --locale=en', { workspace, now: () => NOW })
    expect(englishIssues.kind).toBe('success')
    if (englishIssues.kind !== 'success') throw new Error(englishIssues.text)
    const englishIssueOutput = JSON.parse(englishIssues.text) as { issues: { detail: string }[] }
    expect(englishIssueOutput.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ detail: 'Citation number 2 is not present in the reference list (1 reference).' }),
    ]))
  })

  it('does not create a migration backup when auditing a legacy store', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-audit-'))
    const paths = storePaths(workspace)
    await mkdir(paths.dir, { recursive: true })
    const legacyContents = `${JSON.stringify([{
      id: 'legacy-1',
      title: 'Legacy reference',
      verification: { status: 'verified' },
    }])}\n`
    await writeFile(paths.refs, legacyContents)

    const result = await runStoreCommand('audit --json', { workspace, now: () => NOW })
    expect(result.kind).toBe('success')
    if (result.kind !== 'success') throw new Error(result.text)
    expect(JSON.parse(result.text)).toMatchObject({ summary: { total: 1, verified: 1 } })
    expect(await readFile(paths.refs, 'utf8')).toBe(legacyContents)
    expect(await readdir(paths.dir)).toEqual(['refs.json'])
  })
})
