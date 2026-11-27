#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { createRefkeeperMcpServer, resolveLibraryDirectory } from './mcp/server.ts'

export { createRefkeeperMcpServer, resolveLibraryDirectory } from './mcp/server.ts'
export type { RefkeeperMcpOptions } from './mcp/server.ts'

const isDirectExecution = (): boolean => {
  const invokedPath = process.argv[1]
  if (invokedPath === undefined) return false
  try {
    return realpathSync(invokedPath) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isDirectExecution()) {
  const libraryDir = resolveLibraryDirectory(process.argv.slice(2))
  const server = createRefkeeperMcpServer({ libraryDir })
  await server.connect(new StdioServerTransport())
}
