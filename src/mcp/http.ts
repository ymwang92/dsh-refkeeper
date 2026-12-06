import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
  type McpHttpHandler,
} from '@modelcontextprotocol/server'
import { dedupeAuthorNames } from '../core/authors.js'
import { normalizeDoi, normalizeIsbn, isValidIsbn10, isValidIsbn13 } from '../core/identifiers.js'
import { stripMarkup } from '../core/text.js'
import { readRegistrySettings } from '../host/store-command.js'
import { LookupCache, lookupRecords, verifyCandidate, type LookupOptions } from '../verify/lookup.js'
import { firstAuthorMatches, titleMatches, yearMatches } from '../verify/match.js'
import type { SourceRecord } from '../verify/types.js'
import { containerTitleForRegistryRecord, createRefkeeperMcpServer, resolveLibraryDirectory } from './server.js'

export const MCP_HTTP_PATH = '/mcp'
export const MCP_HTTP_DEFAULT_HOST = '127.0.0.1'
export const MCP_HTTP_DEFAULT_PORT = 3001

export interface McpHttpCliOptions {
  readonly host: string
  readonly port: number
  readonly libraryDir: string
  /** Injectable lookup behavior for deterministic route tests. */
  readonly lookupOptions?: Omit<LookupOptions, 'privateMode'>
  /** Injectable verifier for deterministic route tests. */
  readonly verifier?: typeof verifyCandidate
}

export interface RunningMcpHttpServer {
  readonly server: Server
  readonly handler: McpHttpHandler
  readonly host: string
  readonly port: number
  readonly endpoint: string
  close(): Promise<void>
}

function hostParts(host: string): { listenHost: string; hostname: string; urlHost: string } {
  const listenHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
  if (listenHost === '' || /[\s/@?#]/.test(listenHost)) {
    throw new Error(`Invalid --host value: ${host}`)
  }
  const urlHost = listenHost.includes(':') ? `[${listenHost}]` : listenHost
  let parsed: URL
  try {
    parsed = new URL(`http://${urlHost}`)
  } catch {
    throw new Error(`Invalid --host value: ${host}`)
  }
  if (parsed.username !== '' || parsed.password !== '' || parsed.port !== '' || parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    throw new Error(`Invalid --host value: ${host}`)
  }
  return { listenHost, hostname: parsed.hostname, urlHost }
}

function readOption(args: readonly string[], index: number, flag: string): { value: string; nextIndex: number } {
  const arg = args[index]!
  const prefix = `${flag}=`
  if (arg.startsWith(prefix)) {
    const value = arg.slice(prefix.length)
    if (value === '') throw new Error(`${flag} requires a value`)
    return { value, nextIndex: index }
  }
  const value = args[index + 1]
  if (value === undefined || value.startsWith('--')) throw new Error(`${flag} requires a value`)
  return { value, nextIndex: index + 1 }
}

export function parseMcpHttpArgs(
  args: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd(),
  home = homedir(),
): McpHttpCliOptions {
  let host = MCP_HTTP_DEFAULT_HOST
  let port = MCP_HTTP_DEFAULT_PORT
  const libraryArgs: string[] = []

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!
    if (arg === '--host' || arg.startsWith('--host=')) {
      const parsed = readOption(args, index, '--host')
      host = hostParts(parsed.value).listenHost
      index = parsed.nextIndex
      continue
    }
    if (arg === '--port' || arg.startsWith('--port=')) {
      const parsed = readOption(args, index, '--port')
      if (!/^\d+$/.test(parsed.value)) throw new Error('--port must be an integer from 0 to 65535')
      port = Number(parsed.value)
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be an integer from 0 to 65535')
      index = parsed.nextIndex
      continue
    }
    if (arg === '--library' || arg.startsWith('--library=')) {
      if (arg === '--library') {
        const next = args[index + 1]
        if (next === undefined || next.startsWith('--')) throw new Error('--library requires a value')
        libraryArgs.push(arg, next)
        index += 1
      } else {
        libraryArgs.push(arg)
      }
      continue
    }
    throw new Error(`Unknown option: ${arg}`)
  }

  return { host, port, libraryDir: resolveLibraryDirectory(libraryArgs, env, cwd, home) }
}

function requestHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue
    headers.set(name, Array.isArray(value) ? value.join(', ') : value)
  }
  return headers
}

function writePlainError(response: ServerResponse, status: number, text: string): void {
  response.statusCode = status
  response.setHeader('content-type', 'text/plain; charset=utf-8')
  response.end(text)
}

