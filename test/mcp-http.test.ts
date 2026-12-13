import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { beforeAll, describe, expect, it } from 'vitest'
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/server'
import { fileURLToPath } from 'node:url'
import { parseMcpHttpArgs, startMcpHttpServer } from '../src/mcp/http.js'

const stdioEntry = fileURLToPath(new URL('../lib/mcp.js', import.meta.url))
const httpEntry = fileURLToPath(new URL('../lib/mcp-http.js', import.meta.url))

beforeAll(() => {
  for (const artifact of [stdioEntry, httpEntry]) {
    if (!existsSync(artifact)) {
      throw new Error(`Missing generated MCP build artifact: ${artifact}. Run npm run build before tests.`)
    }
  }
})

type RpcMessage = {
  readonly id?: number | string
  readonly result?: unknown
  readonly error?: { readonly message?: string }
}

type HttpReply = {
  readonly response: Response
  readonly message?: RpcMessage
  readonly sessionId?: string
}

function parseHttpMessage(raw: string): RpcMessage | undefined {
  const dataLines = raw.split(/\r?\n/).filter((line) => line.startsWith('data:'))
  const candidates = dataLines.length > 0 ? dataLines.map((line) => line.slice(5).trim()) : [raw]
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as RpcMessage
    } catch {
      continue
    }
  }
  return undefined
}

async function postRpc(
  endpoint: string,
  id: number,
  method: string,
  params: unknown,
  sessionId?: string,
  origin = 'http://127.0.0.1',
): Promise<HttpReply> {
  const headers: Record<string, string> = {
    accept: 'application/json, text/event-stream',
    'content-type': 'application/json',
    origin,
  }
  if (method !== 'initialize') headers['mcp-protocol-version'] = LATEST_PROTOCOL_VERSION
  if (sessionId !== undefined) headers['mcp-session-id'] = sessionId
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  const raw = await response.text()
  return { response, message: parseHttpMessage(raw), sessionId: response.headers.get('mcp-session-id') ?? sessionId }
}

function parseToolText(message: RpcMessage): Record<string, unknown> {
  const result = message.result as { readonly content?: readonly { readonly text?: string }[] } | undefined
  const text = result?.content?.[0]?.text
  if (text === undefined) throw new Error(`Tool returned no text: ${JSON.stringify(message)}`)
  return JSON.parse(text) as Record<string, unknown>
}

describe('MCP Streamable HTTP server', () => {
  it('parses HTTP options without changing shared-library precedence', () => {
    expect(parseMcpHttpArgs(
      ['--host', '::1', '--port=0', '--library', './shared-refs'],
      {},
      '/tmp/project',
      '/home/example',
    )).toEqual({ host: '::1', port: 0, libraryDir: '/tmp/project/shared-refs' })
    expect(parseMcpHttpArgs([], {}, '/tmp/project', '/home/example')).toEqual({
      host: '127.0.0.1',
      port: 3001,
      libraryDir: '/home/example/.dsh-refkeeper',
    })
    expect(() => parseMcpHttpArgs(['--port', '70000'], {}, '/tmp/project', '/home/example')).toThrow('--port must be an integer from 0 to 65535')
  })

  it('serves JSON-RPC and shares an HTTP save with the stdio server', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'refkeeper-http-'))
    const http = await startMcpHttpServer({ host: '127.0.0.1', port: 0, libraryDir: directory })
    const child = spawn(process.execPath, [stdioEntry, '--library', directory], {
      cwd: tmpdir(),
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
      }, 10_000)
      const onLine = (line: string): void => {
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
      const initialized = await postRpc(http.endpoint, 1, 'initialize', {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'refkeeper-http-test', version: '1.0.0' },
      })
      expect(initialized.response.status).toBe(200)
      expect(initialized.message?.error).toBeUndefined()
      expect(initialized.message?.result).toBeDefined()
      const sessionId = initialized.sessionId
      const listed = await postRpc(http.endpoint, 2, 'tools/list', {}, sessionId)
      expect(listed.response.status).toBe(200)
      const tools = (listed.message?.result as { readonly tools?: readonly { readonly name: string }[] } | undefined)?.tools
      expect(tools?.map((tool) => tool.name)).toEqual([
        'ref_extract', 'ref_verify', 'ref_export',
        'ref_library_list', 'ref_library_get', 'ref_audit', 'ref_consistency', 'ref_library_save',
      ])

      const rejectedOrigin = await postRpc(http.endpoint, 20, 'tools/list', {}, sessionId, 'http://evil.example')
      expect(rejectedOrigin.response.status).toBe(403)
      const rejectedOriginOnWrongPath = await postRpc(
        new URL('/not-mcp', http.endpoint).toString(),
        21,
        'tools/list',
        {},
        sessionId,
        'http://evil.example',
      )
      expect(rejectedOriginOnWrongPath.response.status).toBe(403)

      const saved = await postRpc(http.endpoint, 3, 'tools/call', {
        name: 'ref_library_save',
        arguments: {
          title: 'Cross-transport HTTP record',
          authors: ['Example, A.'],
          year: 2026,
          doi: '10.1234/http-stdio-cross-transport',
        },
      }, sessionId)
      expect(saved.response.status).toBe(200)
      expect(saved.message?.error).toBeUndefined()
      expect(typeof parseToolText(saved.message!).privateMode).toBe('boolean')

      const stdioInitialized = await request(1, 'initialize', {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'refkeeper-cross-transport-test', version: '1.0.0' },
      })
      expect(stdioInitialized.error).toBeUndefined()
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
      const stdioListed = await request(2, 'tools/call', {
        name: 'ref_library_list',
        arguments: {},
      })
      const listedData = parseToolText(stdioListed)
      const references = listedData.references as readonly { readonly title?: string }[]
      expect(references.some((reference) => reference.title === 'Cross-transport HTTP record')).toBe(true)
    } finally {
      child.kill('SIGTERM')
      lines.close()
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 2_000))])
      await http.close()
      await rm(directory, { recursive: true, force: true })
    }
  }, 30_000)

  it('prints the unauthenticated local-use warning and serves the HTTP endpoint', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'refkeeper-http-cli-'))
    const child = spawn(httpEntry, ['--port', '0', '--library', directory], {
      cwd: tmpdir(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { output += chunk })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { output += chunk })
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`HTTP CLI did not start: ${output}`)), 10_000)
        const check = (): void => {
          if (!output.includes('未启用鉴权，仅供本机使用') || !output.includes('/mcp')) return
          clearTimeout(timeout)
          resolve()
        }
        child.stdout.on('data', check)
        child.stderr.on('data', check)
        child.once('error', (error) => { clearTimeout(timeout); reject(error) })
        child.once('exit', (code) => { clearTimeout(timeout); reject(new Error(`HTTP CLI exited (${code}): ${output}`)) })
        check()
      })
      expect(output).toContain('未启用鉴权，仅供本机使用')
      expect(output).toMatch(/http:\/\/127\.0\.0\.1:\d+\/mcp/)
    } finally {
      child.kill('SIGTERM')
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 2_000))])
      await rm(directory, { recursive: true, force: true })
    }
  }, 20_000)
})
