import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { describe, expect, it } from 'vitest'
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/server'
import { saveFromPayload } from '../src/host/store-command.ts'
import { resolveLibraryDirectory } from '../src/mcp/server.ts'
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
        'ref_library_list', 'ref_library_get', 'ref_library_save',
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
})