async function sendWebResponse(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.statusCode = response.status
  response.headers.forEach((value, name) => outgoing.setHeader(name, value))
  if (response.body === null) {
    outgoing.end()
    return
  }
  await pipeline(Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream), outgoing)
}

const ZOTERO_SEARCH_PATH = '/zotero/search'

function zoteroCreatorName(raw: string): string {
  const name = raw.trim()
  if (name === '' || name.includes(',')) return name
  const parts = name.split(/\s+/u)
  if (parts.length < 2) return name
  const family = parts.pop() ?? ''
  return family === '' ? name : `${family}, ${parts.join(' ')}`
}

function zoteroItemType(record: SourceRecord): 'journalArticle' | 'book' | 'report' | 'preprint' {
  const type = record.type.toLowerCase()
  if (record.source === 'openlibrary' || type.includes('book')) return 'book'
  if (type.includes('report')) return 'report'
  if (record.source === 'arxiv' || type.includes('preprint')) return 'preprint'
  return 'journalArticle'
}

export function zoteroItem(record: SourceRecord): Record<string, unknown> {
  return {
    itemType: zoteroItemType(record),
    title: stripMarkup(record.title),
    creators: dedupeAuthorNames(record.authors).map((author) => ({ creatorType: 'author', name: zoteroCreatorName(author) })),
    ...(record.year === undefined ? {} : { date: String(record.year) }),
    ...(record.doi === '' ? {} : { DOI: record.doi }),
    ...(record.url === '' ? {} : { url: record.url }),
    ...(containerTitleForRegistryRecord(record.container, record.publisher) === undefined
      ? {}
      : { publicationTitle: record.container }),
    ...(record.volume === undefined ? {} : { volume: record.volume }),
    ...(record.issue === undefined ? {} : { issue: record.issue }),
    ...(record.pages === undefined ? {} : { pages: record.pages }),
    ...(record.publisher === undefined ? {} : { publisher: record.publisher }),
    ...(record.language === undefined ? {} : { language: record.language }),
  }
}

async function searchZoteroItems(
  search: URLSearchParams,
  options: LookupOptions,
  verifier: typeof verifyCandidate,
): Promise<{ status: number; body: unknown }> {
  const doiValues = search.getAll('doi').map((value) => value.trim()).filter(Boolean)
  const isbnValues = search.getAll('isbn').map((value) => value.trim()).filter(Boolean)
  if (doiValues.length > 1 || isbnValues.length > 1 || (doiValues.length > 0 && isbnValues.length > 0)) {
    return { status: 400, body: { error: 'Provide one DOI or one ISBN, not both or repeated values' } }
  }
  if (doiValues.length === 0 && isbnValues.length === 0) return { status: 200, body: { items: [] } }

  let identity: { doi: string } | { isbn: string }
  if (doiValues.length === 1) {
    const raw = doiValues[0]!.replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, '')
    const doi = normalizeDoi(raw)
    if (doi.length > 512 || !/^10\.\d{4,9}\/\S+$/iu.test(doi)) {
      return { status: 400, body: { error: 'Invalid DOI' } }
    }
    identity = { doi }
  } else {
    const isbn = normalizeIsbn(isbnValues[0]!)
    if (!isValidIsbn10(isbn) && !isValidIsbn13(isbn)) return { status: 400, body: { error: 'Invalid ISBN' } }
    identity = { isbn }
  }

  const discovered = await lookupRecords(identity, options)
  const items: Record<string, unknown>[] = []
  const seen = new Set<string>()
  for (const candidate of discovered.records) {
    if (candidate.title.trim() === '' || candidate.year === undefined || candidate.authors.length === 0) continue
    const claim = { ...identity, title: candidate.title, authors: candidate.authors, year: candidate.year }
    const outcome = await verifier(claim, options)
    const report = outcome.report
    if (report.status !== 'verified' || report.passed !== 3 || !report.title.pass || !report.year.pass || !report.firstAuthor.pass) continue
    if (report.matchedSource === undefined) continue
    const record = outcome.records.find((entry) =>
      entry.source === report.matchedSource
      && titleMatches(candidate.title, entry.title)
      && yearMatches(candidate.year, entry.year)
      && firstAuthorMatches(candidate.authors, entry.authors),
    )
    if (record === undefined) continue
    const key = record.doi === '' ? `${record.source}:${record.id}` : `doi:${normalizeDoi(record.doi)}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push(zoteroItem(record))
    if (items.length >= 20) break
  }
  return { status: 200, body: { items } }
}

function sendJson(outgoing: ServerResponse, status: number, body: unknown): void {
  outgoing.statusCode = status
  outgoing.setHeader('content-type', 'application/json; charset=utf-8')
  outgoing.end(JSON.stringify(body))
}

async function dispatchRequest(
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  handler: McpHttpHandler,
  allowedHostnames: string[],
  lookupOptions: LookupOptions,
  verifier: typeof verifyCandidate,
): Promise<void> {
  const method = (incoming.method ?? 'GET').toUpperCase()
  const hostHeader = incoming.headers.host
  if (hostHeader === undefined || hostHeader.includes('@')) {
    writePlainError(outgoing, 400, 'A valid Host header is required')
    incoming.resume()
    return
  }

  let requestUrl: URL
  try {
    const target = incoming.url ?? '/'
    if (!target.startsWith('/') || target.startsWith('//')) throw new Error('Invalid request target')
    requestUrl = new URL(target, `http://${hostHeader}`)
    if (requestUrl.username !== '' || requestUrl.password !== '') throw new Error('Invalid Host authority')
  } catch {
    writePlainError(outgoing, 400, 'Invalid request URL')
    incoming.resume()
    return
  }

  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers: requestHeaders(incoming),
  }
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>
    init.duplex = 'half'
  }

  let request: Request
  try {
    request = new Request(requestUrl, init)
  } catch {
    writePlainError(outgoing, 400, 'Invalid request')
    incoming.resume()
    return
  }

  const rejected = hostHeaderValidationResponse(request, allowedHostnames)
    ?? originValidationResponse(request, allowedHostnames)
  if (rejected !== undefined) {
    incoming.resume()
    await sendWebResponse(rejected, outgoing)
    return
  }

  if (requestUrl.pathname === ZOTERO_SEARCH_PATH) {
    if (method !== 'GET') {
      outgoing.setHeader('allow', 'GET')
      writePlainError(outgoing, 405, 'Method not allowed')
      incoming.resume()
      return
    }
    const result = await searchZoteroItems(requestUrl.searchParams, lookupOptions, verifier)
    sendJson(outgoing, result.status, result.body)
    return
  }

  if (requestUrl.pathname !== MCP_HTTP_PATH) {
    writePlainError(outgoing, 404, 'Not found')
    incoming.resume()
    return
  }
  if (!['GET', 'POST', 'DELETE'].includes(method)) {
    outgoing.setHeader('allow', 'GET, POST, DELETE')
    writePlainError(outgoing, 405, 'Method not allowed')
    incoming.resume()
    return
  }

  await sendWebResponse(await handler.fetch(request), outgoing)
}

