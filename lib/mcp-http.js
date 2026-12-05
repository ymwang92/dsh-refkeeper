#!/usr/bin/env node
import { i as readStoreSettings } from "./store-command-DpkIiP1-.js";
import { n as resolveLibraryDirectory, t as createRefkeeperMcpServer } from "./server-PXwuTMdE.js";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { createMcpHandler, hostHeaderValidationResponse, localhostAllowedHostnames, localhostAllowedOrigins, originValidationResponse } from "@modelcontextprotocol/server";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
// src/mcp/http.ts
const MCP_HTTP_PATH = "/mcp";
const MCP_HTTP_DEFAULT_HOST = "127.0.0.1";
const MCP_HTTP_DEFAULT_PORT = 3001;
function hostParts(host) {
	const listenHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
	if (listenHost === "" || /[\s/@?#]/.test(listenHost)) throw new Error(`Invalid --host value: ${host}`);
	const urlHost = listenHost.includes(":") ? `[${listenHost}]` : listenHost;
	let parsed;
	try {
		parsed = new URL(`http://${urlHost}`);
	} catch {
		throw new Error(`Invalid --host value: ${host}`);
	}
	if (parsed.username !== "" || parsed.password !== "" || parsed.port !== "" || parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") throw new Error(`Invalid --host value: ${host}`);
	return {
		listenHost,
		hostname: parsed.hostname,
		urlHost
	};
}
function readOption(args, index, flag) {
	const arg = args[index];
	const prefix = `${flag}=`;
	if (arg.startsWith(prefix)) {
		const value = arg.slice(prefix.length);
		if (value === "") throw new Error(`${flag} requires a value`);
		return {
			value,
			nextIndex: index
		};
	}
	const value = args[index + 1];
	if (value === void 0 || value.startsWith("--")) throw new Error(`${flag} requires a value`);
	return {
		value,
		nextIndex: index + 1
	};
}
function parseMcpHttpArgs(args = process.argv.slice(2), env = process.env, cwd = process.cwd(), home = homedir()) {
	let host = MCP_HTTP_DEFAULT_HOST;
	let port = MCP_HTTP_DEFAULT_PORT;
	const libraryArgs = [];
	for (let index = 0; index < args.length; index += 1) {
		const arg = args[index];
		if (arg === "--host" || arg.startsWith("--host=")) {
			const parsed = readOption(args, index, "--host");
			host = hostParts(parsed.value).listenHost;
			index = parsed.nextIndex;
			continue;
		}
		if (arg === "--port" || arg.startsWith("--port=")) {
			const parsed = readOption(args, index, "--port");
			if (!/^\d+$/.test(parsed.value)) throw new Error("--port must be an integer from 0 to 65535");
			port = Number(parsed.value);
			if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--port must be an integer from 0 to 65535");
			index = parsed.nextIndex;
			continue;
		}
		if (arg === "--library" || arg.startsWith("--library=")) {
			if (arg === "--library") {
				const next = args[index + 1];
				if (next === void 0 || next.startsWith("--")) throw new Error("--library requires a value");
				libraryArgs.push(arg, next);
				index += 1;
			} else libraryArgs.push(arg);
			continue;
		}
		throw new Error(`Unknown option: ${arg}`);
	}
	return {
		host,
		port,
		libraryDir: resolveLibraryDirectory(libraryArgs, env, cwd, home)
	};
}
function requestHeaders(request) {
	const headers = new Headers();
	for (const [name, value] of Object.entries(request.headers)) {
		if (value === void 0) continue;
		headers.set(name, Array.isArray(value) ? value.join(", ") : value);
	}
	return headers;
}
function writePlainError(response, status, text) {
	response.statusCode = status;
	response.setHeader("content-type", "text/plain; charset=utf-8");
	response.end(text);
}
async function sendWebResponse(response, outgoing) {
	outgoing.statusCode = response.status;
	response.headers.forEach((value, name) => outgoing.setHeader(name, value));
	if (response.body === null) {
		outgoing.end();
		return;
	}
	await pipeline(Readable.fromWeb(response.body), outgoing);
}
async function dispatchRequest(incoming, outgoing, handler, allowedHostnames) {
	const method = (incoming.method ?? "GET").toUpperCase();
	const hostHeader = incoming.headers.host;
	if (hostHeader === void 0 || hostHeader.includes("@")) {
		writePlainError(outgoing, 400, "A valid Host header is required");
		incoming.resume();
		return;
	}
	let requestUrl;
	try {
		const target = incoming.url ?? "/";
		if (!target.startsWith("/") || target.startsWith("//")) throw new Error("Invalid request target");
		requestUrl = new URL(target, `http://${hostHeader}`);
		if (requestUrl.username !== "" || requestUrl.password !== "") throw new Error("Invalid Host authority");
	} catch {
		writePlainError(outgoing, 400, "Invalid request URL");
		incoming.resume();
		return;
	}
	const init = {
		method,
		headers: requestHeaders(incoming)
	};
	if (method !== "GET" && method !== "HEAD") {
		init.body = Readable.toWeb(incoming);
		init.duplex = "half";
	}
	let request;
	try {
		request = new Request(requestUrl, init);
	} catch {
		writePlainError(outgoing, 400, "Invalid request");
		incoming.resume();
		return;
	}
	const rejected = hostHeaderValidationResponse(request, allowedHostnames) ?? originValidationResponse(request, allowedHostnames);
	if (rejected !== void 0) {
		incoming.resume();
		await sendWebResponse(rejected, outgoing);
		return;
	}
	if (requestUrl.pathname !== "/mcp") {
		writePlainError(outgoing, 404, "Not found");
		incoming.resume();
		return;
	}
	if (![
		"GET",
		"POST",
		"DELETE"
	].includes(method)) {
		outgoing.setHeader("allow", "GET, POST, DELETE");
		writePlainError(outgoing, 405, "Method not allowed");
		incoming.resume();
		return;
	}
	await sendWebResponse(await handler.fetch(request), outgoing);
}
async function startMcpHttpServer(options) {
	const host = hostParts(options.host);
	const allowedHostnames = [.../* @__PURE__ */ new Set([
		...localhostAllowedHostnames(),
		...localhostAllowedOrigins(),
		host.hostname
	])];
	const settings = await readStoreSettings(options.libraryDir);
	const handler = createMcpHandler(() => createRefkeeperMcpServer({
		libraryDir: options.libraryDir,
		defaultCitekeyStrategy: settings.citekeyStrategy
	}), { legacy: "stateless" });
	const server = createServer((incoming, outgoing) => {
		dispatchRequest(incoming, outgoing, handler, allowedHostnames).catch(() => {
			if (!outgoing.headersSent) writePlainError(outgoing, 500, "Internal server error");
			else outgoing.destroy();
		});
	});
	await new Promise((resolve, reject) => {
		const onError = (error) => reject(error);
		server.once("error", onError);
		server.listen(options.port, host.listenHost, () => {
			server.off("error", onError);
			resolve();
		});
	});
	const address = server.address();
	const port = typeof address === "object" && address !== null ? address.port : options.port;
	let closePromise;
	return {
		server,
		handler,
		host: host.listenHost,
		port,
		endpoint: `http://${host.urlHost}:${port}${MCP_HTTP_PATH}`,
		close() {
			closePromise ??= (async () => {
				const serverClosed = new Promise((resolve, reject) => {
					server.close((error) => error === void 0 ? resolve() : reject(error));
				});
				await handler.close();
				await serverClosed;
			})();
			return closePromise;
		}
	};
}
// src/mcp-http.ts
async function isDirectExecution() {
	const entry = process.argv[1];
	if (entry === void 0) return false;
	try {
		return await realpath(fileURLToPath(import.meta.url)) === await realpath(entry);
	} catch {
		return false;
	}
}
async function main() {
	const options = parseMcpHttpArgs();
	const running = await startMcpHttpServer(options);
	console.warn("未启用鉴权，仅供本机使用");
	console.log(`Refkeeper MCP Streamable HTTP listening at ${running.endpoint}`);
	if (![
		"127.0.0.1",
		"localhost",
		"::1"
	].includes(options.host)) console.warn("Warning: no authentication is enabled; a non-loopback host may expose MCP tools to the network.");
	const shutdown = () => {
		running.close().catch((error) => {
			console.error("Failed to close MCP HTTP server:", error);
			process.exitCode = 1;
		});
	};
	process.once("SIGINT", shutdown);
	process.once("SIGTERM", shutdown);
}
if (await isDirectExecution()) await main();
export {};
