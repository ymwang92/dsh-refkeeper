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
import { readStoreSettings } from '../host/store-command.js'
import { createRefkeeperMcpServer, resolveLibraryDirectory } from './server.js'

export const MCP_HTTP_PATH = '/mcp'
export const MCP_HTTP_DEFAULT_HOST = '127.0.0.1'
export const MCP_HTTP_DEFAULT_PORT = 3001

export interface McpHttpCliOptions {
  readonly host: string
  readonly port: number
  readonly libraryDir: string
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

async function dispatchRequest(
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  handler: McpHttpHandler,
  allowedHostnames: string[],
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
  const settings = await readStoreSettings(options.libraryDir)
  const handler = createMcpHandler(
    () => createRefkeeperMcpServer({ libraryDir: options.libraryDir, defaultCitekeyStrategy: settings.citekeyStrategy }),
    { legacy: 'stateless' },
  )
  const server = createServer((incoming, outgoing) => {
    void dispatchRequest(incoming, outgoing, handler, allowedHostnames).catch(() => {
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
