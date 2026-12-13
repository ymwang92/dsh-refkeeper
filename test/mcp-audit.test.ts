import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createRefkeeperMcpServer } from '../src/mcp/server.ts'
import { coerceReference, writeQuarantine, writeStore } from '../src/store/io.ts'
import { emptyQuarantine, emptyStore } from '../src/store/types.ts'

const temporaryDirectories: string[] = []

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'refkeeper-mcp-audit-'))
  temporaryDirectories.push(directory)
  return directory
}

function reference(id: string, title: string, status: 'verified' | 'quarantined') {
  const entry = coerceReference({
    id,
    title,
    verification: { status, passed: status === 'verified' ? 3 : 0 },
    provenance: { capturedAt: '2026-12-13T00:00:00.000Z' },
  }, '2026-12-13T00:00:00.000Z')
  if (!entry) throw new Error(`Failed to create fixture ${id}`)
  return entry
}

function toolsFor(libraryDir: string) {
  const server = createRefkeeperMcpServer({ libraryDir })
  const tools = (server as unknown as {
    _registeredTools: Record<string, {
      handler: (args: unknown) => Promise<unknown>
      inputSchema: { safeParse: (input: unknown) => { success: boolean; data?: unknown } }
    }>
  })._registeredTools
  return tools
}

function jsonResult(response: unknown): Record<string, unknown> {
  const content = (response as { content: Array<{ type: string; text?: string }> }).content
  const text = content.find((item) => item.type === 'text')?.text
  if (!text) throw new Error('MCP response did not contain text')
  return JSON.parse(text) as Record<string, unknown>
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('MCP local audit tools', () => {
  it('validates tool arguments and applies the documented defaults', () => {
    const tools = toolsFor(temporaryDirectory())
    expect(tools['ref_audit']?.inputSchema.safeParse({})).toMatchObject({ success: true, data: { includeQuarantine: true } })
    expect(tools['ref_audit']?.inputSchema.safeParse({ includeQuarantine: false })).toMatchObject({ success: true, data: { includeQuarantine: false } })
    expect(tools['ref_audit']?.inputSchema.safeParse({ unexpected: true }).success).toBe(false)

    expect(tools['ref_consistency']?.inputSchema.safeParse({}).success).toBe(false)
    expect(tools['ref_consistency']?.inputSchema.safeParse({ text: '' }).success).toBe(false)
    expect(tools['ref_consistency']?.inputSchema.safeParse({ text: 'Body [1]' })).toMatchObject({
      success: true,
      data: { text: 'Body [1]', includeUncited: true },
    })
    expect(tools['ref_consistency']?.inputSchema.safeParse({ text: 'Body', includeUncited: false, extra: 1 }).success).toBe(false)
  })

  it('audits local library and optional quarantine without creating or modifying files', async () => {
    const libraryDir = join(temporaryDirectory(), 'not-created')
    const tools = toolsFor(libraryDir)
    const audit = tools['ref_audit']
    const consistency = tools['ref_consistency']
    if (!audit || !consistency) throw new Error('Missing MCP audit tool registration')

    const emptyAudit = jsonResult(await audit.handler({}))
    expect(emptyAudit).toMatchObject({
      directory: libraryDir,
      summary: { total: 0, verified: 0, quarantined: 0 },
    })
    expect(emptyAudit.report).toContain('0 references')
    expect(existsSync(libraryDir)).toBe(false)

    const now = '2026-12-13T00:00:00.000Z'
    const main = reference('main-1', 'Main reference', 'verified')
    const quarantined = reference('quarantine-1', 'Quarantined reference', 'quarantined')
    await writeStore(libraryDir, { ...emptyStore(now), references: [main] })
    await writeQuarantine(libraryDir, { ...emptyQuarantine(now), entries: [quarantined] })
    const paths = [join(libraryDir, 'refs', 'refs.json'), join(libraryDir, 'refs', 'quarantine.json'), join(libraryDir, 'refs', 'annotated.md')]
    const before = paths.map((path) => readFileSync(path, 'utf8'))

    const completeAudit = jsonResult(await audit.handler({ includeQuarantine: true }))
    expect(completeAudit.summary).toMatchObject({ total: 2, verified: 1, quarantined: 1 })
    expect(completeAudit.report).toContain('Quarantined (1)')

    const mainOnlyAudit = jsonResult(await audit.handler({ includeQuarantine: false }))
    expect(mainOnlyAudit.summary).toMatchObject({ total: 1, verified: 1, quarantined: 0 })

    const consistencyResult = jsonResult(await consistency.handler({ text: 'Cited [1,3]' }))
    expect(consistencyResult.summary).toMatchObject({ total: 2 })
    expect(consistencyResult.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'cited-but-missing', citation: '3' }),
      expect.objectContaining({ kind: 'in-library-not-cited', id: 'quarantine-1' }),
    ]))
    expect(JSON.stringify(consistencyResult.issues)).not.toMatch(/[\u3400-\u9fff]/u)
    const noUncited = jsonResult(await consistency.handler({ text: 'Cited [1,2]', includeUncited: false }))
    expect(noUncited.issues).toEqual([])
    expect(paths.map((path) => readFileSync(path, 'utf8'))).toEqual(before)
  })

  it('returns read errors for corrupt local data instead of masking them', async () => {
    const libraryDir = temporaryDirectory()
    const refsDirectory = join(libraryDir, 'refs')
    mkdirSync(refsDirectory, { recursive: true })
    writeFileSync(join(refsDirectory, 'refs.json'), '{broken', 'utf8')
    const tools = toolsFor(libraryDir)
    await expect(tools['ref_audit']?.handler({})).rejects.toThrow('refs.json is not valid JSON')
    await expect(tools['ref_consistency']?.handler({ text: '[1]' })).rejects.toThrow('refs.json is not valid JSON')
  })

  it('does not create migration backups when reading a legacy store', async () => {
    const libraryDir = temporaryDirectory()
    const refsDirectory = join(libraryDir, 'refs')
    mkdirSync(refsDirectory, { recursive: true })
    const legacyPath = join(refsDirectory, 'refs.json')
    const legacyContents = JSON.stringify([{ id: 'legacy-1', title: 'Legacy reference', verification: { status: 'verified' } }])
    writeFileSync(legacyPath, legacyContents, 'utf8')

    const result = jsonResult(await toolsFor(libraryDir)['ref_audit']?.handler({ includeQuarantine: false }))
    expect(result.summary).toMatchObject({ total: 1, verified: 1 })
    expect(readFileSync(legacyPath, 'utf8')).toBe(legacyContents)
    expect(readdirSync(refsDirectory)).toEqual(['refs.json'])
  })
})