export async function startMcpHttpServer(options: McpHttpCliOptions): Promise<RunningMcpHttpServer> {
  const host = hostParts(options.host)
  const allowedHostnames = [...new Set([
    ...localhostAllowedHostnames(),
    ...localhostAllowedOrigins(),
    host.hostname,
  ])]
  const registry = await readRegistrySettings(options.libraryDir)
  const settings = registry.settings
  const envPrivateMode = /^(1|true|yes)$/iu.test(process.env.REFKEEPER_PRIVATE_MODE ?? '')
  const lookupOptions: LookupOptions = {
    registryBaseUrls: settings.registryBaseUrls,
    mailto: settings.mailto,
    cache: new LookupCache(),
    ...options.lookupOptions,
    privateMode: settings.privateMode || envPrivateMode,
  }
  const handler = createMcpHandler(
    () => createRefkeeperMcpServer({ libraryDir: options.libraryDir, defaultCitekeyStrategy: settings.citekeyStrategy }),
    { legacy: 'stateless' },
  )
  const server = createServer((incoming, outgoing) => {
    void dispatchRequest(incoming, outgoing, handler, allowedHostnames, lookupOptions, options.verifier ?? verifyCandidate).catch(() => {
      if (!outgoing.headersSent) writePlainError(outgoing, 500, 'Internal server error')
      else outgoing.destroy()
    })
  })

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => reject(error)
    server.once('error', onError)
    server.listen(options.port, host.listenHost, () => {
      server.off('error', onError)
      resolve()
    })
  })

  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : options.port
  let closePromise: Promise<void> | undefined
  return {
    server,
    handler,
    host: host.listenHost,
    port,
    endpoint: `http://${host.urlHost}:${port}${MCP_HTTP_PATH}`,
    close(): Promise<void> {
      closePromise ??= (async () => {
        const serverClosed = new Promise<void>((resolve, reject) => {
          server.close((error) => error === undefined ? resolve() : reject(error))
        })
        await handler.close()
        await serverClosed
      })()
      return closePromise
    },
  }
}
