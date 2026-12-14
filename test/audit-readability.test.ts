import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runStoreCommand } from '../src/host/store-command.ts'
import { storePaths } from '../src/store/io.ts'
import { SCHEMA_VERSION } from '../src/store/types.ts'
import { stringsFor } from '../src/ui/strings.ts'

const NOW = '2026-12-14T12:00:00.000Z'
let workspace = ''

async function seedEmptyLibrary(): Promise<void> {
  const paths = storePaths(workspace)
  await mkdir(paths.dir, { recursive: true })
  await writeFile(paths.refs, `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, updatedAt: NOW, references: [] })}\n`)
  await writeFile(paths.quarantine, `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, updatedAt: NOW, entries: [] })}\n`)
}

async function runAudit(command: string): Promise<string> {
  const result = await runStoreCommand(command, { workspace, now: () => NOW })
  if (result.kind !== 'success') throw new Error(result.text)
  return result.text
}

afterEach(async () => {
  if (workspace !== '') await rm(workspace, { recursive: true, force: true })
  workspace = ''
})

describe('audit readability', () => {
  it('pretty-prints pure JSON with two-space indentation and explains an empty library', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-audit-readable-'))
    await seedEmptyLibrary()

    const text = await runAudit('audit --json')

    expect(text.startsWith('{\n  "summary"')).toBe(true)
    expect(text.endsWith('\n}')).toBe(true)
    const output = JSON.parse(text) as { summary: { total: number }; report: string }
    expect(output.summary.total).toBe(0)
    expect(output.report).toContain('文献库为空')
    expect(output.report).toContain('本次捕获失败')
  })

  it('keeps summary and detailed text modes plain while localizing the empty-library notice', async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-audit-readable-'))
    await seedEmptyLibrary()

    const summary = await runAudit('audit')
    expect(summary).not.toMatch(/^\s*\{/u)
    expect(summary).toContain('文献库为空')
    expect(summary).toContain('本次捕获失败')

    const detailed = await runAudit('audit --text "No citations" --locale=en')
    expect(detailed).not.toMatch(/^\s*\{/u)
    expect(detailed).toContain('The reference library is empty')
    expect(detailed).toContain('latest capture failed')
  })

  it('provides whole-library and scroll guidance in both panel locales', () => {
    expect(stringsFor('en-US')).toMatchObject({
      auditScope: expect.stringContaining('entire reference library'),
      auditScrollHint: expect.stringContaining('Scroll'),
    })
    expect(stringsFor('zh-CN')).toMatchObject({
      auditScope: expect.stringContaining('整个文献库'),
      auditScrollHint: expect.stringContaining('滚动'),
    })
  })
})
