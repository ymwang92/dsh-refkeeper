import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { describe, expect, it } from 'vitest'
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/server'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { containerTitleForRegistryRecord } from '../src/mcp/server.ts'

describe('verified registry publisher metadata', () => {
  it('omits a container title that only differs from publisher by case or whitespace', () => {
    expect(containerTitleForRegistryRecord('Plenum Press', ' plenum   press ')).toBeUndefined()
  })

  it('keeps a genuinely distinct container title', () => {
    expect(containerTitleForRegistryRecord('Water Resources Research', 'Wiley')).toBe('Water Resources Research')
  })
})

const mcpEntry = fileURLToPath(new URL('../lib/mcp.js', import.meta.url))

type McpPackageExports = {
  readonly exports?: {
    readonly './mcp'?: {
      readonly types?: string
      readonly default?: string
    }
  }
}

it('maps the public MCP export to existing build artifacts', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as McpPackageExports
  const mcpExports = packageJson.exports?.['./mcp']
  expect(mcpExports).toBeDefined()

  for (const field of ['types', 'default'] as const) {
    const target = mcpExports?.[field]
    expect(target, `./mcp ${field} target`).toBeTypeOf('string')
    if (typeof target !== 'string') throw new Error(`./mcp ${field} target is missing`)
    expect(target.startsWith('./lib/')).toBe(true)
    const outputPath = fileURLToPath(new URL(`../${target.slice(2)}`, import.meta.url))
    if (!existsSync(outputPath)) {
      throw new Error(`Missing generated artifact for ./mcp ${field}: ${target}. Run npm run build before tests.`)
    }
  }
})

type RpcMessage = {
  readonly id?: number | string
  readonly result?: unknown
  readonly error?: { readonly message?: string }
}

