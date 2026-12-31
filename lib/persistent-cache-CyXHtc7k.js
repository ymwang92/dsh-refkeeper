import { $ as REF_TYPES, A as renderExport, At as stripMarkup, G as checkCitationConsistency, J as renderAuditReport, K as citationOrderNotice, X as dedupeAuthorNames, Y as summarizeAudit, Z as usefulAnnotationText, at as sortReferences, et as StoreError, it as referenceIdentityKey, k as EXPORT_EXTENSIONS, nt as emptyStore, ot as REGISTRY_IDS, q as emptyLibraryNotice, rt as referenceId, st as normalizeRegistrySettings, t as LookupCache, tt as emptyQuarantine } from "./lookup-CL5h7WGe.js";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
// src/core/batch.ts
/**
* The last capture run, as a plain value.
*
* Two audiences share this shape, so it lives in `core/` with no Node imports:
* the host persists it next to the library and uses it as the default export
* scope, and the client panel renders it. A client plugin cannot register a
* Remote namespace and `CommandResult` carries text only, so the batch travels
* to the panel as one machine-readable marker line inside the command output.
*/
const BATCH_MARKER = "refkeeper-batch:";
/** Explain that the read captured only the newest part of a selected scope. */
function captureWindowNotice(chars) {
	return `the scan budget kept the newest complete messages totaling ${String(chars)} characters; older content was omitted`;
}
function sanitizeFields(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const raw = value;
	const text = (input) => {
		if (typeof input !== "string") return void 0;
		const clean = stripMarkup(input);
		return clean === "" ? void 0 : clean;
	};
	const plain = (input) => typeof input === "string" && input !== "" ? input : void 0;
	const title = text(raw["title"]) ?? "";
	const type = text(raw["type"]) ?? "journalArticle";
	const authors = Array.isArray(raw["authors"]) ? raw["authors"].map((author) => text(author)).filter((author) => author !== void 0) : [];
	const year = typeof raw["year"] === "number" ? raw["year"] : void 0;
	return {
		type,
		title,
		authors,
		...text(raw["containerTitle"]) === void 0 ? {} : { containerTitle: text(raw["containerTitle"]) },
		...year === void 0 ? {} : { year },
		...text(raw["volume"]) === void 0 ? {} : { volume: text(raw["volume"]) },
		...text(raw["issue"]) === void 0 ? {} : { issue: text(raw["issue"]) },
		...text(raw["pages"]) === void 0 ? {} : { pages: text(raw["pages"]) },
		...text(raw["publisher"]) === void 0 ? {} : { publisher: text(raw["publisher"]) },
		...text(raw["publisherPlace"]) === void 0 ? {} : { publisherPlace: text(raw["publisherPlace"]) },
		...text(raw["language"]) === void 0 ? {} : { language: text(raw["language"]) },
		...plain(raw["doi"]) === void 0 ? {} : { doi: plain(raw["doi"]) },
		...plain(raw["arxivId"]) === void 0 ? {} : { arxivId: plain(raw["arxivId"]) },
		...plain(raw["pmid"]) === void 0 ? {} : { pmid: plain(raw["pmid"]) },
		...plain(raw["pmcid"]) === void 0 ? {} : { pmcid: plain(raw["pmcid"]) },
		...plain(raw["isbn"]) === void 0 ? {} : { isbn: plain(raw["isbn"]) },
		...plain(raw["reportNumber"]) === void 0 ? {} : { reportNumber: plain(raw["reportNumber"]) },
		...plain(raw["lccn"]) === void 0 ? {} : { lccn: plain(raw["lccn"]) },
		...plain(raw["oclc"]) === void 0 ? {} : { oclc: plain(raw["oclc"]) },
		...plain(raw["openlibraryId"]) === void 0 ? {} : { openlibraryId: plain(raw["openlibraryId"]) },
		...plain(raw["url"]) === void 0 ? {} : { url: plain(raw["url"]) }
	};
}
/** Keep only the fields the panel and the export scope actually read. */
function sanitizeEntry(entry) {
	if (typeof entry !== "object" || entry === null) return void 0;
	const raw = entry;
	const status = raw["status"];
	if (status !== "saved" && status !== "quarantined" && status !== "skipped" && status !== "failed") return;
	const text = (value) => {
		if (typeof value !== "string") return void 0;
		const clean = stripMarkup(value);
		return clean === "" ? void 0 : clean;
	};
	const id = typeof raw["id"] === "string" && raw["id"] !== "" ? raw["id"] : void 0;
	const doi = typeof raw["doi"] === "string" && raw["doi"] !== "" ? raw["doi"] : void 0;
	const arxivId = typeof raw["arxivId"] === "string" && raw["arxivId"] !== "" ? raw["arxivId"] : void 0;
	const pmid = typeof raw["pmid"] === "string" && raw["pmid"] !== "" ? raw["pmid"] : void 0;
	const pmcid = typeof raw["pmcid"] === "string" && raw["pmcid"] !== "" ? raw["pmcid"] : void 0;
	const reason = text(raw["reason"]);
	const title = text(raw["title"]) ?? "";
	const year = typeof raw["year"] === "number" ? raw["year"] : void 0;
	const fields = sanitizeFields(raw["fields"]);
	const annotated = raw["annotated"] === true;
	return {
		title,
		status,
		...fields === void 0 ? {} : { fields },
		...annotated ? { annotated: true } : {},
		...id === void 0 ? {} : { id },
		...doi === void 0 ? {} : { doi },
		...arxivId === void 0 ? {} : { arxivId },
		...pmid === void 0 ? {} : { pmid },
		...pmcid === void 0 ? {} : { pmcid },
		...reason === void 0 ? {} : { reason },
		...year === void 0 ? {} : { year }
	};
}
/** Tolerant parse: a corrupt batch degrades the panel, never capture. */
function normalizeBatch(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const raw = value;
	if (!Array.isArray(raw["entries"])) return void 0;
	const entries = [];
	for (const entry of raw["entries"]) {
		const clean = sanitizeEntry(entry);
		if (clean !== void 0) entries.push(clean);
	}
	const chars = typeof raw["chars"] === "number" && Number.isSafeInteger(raw["chars"]) && raw["chars"] >= 0 ? raw["chars"] : void 0;
	return {
		capturedAt: typeof raw["capturedAt"] === "string" ? raw["capturedAt"] : "",
		scope: typeof raw["scope"] === "string" ? raw["scope"] : "",
		entries,
		...raw["truncated"] === true ? { truncated: true } : {},
		...chars === void 0 ? {} : { chars }
	};
}
/** Entries that exist in a table and may therefore be exported. */
function exportableOf(batch, includeQuarantine) {
	return batch.entries.filter((entry) => entry.id !== void 0 && entry.id !== "").filter((entry) => entry.status === "saved" || includeQuarantine && entry.status === "quarantined").map((entry) => entry.id);
}
/** One transcript line carrying the batch for the client panel. */
function encodeBatch(batch) {
	return `${BATCH_MARKER} ${JSON.stringify(batch)}`;
}
// src/store/atomic.ts
const LOCK_STALE_MS = 3e4;
const LOCK_TIMEOUT_MS = 5e3;
const LOCK_RETRY_MS = 20;
const LOCK_RECORD_BYTES = 256;
const JOURNAL_TAIL_BYTES = 512;
const heldLockDirectories = new AsyncLocalStorage();
function sleep(ms) {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}
function digest(data) {
	return createHash("sha256").update(data, "utf8").digest("hex");
}
function journalPath(file) {
	return `${file}.journal`;
}
function snapshotPath(file, version) {
	return `${file}.v${String(version)}`;
}
function parseJournal(text) {
	const records = [];
	const lines = text.split("\n");
	if (!text.endsWith("\n")) lines.pop();
	for (const line of lines) {
		if (line.trim() === "") continue;
		try {
			const parsed = JSON.parse(line);
			if (typeof parsed === "object" && parsed !== null && "version" in parsed && typeof parsed.version === "number" && Number.isSafeInteger(parsed.version) && parsed.version > 0 && "sha256" in parsed && typeof parsed.sha256 === "string" && /^[a-f0-9]{64}$/u.test(parsed.sha256)) records.push({
				version: parsed.version,
				sha256: parsed.sha256
			});
		} catch {}
	}
	return records;
}
async function journalRecords(file) {
	try {
		return parseJournal(await readFile(journalPath(file), "utf8"));
	} catch (error) {
		if (error.code === "ENOENT") return [];
		throw error;
	}
}
async function journalTailRecords(file) {
	let handle;
	try {
		handle = await open(journalPath(file), "r");
	} catch (error) {
		if (error.code === "ENOENT") return {
			records: [],
			complete: true
		};
		throw error;
	}
	try {
		const { size } = await handle.stat();
		const length = Math.min(size, JOURNAL_TAIL_BYTES);
		const buffer = Buffer.alloc(length);
		const { bytesRead } = length === 0 ? { bytesRead: 0 } : await handle.read(buffer, 0, length, size - length);
		const records = parseJournal(buffer.toString("utf8", 0, bytesRead));
		if (records.length === 0 && size > length) return {
			records: await journalRecords(file),
			complete: true
		};
		return {
			records,
			complete: size <= length
		};
	} finally {
		await handle.close();
	}
}
async function readCommittedSnapshot(file, records) {
	for (const record of [...records].reverse()) try {
		const data = await readFile(snapshotPath(file, record.version), "utf8");
		if (digest(data) === record.sha256) return data;
	} catch (error) {
		if (error.code === "ENOENT") continue;
		throw error;
	}
}
/** Read a logical store file, resolving its latest complete immutable version.
*
* Existing canonical files remain readable for migration/backward compatibility.
* The normal read inspects only a bounded journal tail; the complete journal is
* read only if recent snapshots fail validation and older commits are needed.
*/
async function readFileAtomic(file) {
	const tail = await journalTailRecords(file);
	const recent = await readCommittedSnapshot(file, tail.records);
	if (recent !== void 0) return recent;
	if (!tail.complete) {
		const fallback = await readCommittedSnapshot(file, await journalRecords(file));
		if (fallback !== void 0) return fallback;
	}
	return readFile(file, "utf8");
}
const snapshotFallbackPaths = /* @__PURE__ */ new Set();
var AtomicRenameFailure = class extends Error {
	constructor(file, error) {
		super(`cannot rename ${file}: ${error instanceof Error ? error.message : String(error)}`);
		this.name = "AtomicRenameFailure";
	}
};
async function writeWithRename(file, data) {
	const tmp = `${file}.${String(process.pid)}.${String(Date.now())}.tmp`;
	let handle;
	try {
		handle = await open(tmp, "w");
		await handle.writeFile(data, "utf8");
		await handle.close();
		handle = void 0;
	} catch (error) {
		await handle?.close().catch(() => void 0);
		await rm(tmp, { force: true }).catch(() => void 0);
		throw new StoreError("write-failed", `cannot write ${file}: ${error instanceof Error ? error.message : String(error)}`);
	}
	try {
		await rename(tmp, file);
	} catch (error) {
		await rm(tmp, { force: true }).catch(() => void 0);
		throw new AtomicRenameFailure(file, error);
	}
}
/** Persist a file version as an immutable snapshot and append a checksummed commit record.
*
* This is the fallback used only after atomic rename fails for a file path. Until
* the journal record is complete, the previous committed version remains visible.
* Uncommitted snapshots are retained because unlink is forbidden.
*/
async function appendJournalRecord(file, record) {
	const handle = await open(journalPath(file), "a+");
	try {
		const { size } = await handle.stat();
		let separator = "";
		if (size > 0) {
			const lastByte = Buffer.alloc(1);
			const { bytesRead } = await handle.read(lastByte, 0, 1, size - 1);
			if (bytesRead !== 1 || lastByte[0] !== 10) separator = "\0\n";
		}
		const entry = `${separator}${JSON.stringify(record)}\n`;
		await handle.writeFile(entry, "utf8");
	} finally {
		await handle.close();
	}
}
async function writeFileAtomic(file, data) {
	const resolvedPath = resolve(file);
	const dir = dirname(file);
	await mkdir(dir, { recursive: true });
	await serialize(file, async () => {
		if (!snapshotFallbackPaths.has(resolvedPath)) try {
			await writeWithRename(file, data);
			return;
		} catch (error) {
			if (!(error instanceof AtomicRenameFailure)) throw error;
			snapshotFallbackPaths.add(resolvedPath);
		}
		const tail = await journalTailRecords(file);
		let version = Math.max(0, ...tail.records.map((record) => record.version)) + 1;
		let snapshot;
		let handle;
		for (;;) {
			snapshot = snapshotPath(file, version);
			try {
				handle = await open(snapshot, "wx");
				break;
			} catch (error) {
				if (error.code !== "EEXIST") throw error;
				version = randomInt(1, 2 ** 48);
			}
		}
		try {
			await handle.writeFile(data, "utf8");
		} catch (error) {
			await handle.close().catch(() => void 0);
			throw new StoreError("write-failed", `cannot write ${file}: ${error instanceof Error ? error.message : String(error)}`);
		}
		await handle.close();
		try {
			await appendJournalRecord(file, {
				version,
				sha256: digest(data)
			});
		} catch (error) {
			throw new StoreError("write-failed", `cannot commit ${file}: ${error instanceof Error ? error.message : String(error)}`);
		}
	});
}
function lockName(dir, generation) {
	return join(dir, generation === 0 ? ".lock" : `.lock.${String(generation)}`);
}
function lockContent(record) {
	const serialized = JSON.stringify(record);
	if (Buffer.byteLength(serialized, "utf8") > LOCK_RECORD_BYTES) throw new Error("lock record exceeds fixed-size limit");
	return serialized.padEnd(LOCK_RECORD_BYTES, " ");
}
function parseLockRecord(content) {
	if (content === void 0) return void 0;
	try {
		const parsed = JSON.parse(content.trim());
		if (typeof parsed === "object" && parsed !== null && "state" in parsed && (parsed.state === "held" || parsed.state === "released") && "pid" in parsed && typeof parsed.pid === "number" && "token" in parsed && typeof parsed.token === "string" && "at" in parsed && typeof parsed.at === "string") return {
			state: parsed.state,
			pid: parsed.pid,
			token: parsed.token,
			at: parsed.at
		};
	} catch {}
}
function processIsAlive(pid) {
	if (!Number.isSafeInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error.code !== "ESRCH";
	}
}
async function readLockContent(handle) {
	const buffer = Buffer.alloc(LOCK_RECORD_BYTES);
	const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
	return buffer.toString("utf8", 0, bytesRead);
}
async function lockIsReusable(handle, staleMs) {
	const [info, content] = await Promise.all([handle.stat(), readLockContent(handle)]);
	const record = parseLockRecord(content);
	if (record?.state === "released") return true;
	if (Date.now() - info.mtimeMs <= staleMs) return false;
	if (record?.state === "held" && processIsAlive(record.pid)) return false;
	return true;
}
async function writeLockContent(handle, content) {
	const { bytesWritten } = await handle.write(content, 0, "utf8");
	if (bytesWritten !== Buffer.byteLength(content, "utf8")) throw new Error("short lock record write");
}
async function markReleased(handle, token) {
	await writeLockContent(handle, lockContent({
		state: "released",
		pid: process.pid,
		token,
		at: (/* @__PURE__ */ new Date()).toISOString()
	}));
}
async function acquireLock(dir, staleMs) {
	for (let generation = 0;; generation += 1) {
		const path = lockName(dir, generation);
		let handle;
		let created = false;
		try {
			handle = await open(path, "wx+");
			created = true;
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			try {
				handle = await open(path, "r+");
			} catch (openError) {
				if (openError.code === "ENOENT") continue;
				throw openError;
			}
			try {
				if (!await lockIsReusable(handle, staleMs)) {
					await handle.close();
					return;
				}
			} catch (readError) {
				await handle.close().catch(() => void 0);
				throw readError;
			}
		}
		const token = `${String(process.pid)}-${String(Date.now())}-${Math.random().toString(36).slice(2)}`;
		try {
			const content = lockContent({
				state: "held",
				pid: process.pid,
				token,
				at: (/* @__PURE__ */ new Date()).toISOString()
			});
			await writeLockContent(handle, content);
			const confirmed = parseLockRecord(await readLockContent(handle));
			if (confirmed?.state !== "held" || confirmed.token !== token) {
				await handle.close();
				if (confirmed?.state === "held") return void 0;
				continue;
			}
			return {
				path,
				handle,
				token
			};
		} catch (error) {
			if (created) await markReleased(handle, token).catch(() => void 0);
			await handle.close().catch(() => void 0);
			throw new StoreError("write-failed", `cannot write store lock ${path}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
}
/** Run `fn` while holding an exclusive generation lock in `refs/`.
*
* The host denies rename/unlink, so release overwrites this lock's fixed-size
* record with `state: released`. Released generations are reclaimed in place
* after the token is checked, preventing unbounded lock-file growth. Lock
* records are coordination metadata, so writes are verified but not fsynced.
*/
async function withStoreLock(dir, fn, options = {}) {
	const lockDir = resolve(dir);
	const inheritedLocks = heldLockDirectories.getStore();
	if (inheritedLocks?.has(lockDir) === true) return await fn();
	return await serialize(lockDir, async () => {
		const staleMs = options.staleMs ?? LOCK_STALE_MS;
		const timeoutMs = options.timeoutMs ?? LOCK_TIMEOUT_MS;
		const retryMs = options.retryMs ?? LOCK_RETRY_MS;
		await mkdir(lockDir, { recursive: true });
		const started = Date.now();
		let held;
		while (held === void 0) {
			held = await acquireLock(lockDir, staleMs);
			if (held !== void 0) break;
			if (Date.now() - started > timeoutMs) throw new StoreError("lock-timeout", `refs store is locked by another process (${join(lockDir, ".lock")})`);
			await sleep(retryMs);
		}
		const activeLocks = new Set(inheritedLocks);
		activeLocks.add(lockDir);
		try {
			return await heldLockDirectories.run(activeLocks, fn);
		} finally {
			activeLocks.delete(lockDir);
			try {
				await markReleased(held.handle, held.token);
			} finally {
				await held.handle.close().catch(() => void 0);
			}
		}
	});
}
const queues = /* @__PURE__ */ new Map();
/** Serialize operations on one store within this process. */
function serialize(key, fn) {
	const next = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
	queues.set(key, next.catch(() => void 0));
	return next;
}
// src/store/annotated.ts
const TYPE_LABEL = {
	journalArticle: "Journal articles",
	conferencePaper: "Conference papers",
	preprint: "Preprints",
	report: "Reports",
	thesis: "Theses",
	book: "Books",
	webpage: "Web pages"
};
function formatAuthor(author) {
	if (author.literal) return author.literal;
	const family = author.family ?? "";
	const given = author.given ?? "";
	if (family && given) return `${family} ${given}`;
	return family || given;
}
function authorLine(ref) {
	const names = ref.authors.map(formatAuthor).filter((name) => name !== "");
	if (names.length === 0) return "n.a.";
	if (names.length <= 3) return names.join("; ");
	return `${names.slice(0, 3).join("; ")} et al.`;
}
function statusSuffix(ref) {
	return ref.verification.status === "manual" ? " ⚑ manual" : "";
}
function metaLine(ref) {
	const parts = [authorLine(ref)];
	if (ref.year !== void 0) parts.push(String(ref.year));
	const container = [
		ref.containerTitle,
		ref.volume,
		ref.issue,
		ref.pages
	].filter((part) => typeof part === "string" && part !== "").join(" ");
	if (container) parts.push(container);
	const ids = [
		ref.identifiers.doi ? `DOI [${ref.identifiers.doi}](https://doi.org/${ref.identifiers.doi})` : "",
		ref.identifiers.arxiv ? `arXiv [${ref.identifiers.arxiv}](https://arxiv.org/abs/${ref.identifiers.arxiv})` : "",
		ref.identifiers.isbn ? `ISBN ${ref.identifiers.isbn}` : "",
		ref.identifiers.reportNumber ? `Report ${ref.identifiers.reportNumber}` : ""
	].filter((part) => part !== "");
	if (ids.length > 0) parts.push(ids.join(" · "));
	return parts.join(" · ");
}
function annotationBlock(ref) {
	const annotation = ref.annotation;
	if (!annotation) return [];
	const summary = usefulAnnotationText(annotation.summary);
	const relevance = usefulAnnotationText(annotation.relevance);
	const evidence = usefulAnnotationText(annotation.evidence);
	const caveats = usefulAnnotationText(annotation.caveats);
	const rows = [];
	if (summary !== "") rows.push(`**Summary** — ${summary}`);
	if (relevance !== "") rows.push(`**Why it matters** — ${relevance}`);
	if (evidence !== "") rows.push(`**Evidence** — ${evidence}`);
	if (caveats !== "") rows.push(`**Caveats** — ${caveats}`);
	if (rows.length === 0) return [];
	const provenance = annotation.source ? ` _(${annotation.source})_` : "";
	return [
		"",
		...rows.map((row) => `> ${row}`),
		provenance ? provenance.trim() : ""
	].filter((line, index, all) => !(line === "" && all[index - 1] === ""));
}
function verificationLine(ref) {
	const v = ref.verification;
	const passed = v.passed !== void 0 ? ` ${String(v.passed)}/3` : "";
	const sources = v.sources && v.sources.length > 0 ? ` · ${v.sources.join(", ")}` : "";
	const reasons = v.reasons && v.reasons.length > 0 ? ` · ${v.reasons.join(", ")}` : "";
	return `- verification: **${v.status}**${passed}${sources}${reasons}`;
}
function entryBlock(ref, index) {
	const lines = [
		`### ${String(index)}. ${ref.title}${statusSuffix(ref)}`,
		"",
		metaLine(ref),
		""
	];
	lines.push(...annotationBlock(ref));
	lines.push(verificationLine(ref));
	if (ref.tags && ref.tags.length > 0) lines.push(`- tags: ${ref.tags.join(", ")}`);
	return [...lines, ""];
}
/** Human-readable mirror of the store. Deterministic: no wall-clock timestamps,
* so regenerating an unchanged store produces identical bytes. */
function renderAnnotated(state, quarantine) {
	const lines = ["# Reference library", ""];
	const quarantined = quarantine?.entries.length ?? 0;
	lines.push(`${String(state.references.length)} reference(s)` + (quarantined > 0 ? ` · ${String(quarantined)} in ⚠ quarantine` : "") + ` · updated ${state.updatedAt}`);
	lines.push("");
	for (const type of REF_TYPES) {
		const group = state.references.filter((ref) => ref.type === type);
		if (group.length === 0) continue;
		lines.push(`## ${TYPE_LABEL[type]}`, "");
		group.forEach((ref, index) => {
			lines.push(...entryBlock(ref, index + 1));
		});
	}
	if (state.references.length === 0) lines.push("_No verified references yet._", "");
	if (quarantine && quarantine.entries.length > 0) {
		lines.push("## ⚠ Quarantine (excluded from export)", "");
		lines.push("Verification did not pass the three-condition gate. These entries are kept for review and are **never** exported by default.", "");
		quarantine.entries.forEach((ref, index) => {
			lines.push(...entryBlock(ref, index + 1));
		});
	}
	return `${lines.join("\n").replace(/\n{3,}/gu, "\n\n").trimEnd()}\n`;
}
// src/store/io.ts
const REFS_DIRNAME = "refs";
function storePaths(workspace) {
	const dir = join(workspace, REFS_DIRNAME);
	return {
		dir,
		refs: join(dir, "refs.json"),
		quarantine: join(dir, "quarantine.json"),
		annotated: join(dir, "annotated.md"),
		exports: join(dir, "exports")
	};
}
function isRecord$1(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function str(value) {
	return typeof value === "string" && value.trim() !== "" ? value.trim() : void 0;
}
function isTrigger(value) {
	return value === "button" || value === "command" || value === "tool";
}
function num(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function authors(value) {
	if (!Array.isArray(value)) return [];
	const out = [];
	for (const item of value) {
		if (typeof item === "string" && item.trim() !== "") {
			const value = item.trim();
			const comma = value.indexOf(",");
			const family = comma > 0 ? value.slice(0, comma).trim() : "";
			const given = comma > 0 ? value.slice(comma + 1).trim() : "";
			if (family !== "" && given !== "") {
				out.push({
					family,
					given
				});
				continue;
			}
			out.push({ literal: value });
			continue;
		}
		if (!isRecord$1(item)) continue;
		const family = str(item["family"]);
		const given = str(item["given"]);
		const literal = str(item["literal"]);
		const sequence = num(item["sequence"]);
		if (!family && !given && !literal) continue;
		out.push({
			...family ? { family } : {},
			...given ? { given } : {},
			...literal ? { literal } : {},
			...sequence !== void 0 ? { sequence } : {}
		});
	}
	return out;
}
function normalizedTextKey(value) {
	return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}
function alternateStrings(value, primary = []) {
	if (!Array.isArray(value)) return void 0;
	const excluded = new Set(primary.map(normalizedTextKey));
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const item of value) {
		const text = str(item);
		if (text === void 0) continue;
		const key = normalizedTextKey(text);
		if (key === "" || excluded.has(key) || seen.has(key)) continue;
		seen.add(key);
		out.push(text);
	}
	return out.length === 0 ? void 0 : out;
}
function primaryAuthorTexts(value) {
	const out = [];
	for (const author of value) {
		const family = str(author.family);
		const given = str(author.given);
		const literal = str(author.literal);
		if (literal !== void 0) out.push(literal);
		if (family !== void 0 && given !== void 0) out.push(`${family}, ${given}`, `${given} ${family}`);
		else if (family !== void 0) out.push(family);
		else if (given !== void 0) out.push(given);
	}
	return out;
}
/**
* Identity fields, accepted in two shapes on purpose:
*   `{ identifiers: { doi } }`  — the stored shape, used by tools and stores
*   `{ doi, arxivId }`          — the flat shape `/refs save` documents and the
*                                 panel sends, because a human types one DOI
* Mapping the flat shape here (rather than at each call site) means a payload
* cannot lose its DOI on the way in: an identity-less record dedupes by title
* and silently merges with a different paper that shares the year.
*/
function identifiers(raw) {
	const nested = isRecord$1(raw["identifiers"]) ? raw["identifiers"] : {};
	const out = {};
	for (const [from, to] of [
		["doi", "doi"],
		["arxiv", "arxiv"],
		["arxivId", "arxiv"],
		["pmid", "pmid"],
		["pmcid", "pmcid"],
		["isbn", "isbn"],
		["lccn", "lccn"],
		["oclc", "oclc"],
		["openlibraryId", "openlibraryId"],
		["reportNumber", "reportNumber"]
	]) {
		if (out[to] !== void 0) continue;
		const text = str(nested[from]) ?? str(raw[from]);
		if (text === void 0) continue;
		const normalized = to === "pmid" ? text.replace(/\s+/gu, "") : to === "pmcid" ? text.replace(/\s+/gu, "").toUpperCase() : to === "lccn" ? text.trim().toLowerCase() : to === "oclc" ? text.trim() : to === "openlibraryId" ? text.trim().toUpperCase() : text;
		if (normalized) out[to] = normalized;
	}
	return out;
}
/** Fill in the mandatory envelope so writers never depend on caller hygiene. */
function coerceReference(raw, now) {
	if (!isRecord$1(raw)) return void 0;
	const title = str(raw["title"]);
	if (!title) return void 0;
	const type = REF_TYPES.includes(raw["type"]) ? raw["type"] : "journalArticle";
	const ids = identifiers(raw);
	const year = num(raw["year"]);
	const addedAt = str(raw["addedAt"]) ?? now;
	const containerTitle = str(raw["containerTitle"]);
	const storedAuthors = authors(raw["authors"]);
	const alternateTitles = alternateStrings(raw["alternateTitles"], [title]);
	const alternateContainers = alternateStrings(raw["alternateContainers"], containerTitle === void 0 ? [] : [containerTitle]);
	const alternateAuthors = alternateStrings(raw["alternateAuthors"], primaryAuthorTexts(storedAuthors));
	const base = {
		title,
		year,
		identifiers: ids
	};
	const provenance = isRecord$1(raw["provenance"]) ? {
		...str(raw["provenance"]["sessionId"]) ? { sessionId: str(raw["provenance"]["sessionId"]) } : {},
		...num(raw["provenance"]["seqStart"]) !== void 0 ? { seqStart: num(raw["provenance"]["seqStart"]) } : {},
		...num(raw["provenance"]["seqEnd"]) !== void 0 ? { seqEnd: num(raw["provenance"]["seqEnd"]) } : {},
		...str(raw["provenance"]["scope"]) ? { scope: str(raw["provenance"]["scope"]) } : {},
		...str(raw["provenance"]["capturedAt"]) ? { capturedAt: str(raw["provenance"]["capturedAt"]) } : {},
		...isTrigger(raw["provenance"]["trigger"]) ? { trigger: raw["provenance"]["trigger"] } : {}
	} : { capturedAt: addedAt };
	const verification = isRecord$1(raw["verification"]) ? raw["verification"] : { status: "manual" };
	return {
		id: str(raw["id"]) ?? referenceId(base),
		type,
		...str(raw["language"]) ? { language: str(raw["language"]) } : {},
		title,
		...containerTitle === void 0 ? {} : { containerTitle },
		...alternateTitles === void 0 ? {} : { alternateTitles },
		...alternateContainers === void 0 ? {} : { alternateContainers },
		authors: storedAuthors,
		...alternateAuthors === void 0 ? {} : { alternateAuthors },
		...year !== void 0 ? { year } : {},
		...str(raw["volume"]) ? { volume: str(raw["volume"]) } : {},
		...str(raw["issue"]) ? { issue: str(raw["issue"]) } : {},
		...str(raw["pages"]) ? { pages: str(raw["pages"]) } : {},
		...str(raw["publisher"]) ? { publisher: str(raw["publisher"]) } : {},
		...str(raw["publisherPlace"]) ? { publisherPlace: str(raw["publisherPlace"]) } : {},
		identifiers: ids,
		...str(raw["url"]) ? { url: str(raw["url"]) } : {},
		...str(raw["accessed"]) ? { accessed: str(raw["accessed"]) } : {},
		provenance: {
			capturedAt: addedAt,
			...provenance
		},
		verification,
		...isRecord$1(raw["annotation"]) ? { annotation: raw["annotation"] } : {},
		...Array.isArray(raw["tags"]) ? { tags: raw["tags"].filter((t) => typeof t === "string") } : {},
		...str(raw["bibtexKey"]) ? { bibtexKey: str(raw["bibtexKey"]) } : {},
		addedAt,
		updatedAt: str(raw["updatedAt"]) ?? addedAt
	};
}
async function exists(file) {
	try {
		await readFileAtomic(file);
		return true;
	} catch (error) {
		if (error.code === "ENOENT") return false;
		throw error;
	}
}
function stamp$1(now) {
	return now.replace(/[:.]/gu, "-");
}
async function readJson(file) {
	const text = await readFileAtomic(file);
	try {
		return JSON.parse(text);
	} catch (error) {
		throw new StoreError("corrupt-store", `${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
	}
}
async function writeMigrationBackup(source, destination) {
	const contents = await readFileAtomic(source);
	let path = destination;
	let suffix = 0;
	for (;;) {
		let handle;
		try {
			handle = await open(path, "wx");
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			suffix += 1;
			path = `${destination}.${String(suffix)}`;
			continue;
		}
		try {
			await handle.writeFile(contents, "utf8");
			await handle.sync();
		} finally {
			await handle.close();
		}
		return path;
	}
}
async function loadStore(workspace, options = {}) {
	const now = options.now ?? (/* @__PURE__ */ new Date()).toISOString();
	const paths = storePaths(workspace);
	if (!await exists(paths.refs)) return {
		state: emptyStore(now),
		migrated: false,
		dropped: 0
	};
	const raw = await readJson(paths.refs);
	const legacy = Array.isArray(raw);
	const record = isRecord$1(raw) ? raw : void 0;
	const version = legacy ? 0 : num(record?.["schemaVersion"]) ?? 0;
	if (version > 1) throw new StoreError("unsupported-schema", `refs.json has schemaVersion ${String(version)}; this build understands up to ${String(1)}. Upgrade dsh-refkeeper.`);
	const list = legacy ? raw : Array.isArray(record?.["references"]) ? record["references"] : void 0;
	if (!list) throw new StoreError("corrupt-store", "refs.json has neither an array nor a `references` array");
	const seen = /* @__PURE__ */ new Map();
	let dropped = 0;
	for (const item of list) {
		const ref = coerceReference(item, now);
		if (!ref) {
			dropped += 1;
			continue;
		}
		seen.set(ref.id, ref);
	}
	const state = {
		schemaVersion: 1,
		updatedAt: now,
		references: sortReferences([...seen.values()])
	};
	if (version === 1) return {
		state,
		migrated: false,
		dropped
	};
	let backupPath = `${paths.refs}.bak-${stamp$1(now)}`;
	try {
		if (options.backup) await options.backup(paths.refs, backupPath);
		else backupPath = await writeMigrationBackup(paths.refs, backupPath);
	} catch (error) {
		throw new StoreError("backup-failed", `refusing to migrate refs.json: backup to ${backupPath} failed (${error instanceof Error ? error.message : String(error)})`);
	}
	return {
		state,
		migrated: true,
		backupPath,
		dropped
	};
}
async function loadQuarantine(workspace, options = {}) {
	const now = options.now ?? (/* @__PURE__ */ new Date()).toISOString();
	const paths = storePaths(workspace);
	if (!await exists(paths.quarantine)) return emptyQuarantine(now);
	const raw = await readJson(paths.quarantine);
	const list = Array.isArray(raw) ? raw : isRecord$1(raw) && Array.isArray(raw["entries"]) ? raw["entries"] : void 0;
	if (!list) throw new StoreError("corrupt-store", "quarantine.json is not an array");
	const entries = [];
	for (const item of list) {
		const ref = coerceReference(item, now);
		if (ref) entries.push(ref);
	}
	return {
		schemaVersion: 1,
		updatedAt: now,
		entries
	};
}
function payload(updatedAt, key, list) {
	return `${JSON.stringify({
		schemaVersion: 1,
		updatedAt,
		[key]: list
	}, null, 2)}\n`;
}
async function writeStore(workspace, state) {
	const paths = storePaths(workspace);
	await writeFileAtomic(paths.refs, payload(state.updatedAt, "references", state.references));
	await writeFileAtomic(paths.annotated, renderAnnotated(state));
}
async function writeQuarantine(workspace, state) {
	await writeFileAtomic(storePaths(workspace).quarantine, payload(state.updatedAt, "entries", state.entries));
}
/** Append or replace one reference, holding both the in-process queue and the
* on-disk lock. Capacity is checked against the *main* table only. */
async function saveReference(workspace, input, options = {}) {
	const now = options.now ?? (/* @__PURE__ */ new Date()).toISOString();
	const max = options.max ?? 5e3;
	const paths = storePaths(workspace);
	return serialize(`store:${paths.dir}`, () => withStoreLock(paths.dir, async () => {
		const { state } = await loadStore(workspace, { now });
		const identity = referenceIdentityKey(input);
		const existing = state.references.find((ref) => referenceIdentityKey(ref) === identity);
		if (!existing && state.references.length >= max) throw new StoreError("capacity", `refs store holds ${String(state.references.length)} references (limit ${String(max)}); export and archive before adding more.`);
		const merged = existing ? {
			...input,
			id: existing.id,
			annotation: input.annotation ?? existing.annotation,
			addedAt: existing.addedAt,
			updatedAt: now
		} : {
			...input,
			addedAt: input.addedAt || now,
			updatedAt: now
		};
		const references = sortReferences([...state.references.filter((ref) => referenceIdentityKey(ref) !== identity), merged]);
		const next = {
			schemaVersion: 1,
			updatedAt: now,
			references
		};
		await writeStore(workspace, next);
		const quarantine = await loadQuarantine(workspace, { now });
		const remaining = quarantine.entries.filter((ref) => referenceIdentityKey(ref) !== identity);
		if (remaining.length !== quarantine.entries.length) await writeQuarantine(workspace, {
			schemaVersion: 1,
			updatedAt: now,
			entries: remaining
		});
		return {
			reference: merged,
			state: next,
			replaced: Boolean(existing)
		};
	}));
}
async function saveQuarantined(workspace, input, options = {}) {
	const now = options.now ?? (/* @__PURE__ */ new Date()).toISOString();
	const paths = storePaths(workspace);
	return serialize(`store:${paths.dir}`, () => withStoreLock(paths.dir, async () => {
		const [main, current] = await Promise.all([loadStore(workspace, { now }), loadQuarantine(workspace, { now })]);
		const identity = referenceIdentityKey(input);
		if (main.state.references.some((ref) => referenceIdentityKey(ref) === identity)) return {
			state: current,
			stored: false
		};
		const prior = current.entries.find((ref) => referenceIdentityKey(ref) === identity);
		const entries = [prior === void 0 ? input : {
			...input,
			verification: {
				...input.verification,
				reasons: [.../* @__PURE__ */ new Set([...input.verification.reasons ?? [], ...prior.verification.reasons ?? []])]
			}
		}, ...current.entries.filter((ref) => referenceIdentityKey(ref) !== identity)];
		const next = {
			schemaVersion: 1,
			updatedAt: now,
			entries
		};
		await writeQuarantine(workspace, next);
		return {
			state: next,
			stored: true
		};
	}));
}
/**
* Move selected quarantine rows into the main table under one process and disk lock.
* The main table is written before removing quarantine rows: an interrupted move
* can leave a duplicate, but never lose the only copy. Retrying deduplicates by id.
*/
async function promoteQuarantined(workspace, candidates, options = {}) {
	const now = options.now ?? (/* @__PURE__ */ new Date()).toISOString();
	const max = options.max ?? 5e3;
	const paths = storePaths(workspace);
	return serialize(`store:${paths.dir}`, () => withStoreLock(paths.dir, async () => {
		const [main, quarantine] = await Promise.all([loadStore(workspace, { now }), loadQuarantine(workspace, { now })]);
		const quarantineById = new Map(quarantine.entries.map((ref) => [ref.id, ref]));
		const selected = candidates.map((candidate) => quarantineById.get(candidate.id)).filter((ref) => ref !== void 0);
		const existingById = new Map(main.state.references.map((ref) => [ref.id, ref]));
		const incoming = selected.map((ref) => {
			const candidate = candidates.find((item) => item.id === ref.id) ?? ref;
			const previous = existingById.get(ref.id);
			return previous === void 0 ? candidate : {
				...candidate,
				annotation: candidate.annotation ?? previous.annotation
			};
		});
		const additions = incoming.filter((ref) => !existingById.has(ref.id));
		const replaced = incoming.length - additions.length;
		if (main.state.references.length + additions.length > max) throw new StoreError("capacity", `refs store holds ${String(main.state.references.length)} references (limit ${String(max)}); export and archive before promoting more.`);
		if (selected.length === 0) return {
			promoted: [],
			skipped: candidates.length,
			replaced: 0
		};
		const selectedIds = new Set(selected.map((ref) => ref.id));
		await writeStore(workspace, {
			schemaVersion: 1,
			updatedAt: now,
			references: sortReferences([...main.state.references.filter((ref) => !selectedIds.has(ref.id)), ...incoming])
		});
		await writeQuarantine(workspace, {
			schemaVersion: 1,
			updatedAt: now,
			entries: quarantine.entries.filter((ref) => !selectedIds.has(ref.id))
		});
		return {
			promoted: incoming,
			skipped: candidates.length - selected.length,
			replaced
		};
	}));
}
// src/host/capture-batch.ts
const BATCH_FILENAME = "last-capture.json";
function batchPath(workspace) {
	return join(storePaths(workspace).dir, BATCH_FILENAME);
}
/** Never throws: a missing or corrupt batch must not break capture. */
async function readBatch(workspace) {
	let raw;
	try {
		raw = await readFileAtomic(batchPath(workspace));
	} catch {
		return;
	}
	try {
		return normalizeBatch(JSON.parse(raw));
	} catch {
		return;
	}
}
/** Persist the batch and propagate failures for a visible host notice. */
async function writeBatch(workspace, batch) {
	const dir = storePaths(workspace).dir;
	await withStoreLock(dir, async () => {
		await writeFileAtomic(batchPath(workspace), `${JSON.stringify(batch, null, 2)}\n`);
	});
	return true;
}
// src/core/panel.ts
/** Line prefix for "the default export folder changed" (or was reported). */
const DIR_MARKER = "refkeeper-dir:";
const REGISTRY_SETTINGS_MARKER = "refkeeper-settings:";
function encodeDir(setting) {
	return `${DIR_MARKER} ${JSON.stringify(setting)}`;
}
function encodeRegistrySettings(snapshot) {
	return `${REGISTRY_SETTINGS_MARKER} ${JSON.stringify(snapshot)}`;
}
// src/host/store-command.ts
const STORE_USAGE = [
	"usage:",
	"  /refs save {\"title\":\"…\",\"doi\":\"…\",\"year\":2024,…}   verify, then store",
	"  /refs save --payload=<base64url(json)>             lossless, any characters",
	"  /refs save --json='{…}'                            same, but the shell-style",
	"                                                    tokenizer eats the quotes",
	"  /refs list [--limit=N] [--quarantine]              inspect the library",
	"  /refs edit --id=<id> --payload=<base64url(json)>   correct one entry's fields",
	"  /refs enrich [--quarantine]                        refill missing fields from registries",
	"  /refs promote [--ids=<payload>] [--manual --reason=<text>]  reverify and move entries",
	"  /refs remove <id|doi|arxiv>... [--quarantine]      delete specific entries",
	"  /refs remove --all --yes [--quarantine]            empty the table",
	"  /refs export [--format=bibtex|bbt-bibtex|ris|csl-json|zotero-csl|gbt-7714|apa|ieee|citation-macro|citation-macro-word|both] [--citekey=legacy|better-bibtex|unicode]",
	"  /refs export [--ids=id,id] [--choose-dir] [--all]  panel tick-box selection",
	"  /refs export [--format=gbt-7714] [--cite-text=\"<body>\"]  number by citation order",
	"  /refs dir [--set=<base64url(path)>|--clear]         default export folder",
	"  /refs settings [--payload=<base64url(json)>]         registry endpoints/privacy",
	"  /refs audit [--text=\"<body>\"] [--no-uncited] [--json] read-only audit report",
	"export defaults to the references captured by the last `/refs capture --save`;",
	"add --all to export the whole library instead. Without --out, files go to the",
	"folder set by `/refs dir --set=…`, else to refs/exports/ in the workspace.",
	"",
	"Only `verified` references enter the main table; everything else lands in",
	"refs/quarantine.json and is excluded from export unless --include-quarantine."
].join("\n");
/**
* Every subcommand `/refs` routes to this module. Exported so the command
* handler in `index.ts` cannot drift from the parser: a subcommand accepted
* here but missing from that routing list reaches `runRefsCommand` and is
* reported as `unknown subcommand`, which is exactly what happened to `dir`.
*/
const STORE_SUBCOMMANDS = [
	"save",
	"export",
	"list",
	"remove",
	"edit",
	"enrich",
	"dir",
	"settings",
	"promote",
	"audit"
];
function isStoreSubcommand(value) {
	return STORE_SUBCOMMANDS.includes(value);
}
function tokenize(raw) {
	const tokens = [];
	let current = "";
	let quote;
	for (const char of raw) {
		if (quote) {
			if (char === quote) quote = void 0;
			else current += char;
			continue;
		}
		if (char === "\"" || char === "'") {
			quote = char;
			continue;
		}
		if (/\s/u.test(char)) {
			if (current !== "") {
				tokens.push(current);
				current = "";
			}
			continue;
		}
		current += char;
	}
	if (current !== "") tokens.push(current);
	return tokens;
}
/** Decode the panel's base64url id list; reference ids may carry spaces and quotes. */
function decodeIdsPayload(payload) {
	try {
		const text = Buffer.from(payload, "base64url").toString("utf8");
		const parsed = JSON.parse(text);
		if (!Array.isArray(parsed)) return { error: "--ids expects a JSON array of reference ids" };
		const ids = [];
		for (const item of parsed) {
			if (typeof item !== "string" || item === "") return { error: "--ids expects a JSON array of reference ids" };
			ids.push(item);
		}
		if (ids.length === 0) return { error: "--ids needs at least one reference id" };
		return ids;
	} catch {
		return { error: "--ids payload is not valid base64url-encoded JSON" };
	}
}
/**
* A reason typed by a person contains spaces, so the panel sends it through
* `encodeFlag` like every other free text. The host still accepts a bare value
* for the slash command: anything that is not base64url-encoded JSON stays as
* written.
*/
function decodeTextPayload(value) {
	if (value === "") return "";
	try {
		const text = Buffer.from(value, "base64url").toString("utf8");
		if (!text.startsWith("\"")) return value;
		const parsed = JSON.parse(text);
		return typeof parsed === "string" ? parsed : value;
	} catch {
		return value;
	}
}
function parseStoreCommand(raw) {
	const trimmed = raw.trim();
	const sub = /^([a-z]+)/u.exec(trimmed)?.[1] ?? "";
	if (!isStoreSubcommand(sub)) return { error: `unknown subcommand "${sub === "" ? "(empty)" : sub}"` };
	const tokens = tokenize(trimmed.slice(sub.length).trim());
	const out = {
		sub,
		payload: "",
		json: "",
		format: "both",
		formats: [],
		out: "",
		limit: 10,
		quarantine: false,
		includeQuarantine: false,
		chooseDir: false,
		dirChoose: false,
		dirClear: false,
		dirPath: "",
		targets: [],
		ids: [],
		all: false,
		yes: false,
		manual: false,
		reason: "",
		text: "",
		hasText: false,
		citationText: "",
		noUncited: false,
		jsonOutput: false,
		locale: "zh"
	};
	const targets = [];
	let hasExplicitFormat = false;
	for (let tokenIndex = 0; tokenIndex < tokens.length; tokenIndex += 1) {
		const token = tokens[tokenIndex] ?? "";
		if (token === "--text") {
			if (sub !== "audit") return { error: "--text is valid only for audit" };
			const text = tokens[tokenIndex + 1];
			if (text === void 0) return { error: "--text needs a quoted body" };
			out.text = text;
			out.hasText = true;
			tokenIndex += 1;
			continue;
		}
		const text = /^--text=(.*)$/u.exec(token);
		if (text) {
			if (sub !== "audit") return { error: "--text is valid only for audit" };
			out.text = text[1] ?? "";
			out.hasText = true;
			continue;
		}
		if (token === "--no-uncited") {
			if (sub !== "audit") return { error: "--no-uncited is valid only for audit" };
			out.noUncited = true;
			continue;
		}
		if (token === "--json") {
			if (sub !== "audit") return { error: "--json is valid only for audit" };
			out.jsonOutput = true;
			continue;
		}
		const locale = /^--locale=(.*)$/u.exec(token);
		if (locale) {
			if (sub !== "audit") return { error: "--locale is valid only for audit" };
			if (locale[1] !== "zh" && locale[1] !== "en") return { error: "--locale must be zh or en" };
			out.locale = locale[1];
			continue;
		}
		if (token === "--quarantine") {
			out.quarantine = true;
			continue;
		}
		if (token === "--include-quarantine") {
			out.includeQuarantine = true;
			continue;
		}
		if (token === "--choose-dir") {
			out.chooseDir = true;
			continue;
		}
		if (token === "--choose") {
			out.dirChoose = true;
			continue;
		}
		if (token === "--clear") {
			out.dirClear = true;
			continue;
		}
		const dirPath = /^--set=(.*)$/u.exec(token);
		if (dirPath) {
			out.dirPath = dirPath[1] ?? "";
			continue;
		}
		if (token === "--all") {
			out.all = true;
			continue;
		}
		if (token === "--yes") {
			out.yes = true;
			continue;
		}
		if (token === "--manual") {
			out.manual = true;
			continue;
		}
		const reason = /^--reason=(.*)$/u.exec(token);
		if (reason) {
			out.reason = reason[1] ?? "";
			continue;
		}
		const payload = /^--payload=(.*)$/u.exec(token);
		if (payload) {
			out.payload = payload[1] ?? "";
			continue;
		}
		const json = /^--json=(.*)$/u.exec(token);
		if (json) {
			out.json = json[1] ?? "";
			continue;
		}
		if (token.startsWith("--citekey=")) {
			if (sub !== "export") return { error: "--citekey is valid only for export" };
			const strategy = /^--citekey=(legacy|better-bibtex|unicode)$/u.exec(token)?.[1];
			if (strategy === void 0) return { error: "--citekey must be legacy, better-bibtex, or unicode" };
			out.citekeyStrategy = strategy;
			continue;
		}
		const format = /^--format=(bibtex|ris|csl-json|zotero-csl|bbt-bibtex|gbt-7714|apa|ieee|citation-macro|citation-macro-word|both)$/u.exec(token);
		if (format) {
			const requestedFormat = format[1];
			if (requestedFormat === "both") {
				if (hasExplicitFormat) return { error: "--format=both cannot be combined with other --format values" };
				out.format = "both";
				out.formats = [];
			} else {
				if (hasExplicitFormat && out.format === "both") return { error: "--format=both cannot be combined with other --format values" };
				const formats = [.../* @__PURE__ */ new Set([...out.formats, requestedFormat])];
				out.formats = formats;
				out.format = formats[0] ?? requestedFormat;
			}
			hasExplicitFormat = true;
			continue;
		}
		const citeText = /^--cite-text=(.*)$/u.exec(token);
		if (citeText) {
			if (sub !== "export") return { error: "--cite-text is valid only for export" };
			out.citationText = decodeTextPayload(citeText[1] ?? "");
			continue;
		}
		if (token === "--cite-text") {
			if (sub !== "export") return { error: "--cite-text is valid only for export" };
			const value = tokens[tokenIndex + 1];
			if (value === void 0) return { error: "--cite-text needs a value" };
			out.citationText = decodeTextPayload(value);
			tokenIndex += 1;
			continue;
		}
		const outPath = /^--out=(.+)$/u.exec(token);
		if (outPath) {
			out.out = outPath[1] ?? "";
			continue;
		}
		const limit = /^--limit=(\d+)$/u.exec(token);
		if (limit) {
			out.limit = Number(limit[1]);
			continue;
		}
		const editId = /^--id=(.+)$/u.exec(token);
		if (editId) {
			out.targets = [editId[1] ?? ""];
			targets.push(editId[1] ?? "");
			continue;
		}
		const ids = /^--ids=(.*)$/u.exec(token);
		if (ids) {
			const decoded = decodeIdsPayload(ids[1] ?? "");
			if (!Array.isArray(decoded)) return decoded;
			out.ids = decoded;
			continue;
		}
		if (token.startsWith("--")) return { error: `unknown option "${token}"` };
		if (sub === "remove") {
			targets.push(token);
			continue;
		}
		if (sub === "save" && out.json === "") {
			out.json = token;
			continue;
		}
		return { error: `unexpected argument "${token}"` };
	}
	out.targets = targets;
	if (sub === "settings") {
		if (tokens.length === 0) return out;
		if (tokens.length !== 1 || !tokens[0]?.startsWith("--payload=") || out.payload === "") return { error: "settings takes no arguments or one --payload=<base64url(json)>" };
		return out;
	}
	if (sub === "audit") {
		if (out.noUncited && !out.hasText) return { error: "--no-uncited requires --text" };
		if (out.payload !== "" || out.json !== "" || out.format !== "both" || out.formats.length > 0 || out.out !== "" || out.quarantine || out.includeQuarantine || out.chooseDir || out.dirChoose || out.dirClear || out.dirPath !== "" || out.targets.length > 0 || out.ids.length > 0 || out.all || out.yes || out.manual || out.reason !== "") return { error: "audit takes only --text, --no-uncited, --json and --locale=zh|en" };
		return out;
	}
	if (out.hasText || out.noUncited || out.jsonOutput || out.locale !== "zh") return { error: "--text, --no-uncited, --json and --locale are valid only for audit" };
	if (sub === "save" && out.payload === "" && out.json === "") return { error: "save needs a JSON payload (--payload=<base64url> or --json=<json>)" };
	if (sub === "export" && out.out !== "" && out.formats.length > 1) return { error: "--out cannot be combined with multiple --format values" };
	if (sub === "export" && out.format === "both" && out.out !== "") return { error: "--out needs a single --format; both formats write two files" };
	if (sub === "export" && out.citationText !== "") {
		if (!formatsForExport({
			format: out.format,
			formats: out.formats
		}).some((format) => format === "gbt-7714" || format === "apa" || format === "ieee" || format === "citation-macro" || format === "citation-macro-word")) return { error: "--cite-text needs a reference-list or citation-macro format" };
	}
	if (out.chooseDir && sub !== "export") return { error: "--choose-dir is valid only for export" };
	if (out.chooseDir && out.out !== "") return { error: "--choose-dir cannot be combined with --out" };
	if (out.ids.length > 0 && sub !== "export" && sub !== "edit" && sub !== "promote") return { error: "--ids is valid only for export, edit or promote" };
	if (out.ids.length > 0 && out.all) return { error: "--ids cannot be combined with --all" };
	if ((out.dirChoose || out.dirClear || out.dirPath !== "") && sub !== "dir") return { error: "--choose, --set and --clear are valid only for dir" };
	if (sub === "dir") {
		if ([
			out.dirChoose,
			out.dirClear,
			out.dirPath !== ""
		].filter(Boolean).length > 1) return { error: "dir takes only one of --choose, --set or --clear" };
		if (out.all || out.ids.length > 0 || targets.length > 0 || out.payload !== "" || out.json !== "" || out.out !== "" || out.chooseDir || out.quarantine || out.includeQuarantine || out.yes) return { error: "dir takes only --set, --choose or --clear" };
		return out;
	}
	if (sub === "remove") {
		if (out.all && targets.length > 0) return { error: "--all cannot be combined with explicit ids" };
		if (!out.all && targets.length === 0) return { error: "remove needs at least one id, DOI or arXiv id (or --all --yes)" };
		if (out.all && !out.yes) return { error: "remove --all deletes every entry; add --yes to confirm" };
		return out;
	}
	if (sub === "edit") {
		const chosen = targets.length > 0 ? targets : [...out.ids];
		if (chosen.length !== 1) return { error: "edit needs exactly one reference id (--id=<id> or --ids=<payload>)" };
		if (out.payload === "") return { error: "edit needs --payload=<base64url(json)> with the fields to change" };
		if (out.all || out.quarantine) return { error: "edit takes a single reference; no --all or --quarantine" };
		out.targets = chosen;
		return out;
	}
	if (sub === "enrich") {
		if (out.all || out.ids.length > 0 || targets.length > 0 || out.payload !== "" || out.out !== "" || out.chooseDir) return { error: "enrich takes no arguments besides --quarantine" };
		return out;
	}
	if (sub === "promote") {
		if (out.manual !== (out.reason !== "")) return { error: "promote --manual requires a non-empty --reason=<text>; --reason is valid only with --manual" };
		if (out.all || targets.length > 0 || out.payload !== "" || out.json !== "" || out.out !== "" || out.quarantine || out.includeQuarantine || out.yes) return { error: "promote takes only --ids, --manual and --reason=<text>" };
		return out;
	}
	if (out.manual || out.reason !== "") return { error: "--manual and --reason are valid only for promote" };
	if (out.yes) return { error: "--yes is valid only for remove --all" };
	if (out.all && sub !== "export") return { error: "--all is valid only for export or remove" };
	if (out.limit < 1 || out.limit > 500) return { error: "--limit must be between 1 and 500" };
	return out;
}
function verificationClaimOf(ref) {
	return {
		title: ref.title,
		...ref.alternateTitles === void 0 ? {} : { alternateTitles: ref.alternateTitles },
		...ref.alternateAuthors === void 0 ? {} : { alternateAuthors: ref.alternateAuthors },
		authors: ref.authors.map((author) => author.family ?? author.literal ?? "").filter((name) => name !== ""),
		year: ref.year,
		doi: ref.identifiers.doi,
		arxivId: ref.identifiers.arxiv,
		isbn: ref.identifiers.isbn,
		reportNumber: ref.identifiers.reportNumber,
		pmid: ref.identifiers.pmid,
		pmcid: ref.identifiers.pmcid
	};
}
function reportReasons(report) {
	return Array.isArray(report.reasons) ? report.reasons.filter((reason) => typeof reason === "string") : [];
}
function verificationOf(ref, report, now) {
	const reasons = reportReasons(report);
	const titleScore = report.title?.score;
	const firstAuthorPass = report.firstAuthor?.pass;
	const sources = Array.isArray(report.sources) ? report.sources : [];
	return {
		status: report.status,
		checkedAt: now,
		...typeof report.passed === "number" ? { passed: report.passed } : {},
		checks: {
			...typeof titleScore === "number" ? { title: titleScore >= 0 ? titleScore : 0 } : {},
			...typeof firstAuthorPass === "boolean" ? { firstAuthor: firstAuthorPass } : {}
		},
		sources,
		reasons,
		...report.partial ? { note: "partial: at least one source errored or timed out" } : {}
	};
}
const REVERIFICATION_REASON_PREFIX = "refkeeper-latest-verification-reasons:";
async function refreshFailedQuarantineVerifications(workspace, failures, now) {
	if (failures.length === 0) return;
	const reportsById = new Map(failures.map(({ reference, report }) => [reference.id, report]));
	await withStoreLock(storePaths(workspace).dir, async () => {
		const quarantine = await loadQuarantine(workspace, { now });
		let changed = false;
		const entries = quarantine.entries.map((reference) => {
			const report = reportsById.get(reference.id);
			if (report === void 0) return reference;
			changed = true;
			const verification = verificationOf(reference, report, now);
			const reasons = reportReasons(report);
			const detail = reasons.length > 0 ? reasons.join("; ") : `status ${report.status}`;
			const note = verification.note === void 0 ? `re-verification failed: ${detail}` : `${verification.note}; re-verification failed: ${detail}`;
			return {
				...reference,
				verification: {
					...verification,
					note
				}
			};
		});
		if (changed) await writeQuarantine(workspace, {
			...quarantine,
			entries
		});
	});
}
async function batchWithLatestVerificationReasons(workspace, failures) {
	if (failures.length === 0) return void 0;
	const batch = await readBatch(workspace);
	if (batch === void 0) return void 0;
	const reasonsById = new Map(failures.map(({ reference, report }) => {
		const reasons = reportReasons(report);
		return [reference.id, reasons.length > 0 ? reasons.join("; ") : `status ${report.status}`];
	}));
	let changed = false;
	const entries = batch.entries.map((entry) => {
		if (entry.id === void 0) return entry;
		const reason = reasonsById.get(entry.id);
		if (reason === void 0) return entry;
		changed = true;
		return {
			...entry,
			reason: `${REVERIFICATION_REASON_PREFIX}${reason}`
		};
	});
	return changed ? encodeBatch({
		...batch,
		entries
	}) : void 0;
}
function insideWorkspace(workspace, target) {
	const root = resolve(workspace);
	const full = resolve(root, target);
	if (full !== root && !full.startsWith(root + sep)) throw new StoreError("invalid-reference", `refusing to write outside the workspace: ${target}`);
	return full;
}
function stamp(now) {
	const date = new Date(now);
	const pad = (value) => String(value).padStart(2, "0");
	return `${String(date.getUTCFullYear())}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}`;
}
function buildReference(payload, deps, now) {
	const base = coerceReference(payload, now);
	if (!base) throw new StoreError("invalid-reference", "payload needs at least a non-empty `title`");
	const provenance = {
		...base.provenance,
		trigger: base.provenance.trigger ?? "command",
		capturedAt: base.provenance.capturedAt || now
	};
	return {
		...base,
		id: referenceId(base),
		provenance,
		addedAt: base.addedAt || now,
		updatedAt: now
	};
}
/** Verify then persist one payload. Shared by `/refs save` and `ref_save`. */
async function saveFromPayload(payload, deps) {
	const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
	let ref;
	try {
		ref = buildReference(payload, deps, now);
	} catch (error) {
		return {
			kind: "error",
			text: error instanceof Error ? error.message : String(error)
		};
	}
	let report;
	if (deps.verify && deps.privateMode !== true) report = await deps.verify(ref);
	if ((report?.status ?? (deps.allowManualConfirm ? "manual" : void 0)) === void 0) return {
		kind: "error",
		text: "no verifier available on this host: pass --verify support, or enable manual confirmation (default off)."
	};
	const verification = report !== void 0 ? verificationOf(ref, report, now) : {
		status: "manual",
		checkedAt: now,
		note: deps.privateMode === true ? "stored without registry verification (private mode; not verified)" : "stored without registry verification (manual confirmation)"
	};
	const stored = {
		...ref,
		verification
	};
	const accepted = verification.status === "verified" || verification.status === "manual";
	try {
		if (accepted) {
			const outcome = await saveReference(deps.workspace, stored, { now });
			return {
				kind: "success",
				status: verification.status,
				id: stored.id,
				quarantined: false,
				reference: stored,
				count: outcome.state.references.length,
				text: [
					`${outcome.replaced ? "updated" : "saved"} ${stored.id} → refs/refs.json`,
					`verification: ${verification.status}${verification.passed !== void 0 ? ` ${String(verification.passed)}/3` : ""}`,
					...deps.privateMode === true ? ["not verified: private mode prevented registry requests."] : [],
					`library: ${String(outcome.state.references.length)} reference(s)`
				].join("\n")
			};
		}
		const next = await saveQuarantined(deps.workspace, stored, { now });
		if (!next.stored) return {
			kind: "success",
			status: verification.status,
			id: stored.id,
			quarantined: false,
			reference: stored,
			reason: "already in the library",
			count: next.state.entries.length,
			text: [
				`already in the library ${stored.id}; nothing added to refs/quarantine.json`,
				`verification: ${verification.status}${verification.passed !== void 0 ? ` ${String(verification.passed)}/3` : ""}`,
				...deps.privateMode === true ? ["not verified: private mode prevented registry requests."] : [],
				"This work is in refs/refs.json under an equivalent identity, so no ⚠ copy was created."
			].join("\n")
		};
		return {
			kind: "success",
			status: verification.status,
			id: stored.id,
			quarantined: true,
			reference: stored,
			count: next.state.entries.length,
			text: [
				`⚠ quarantined ${stored.id} → refs/quarantine.json`,
				`verification: ${verification.status}${verification.passed !== void 0 ? ` ${String(verification.passed)}/3` : ""}${verification.reasons && verification.reasons.length > 0 ? ` · ${verification.reasons.join(", ")}` : ""}`,
				KEPT_OUT,
				`quarantine: ${String(next.state.entries.length)} entr${next.state.entries.length === 1 ? "y" : "ies"}`
			].join("\n")
		};
	} catch (error) {
		return {
			kind: "error",
			text: error instanceof Error ? `${error.name}: ${error.message}` : String(error)
		};
	}
}
const KEPT_OUT = "Kept out of the main table; it is not exported unless you pass --include-quarantine.";
/** Decode the base64url payload written by the composer panel. */
function decodePayload(encoded) {
	const base64 = encoded.replace(/-/gu, "+").replace(/_/gu, "/");
	const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
	return Buffer.from(padded, "base64").toString("utf8");
}
async function runSave(parsed, deps) {
	let payload;
	try {
		payload = JSON.parse(parsed.payload === "" ? parsed.json : decodePayload(parsed.payload));
	} catch (error) {
		return {
			kind: "error",
			text: `save payload is not JSON: ${error instanceof Error ? error.message : String(error)}`
		};
	}
	return await saveFromPayload(payload, deps);
}
function settingsPath(workspace) {
	return join(storePaths(workspace).dir, "settings.json");
}
async function readSettingsState(workspace) {
	let text;
	try {
		text = await readFile(settingsPath(workspace), "utf8");
	} catch (error) {
		const missing = typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
		const defaults = normalizeRegistrySettings({});
		return missing ? {
			settings: {},
			registry: defaults
		} : {
			settings: {},
			registry: {
				...defaults,
				warnings: ["settings-read-error"]
			}
		};
	}
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return {
			settings: {},
			registry: {
				...normalizeRegistrySettings({}),
				warnings: ["invalid-settings-json"]
			}
		};
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {
		settings: {},
		registry: {
			...normalizeRegistrySettings({}),
			warnings: ["invalid-settings-shape"]
		}
	};
	const record = parsed;
	const normalized = normalizeRegistrySettings(record);
	const dir = record.defaultExportDir;
	return {
		settings: {
			...typeof dir === "string" && dir !== "" ? { defaultExportDir: dir } : {},
			...Object.prototype.hasOwnProperty.call(record, "registryBaseUrls") ? { registryBaseUrls: normalized.settings.registryBaseUrls } : {},
			...Object.prototype.hasOwnProperty.call(record, "mailto") ? { mailto: normalized.settings.mailto } : {},
			...Object.prototype.hasOwnProperty.call(record, "privateMode") ? { privateMode: normalized.settings.privateMode } : {},
			...Object.prototype.hasOwnProperty.call(record, "citekeyStrategy") ? { citekeyStrategy: normalized.settings.citekeyStrategy } : {}
		},
		registry: normalized
	};
}
async function readSettings(workspace) {
	return (await readSettingsState(workspace)).settings;
}
/** Load persisted settings for an MCP/export entrypoint without loading references. */
async function readStoreSettings(libraryDir) {
	return (await readSettingsState(libraryDir)).settings;
}
async function readRegistrySettings(workspace) {
	return (await readSettingsState(workspace)).registry;
}
function registrySettingsText(snapshot) {
	return [
		snapshot.settings.privateMode ? "private mode: enabled; registry requests are disabled, and captures are manual/not verified." : "private mode: disabled; verification may contact the configured registries.",
		`mailto: ${snapshot.settings.mailto || "(not set)"}`,
		`citekey strategy: ${snapshot.settings.citekeyStrategy}`,
		...REGISTRY_IDS.map((id) => `${id}: ${snapshot.settings.registryBaseUrls[id]} (${snapshot.customRegistryIds.includes(id) ? "custom" : "default"})`),
		...snapshot.warnings.map((warning) => `warning: ${warning}; invalid values were ignored.`)
	];
}
async function runRegistrySettingsCommand(payload, workspace) {
	const current = await readSettingsState(workspace);
	let input = {};
	if (payload !== "") try {
		const decoded = JSON.parse(decodePayload(payload));
		if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) return {
			kind: "error",
			text: "settings payload must be a JSON object"
		};
		input = decoded;
	} catch {
		return {
			kind: "error",
			text: "settings payload is not valid base64url-encoded JSON"
		};
	}
	const inputHas = (key) => Object.prototype.hasOwnProperty.call(input, key);
	const rawBases = input.registryBaseUrls;
	const inputBases = typeof rawBases === "object" && rawBases !== null && !Array.isArray(rawBases) ? rawBases : {};
	const warnings = [...current.registry.warnings];
	if (inputHas("registryBaseUrls") && (typeof rawBases !== "object" || rawBases === null || Array.isArray(rawBases))) warnings.push("invalid-registry-base-urls");
	const normalized = normalizeRegistrySettings({
		registryBaseUrls: {
			...current.registry.settings.registryBaseUrls,
			...inputBases
		},
		mailto: inputHas("mailto") ? input.mailto : current.registry.settings.mailto,
		privateMode: inputHas("privateMode") ? input.privateMode : current.registry.settings.privateMode,
		citekeyStrategy: inputHas("citekeyStrategy") ? input.citekeyStrategy : current.registry.settings.citekeyStrategy
	});
	const snapshot = {
		...normalized,
		warnings: [.../* @__PURE__ */ new Set([...warnings, ...normalized.warnings])]
	};
	if (payload !== "") await writeSettings(workspace, {
		...current.settings,
		...normalized.settings
	});
	return {
		kind: "success",
		text: [
			payload === "" ? "registry settings loaded." : "registry settings saved.",
			...registrySettingsText(snapshot),
			encodeRegistrySettings(snapshot)
		].join("\n")
	};
}
function withoutDefaultExportDir(settings) {
	return {
		...settings.registryBaseUrls === void 0 ? {} : { registryBaseUrls: settings.registryBaseUrls },
		...settings.mailto === void 0 ? {} : { mailto: settings.mailto },
		...settings.privateMode === void 0 ? {} : { privateMode: settings.privateMode },
		...settings.citekeyStrategy === void 0 ? {} : { citekeyStrategy: settings.citekeyStrategy }
	};
}
async function writeSettings(workspace, settings) {
	await mkdir(storePaths(workspace).dir, { recursive: true });
	await writeFileAtomic(settingsPath(workspace), `${JSON.stringify(settings, null, 2)}\n`);
}
async function resolveExportScope(workspace, includeQuarantine, all, now, ids = []) {
	const main = [...(await loadStore(workspace, { now })).state.references];
	const quarantine = await loadQuarantine(workspace, { now });
	const dedupe = (items) => {
		const seen = /* @__PURE__ */ new Set();
		const kept = [];
		let duplicates = 0;
		for (const ref of items) {
			const key = referenceIdentityKey(ref);
			if (seen.has(key)) {
				duplicates += 1;
				continue;
			}
			seen.add(key);
			kept.push(ref);
		}
		return {
			refs: kept,
			duplicates
		};
	};
	if (ids.length > 0) {
		const wanted = new Set(ids);
		const rawPool = [...main, ...quarantine.entries];
		const selectedKeys = new Set(rawPool.filter((ref) => wanted.has(ref.id)).map(referenceIdentityKey));
		const pool = dedupe(rawPool).refs;
		const refs = pool.filter((ref) => selectedKeys.has(referenceIdentityKey(ref)));
		const quarantined = refs.filter((ref) => quarantine.entries.some((entry) => entry.id === ref.id)).length;
		return {
			refs,
			total: pool.length,
			quarantined,
			duplicates: main.length + quarantine.entries.length - pool.length,
			label: "your selection"
		};
	}
	const { refs: uniqueRefs, duplicates } = dedupe(includeQuarantine ? [...main, ...quarantine.entries] : main);
	let refs = uniqueRefs;
	const quarantined = refs.filter((ref) => quarantine.entries.some((entry) => entry.id === ref.id)).length;
	const total = refs.length;
	if (all) return {
		refs,
		total,
		quarantined,
		duplicates,
		label: "whole library"
	};
	const batch = await readBatch(workspace);
	if (batch === void 0) return {
		refs,
		total,
		quarantined,
		duplicates,
		label: "whole library (no capture recorded yet)"
	};
	const selected = new Set(exportableOf(batch, includeQuarantine));
	const picked = refs.filter((ref) => selected.has(ref.id));
	if (picked.length === 0) return {
		refs: [],
		total,
		quarantined,
		duplicates,
		label: "the last capture stored nothing exportable; use --all to export the library"
	};
	return {
		refs: picked,
		total,
		quarantined,
		duplicates,
		label: "the last capture"
	};
}
function formatsForExport(options) {
	return options.formats !== void 0 && options.formats.length > 0 ? [...options.formats] : options.format === "both" ? ["bibtex", "ris"] : [options.format];
}
function citekeyStrategyForExport(options, format, savedStrategy) {
	const formatDefault = format === "citation-macro" || format === "citation-macro-word" || format === "zotero-csl" ? "unicode" : "legacy";
	return options.citekeyStrategy ?? savedStrategy ?? formatDefault;
}
/**
* Two exports inside the same minute would otherwise write the same
* `refs-<stamp>.bib`, and the sandbox refuses to replace a file it was not
* asked to overwrite. Number the later ones instead of failing.
*/
function freeName(dir, stem, ext, taken) {
	for (let n = 1; n <= 99; n += 1) {
		const path = join(dir, n === 1 ? `${stem}.${ext}` : `${stem}-${String(n)}.${ext}`);
		if (!taken(path)) return path;
	}
	return join(dir, `${stem}-${String(Date.now())}.${ext}`);
}
/**
* The sandbox refuses to replace an existing file unless the caller read it
* first; a same-minute second export trips exactly that error.
*/
function isOverwriteRefusal(error) {
	const message = error instanceof Error ? error.message : String(error);
	return /cannot overwrite existing|already exists|EEXIST/i.test(message);
}
/** Render and write the library. Shared by `/refs export` and `ref_export`. */
async function exportLibrary(options, deps) {
	const parsed = {
		format: options.format,
		out: options.out ?? "",
		includeQuarantine: options.includeQuarantine ?? false,
		citationText: options.citationText ?? ""
	};
	const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
	const settings = await readStoreSettings(deps.workspace);
	if (parsed.out === "" && deps.fs !== void 0) {
		if (settings.defaultExportDir !== void 0) return await exportToChosenDirectory({
			format: options.format,
			formats: options.formats,
			citekeyStrategy: options.citekeyStrategy,
			includeQuarantine: parsed.includeQuarantine,
			all: options.all ?? false,
			ids: options.ids ?? [],
			citationText: parsed.citationText
		}, deps, settings.defaultExportDir);
	}
	storePaths(deps.workspace);
	const scope = await resolveExportScope(deps.workspace, parsed.includeQuarantine, options.all ?? false, now, options.ids ?? []);
	const refs = [...scope.refs];
	const quarantined = scope.quarantined;
	if (refs.length === 0) {
		if (scope.label.startsWith("the last capture stored nothing exportable")) return {
			kind: "success",
			text: "nothing from the last capture is still in the library, so there is nothing to export for it; `/refs export --all` writes the whole library."
		};
		return {
			kind: "success",
			text: parsed.includeQuarantine ? "library and quarantine are empty — nothing to export yet." : "library is empty — nothing to export yet. Capture references (panel 捕获文献, or the model's ref_save); ⚠ entries need --include-quarantine."
		};
	}
	const formats = formatsForExport({
		format: parsed.format,
		formats: options.formats
	});
	const written = [];
	const stem = `refs-${stamp(now)}`;
	for (const format of formats) {
		const target = parsed.out !== "" ? parsed.out : freeName(join("refs", "exports"), stem, EXPORT_EXTENSIONS[format], (candidate) => existsSync(insideWorkspace(deps.workspace, candidate)));
		const full = insideWorkspace(deps.workspace, target);
		const text = renderExport(format, refs, citekeyStrategyForExport(options, format, settings.citekeyStrategy), { citationText: parsed.citationText });
		await writeFileAtomic(full, text);
		written.push(`${full} (${String(Buffer.byteLength(text, "utf8"))} B)`);
	}
	return {
		kind: "success",
		text: [
			`exported ${String(refs.length)} of ${String(scope.total)} reference(s) — ${scope.label}${quarantined > 0 ? `, including ${String(quarantined)} quarantined` : ""}`,
			...scope.duplicates > 0 ? [`${String(scope.duplicates)} duplicate(s) skipped`] : [],
			...scope.label === "the last capture" ? ["  (the whole library is `/refs export --all`)"] : [],
			...written.map((line) => `  ${line}`)
		].join("\n")
	};
}
async function exportToChosenDirectory(options, deps, presetDirectory) {
	const picker = deps.directoryPicker;
	const fs = deps.fs;
	if (fs === void 0 || presetDirectory === void 0 && picker === void 0) return {
		kind: "error",
		text: "Choosing an export directory is unavailable on this host (directory picker or sandboxed filesystem service is missing). No files were written."
	};
	const signal = deps.signal ?? new AbortController().signal;
	const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
	const settings = await readStoreSettings(deps.workspace);
	const scope = await resolveExportScope(deps.workspace, options.includeQuarantine ?? false, options.all ?? false, now, options.ids ?? []);
	const refs = [...scope.refs];
	const quarantined = scope.quarantined;
	if (refs.length === 0) {
		if (scope.label.startsWith("the last capture stored nothing exportable")) return {
			kind: "success",
			text: "nothing from the last capture is still in the library, so there is nothing to export for it; `/refs export --all` writes the whole library."
		};
		return {
			kind: "success",
			text: options.includeQuarantine ? "library and quarantine are empty — nothing to export yet." : "library is empty — nothing to export yet. Save a reference first; ⚠ entries need --include-quarantine."
		};
	}
	let selectedPath;
	if (presetDirectory !== void 0) selectedPath = presetDirectory;
	else {
		try {
			selectedPath = await picker.pick(signal);
		} catch (error) {
			return {
				kind: "error",
				text: `directory picker failed: ${error instanceof Error ? error.message : String(error)}`
			};
		}
		if (selectedPath === null) return {
			kind: "success",
			text: "export cancelled; no files were written."
		};
	}
	const formats = formatsForExport(options);
	const written = [];
	const failures = [];
	try {
		const directoryTarget = await fs.resolve(selectedPath, { signal });
		if ((await fs.stat(directoryTarget, signal))?.type !== "directory") return {
			kind: "error",
			text: "The selected path is not an accessible directory; no files were written."
		};
		const canonicalDirectory = fs.processPath(directoryTarget);
		if (fs.contains !== void 0) {
			const workspaceTarget = await fs.resolve(deps.workspace, { signal });
			if (!fs.contains(workspaceTarget, directoryTarget)) return {
				kind: "error",
				text: [
					"the selected folder is outside this session's workspace, so the workspace-write sandbox refuses to write there. No files were written.",
					`  folder: ${canonicalDirectory}`,
					`  workspace: ${deps.workspace}`,
					"Choose a folder inside the workspace (the default target is `refs/exports/` in it), or reopen the session with a wider file policy."
				].join("\n")
			};
		}
		const sandboxPolicy = {
			mode: "workspace-write",
			workspaceRoot: deps.workspace
		};
		const stem = `refs-${stamp(now)}`;
		for (const format of formats) {
			const extension = EXPORT_EXTENSIONS[format];
			const content = renderExport(format, refs, citekeyStrategyForExport(options, format, settings.citekeyStrategy), { citationText: options.citationText ?? "" });
			let written_ = "";
			for (let n = 1; n <= 20; n += 1) {
				const candidate = join(canonicalDirectory, n === 1 ? `${stem}.${extension}` : `${stem}-${String(n)}.${extension}`);
				let filePath = candidate;
				try {
					const fileTarget = await fs.resolve(candidate, { signal });
					filePath = fs.processPath(fileTarget);
					await fs.writeText(fileTarget, content, { kind: "createIfAbsent" }, signal, sandboxPolicy);
					written_ = filePath;
					break;
				} catch (error) {
					if (!isOverwriteRefusal(error) || n === 20) {
						failures.push(`${filePath}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
						break;
					}
				}
			}
			if (written_ !== "") written.push(written_);
		}
	} catch (error) {
		return {
			kind: "error",
			text: `export failed: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}. No files were written.`
		};
	}
	const lines = [
		`exported ${String(written.length)} of ${String(formats.length)} file(s) for ${String(refs.length)} of ${String(scope.total)} reference(s) — ${scope.label}${quarantined > 0 ? `, including ${String(quarantined)} quarantined` : ""}`,
		`  into ${fs.processPath(await fs.resolve(selectedPath, { signal }))}`,
		...written.map((path) => `  ${path}`),
		...failures.map((failure) => `  failed: ${failure}`),
		...failures.some((failure) => /denied|sandbox|workspace-write/i.test(failure)) ? [`  hint: the sandbox only writes inside the session workspace (${deps.workspace}); pick a folder inside it.`] : []
	];
	return {
		kind: failures.length === 0 ? "success" : "error",
		text: lines.join("\n")
	};
}
/**
* Clean a typed or pasted folder path.
*
* Finder's "Copy as Pathname" yields quotes, dragging yields a `file://` URL,
* and terminals hand out `~`; all three are folded to one absolute path.
*/
function normalizeDirInput(raw) {
	let value = raw.trim();
	if ((value.startsWith("\"") && value.endsWith("\"") || value.startsWith("'") && value.endsWith("'")) && value.length >= 2) value = value.slice(1, -1).trim();
	if (value.startsWith("file://")) try {
		value = decodeURIComponent(new URL(value).pathname);
	} catch {
		value = value.slice(7);
	}
	if (value === "~") value = homedir();
	else if (value.startsWith("~/")) value = join(homedir(), value.slice(2));
	if (value.length > 1) value = value.replace(/[\\/]+$/u, "");
	return value;
}
/** Validate one folder and remember it as the export default. */
async function rememberDirectory(path, fs, deps) {
	const signal = deps.signal ?? new AbortController().signal;
	try {
		const target = await fs.resolve(path, { signal });
		if ((await fs.stat(target, signal))?.type !== "directory") return {
			kind: "error",
			text: [`\`${path}\` is not an accessible directory; nothing changed.`, "Paste an absolute folder path that already exists."].join("\n")
		};
		const canonical = fs.processPath(target);
		if (fs.contains !== void 0) {
			const workspaceTarget = await fs.resolve(deps.workspace, { signal });
			if (!fs.contains(workspaceTarget, target)) return {
				kind: "error",
				text: [
					"that folder is outside this session's workspace, so the workspace-write sandbox cannot write there; nothing changed.",
					`  folder: ${canonical}`,
					`  workspace: ${deps.workspace}`,
					"Paste a folder inside the workspace."
				].join("\n")
			};
		}
		await writeSettings(deps.workspace, {
			...await readSettings(deps.workspace),
			defaultExportDir: canonical
		});
		return {
			kind: "success",
			text: [
				`default export folder: ${canonical}`,
				"`/refs export` writes here from now on; `/refs dir --clear` goes back to `refs/exports/`.",
				encodeDir({ dir: canonical })
			].join("\n")
		};
	} catch (error) {
		return {
			kind: "error",
			text: `could not use that folder: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}. Nothing changed.`
		};
	}
}
/** `/refs dir`: read, choose or clear the folder exports default to. */
async function setDefaultDirectory(options, deps) {
	if (options.clear === true) {
		await writeSettings(deps.workspace, withoutDefaultExportDir(await readSettings(deps.workspace)));
		return {
			kind: "success",
			text: ["default export folder cleared; exports go to `refs/exports/` in the session workspace.", encodeDir({ dir: null })].join("\n")
		};
	}
	if (options.choose !== true && options.path === void 0) {
		const dir = (await readSettings(deps.workspace)).defaultExportDir ?? null;
		return {
			kind: "success",
			text: [dir === null ? "no default export folder; exports go to `refs/exports/` in the session workspace." : `default export folder: ${dir}`, encodeDir({ dir })].join("\n")
		};
	}
	const fs = deps.fs;
	if (fs === void 0) return {
		kind: "error",
		text: "Saving a folder needs the sandboxed filesystem service, which this host does not provide. Nothing changed."
	};
	if (options.path !== void 0) {
		const wanted = normalizeDirInput(options.path);
		if (wanted === "") return {
			kind: "error",
			text: "The folder path is empty; nothing changed."
		};
		return await rememberDirectory(wanted, fs, deps);
	}
	const picker = deps.directoryPicker;
	if (picker === void 0) return {
		kind: "error",
		text: "Choosing a folder is unavailable on this host (directory picker service is missing). Nothing changed."
	};
	const signal = deps.signal ?? new AbortController().signal;
	let picked;
	try {
		picked = await picker.pick(signal);
	} catch (error) {
		return {
			kind: "error",
			text: `directory picker failed: ${error instanceof Error ? error.message : String(error)}. Nothing changed.`
		};
	}
	if (picked === null) return {
		kind: "success",
		text: "folder choice cancelled; nothing changed."
	};
	return await rememberDirectory(picked, fs, deps);
}
/** Counts plus the first N entries; shared by `/refs list` and `ref_list`. */
async function listLibrary(options, deps) {
	const parsed = {
		limit: options.limit ?? 10,
		quarantine: options.quarantine ?? false
	};
	const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
	const store = (await loadStore(deps.workspace, { now })).state;
	const quarantine = await loadQuarantine(deps.workspace, { now });
	const lines = [`refs/refs.json · ${String(store.references.length)} reference(s) · updated ${store.updatedAt}`, `refs/quarantine.json · ${String(quarantine.entries.length)} entr${quarantine.entries.length === 1 ? "y" : "ies"}`];
	const source = parsed.quarantine ? quarantine.entries : store.references;
	const shown = source.slice(0, parsed.limit);
	if (shown.length > 0) lines.push("");
	for (const ref of shown) {
		const year = ref.year !== void 0 ? String(ref.year) : "n.d.";
		const container = ref.containerTitle ? ` · ${ref.containerTitle}` : "";
		lines.push(`- ${ref.id} | ${ref.type} | ${ref.title} (${year})${container}`);
	}
	if (source.length > shown.length) lines.push(`… ${String(source.length - shown.length)} more (raise --limit to see them)`);
	return {
		kind: "success",
		text: lines.join("\n")
	};
}
function normalizeTarget(value) {
	return value.trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//u, "").replace(/^doi:/u, "");
}
function matchesTarget(ref, normalized) {
	if (ref.id.toLowerCase() === normalized) return true;
	const doi = ref.identifiers.doi;
	if (doi !== void 0 && normalizeTarget(doi) === normalized) return true;
	const arxiv = ref.identifiers.arxiv;
	if (arxiv !== void 0 && normalizeTarget(arxiv) === normalized) return true;
	return false;
}
/** Delete entries from the main table or the quarantine.
*
* Matching is by exact id, DOI or arXiv id — never by title — so a typo cannot
* silently delete the wrong reference, and unknown targets are reported back
* instead of being ignored. */
async function removeReferences(options, deps) {
	const quarantine = options.quarantine === true;
	const table = quarantine ? "refs/quarantine.json" : "refs/refs.json";
	const targets = (options.targets ?? []).map(normalizeTarget).filter((target) => target !== "");
	if (options.all !== true && targets.length === 0) return {
		kind: "error",
		text: `remove needs at least one id, DOI or arXiv id (or --all --yes)\n${STORE_USAGE}`
	};
	return withStoreLock(storePaths(deps.workspace).dir, async () => {
		const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
		const before = quarantine ? (await loadQuarantine(deps.workspace, { now })).entries : (await loadStore(deps.workspace, { now })).state.references;
		if (before.length === 0) return {
			kind: "success",
			text: `${table} is empty; nothing to remove`
		};
		const kept = options.all === true ? [] : before.filter((ref) => !targets.some((target) => matchesTarget(ref, target)));
		const missing = options.all === true ? [] : targets.filter((target) => !before.some((ref) => matchesTarget(ref, target)));
		const removed = before.length - kept.length;
		if (removed === 0) return {
			kind: "error",
			text: `nothing matched in ${table}; nothing was changed   (${before.length} entr${before.length === 1 ? "y" : "ies"} kept)\nuse /refs list to copy exact ids`
		};
		const removedIdentities = new Set(before.filter((ref) => options.all === true || targets.some((target) => matchesTarget(ref, target))).map((ref) => referenceIdentityKey(ref)));
		let alsoDropped = 0;
		if (quarantine) await writeQuarantine(deps.workspace, {
			schemaVersion: 1,
			updatedAt: now,
			entries: kept
		});
		else {
			await writeStore(deps.workspace, {
				schemaVersion: 1,
				updatedAt: now,
				references: kept
			});
			const stale = await loadQuarantine(deps.workspace, { now });
			const remaining = stale.entries.filter((ref) => !removedIdentities.has(referenceIdentityKey(ref)));
			alsoDropped = stale.entries.length - remaining.length;
			if (alsoDropped > 0) await writeQuarantine(deps.workspace, {
				schemaVersion: 1,
				updatedAt: now,
				entries: remaining
			});
		}
		return {
			kind: "success",
			text: [
				`removed ${String(removed)} of ${String(before.length)} entr${before.length === 1 ? "y" : "ies"} from ${table}`,
				`remaining: ${String(kept.length)}`,
				...missing.length > 0 ? [`unmatched: ${missing.join(", ")}`] : [],
				...alsoDropped > 0 ? [`also dropped ${String(alsoDropped)} quarantined duplicate(s) of the same work`] : []
			].join("\n")
		};
	});
}
/** Map `"Family, Given"` display strings back onto stored author objects. */
function authorsFromStrings(values) {
	const authors = [];
	values.forEach((value, index) => {
		if (typeof value !== "string") return;
		const trimmed = value.trim();
		if (trimmed === "") return;
		const [family, ...given] = trimmed.split(",");
		const head = (family ?? "").trim();
		const tail = given.join(",").trim();
		authors.push(tail === "" ? {
			literal: head,
			sequence: index
		} : {
			family: head,
			given: tail,
			sequence: index
		});
	});
	return authors;
}
const EDITABLE_TEXT = [
	"containerTitle",
	"volume",
	"issue",
	"pages",
	"publisher",
	"publisherPlace",
	"language",
	"url"
];
/**
* Correct one entry's metadata in place.
*
* Editing is not re-verification: the user is fixing what the registry (or the
* capture) got wrong, so the record keeps its table and its verification status
* and the exporters simply write the corrected fields.
*/
/**
* Apply one patch to one record. Shared by the edit path so a duplicate copy in
* the other table receives exactly the same correction.
*/
function applyPatch(current, patch, now) {
	const changed = [];
	const next = { ...current };
	if (typeof patch["title"] === "string" && patch["title"].trim() !== "") {
		next.title = patch["title"].trim();
		changed.push("title");
	}
	if (typeof patch["type"] === "string" && patch["type"] !== "") {
		next.type = patch["type"];
		changed.push("type");
	}
	if (typeof patch["year"] === "number" && Number.isFinite(patch["year"])) {
		next.year = patch["year"];
		changed.push("year");
	}
	for (const field of EDITABLE_TEXT) if (typeof patch[field] === "string") {
		next[field] = patch[field].trim() === "" ? void 0 : patch[field].trim();
		changed.push(field);
	}
	if (Array.isArray(patch["authors"])) {
		next.authors = authorsFromStrings(patch["authors"]);
		changed.push("authors");
	}
	const identifiers = { ...current.identifiers };
	let identifiersChanged = false;
	let doiOrArxivChanged = false;
	if (typeof patch["doi"] === "string") {
		const doi = patch["doi"].trim();
		identifiers.doi = doi === "" ? void 0 : doi;
		identifiersChanged = true;
		doiOrArxivChanged = true;
	}
	if (typeof patch["arxivId"] === "string") {
		const arxiv = patch["arxivId"].trim();
		identifiers.arxiv = arxiv === "" ? void 0 : arxiv;
		identifiersChanged = true;
		doiOrArxivChanged = true;
	}
	if (typeof patch["pmid"] === "string") {
		const pmid = patch["pmid"].replace(/\s+/gu, "");
		identifiers.pmid = pmid === "" ? void 0 : pmid;
		identifiersChanged = true;
		changed.push("pmid");
	}
	if (typeof patch["pmcid"] === "string") {
		const pmcid = patch["pmcid"].replace(/\s+/gu, "").toUpperCase();
		identifiers.pmcid = pmcid === "" ? void 0 : pmcid;
		identifiersChanged = true;
		changed.push("pmcid");
	}
	if (identifiersChanged) next.identifiers = identifiers;
	if (doiOrArxivChanged) changed.push("doi/arxiv");
	next.updatedAt = now;
	return {
		next: { ...next },
		changed
	};
}
/**
* Correct one entry's metadata in place.
*
* Editing is not re-verification: the user is fixing what the registry (or the
* capture) got wrong, so the record keeps its table and its verification status
* and the exporters simply write the corrected fields.
*
* The same work may still exist in both tables (legacy data, or a capture that
* failed once and succeeded later). The patch is applied to every copy sharing
* the pre-edit identity, so fix/edit cannot leave the two tables disagreeing.
*/
async function editReference(request, deps) {
	return withStoreLock(storePaths(deps.workspace).dir, async () => {
		const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
		const store = await loadStore(deps.workspace, { now });
		const quarantine = await loadQuarantine(deps.workspace, { now });
		const inMain = store.state.references.find((ref) => ref.id === request.id);
		const inQuarantine = quarantine.entries.find((ref) => ref.id === request.id);
		const current = inMain ?? inQuarantine;
		if (current === void 0) return {
			kind: "error",
			text: `no reference with id "${request.id}" in either table`
		};
		const identityBefore = referenceIdentityKey(current);
		const applied = applyPatch(current, request.patch, now);
		if (applied.changed.length === 0) return {
			kind: "error",
			text: "nothing to change: the payload carried no known field"
		};
		const edited = applied.next;
		let synced = 0;
		if (inMain !== void 0) {
			const references = store.state.references.map((ref) => ref.id === edited.id ? edited : ref);
			await writeStore(deps.workspace, {
				...store.state,
				updatedAt: now,
				references
			});
			const dupes = quarantine.entries.filter((ref) => referenceIdentityKey(ref) === identityBefore);
			if (dupes.length > 0) {
				const entries = quarantine.entries.map((ref) => referenceIdentityKey(ref) === identityBefore ? applyPatch(ref, request.patch, now).next : ref);
				await writeQuarantine(deps.workspace, {
					...quarantine,
					updatedAt: now,
					entries
				});
				synced = dupes.length;
			}
		} else {
			const entries = quarantine.entries.map((ref) => ref.id === edited.id ? edited : ref);
			await writeQuarantine(deps.workspace, {
				...quarantine,
				updatedAt: now,
				entries
			});
			const dupes = store.state.references.filter((ref) => referenceIdentityKey(ref) === identityBefore);
			if (dupes.length > 0) {
				const references = store.state.references.map((ref) => referenceIdentityKey(ref) === identityBefore ? applyPatch(ref, request.patch, now).next : ref);
				await writeStore(deps.workspace, {
					...store.state,
					updatedAt: now,
					references
				});
				synced = dupes.length;
			}
		}
		return {
			kind: "success",
			text: [
				`edited ${edited.id} → refs/${inMain === void 0 ? "quarantine.json" : "refs.json"}`,
				`fields: ${applied.changed.join(", ")}`,
				`title: ${edited.title}`,
				...synced > 0 ? [`also updated ${String(synced)} duplicate copy/copies in ${inMain === void 0 ? "refs/refs.json" : "refs/quarantine.json"}`] : []
			].join("\n")
		};
	});
}
/**
* Backfill bibliographic fields on entries that were stored before the
* registries' volume/issue/pages/publisher/language were parsed.
*
* Unlike `/refs edit` this never overwrites what is already there and never
* re-runs verification: it only fills the blanks, so a user's correction wins.
*/
async function enrichReferences(options, deps) {
	const resolve = deps.resolveIdentifiers;
	if (resolve === void 0) return {
		kind: "error",
		text: "enrich needs the registry resolver, which this host build did not provide"
	};
	const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
	const cleanOne = (ref) => {
		const cleaned = [];
		const next = { ...ref };
		for (const field of [
			"title",
			"containerTitle",
			"publisher",
			"publisherPlace"
		]) {
			const value = next[field];
			if (typeof value !== "string") continue;
			const clean = stripMarkup(value);
			if (clean === value) continue;
			next[field] = clean;
			cleaned.push(`${field} (markup)`);
		}
		let authorsChanged = false;
		const authors = ref.authors.map((author) => {
			if (author.literal !== void 0 && author.literal !== "") {
				const literal = stripMarkup(author.literal);
				if (literal === author.literal) return author;
				authorsChanged = true;
				return {
					...author,
					literal
				};
			}
			const family = author.family === void 0 ? void 0 : stripMarkup(author.family);
			const given = author.given === void 0 ? void 0 : stripMarkup(author.given);
			if (family === author.family && given === author.given) return author;
			authorsChanged = true;
			return {
				...author,
				...family === void 0 ? {} : { family },
				...given === void 0 ? {} : { given }
			};
		});
		if (authorsChanged) {
			next.authors = authors;
			cleaned.push("authors (markup)");
		}
		if (cleaned.length === 0) return void 0;
		next.updatedAt = now;
		return {
			next: { ...next },
			cleaned
		};
	};
	const store = await loadStore(deps.workspace, { now });
	const quarantine = options.quarantine === true ? await loadQuarantine(deps.workspace, { now }) : void 0;
	const enrichOne = async (ref) => {
		const doi = ref.identifiers.doi ?? "";
		const arxiv = ref.identifiers.arxiv ?? "";
		const reportNumber = ref.identifiers.reportNumber ?? "";
		const isbn = ref.identifiers.isbn ?? "";
		const url = ref.url ?? "";
		if (doi === "" && arxiv === "" && reportNumber === "") return void 0;
		let record;
		try {
			record = await resolve(doi, arxiv, "", "", reportNumber, isbn, url);
		} catch {
			record = void 0;
		}
		if (record === void 0) return void 0;
		const filled = [];
		const next = { ...ref };
		const fromRegistry = {
			containerTitle: record.container,
			volume: record.volume,
			issue: record.issue,
			pages: record.pages,
			publisher: record.publisher,
			language: record.language,
			url: record.url
		};
		for (const field of EDITABLE_TEXT) {
			if (next[field] !== void 0 && next[field] !== "") continue;
			const value = fromRegistry[field];
			if (typeof value === "string" && value.trim() !== "") {
				next[field] = value.trim();
				filled.push(field);
			}
		}
		if ((next.year === void 0 || next.year === 0) && typeof record.year === "number") {
			next.year = record.year;
			filled.push("year");
		}
		if (next.authors.length === 0 && Array.isArray(record.authors) && record.authors.length > 0) {
			next.authors = authorsFromStrings(dedupeAuthorNames(record.authors));
			filled.push("authors");
		}
		if (filled.length === 0) return void 0;
		next.updatedAt = now;
		return {
			next: { ...next },
			filled
		};
	};
	const mainIds = new Set(store.state.references.map((ref) => ref.id));
	const quarantineIds = new Set(quarantine?.entries.map((ref) => ref.id) ?? []);
	const looked = store.state.references.length + (quarantine?.entries.length ?? 0);
	const mainCandidates = /* @__PURE__ */ new Map();
	const quarantineCandidates = /* @__PURE__ */ new Map();
	const gatherCandidates = async (refs, candidates) => {
		for (const ref of refs) {
			const base = cleanOne(ref)?.next ?? ref;
			const outcome = await enrichOne(base);
			if (outcome === void 0) continue;
			candidates.set(ref.id, {
				doi: ref.identifiers.doi ?? "",
				arxiv: ref.identifiers.arxiv ?? "",
				next: outcome.next,
				filled: outcome.filled
			});
		}
	};
	await gatherCandidates(store.state.references, mainCandidates);
	if (quarantine !== void 0) await gatherCandidates(quarantine.entries, quarantineCandidates);
	return withStoreLock(storePaths(deps.workspace).dir, async () => {
		const committedAt = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
		const latestStore = await loadStore(deps.workspace, { now: committedAt });
		const latestQuarantine = options.quarantine === true ? await loadQuarantine(deps.workspace, { now: committedAt }) : void 0;
		const report = [];
		const applyCandidates = (refs, initialIds, candidates, suffix = "") => {
			let changed = 0;
			return {
				references: refs.map((ref) => {
					if (!initialIds.has(ref.id)) return ref;
					const cleaned = cleanOne(ref);
					const changedFields = [...cleaned?.cleaned ?? []];
					let next = cleaned?.next ?? ref;
					const candidate = candidates.get(ref.id);
					if (candidate !== void 0 && candidate.doi === (ref.identifiers.doi ?? "") && candidate.arxiv === (ref.identifiers.arxiv ?? "")) {
						const filled = new Set(candidate.filled);
						const mutable = { ...next };
						for (const field of EDITABLE_TEXT) {
							if (!filled.has(field) || mutable[field] !== void 0 && mutable[field] !== "") continue;
							const value = candidate.next[field];
							if (typeof value === "string" && value.trim() !== "") {
								mutable[field] = value.trim();
								changedFields.push(field);
							}
						}
						if (filled.has("year") && (mutable.year === void 0 || mutable.year === 0) && candidate.next.year !== void 0) {
							mutable.year = candidate.next.year;
							changedFields.push("year");
						}
						if (filled.has("authors") && mutable.authors.length === 0 && candidate.next.authors.length > 0) {
							mutable.authors = candidate.next.authors;
							changedFields.push("authors");
						}
						next = mutable;
					}
					if (changedFields.length === 0) return ref;
					next = {
						...next,
						updatedAt: committedAt
					};
					changed += 1;
					report.push(`${ref.id} → ${changedFields.join(", ")}${suffix}`);
					return next;
				}),
				changed
			};
		};
		const main = applyCandidates(latestStore.state.references, mainIds, mainCandidates);
		const quarantined = latestQuarantine === void 0 ? void 0 : applyCandidates(latestQuarantine.entries, quarantineIds, quarantineCandidates, " (quarantine)");
		if (main.changed === 0 && (quarantined?.changed ?? 0) === 0) return {
			kind: "success",
			text: `enriched 0 of ${looked} reference(s): no missing fields, no Markdown to clean, or no registry matched`
		};
		if (main.changed > 0) await writeStore(deps.workspace, {
			...latestStore.state,
			updatedAt: committedAt,
			references: main.references
		});
		if (quarantined !== void 0 && quarantined.changed > 0 && latestQuarantine !== void 0) await writeQuarantine(deps.workspace, {
			...latestQuarantine,
			updatedAt: committedAt,
			entries: quarantined.references
		});
		const shown = report.slice(0, 10);
		return {
			kind: "success",
			text: [
				`enriched ${report.length} of ${looked} reference(s)`,
				...shown.map((line) => `  ${line}`),
				...report.length > shown.length ? [`  …and ${report.length - shown.length} more`] : []
			].join("\n")
		};
	});
}
function auditEntryFromReference(reference) {
	const verification = reference.verification;
	return {
		id: reference.id,
		title: reference.title,
		status: verification.status,
		...verification.passed === void 0 ? {} : { passed: verification.passed },
		...verification.checks === void 0 ? {} : { checks: verification.checks },
		...verification.sources === void 0 ? {} : { sources: verification.sources },
		...verification.reasons === void 0 ? {} : { reasons: verification.reasons },
		...verification.note === void 0 ? {} : { note: verification.note },
		...verification.checkedAt === void 0 ? {} : { checkedAt: verification.checkedAt }
	};
}
function renderAuditSummary(summary, locale) {
	const lines = [
		citationOrderNotice(locale),
		"",
		locale === "zh" ? `文献共 ${summary.total} 条：${summary.verified} 条核实通过，${summary.warning + summary.quarantined} 条待查，${summary.unverified + summary.manual + summary.unchecked} 条未核验。` : `${summary.total} reference${summary.total === 1 ? "" : "s"}: ${summary.verified} verified, ${summary.warning + summary.quarantined} pending review, ${summary.unverified + summary.manual + summary.unchecked} unverified.`,
		locale === "zh" ? `状态计数：warning ${summary.warning}，unverified ${summary.unverified}，quarantined ${summary.quarantined}，manual ${summary.manual}。` : `Status counts: warning ${summary.warning}, unverified ${summary.unverified}, quarantined ${summary.quarantined}, manual ${summary.manual}.`
	];
	if (summary.total === 0) lines.push("", emptyLibraryNotice(locale));
	if (summary.uncheckedIds.length > 0) lines.push(locale === "zh" ? `状态未知 ID：${summary.uncheckedIds.join("、")}` : `Unknown-status IDs: ${summary.uncheckedIds.join(", ")}`);
	return lines.join("\n");
}
async function runAudit(parsed, deps) {
	const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
	const [store, quarantine] = await Promise.all([loadStore(deps.workspace, {
		now,
		backup: async () => {}
	}), loadQuarantine(deps.workspace, { now })]);
	const entries = [...store.state.references, ...quarantine.entries].map(auditEntryFromReference);
	const summary = summarizeAudit(entries);
	const issues = parsed.hasText ? checkCitationConsistency(parsed.text, entries, !parsed.noUncited, parsed.locale) : [];
	const report = parsed.hasText ? renderAuditReport(summary, issues, parsed.locale) : renderAuditSummary(summary, parsed.locale);
	return {
		kind: "success",
		text: parsed.jsonOutput ? JSON.stringify({
			summary,
			issues,
			report
		}, null, 2) : report
	};
}
/** Execute one `/refs save|remove|export|list|edit` line. */
async function runStoreCommand(raw, deps) {
	const parsed = parseStoreCommand(raw);
	if ("error" in parsed) return {
		kind: "error",
		text: `${parsed.error}\n${STORE_USAGE}`
	};
	try {
		if (parsed.sub === "audit") return await runAudit(parsed, deps);
		if (parsed.sub === "settings") return await runRegistrySettingsCommand(parsed.payload, deps.workspace);
		if (parsed.sub === "save") return await runSave(parsed, deps);
		if (parsed.sub === "edit") {
			let patch;
			try {
				const decoded = JSON.parse(decodePayload(parsed.payload));
				if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) return {
					kind: "error",
					text: "edit payload must be a JSON object of the fields to change"
				};
				patch = decoded;
			} catch {
				return {
					kind: "error",
					text: "edit payload is not valid base64url-encoded JSON"
				};
			}
			return await editReference({
				id: parsed.targets[0] ?? "",
				patch
			}, deps);
		}
		if (parsed.sub === "enrich") return await enrichReferences({ quarantine: parsed.quarantine }, deps);
		if (parsed.sub === "promote") {
			const now = deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString();
			const quarantine = await loadQuarantine(deps.workspace, { now });
			if (parsed.ids.length > 0 && quarantine.entries.every((ref) => !parsed.ids.includes(ref.id))) {
				const library = await loadStore(deps.workspace, { now });
				const inLibrary = parsed.ids.filter((id) => library.state.references.some((ref) => ref.id === id));
				if (inLibrary.length > 0) return {
					kind: "success",
					text: [`already in the library: ${inLibrary.join(", ")}`, "It is in refs/refs.json, so there is nothing to re-verify. The ⚠ in the list is the status this entry had when it was captured; the next capture records it as saved."].join("\n")
				};
			}
			if (!parsed.manual && deps.verify === void 0) return {
				kind: "error",
				text: "promote requires the live verifier; no entries were changed"
			};
			const requested = parsed.ids.length > 0 ? new Set(parsed.ids) : void 0;
			const pool = requested === void 0 ? quarantine.entries : quarantine.entries.filter((ref) => requested.has(ref.id));
			if (requested !== void 0 && pool.length === 0) return {
				kind: "error",
				text: "none of those ids are in quarantine; no entries were changed"
			};
			const reason = decodeTextPayload(parsed.reason);
			const candidates = [];
			const rejected = [];
			const failedVerifications = [];
			for (const ref of pool) {
				if (parsed.manual) {
					const previous = (ref.verification.reasons ?? []).join(", ") || "quarantined without a stated reason";
					const note = reason === "" ? `manual promotion; originally: ${previous}` : `${reason}; originally: ${previous}`;
					candidates.push({
						...ref,
						verification: {
							status: "manual",
							checkedAt: now,
							note
						}
					});
					continue;
				}
				const report = await deps.verify?.(ref);
				if (report?.status === "verified") candidates.push({
					...ref,
					verification: verificationOf(ref, report, now)
				});
				else {
					rejected.push(ref.id);
					if (report !== void 0) failedVerifications.push({
						reference: ref,
						report
					});
				}
			}
			await refreshFailedQuarantineVerifications(deps.workspace, failedVerifications, now);
			const result = await promoteQuarantined(deps.workspace, candidates, { now });
			const scope = requested === void 0 ? `${String(quarantine.entries.length)} quarantined reference(s)` : `${String(pool.length)} selected of ${String(quarantine.entries.length)} quarantined`;
			const lines = [`promoted ${String(result.promoted.length)} of ${scope}`];
			if (result.replaced > 0) lines.push(`${String(result.replaced)} replaced an existing entry`);
			if (result.skipped > 0) lines.push(`${String(result.skipped)} no longer in quarantine`);
			if (rejected.length > 0) lines.push(`still quarantined (did not verify): ${rejected.join(", ")}`);
			const verificationBatch = await batchWithLatestVerificationReasons(deps.workspace, failedVerifications);
			if (verificationBatch !== void 0) lines.push(verificationBatch);
			return {
				kind: "success",
				text: lines.join("\n")
			};
		}
		if (parsed.sub === "dir") {
			let path;
			if (parsed.dirPath !== "") {
				const payload = parsed.dirPath.startsWith("--set=") ? parsed.dirPath.slice(6) : parsed.dirPath;
				try {
					const decoded = Buffer.from(payload, "base64url").toString("utf8");
					if (decoded.includes("�")) return {
						kind: "error",
						text: "the folder path did not survive the command line; reload the panel and paste it again. Nothing changed."
					};
					path = decoded.startsWith("\"") ? JSON.parse(decoded) : decoded;
				} catch {
					return {
						kind: "error",
						text: "the folder path is not valid base64url text. Nothing changed."
					};
				}
			}
			return await setDefaultDirectory({
				choose: parsed.dirChoose,
				clear: parsed.dirClear,
				...path === void 0 ? {} : { path }
			}, deps);
		}
		if (parsed.sub === "remove") return await removeReferences({
			targets: parsed.targets,
			all: parsed.all,
			quarantine: parsed.quarantine
		}, deps);
		if (parsed.sub === "export") {
			if (parsed.chooseDir) return await exportToChosenDirectory({
				format: parsed.format,
				formats: parsed.formats,
				citekeyStrategy: parsed.citekeyStrategy,
				includeQuarantine: parsed.includeQuarantine,
				all: parsed.all,
				ids: parsed.ids,
				citationText: parsed.citationText
			}, deps);
			return await exportLibrary({
				format: parsed.format,
				formats: parsed.formats,
				citekeyStrategy: parsed.citekeyStrategy,
				out: parsed.out,
				includeQuarantine: parsed.includeQuarantine,
				all: parsed.all,
				ids: parsed.ids,
				citationText: parsed.citationText
			}, deps);
		}
		return await listLibrary({
			limit: parsed.limit,
			quarantine: parsed.quarantine
		}, deps);
	} catch (error) {
		return {
			kind: "error",
			text: error instanceof Error ? `${error.name}: ${error.message}` : String(error)
		};
	}
}
const CACHE_FORMAT_VERSION = 1;
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseCache(value) {
	if (!isRecord(value) || value.version !== CACHE_FORMAT_VERSION || !Array.isArray(value.entries)) return;
	return {
		version: CACHE_FORMAT_VERSION,
		entries: value.entries
	};
}
/** Disk-backed LookupCache whose only contents are validated registry response bodies. */
var PersistentLookupCache = class extends LookupCache {
	filePath;
	maxEntries;
	loaded = false;
	loading;
	writeInFlight;
	dirty = false;
	revision = 0;
	constructor(filePath, ttlMs, maxEntries = 512) {
		super(ttlMs);
		this.filePath = resolve(filePath);
		this.maxEntries = Math.max(1, Math.floor(maxEntries));
	}
	async initialize(now) {
		if (this.loaded) return;
		if (this.loading === void 0) this.loading = this.loadFromDisk(now).finally(() => {
			this.loaded = true;
		});
		await this.loading;
		await this.persist(now);
	}
	get(url, now) {
		const hadEntry = this.entries.has(url);
		const body = super.get(url, now);
		if (hadEntry && body === void 0) this.markDirty();
		return body;
	}
	set(url, body, now) {
		super.set(url, body, now);
		this.prune(now);
		this.markDirty();
	}
	async persist(now) {
		this.prune(now);
		if (!this.dirty) return;
		if (this.writeInFlight !== void 0) {
			await this.writeInFlight;
			if (this.dirty) await this.persist(now);
			return;
		}
		const revision = this.revision;
		const entries = [...this.entries].map(([url, entry]) => ({
			url,
			body: entry.body,
			expiresAt: entry.expiresAt
		}));
		const serialized = {
			version: CACHE_FORMAT_VERSION,
			entries
		};
		const write = writeFileAtomic(this.filePath, JSON.stringify(serialized)).then(() => true).catch(() => false);
		this.writeInFlight = write;
		const succeeded = await write;
		if (this.writeInFlight === write) this.writeInFlight = void 0;
		if (succeeded && this.revision === revision) this.dirty = false;
		else this.dirty = true;
		if (succeeded && this.dirty) await this.persist(now);
	}
	async loadFromDisk(now) {
		let text;
		try {
			text = await readFile(this.filePath, "utf8");
		} catch {
			return;
		}
		let parsed;
		try {
			parsed = parseCache(JSON.parse(text));
		} catch {
			parsed = void 0;
		}
		if (parsed === void 0) {
			this.dirty = true;
			return;
		}
		const valid = [];
		for (const candidate of parsed.entries) {
			if (!isRecord(candidate) || typeof candidate.url !== "string" || typeof candidate.body !== "string" || typeof candidate.expiresAt !== "number" || !Number.isFinite(candidate.expiresAt) || candidate.expiresAt <= now) {
				this.markDirty();
				continue;
			}
			valid.push([candidate.url, {
				body: candidate.body,
				expiresAt: candidate.expiresAt
			}]);
		}
		valid.sort((left, right) => right[1].expiresAt - left[1].expiresAt);
		if (valid.length > this.maxEntries) this.markDirty();
		for (const [url, entry] of valid.slice(0, this.maxEntries)) this.entries.set(url, entry);
	}
	prune(now) {
		for (const [url, entry] of this.entries) if (entry.expiresAt <= now) {
			this.entries.delete(url);
			this.markDirty();
		}
		while (this.entries.size > this.maxEntries) {
			let oldestUrl;
			let oldestExpiry = Number.POSITIVE_INFINITY;
			for (const [url, entry] of this.entries) if (entry.expiresAt < oldestExpiry) {
				oldestUrl = url;
				oldestExpiry = entry.expiresAt;
			}
			if (oldestUrl === void 0) break;
			this.entries.delete(oldestUrl);
			this.markDirty();
		}
	}
	markDirty() {
		this.dirty = true;
		this.revision += 1;
	}
};
export { encodeBatch as _, readStoreSettings as a, verificationClaimOf as c, loadStore as d, storePaths as f, captureWindowNotice as g, withStoreLock as h, readRegistrySettings as i, writeBatch as l, writeStore as m, exportLibrary as n, runStoreCommand as o, writeQuarantine as p, isStoreSubcommand as r, saveFromPayload as s, PersistentLookupCache as t, loadQuarantine as u };
