#!/usr/bin/env node
import { n as resolveLibraryDirectory, t as createRefkeeperMcpServer } from "./server-D05ps4ak.js";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
// src/mcp.ts
const isDirectExecution = () => {
	const invokedPath = process.argv[1];
	if (invokedPath === void 0) return false;
	try {
		return realpathSync(invokedPath) === realpathSync(fileURLToPath(import.meta.url));
	} catch {
		return false;
	}
};
if (isDirectExecution()) {
	const libraryDir = resolveLibraryDirectory(process.argv.slice(2));
	await createRefkeeperMcpServer({ libraryDir }).connect(new StdioServerTransport());
}
export { createRefkeeperMcpServer, resolveLibraryDirectory };