describe('stdio MCP server', () => {
  it('exports a side-effect-free public MCP entry', async () => {
    const entry = await import(pathToFileURL(mcpEntry).href)
    expect(entry.createRefkeeperMcpServer).toBeTypeOf('function')
  })

  it('initializes over JSON-RPC and uses configured Better BibTeX export strategy', async () => {
    const libraryDir = await mkdtemp(join(tmpdir(), 'refkeeper-mcp-'))
    await mkdir(join(libraryDir, 'refs'), { recursive: true })
    await writeFile(join(libraryDir, 'refs', 'settings.json'), JSON.stringify({ citekeyStrategy: 'better-bibtex' }))
    const child = spawn(process.execPath, [mcpEntry, '--library', libraryDir], {
      cwd: libraryDir,
      env: { ...process.env, REFKEEPER_PRIVATE_MODE: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const lines = createInterface({ input: child.stdout })
    let stderr = ''
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })

    const request = (id: number, method: string, params: unknown): Promise<RpcMessage> => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        lines.off('line', onLine)
        reject(new Error(`Timed out waiting for ${method}. stderr=${stderr}`))
      }, 15_000)
      const onLine = (line: string) => {
        let message: RpcMessage
        try { message = JSON.parse(line) as RpcMessage } catch { return }
        if (message.id !== id) return
        clearTimeout(timeout)
        lines.off('line', onLine)
        resolve(message)
      }
      lines.on('line', onLine)
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })

    try {
      const initialized = await request(1, 'initialize', {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'refkeeper-smoke-test', version: '1.0.0' },
      })
      expect(initialized.error).toBeUndefined()
      expect(initialized.result).toBeDefined()
      const initializedResult = initialized.result as { readonly serverInfo?: { readonly version?: string } }
      const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
      expect(initializedResult.serverInfo?.version).toBe(packageJson.version)
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)

      const listed = await request(2, 'tools/list', {})
      const result = listed.result as {
        readonly tools?: readonly { readonly name: string; readonly description?: string }[]
      }
      expect(result.tools?.map((tool) => tool.name)).toEqual([
        'ref_extract', 'ref_verify', 'ref_export',
        'ref_library_list', 'ref_library_get', 'ref_audit', 'ref_consistency', 'ref_library_save',
      ])
      const extractDescription = result.tools?.find((tool) => tool.name === 'ref_extract')?.description ?? ''
      expect(extractDescription).toContain('EndNote tagged records')
      expect(extractDescription).toContain('RefWorks tagged records')
      expect(extractDescription).toContain('CNKI/Wanfang field records')
      expect(extractDescription).toContain('does not read DSH session history')
      expect(extractDescription).toContain('does not query CNKI/Wanfang/CQVIP')
      expect(extractDescription).toContain('does not automatically translate text')

      const called = await request(3, 'tools/call', {
        name: 'ref_extract',
        arguments: { text: 'See https://doi.org/10.1234/mcp-smoke for details.' },
      })
      const callResult = called.result as { readonly content?: readonly { readonly text?: string }[] }
      const text = callResult.content?.[0]?.text
      expect(text).toBeTypeOf('string')
      expect(text).toContain('10.1234/mcp-smoke')

      const structuredExtraction = await request(9, 'tools/call', {
        name: 'ref_extract',
        arguments: {
          text: [
            'Title-题名：MCP 中文题录真实入口测试',
            'Author-作者：王, 明',
            'Year-年：2024',
            'Source-刊名：MCP Structured Records Journal',
            'DOI：10.1234/mcp-cnki-record',
          ].join('\n'),
        },
      })
      const structuredText = (structuredExtraction.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(structuredText).toBeTypeOf('string')
      const structuredPayload = JSON.parse(structuredText ?? '{}') as {
        readonly candidates?: readonly Record<string, unknown>[]
      }
      expect(structuredPayload.candidates).toHaveLength(1)
      expect(structuredPayload.candidates?.[0]).toMatchObject({
        title: 'MCP 中文题录真实入口测试',
        authors: ['王, 明'],
        year: 2024,
        container: 'MCP Structured Records Journal',
        doi: '10.1234/mcp-cnki-record',
      })

      const gbtThesisExtraction = await request(10, 'tools/call', {
        name: 'ref_extract',
        arguments: {
          text: '赵六．面向大规模图数据的表示学习研究【D/OL】。清华大学学位论文，2022。https://doi.org/10.1234/mcp-thesis-online',
        },
      })
      const gbtThesisText = (gbtThesisExtraction.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(gbtThesisText).toBeTypeOf('string')
      const gbtThesisPayload = JSON.parse(gbtThesisText ?? '{}') as {
        readonly candidates?: readonly Record<string, unknown>[]
      }
      expect(gbtThesisPayload.candidates).toHaveLength(1)
      expect(gbtThesisPayload.candidates?.[0]).toMatchObject({
        type: 'thesis',
        title: '面向大规模图数据的表示学习研究',
        year: 2022,
        container: '清华大学学位论文',
        doi: '10.1234/mcp-thesis-online',
      })

      const gbtOnlineJournalExtraction = await request(11, 'tools/call', {
        name: 'ref_extract',
        arguments: {
          text: '王五．在线引文模式验证[J/OL]．中文信息学报，2024，47(3)：1-15。https://example.org/journal/issue',
        },
      })
      const gbtOnlineJournalText = (gbtOnlineJournalExtraction.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(gbtOnlineJournalText).toBeTypeOf('string')
      const gbtOnlineJournalPayload = JSON.parse(gbtOnlineJournalText ?? '{}') as {
        readonly candidates?: readonly Record<string, unknown>[]
      }
      expect(gbtOnlineJournalPayload.candidates).toHaveLength(1)
      expect(gbtOnlineJournalPayload.candidates?.[0]).toMatchObject({
        type: 'journalArticle',
        title: '在线引文模式验证',
        year: 2024,
        container: '中文信息学报',
        url: 'https://example.org/journal/issue',
      })

      const verified = await request(4, 'tools/call', {
        name: 'ref_verify',
        arguments: { title: 'Private mode smoke', privateMode: false },
      })
      const verificationText = (verified.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(verificationText).toContain('"privateMode": true')

      const now = '2026-11-26T00:00:00.000Z'
      const exported = await request(5, 'tools/call', {
        name: 'ref_export',
        arguments: {
          format: 'bibtex',
          references: [{
            id: 'mcp-export-smoke',
            type: 'journalArticle',
            title: 'MCP Export Smoke',
            authors: [{ family: 'Example', given: 'A.', sequence: 1 }],
            identifiers: {},
            provenance: { capturedAt: now },
            verification: { status: 'manual' },
            addedAt: now,
            updatedAt: now,
          }],
        },
      })
      const exportText = (exported.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(exportText).toContain('@article')
      expect(exportText).toContain('MCP Export Smoke')
      expect(exportText).toContain('exampleMCPExpSmond')
      expect(exportText).not.toContain('examplendmcp')
      expect(existsSync(join(libraryDir, 'refs', 'refs.json'))).toBe(false)

      const legacyExport = await request(6, 'tools/call', {
        name: 'ref_export',
        arguments: {
          format: 'bibtex',
          citekeyStrategy: 'legacy',
          references: [{
            id: 'mcp-export-smoke',
            type: 'journalArticle',
            title: 'MCP Export Smoke',
            authors: [{ family: 'Example', given: 'A.', sequence: 1 }],
            identifiers: {},
            provenance: { capturedAt: now },
            verification: { status: 'manual' },
            addedAt: now,
            updatedAt: now,
          }],
        },
      })
      const legacyText = (legacyExport.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(legacyText).toContain('examplendmcp')
      expect(legacyText).not.toContain('exampleMCPExpSmond')
      expect(existsSync(join(libraryDir, 'refs', 'refs.json'))).toBe(false)

      const zoteroExport = await request(7, 'tools/call', {
        name: 'ref_export',
        arguments: {
          format: 'zotero-csl',
          references: [{
            id: 'mcp-export-smoke',
            type: 'journalArticle',
            title: 'MCP Export Smoke',
            authors: [{ family: 'Example', given: 'A.', sequence: 1 }],
            identifiers: {},
            provenance: { capturedAt: now },
            verification: { status: 'manual' },
            addedAt: now,
            updatedAt: now,
          }],
        },
      })
      const zoteroText = (zoteroExport.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      expect(zoteroText).toBeTypeOf('string')
      const zoteroPayload = JSON.parse(zoteroText ?? '{}') as { readonly output?: string }
      const zoteroItems = JSON.parse(zoteroPayload.output ?? '[]') as Array<Record<string, unknown>>
      expect(zoteroItems[0]).toMatchObject({ id: 'mcp-export-smoke', 'citation-key': 'exampleMCPExpSmond' })

      const explicitZoteroExport = await request(8, 'tools/call', {
        name: 'ref_export',
        arguments: {
          format: 'zotero-csl',
          citekeyStrategy: 'unicode',
          references: [{
            id: 'mcp-export-smoke',
            type: 'journalArticle',
            title: 'MCP Export Smoke',
            authors: [{ family: 'Example', given: 'A.', sequence: 1 }],
            identifiers: {},
            provenance: { capturedAt: now },
            verification: { status: 'manual' },
            addedAt: now,
            updatedAt: now,
          }],
        },
      })
      const explicitZoteroText = (explicitZoteroExport.result as { readonly content?: readonly { readonly text?: string }[] }).content?.[0]?.text
      const explicitZoteroPayload = JSON.parse(explicitZoteroText ?? '{}') as { readonly output?: string }
      const explicitZoteroItems = JSON.parse(explicitZoteroPayload.output ?? '[]') as Array<Record<string, unknown>>
      expect(explicitZoteroItems[0]).toMatchObject({ id: 'mcp-export-smoke', 'citation-key': 'Examplendmcp' })
      expect(existsSync(join(libraryDir, 'refs', 'refs.json'))).toBe(false)
    } finally {
      child.kill('SIGTERM')
      lines.close()
      await rm(libraryDir, { recursive: true, force: true })
    }
  }, 30_000)
})
