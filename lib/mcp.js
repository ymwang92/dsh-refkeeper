#!/usr/bin/env node
import { a as readStoreSettings } from "./persistent-cache-xnRDdneJ.js";
import { n as createRefkeeperMcpServer, r as resolveLibraryDirectory } from "./server-CMGkr-t4.js";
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
	const settings = await readStoreSettings(libraryDir);
	await createRefkeeperMcpServer({
		libraryDir,
		defaultCitekeyStrategy: settings.citekeyStrategy
	}).connect(new StdioServerTransport());
}
export { createRefkeeperMcpServer, resolveLibraryDirectory };
