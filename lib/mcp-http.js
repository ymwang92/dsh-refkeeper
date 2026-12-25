#!/usr/bin/env node
import { Ft as normalizeDoi, It as normalizeIsbn, Mt as isValidIsbn10, Nt as isValidIsbn13, Ot as stripMarkup, X as dedupeAuthorNames, g as yearMatches, m as titleMatches, n as lookupRecords, p as firstAuthorMatches, r as verifyCandidate, t as LookupCache } from "./lookup-Cz6Ge21i.js";
import { i as readRegistrySettings } from "./persistent-cache-xnRDdneJ.js";
import { n as createRefkeeperMcpServer, r as resolveLibraryDirectory, t as containerTitleForRegistryRecord } from "./server-D06klkbh.js";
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
const ZOTERO_SEARCH_PATH = "/zotero/search";
function zoteroCreatorName(raw) {
	const name = raw.trim();
	if (name === "" || name.includes(",")) return name;
	const parts = name.split(/\s+/u);
	if (parts.length < 2) return name;
	const family = parts.pop() ?? "";
	return family === "" ? name : `${family}, ${parts.join(" ")}`;
}
function zoteroItemType(record) {
	const type = record.type.toLowerCase();
	if (record.source === "openlibrary" || type.includes("book")) return "book";
	if (type.includes("report")) return "report";
	if (record.source === "arxiv" || type.includes("preprint")) return "preprint";
	return "journalArticle";
}
function zoteroItem(record) {
	return {
		itemType: zoteroItemType(record),
		title: stripMarkup(record.title),
		creators: dedupeAuthorNames(record.authors).map((author) => ({
			creatorType: "author",
			name: zoteroCreatorName(author)
		})),
		...record.year === void 0 ? {} : { date: String(record.year) },
		...record.doi === "" ? {} : { DOI: record.doi },
		...record.url === "" ? {} : { url: record.url },
		...containerTitleForRegistryRecord(record.container, record.publisher) === void 0 ? {} : { publicationTitle: record.container },
		...record.volume === void 0 ? {} : { volume: record.volume },
		...record.issue === void 0 ? {} : { issue: record.issue },
		...record.pages === void 0 ? {} : { pages: record.pages },
		...record.publisher === void 0 ? {} : { publisher: record.publisher },
		...record.language === void 0 ? {} : { language: record.language }
	};
}
async function searchZoteroItems(search, options, verifier) {
	const doiValues = search.getAll("doi").map((value) => value.trim()).filter(Boolean);
	const isbnValues = search.getAll("isbn").map((value) => value.trim()).filter(Boolean);
	if (doiValues.length > 1 || isbnValues.length > 1 || doiValues.length > 0 && isbnValues.length > 0) return {
		status: 400,
		body: { error: "Provide one DOI or one ISBN, not both or repeated values" }
	};
	if (doiValues.length === 0 && isbnValues.length === 0) return {
		status: 200,
		body: { items: [] }
	};
	let identity;
	if (doiValues.length === 1) {
		const raw = doiValues[0].replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, "");
		const doi = normalizeDoi(raw);
		if (doi.length > 512 || !/^10\.\d{4,9}\/\S+$/iu.test(doi)) return {
			status: 400,
			body: { error: "Invalid DOI" }
		};
		identity = { doi };
	} else {
		const isbn = normalizeIsbn(isbnValues[0]);
		if (!isValidIsbn10(isbn) && !isValidIsbn13(isbn)) return {
			status: 400,
			body: { error: "Invalid ISBN" }
		};
		identity = { isbn };
	}
	const discovered = await lookupRecords(identity, options);
	const items = [];
	const seen = /* @__PURE__ */ new Set();
	for (const candidate of discovered.records) {
		if (candidate.title.trim() === "" || candidate.year === void 0 || candidate.authors.length === 0) continue;
		const outcome = await verifier({
			...identity,
			title: candidate.title,
			authors: candidate.authors,
			year: candidate.year
		}, options);
		const report = outcome.report;
		if (report.status !== "verified" || report.passed !== 3 || !report.title.pass || !report.year.pass || !report.firstAuthor.pass) continue;
		if (report.matchedSource === void 0) continue;
		const record = outcome.records.find((entry) => entry.source === report.matchedSource && titleMatches(candidate.title, entry.title) && yearMatches(candidate.year, entry.year) && firstAuthorMatches(candidate.authors, entry.authors));
		if (record === void 0) continue;
		const key = record.doi === "" ? `${record.source}:${record.id}` : `doi:${normalizeDoi(record.doi)}`;
		if (seen.has(key)) continue;
		seen.add(key);
		items.push(zoteroItem(record));
		if (items.length >= 20) break;
	}
	return {
		status: 200,
		body: { items }
	};
}
function sendJson(outgoing, status, body) {
	outgoing.statusCode = status;
	outgoing.setHeader("content-type", "application/json; charset=utf-8");
	outgoing.end(JSON.stringify(body));
}
async function dispatchRequest(incoming, outgoing, handler, allowedHostnames, lookupOptions, verifier) {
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
	if (requestUrl.pathname === ZOTERO_SEARCH_PATH) {
		if (method !== "GET") {
			outgoing.setHeader("allow", "GET");
			writePlainError(outgoing, 405, "Method not allowed");
			incoming.resume();
			return;
		}
		const result = await searchZoteroItems(requestUrl.searchParams, lookupOptions, verifier);
		sendJson(outgoing, result.status, result.body);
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
	const settings = (await readRegistrySettings(options.libraryDir)).settings;
	const envPrivateMode = /^(1|true|yes)$/iu.test(process.env.REFKEEPER_PRIVATE_MODE ?? "");
	const lookupOptions = {
		registryBaseUrls: settings.registryBaseUrls,
		mailto: settings.mailto,
		cache: new LookupCache(),
		...options.lookupOptions,
		privateMode: settings.privateMode || envPrivateMode
	};
	const handler = createMcpHandler(() => createRefkeeperMcpServer({
		libraryDir: options.libraryDir,
		defaultCitekeyStrategy: settings.citekeyStrategy
	}), { legacy: "stateless" });
	const server = createServer((incoming, outgoing) => {
		dispatchRequest(incoming, outgoing, handler, allowedHostnames, lookupOptions, options.verifier ?? verifyCandidate).catch(() => {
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
