import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { describe, expect, it } from 'vitest'
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/server'
import { saveFromPayload } from '../src/host/store-command.ts'
import { createRefkeeperMcpServer, resolveLibraryDirectory } from '../src/mcp/server.ts'
import { loadStore } from '../src/store/io.ts'
import { fileURLToPath } from 'node:url'

const mcpEntry = fileURLToPath(new URL('../lib/mcp.js', import.meta.url))

type RpcMessage = {
  readonly id?: number | string
  readonly result?: unknown
  readonly error?: { readonly message?: string }
}

describe('MCP library directory resolution', () => {
  it('prefers --library, then REFKEEPER_LIBRARY_DIR, then the home default', () => {
    expect(resolveLibraryDirectory(['--library', './cli-library'], { REFKEEPER_LIBRARY_DIR: '/env/library' }, '/work', '/home'))
      .toBe('/work/cli-library')
    expect(resolveLibraryDirectory([], { REFKEEPER_LIBRARY_DIR: '/env/library' }, '/work', '/home'))
      .toBe('/env/library')
    expect(resolveLibraryDirectory([], {}, '/work', '/home')).toBe('/home/.dsh-refkeeper')
  })

  it('supports --library= and rejects malformed or unknown arguments', () => {
    expect(resolveLibraryDirectory(['--library=/cli/library'], {}, '/work', '/home')).toBe('/cli/library')
    expect(() => resolveLibraryDirectory(['--library'], {}, '/work', '/home')).toThrow('--library requires a directory path')
    expect(() => resolveLibraryDirectory(['--library', 'one', '--library', 'two'], {}, '/work', '/home'))
      .toThrow('--library may be specified only once')
    expect(() => resolveLibraryDirectory(['--unknown'], {}, '/work', '/home')).toThrow('Unknown MCP option')
  })
})

