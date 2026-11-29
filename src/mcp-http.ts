#!/usr/bin/env node
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseMcpHttpArgs, startMcpHttpServer } from './mcp/http.js'

async function isDirectExecution(): Promise<boolean> {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return await realpath(fileURLToPath(import.meta.url)) === await realpath(entry)
  } catch {
    return false
  }
}

async function main(): Promise<void> {
  const options = parseMcpHttpArgs()
  const running = await startMcpHttpServer(options)
  console.warn('未启用鉴权，仅供本机使用')
  console.log(`Refkeeper MCP Streamable HTTP listening at ${running.endpoint}`)
  if (!['127.0.0.1', 'localhost', '::1'].includes(options.host)) {
    console.warn('Warning: no authentication is enabled; a non-loopback host may expose MCP tools to the network.')
  }
  const shutdown = (): void => {
    void running.close().catch((error: unknown) => {
      console.error('Failed to close MCP HTTP server:', error)
      process.exitCode = 1
    })
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}

if (await isDirectExecution()) {
  await main()
}
