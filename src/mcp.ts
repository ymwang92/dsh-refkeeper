#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { createRefkeeperMcpServer } from './mcp/server.ts'

const server = createRefkeeperMcpServer()
await server.connect(new StdioServerTransport())