describe('MCP extraction and verified save', () => {
  async function withTools<T>(options: Parameters<typeof createRefkeeperMcpServer>[0], run: (call: (name: string, args: unknown) => Promise<unknown>) => Promise<T>) {
    const server = createRefkeeperMcpServer(options)
    const tools = (server as unknown as { _registeredTools: Record<string, { handler: (args: unknown) => Promise<unknown> }> })._registeredTools
    return run(async (name, args) => {
      const tool = tools[name]
      if (!tool) throw new Error(`Missing MCP tool ${name}`)
      return tool.handler(args)
    })
  }

  function resultJson(response: unknown) {
    const content = (response as { content: Array<{ type: string; text?: string }> }).content
    const text = content.find((item) => item.type === 'text')?.text
    if (!text) throw new Error('MCP response did not contain text')
    return JSON.parse(text) as Record<string, unknown>
  }

  it('returns candidates in an envelope and adds guidance only when empty', async () => {
    await withTools({ libraryDir: '/tmp/refkeeper-extract-test' }, async (call) => {
      const empty = resultJson(await call('ref_extract', { text: 'hello there' }))
      expect(empty).toHaveProperty('candidates', [])
      expect(empty.note).toMatch(/complete bibliographic citation/)

      const nonempty = resultJson(await call('ref_extract', { text: 'Nippgen, Fabian, et al. "Watershed memory at the Coweeta Hydrologic Laboratory: The effect of past precipitation and storage on hydrologic response." Water Resources Research 52.3 (2016): 1673-1695.' }))
      expect(Array.isArray(nonempty.candidates)).toBe(true)
      expect(nonempty.candidates).not.toHaveLength(0)
      expect(nonempty).not.toHaveProperty('note')
      expect(nonempty.candidates).toEqual(expect.arrayContaining([
        expect.objectContaining({
          title: 'Watershed memory at the Coweeta Hydrologic Laboratory: The effect of past precipitation and storage on hydrologic response',
          authors: ['Nippgen, Fabian'], year: 2016,
          container: 'Water Resources Research', volume: '52', issue: '3', pages: '1673-1695',
        }),
      ]))
    })
  })

  it('saves registry-returned metadata only after verified status', async () => {
    const libraryDir = mkdtempSync(join(tmpdir(), 'refkeeper-verified-save-'))
    let verifierCalls = 0
    const verifier = async () => {
      verifierCalls += 1
      return {
        report: {
          status: 'verified', passed: 3, matchedSource: 'pubmed', sources: ['crossref', 'pubmed'],
          title: { pass: true, ours: 'Submitted title', theirs: 'Registry title', score: 1 },
          year: { pass: true, ours: '2024', theirs: '2024', score: 1 },
          firstAuthor: { pass: true, ours: 'Submitted Author', theirs: 'Registry Author', score: 1 },
          partial: false, reasons: [],
        },
        records: [
          { source: 'crossref', id: '10.1234/test', title: 'Wrong source title', authors: ['Wrong Author'], year: 2024, container: 'Wrong Journal', doi: '10.1234/test', type: 'journalArticle', url: 'https://doi.org/10.1234/test' },
          { source: 'pubmed', id: '25882522', title: 'Registry title', authors: ['Registry Author'], year: 2024, container: 'Registry Journal', doi: '10.1234/registry', type: 'journalArticle', url: 'https://pubmed.ncbi.nlm.nih.gov/25882522/' },
        ],
        lookup: {} as never,
      } as never
    }
    await withTools({ libraryDir, verifier }, async (call) => {
      const response = resultJson(await call('ref_library_save', {
        title: 'Submitted title', authors: ['Submitted Author'], doi: '10.1234/test', arxivId: '2401.00001', pmid: '00000001', pmcid: 'PMC1234567', isbn: '9780000000000', reportNumber: 'RPT-7', verifyFirst: true,
      }))
      expect(response.saved).toBe(true)
      expect(verifierCalls).toBe(1)
      const stored = (await loadStore(libraryDir)).state.references[0]!
      expect(stored.title).toBe('Registry title')
      expect(stored.identifiers.doi).toBe('10.1234/registry')
      expect(stored.identifiers).toMatchObject({ arxiv: '2401.00001', pmid: '25882522', pmcid: 'PMC1234567', isbn: '9780000000000', reportNumber: 'RPT-7' })
      expect(stored.verification.status).toBe('verified')
      expect(stored.verification.sources).toEqual(['crossref', 'pubmed'])
      expect(stored.verification.passed).toBe(3)
    })
  })

  it('does not save nonverified results and returns the reason/report', async () => {
    const libraryDir = mkdtempSync(join(tmpdir(), 'refkeeper-unverified-save-'))
    const verifier = async () => ({ report: { status: 'warning', errors: ['not enough evidence'] } as never, records: [], lookup: {} as never })
    await withTools({ libraryDir, verifier }, async (call) => {
      const response = resultJson(await call('ref_library_save', {
        title: 'Submitted title', doi: '10.1234/test', verifyFirst: true,
      }))
      expect(response.saved).toBe(false)
      expect(response.reason).toMatch(/warning/)
      expect(response.report).toBeDefined()
      expect((await loadStore(libraryDir)).state.references).toHaveLength(0)
    })
  })

  it('refuses verifyFirst in private mode before calling the verifier', async () => {
    const libraryDir = join(mkdtempSync(join(tmpdir(), 'refkeeper-private-verify-save-')), 'library')
    let calls = 0
    const verifier = async () => { calls += 1; throw new Error('must not run') }
    await withTools({ libraryDir, privateMode: true, verifier }, async (call) => {
      const response = resultJson(await call('ref_library_save', {
        title: 'Submitted title', doi: '10.1234/test', verifyFirst: true,
      }))
      expect(response.saved).toBe(false)
      expect(response.reason).toMatch(/private mode/)
      expect(calls).toBe(0)
      expect(existsSync(libraryDir)).toBe(false)
    })
  })

  it('reloads alias files on the same server for ref_verify and verifyFirst saves', async () => {
    const libraryDir = mkdtempSync(join(tmpdir(), 'refkeeper-alias-reload-'))
    const refsDir = join(libraryDir, 'refs')
    mkdirSync(refsDir, { recursive: true })
    const aliasesPath = join(refsDir, 'aliases.json')
    const requested: string[] = []
    const records = new Map([
      ['Alias Research Title', { title: 'Alias Research Title', family: 'Zhang', given: 'San', year: 2024, doi: '10.1234/alias-reload' }],
      ['Second Alias Research Title', { title: 'Second Alias Research Title', family: 'Li', given: 'Si', year: 2025, doi: '10.1234/alias-save-reload' }],
    ])
    const fetcher = async (input: string, _init: { signal?: AbortSignal }) => {
      const url = new URL(input)
      requested.push(input)
      const title = url.hostname === 'api.crossref.org'
        ? url.searchParams.get('query.bibliographic')
        : url.hostname === 'api.openalex.org'
          ? url.searchParams.get('search')
          : undefined
      const record = records.get(title ?? '')
      if (url.hostname === 'api.crossref.org') {
        const item = record === undefined ? [] : [{
          DOI: record.doi,
          title: [record.title],
          author: [{ family: record.family, given: record.given }],
          issued: { 'date-parts': [[record.year]] },
          'container-title': ['Alias Journal'],
          type: 'journal-article',
          URL: `https://doi.org/${record.doi}`,
        }]
        return { ok: true, status: 200, body: JSON.stringify({ message: { items: item } }) }
      }
      if (url.hostname === 'api.openalex.org') {
        const results = record === undefined ? [] : [{
          id: `https://openalex.org/${record.doi}`,
          title: record.title,
          authorships: [{ author: { display_name: `${record.family}, ${record.given}` } }],
          publication_year: record.year,
          primary_location: { source: { display_name: 'Alias Journal' } },
          doi: `https://doi.org/${record.doi}`,
          type: 'article',
        }]
        return { ok: true, status: 200, body: JSON.stringify({ results }) }
      }
      if (url.hostname === 'export.arxiv.org') {
        return { ok: true, status: 200, body: '<feed xmlns="http://www.w3.org/2005/Atom"></feed>' }
      }
      return { ok: false, status: 404, body: '{}' }
    }

    try {
      await withTools({ libraryDir, lookupOptions: { fetcher } }, async (call) => {
        expect(existsSync(aliasesPath)).toBe(false)
        const initial = resultJson(await call('ref_verify', { title: '中文标题', authors: ['张三'], year: 2024 }))
        const initialReport = initial.report as { status: string; passed?: number }
        expect(initialReport).toMatchObject({ status: 'quarantined', passed: 0 })
        expect(initial.records).toEqual([])

        writeFileSync(aliasesPath, JSON.stringify({
          version: 1,
          titles: { '中文标题': 'Alias Research Title' },
          authors: { '张三': 'Zhang, San' },
        }), 'utf8')
        const reloaded = resultJson(await call('ref_verify', { title: '中文标题', authors: ['张三'], year: 2024 }))
        expect(reloaded.report).toMatchObject({ status: 'verified', passed: 3 })
        expect(reloaded.records).not.toEqual([])
        expect(requested.some((input) => {
          const url = new URL(input)
          return url.searchParams.get('query.bibliographic') === 'Alias Research Title'
            || url.searchParams.get('search') === 'Alias Research Title'
        })).toBe(true)

        writeFileSync(aliasesPath, JSON.stringify({
          version: 1,
          titles: {
            '中文标题': 'Alias Research Title',
            '第二中文标题': 'Second Alias Research Title',
          },
          authors: { '张三': 'Zhang, San', '李四': 'Li, Si' },
        }), 'utf8')
        const saved = resultJson(await call('ref_library_save', {
          title: '第二中文标题', authors: ['李四'], year: 2025, verifyFirst: true,
        }))
        expect(saved.saved).toBe(true)
        expect(requested.some((input) => {
          const url = new URL(input)
          return url.searchParams.get('query.bibliographic') === 'Second Alias Research Title'
            || url.searchParams.get('search') === 'Second Alias Research Title'
        })).toBe(true)
        expect((await loadStore(libraryDir)).state.references).toHaveLength(1)
      })
    } finally {
      rmSync(libraryDir, { recursive: true, force: true })
    }
  })
})

describe('workspace-backed MCP reference library', () => {
  it('shares DSH storage, keeps saves manual, and persists over stdio JSON-RPC', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'refkeeper-mcp-'))
    const libraryDir = join(tempRoot, 'cli-library')
    const ignoredEnvLibrary = join(tempRoot, 'env-library')
    const child = spawn(process.execPath, [mcpEntry, '--library', libraryDir], {
      cwd: tempRoot,
      env: {
        ...process.env,
        REFKEEPER_PRIVATE_MODE: '1',
        REFKEEPER_LIBRARY_DIR: ignoredEnvLibrary,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const lines = createInterface({ input: child.stdout })
    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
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
        clientInfo: { name: 'refkeeper-library-test', version: '1.0.0' },
      })
      expect(initialized.error).toBeUndefined()
      expect(initialized.result).toBeDefined()
      const initializedResult = initialized.result as { readonly serverInfo?: { readonly version?: string } }
      const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
      expect(initializedResult.serverInfo?.version).toBe(packageJson.version)
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)

      const listed = await request(2, 'tools/list', {})
      const tools = (listed.result as { readonly tools?: readonly { readonly name: string }[] }).tools
      expect(tools?.map((tool) => tool.name)).toEqual([
        'ref_extract', 'ref_verify', 'ref_export',
        'ref_library_list', 'ref_library_get', 'ref_audit', 'ref_consistency', 'ref_library_save',
      ])

      const callToolRequest = async (id: number, name: string, args: unknown): Promise<Record<string, unknown>> => {
        const response = await request(id, 'tools/call', { name, arguments: args })
        expect(response.error).toBeUndefined()
        const result = response.result as { readonly isError?: boolean; readonly content?: readonly { readonly text?: string }[] }
        expect(result.isError).not.toBe(true)
        const text = result.content?.[0]?.text
        expect(text).toBeTypeOf('string')
        return JSON.parse(text as string) as Record<string, unknown>
      }

      const empty = await callToolRequest(3, 'ref_library_list', {})
      expect(empty).toMatchObject({ directory: libraryDir, count: 0, references: [] })
      expect(existsSync(libraryDir)).toBe(false)
      expect(existsSync(ignoredEnvLibrary)).toBe(false)

      const now = '2026-11-26T00:00:00.000Z'
      const dshSaved = await saveFromPayload({
        title: 'DSH shared-store record',
        authors: ['A. Researcher'],
        year: 2024,
        doi: '10.1234/shared-dsh',
        type: 'journalArticle',
      }, {
        workspace: libraryDir,
        allowManualConfirm: true,
        privateMode: true,
        now: () => now,
      })
      expect(JSON.stringify(dshSaved)).toContain('manual')
      const afterDshWrite = await callToolRequest(4, 'ref_library_list', {})
      expect(afterDshWrite.count).toBe(1)
      const dshStore = await loadStore(libraryDir, { now })
      const dshReference = dshStore.state.references.find((reference) => reference.title === 'DSH shared-store record')
      expect(dshReference).toBeDefined()
      const dshGet = await callToolRequest(5, 'ref_library_get', { id: dshReference?.id })
      expect(dshGet).toMatchObject({ found: true, collection: 'refs' })
      expect(JSON.stringify(dshGet)).toContain('DSH shared-store record')

      const mcpSaved = await callToolRequest(6, 'ref_library_save', {
        title: 'MCP shared-store record',
        authors: ['B. Researcher'],
        year: 2025,
        doi: '10.1234/shared-mcp',
        note: 'Captured through the MCP library tool.',
      })
      expect(JSON.stringify(mcpSaved)).toContain('manual')
      expect(JSON.stringify(mcpSaved)).toContain('stored without registry verification (private mode; not verified)')
      const afterMcpWrite = await loadStore(libraryDir, { now })
      expect(afterMcpWrite.state.references).toHaveLength(2)
      const mcpReference = afterMcpWrite.state.references.find((reference) => reference.title === 'MCP shared-store record')
      expect(mcpReference?.verification.status).toBe('manual')
      expect(mcpReference?.verification.note).toBe('stored without registry verification (private mode; not verified)')
      expect(mcpReference?.annotation?.summary).toBe('Captured through the MCP library tool.')

      const mcpGet = await callToolRequest(7, 'ref_library_get', { id: mcpReference?.id })
      expect(mcpGet).toMatchObject({ found: true, collection: 'refs' })
      expect(JSON.stringify(mcpGet)).toContain('Captured through the MCP library tool.')
      const manualList = await callToolRequest(8, 'ref_library_list', { status: 'manual' })
      expect(manualList.count).toBe(2)
      const prefixedList = await callToolRequest(9, 'ref_library_list', { idPrefix: 'DOI:10.1234/shared-mcp' })
      expect(prefixedList.count).toBe(1)
      const quarantineList = await callToolRequest(10, 'ref_library_list', { status: 'quarantined' })
      expect(quarantineList.count).toBe(0)

      await callToolRequest(11, 'ref_library_save', {
        title: 'MCP shared-store record',
        authors: ['B. Researcher'],
        year: 2025,
        doi: '10.1234/shared-mcp',
        note: 'Captured through the MCP library tool.',
      })
      const afterDuplicate = await callToolRequest(12, 'ref_library_list', {})
      expect(afterDuplicate.count).toBe(2)
    } finally {
      child.kill('SIGTERM')
      lines.close()
      await exited
      rmSync(tempRoot, { recursive: true, force: true })
    }
  }, 60_000)

  it('loads workspace aliases for real stdio verification and ignores misses', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'refkeeper-mcp-alias-'))
    const libraryDir = join(tempRoot, 'library')
    mkdirSync(join(libraryDir, 'refs'), { recursive: true })
    writeFileSync(join(libraryDir, 'refs', 'aliases.json'), JSON.stringify({
      version: 1,
      titles: { '中文标题': 'Alias Research Title' },
      authors: { '张三': 'Zhang, San' },
      containers: {},
    }), 'utf8')

    const preload = `
globalThis.fetch = async (input) => {
  const url = new URL(String(input))
  const crossrefHit = url.searchParams.get('query.bibliographic') === 'Alias Research Title'
  const openalexHit = url.searchParams.get('search') === 'Alias Research Title'
  const crossrefItem = {
    DOI: '10.1234/alias-hit', title: ['Alias Research Title'],
    author: [{ family: 'Zhang', given: 'San' }], issued: { 'date-parts': [[2024]] },
    'container-title': ['Alias Journal'], type: 'journal-article', URL: 'https://doi.org/10.1234/alias-hit'
  }
  const openalexItem = {
    id: 'https://openalex.org/W123456789', title: 'Alias Research Title',
    authorships: [{ author: { display_name: 'Zhang, San' } }], publication_year: 2024,
    primary_location: { source: { display_name: 'Alias Journal' } },
    doi: 'https://doi.org/10.1234/alias-hit', type: 'article'
  }
  const json = (value) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } })
  if (url.hostname === 'api.crossref.org') return json({ message: { items: crossrefHit ? [crossrefItem] : [] } })
  if (url.hostname === 'api.openalex.org') return json({ results: openalexHit ? [openalexItem] : [] })
  if (url.hostname === 'export.arxiv.org') return new Response('<feed xmlns="http://www.w3.org/2005/Atom"></feed>', { status: 200 })
  return new Response('{}', { status: 404 })
}
`
    const preloadUrl = `data:text/javascript,${encodeURIComponent(preload)}`
    const child = spawn(process.execPath, ['--import', preloadUrl, mcpEntry, '--library', libraryDir], {
      cwd: tempRoot,
      env: { ...process.env, REFKEEPER_PRIVATE_MODE: '0' },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const lines = createInterface({ input: child.stdout })
    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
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
        clientInfo: { name: 'refkeeper-alias-stdio-test', version: '1.0.0' },
      })
      expect(initialized.error).toBeUndefined()
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)

      const callTool = async (id: number, args: { readonly title: string; readonly authors: string[]; readonly year: number }) => {
        const response = await request(id, 'tools/call', { name: 'ref_verify', arguments: args })
        expect(response.error).toBeUndefined()
        const result = response.result as { readonly isError?: boolean; readonly content?: readonly { readonly text?: string }[] }
        expect(result.isError).not.toBe(true)
        const text = result.content?.[0]?.text
        expect(text).toBeTypeOf('string')
        return JSON.parse(text as string) as {
          readonly report: { readonly status: string; readonly passed?: number }
          readonly records: readonly unknown[]
        }
      }

      const hit = await callTool(2, { title: '中文标题', authors: ['张三'], year: 2024 })
      expect(hit.report).toMatchObject({ status: 'verified', passed: 3 })
      expect(hit.records).not.toHaveLength(0)

      const miss = await callTool(3, { title: '未映射标题', authors: ['未映射作者'], year: 2024 })
      expect(miss.report.status).not.toBe('verified')
      expect(miss.records).toHaveLength(0)
    } finally {
      child.kill('SIGTERM')
      lines.close()
      await exited
      rmSync(tempRoot, { recursive: true, force: true })
    }
  }, 60_000)
})
