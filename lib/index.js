import { At as stripMarkup, X as dedupeAuthorNames, Z as usefulAnnotationText, _t as rankCandidates, ct as emptyAliasTable, ft as candidateFromModel, gt as mergeCandidates, lt as loadAliasTable, mt as extractCandidates, r as verifyCandidate, st as normalizeRegistrySettings, t as LookupCache, vt as sanitizeEvidence } from "./lookup-CL5h7WGe.js";
import { _ as encodeBatch, c as verificationClaimOf, d as loadStore, f as storePaths, g as captureWindowNotice, h as withStoreLock, i as readRegistrySettings, l as writeBatch, m as writeStore, n as exportLibrary, o as runStoreCommand, p as writeQuarantine, r as isStoreSubcommand, s as saveFromPayload, t as PersistentLookupCache, u as loadQuarantine } from "./persistent-cache-CyXHtc7k.js";
import { createRequire } from "node:module";
import { CommandDefinitionId } from "@deepseek-ai/dsh-commands";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
// src/core/scope.ts
/** Human-readable scope label for command output. */
function describeScope(scope) {
	switch (scope.kind) {
		case "turn": return "current turn";
		case "lastN": return `last ${String(scope.turns)} turn(s)`;
		default: return "whole conversation";
	}
}
/** Parse `--scope=turn|lastN|all` plus an optional `--turns=N`. */
function parseScope(scopeArg, turnsArg) {
	const kind = scopeArg === "" ? "turn" : scopeArg;
	if (kind === "turn") return { kind: "turn" };
	if (kind === "all") return { kind: "all" };
	if (kind === "lastN" || kind === "last-n" || kind === "turns") {
		const turns = turnsArg === "" ? 5 : /^[0-9]+$/u.test(turnsArg) ? Number(turnsArg) : NaN;
		if (!Number.isInteger(turns) || turns < 1 || turns > 500) return { error: `--turns must be an integer in 1..500 (got ${turnsArg === "" ? "(empty)" : turnsArg})` };
		return {
			kind: "lastN",
			turns
		};
	}
	return { error: `--scope must be turn | lastN | all (got ${scopeArg})` };
}
/**
* Resolve a scope against observed turn boundaries.
*
* `lastN` yields exactly N turns when the session has that many: the window
* starts at the `turn/start` of the (m - N)th entry, so N=1 means "the last
* turn only".
*/
function resolveScope(turnStarts, lastSeq, scope) {
	const total = turnStarts.length;
	if (lastSeq < 0) return {
		startSeq: 0,
		endSeq: 0,
		turns: 0,
		requestedTurns: -1,
		degraded: "no-turn-boundaries"
	};
	if (total === 0) return {
		startSeq: 0,
		endSeq: lastSeq,
		turns: 0,
		requestedTurns: scope.kind === "lastN" ? scope.turns : -1,
		degraded: "no-turn-boundaries"
	};
	switch (scope.kind) {
		case "all": return {
			startSeq: 0,
			endSeq: lastSeq,
			turns: total,
			requestedTurns: -1,
			degraded: ""
		};
		case "turn": return {
			startSeq: turnStarts[total - 1] ?? 0,
			endSeq: lastSeq,
			turns: 1,
			requestedTurns: -1,
			degraded: ""
		};
		case "lastN": {
			const want = scope.turns;
			if (want >= total) return {
				startSeq: turnStarts[0] ?? 0,
				endSeq: lastSeq,
				turns: total,
				requestedTurns: want,
				degraded: want > total ? "n-exceeds-total" : ""
			};
			return {
				startSeq: turnStarts[total - want] ?? 0,
				endSeq: lastSeq,
				turns: want,
				requestedTurns: want,
				degraded: ""
			};
		}
	}
}
function withRegistryMetadata(candidate, record) {
	return {
		...candidate,
		title: candidate.title.trim() === "" ? record.title.trim() : candidate.title,
		authors: candidate.authors.length > 0 ? candidate.authors : dedupeAuthorNames(record.authors),
		year: candidate.year ?? record.year,
		container: candidate.container || record.container,
		volume: candidate.volume || (record.volume ?? ""),
		issue: candidate.issue || (record.issue ?? ""),
		pages: candidate.pages || (record.pages ?? ""),
		doi: candidate.doi || record.doi,
		url: candidate.url || record.url,
		needsModelEnrichment: record.title.trim() === "" || record.authors.length === 0 || record.year === void 0
	};
}
/** Flatten a stored record into the panel's editable field view. */
function fieldsOfReference(ref) {
	if (ref === void 0) return void 0;
	const display = (author) => stripMarkup(author.literal !== void 0 && author.literal !== "" ? author.literal : [author.family ?? "", author.given ?? ""].filter((part) => part !== "").join(", "));
	const authors = ref.authors.map(display).filter((author) => author !== "");
	return {
		type: ref.type,
		title: stripMarkup(ref.title),
		authors,
		...ref.containerTitle === void 0 ? {} : { containerTitle: stripMarkup(ref.containerTitle) },
		...ref.year === void 0 ? {} : { year: ref.year },
		...ref.volume === void 0 ? {} : { volume: ref.volume },
		...ref.issue === void 0 ? {} : { issue: ref.issue },
		...ref.pages === void 0 ? {} : { pages: ref.pages },
		...ref.publisher === void 0 ? {} : { publisher: stripMarkup(ref.publisher) },
		...ref.publisherPlace === void 0 ? {} : { publisherPlace: stripMarkup(ref.publisherPlace) },
		...ref.language === void 0 ? {} : { language: ref.language },
		...ref.identifiers.doi === void 0 ? {} : { doi: ref.identifiers.doi },
		...ref.identifiers.arxiv === void 0 ? {} : { arxivId: ref.identifiers.arxiv },
		...ref.identifiers.pmid === void 0 ? {} : { pmid: ref.identifiers.pmid },
		...ref.identifiers.pmcid === void 0 ? {} : { pmcid: ref.identifiers.pmcid },
		...ref.identifiers.isbn === void 0 ? {} : { isbn: ref.identifiers.isbn },
		...ref.identifiers.reportNumber === void 0 ? {} : { reportNumber: ref.identifiers.reportNumber },
		...ref.identifiers.lccn === void 0 ? {} : { lccn: ref.identifiers.lccn },
		...ref.identifiers.oclc === void 0 ? {} : { oclc: ref.identifiers.oclc },
		...ref.identifiers.openlibraryId === void 0 ? {} : { openlibraryId: ref.identifiers.openlibraryId },
		...ref.url === void 0 ? {} : { url: ref.url }
	};
}
function authorPayload(author) {
	const [family, ...given] = author.split(",");
	if (given.length === 0) return { literal: (family ?? "").trim() };
	return {
		family: (family ?? "").trim(),
		given: given.join(",").trim()
	};
}
function hasLookupIdentifier(candidate) {
	return candidate.doi !== "" || candidate.arxivId !== "" || candidate.pmid !== void 0 && candidate.pmid !== "" || candidate.pmcid !== void 0 && candidate.pmcid !== "" || candidate.isbn !== "" || candidate.reportNumber !== "";
}
async function resolveCapturedCandidates(candidates, deps) {
	const resolved = new Array(candidates.length);
	let nextIndex = 0;
	const worker = async () => {
		while (deps.signal?.aborted !== true) {
			const index = nextIndex;
			nextIndex += 1;
			const candidate = candidates[index];
			if (candidate === void 0) return;
			if (!hasLookupIdentifier(candidate)) continue;
			try {
				resolved[index] = await deps.resolveIdentifier(candidate);
			} catch {}
		}
	};
	const workerCount = Math.min(3, candidates.length);
	await Promise.all(Array.from({ length: workerCount }, worker));
	return resolved;
}
/** Resolve bare identifiers before the standard verified-save path is called. */
async function saveCaptured(candidates, deps) {
	let saved = 0;
	let quarantined = 0;
	let skipped = 0;
	let failed = 0;
	const entries = [];
	const resolved = await resolveCapturedCandidates(candidates, deps);
	for (const [index, original] of candidates.entries()) {
		if (deps.signal?.aborted === true) break;
		let candidate = original;
		const registry = resolved[index];
		if (registry !== void 0) candidate = withRegistryMetadata(candidate, registry);
		const identity = {
			title: candidate.title,
			...candidate.year === void 0 ? {} : { year: candidate.year },
			...candidate.doi === "" ? {} : { doi: candidate.doi },
			...candidate.arxivId === "" ? {} : { arxivId: candidate.arxivId },
			...candidate.pmid === void 0 || candidate.pmid === "" ? {} : { pmid: candidate.pmid },
			...candidate.pmcid === void 0 || candidate.pmcid === "" ? {} : { pmcid: candidate.pmcid }
		};
		if (candidate.title.trim() === "") {
			skipped += 1;
			entries.push({
				...identity,
				status: "skipped"
			});
			continue;
		}
		const payload = {
			title: candidate.title,
			authors: candidate.authors.map(authorPayload),
			...candidate.alternateTitles === void 0 ? {} : { alternateTitles: candidate.alternateTitles },
			...candidate.alternateContainers === void 0 ? {} : { alternateContainers: candidate.alternateContainers },
			...candidate.alternateAuthors === void 0 ? {} : { alternateAuthors: candidate.alternateAuthors },
			year: candidate.year,
			type: candidate.type,
			doi: candidate.doi,
			arxivId: candidate.arxivId,
			pmid: candidate.pmid,
			pmcid: candidate.pmcid,
			isbn: candidate.isbn,
			lccn: candidate.lccn,
			oclc: candidate.oclc,
			openlibraryId: candidate.openlibraryId,
			reportNumber: candidate.reportNumber,
			url: candidate.url,
			containerTitle: candidate.container,
			volume: candidate.volume,
			issue: candidate.issue,
			pages: candidate.pages,
			publisher: registry?.publisher ?? "",
			language: registry?.language ?? "",
			provenance: {
				trigger: "button",
				capturedAt: deps.now?.() ?? (/* @__PURE__ */ new Date()).toISOString()
			}
		};
		try {
			const result = await deps.save(payload);
			if (result.kind === "error") {
				failed += 1;
				entries.push({
					...identity,
					status: "failed",
					...result.reason === void 0 ? {} : { reason: result.reason }
				});
			} else if (result.quarantined === true) {
				quarantined += 1;
				entries.push({
					...identity,
					status: "quarantined",
					...result.id === void 0 ? {} : { id: result.id },
					...result.reason === void 0 ? {} : { reason: result.reason },
					...result.fields === void 0 ? {} : { fields: result.fields }
				});
			} else {
				saved += 1;
				entries.push({
					...identity,
					status: "saved",
					...result.id === void 0 ? {} : { id: result.id },
					...result.reason === void 0 ? {} : { reason: result.reason },
					...result.fields === void 0 ? {} : { fields: result.fields }
				});
			}
		} catch (error) {
			failed += 1;
			entries.push({
				...identity,
				status: "failed",
				reason: error instanceof Error ? error.message : String(error)
			});
		}
	}
	return {
		saved,
		quarantined,
		skipped,
		failed,
		entries
	};
}
// src/host/annotate.ts
/** A batch is small, but a pathological session could cite dozens of works. */
const MAX_REFS = 12;
const MAX_EXCERPT_CHARS = 6e3;
const MAX_TOKENS = 1400;
const TIMEOUT_MS = 6e4;
const STOPWORDS = /* @__PURE__ */ new Set([
	"a",
	"an",
	"and",
	"are",
	"as",
	"at",
	"be",
	"by",
	"for",
	"from",
	"in",
	"into",
	"is",
	"of",
	"on",
	"or",
	"the",
	"to",
	"with"
]);
function normalizeWhitespace(value) {
	return value.replace(/\s+/gu, " ").trim();
}
function tokensOf(title) {
	return normalizeWhitespace(stripMarkup(title)).toLowerCase().split(/[^a-z0-9\u4e00-\u9fff]+/u).filter((token) => token.length >= 4 && !STOPWORDS.has(token));
}
function familyOf(ref) {
	const first = ref.authors[0];
	if (first === void 0) return "";
	return (first.family ?? first.literal ?? "").split(/\s+/u)[0]?.toLowerCase() ?? "";
}
/**
* The lines that actually mention this work, widened by one line on each side.
*
* A citation line alone says "this work exists"; the sentence after it usually
* says what the conversation used it for, which is the annotation we want.
*/
function groundingFor(ref, lines) {
	const tokens = tokensOf(ref.title);
	const family = familyOf(ref);
	const doi = (ref.identifiers.doi ?? "").toLowerCase();
	let bestIndex = -1;
	let bestScore = 0;
	for (const [index, line] of lines.entries()) {
		const text = line.text.toLowerCase();
		let score = 0;
		let titleHits = 0;
		for (const token of tokens) {
			if (!text.includes(token)) continue;
			score += 1;
			titleHits += 1;
		}
		if (family !== "" && text.includes(family)) score += 3;
		if (ref.year !== void 0 && text.includes(String(ref.year))) score += 1;
		if (doi !== "" && text.includes(doi)) score += 6;
		if (titleHits === 0) continue;
		if (score > bestScore) {
			bestScore = score;
			bestIndex = index;
		}
	}
	if (bestIndex < 0 || bestScore < 2) return void 0;
	const first = Math.max(0, bestIndex - 1);
	const last = Math.min(lines.length - 1, bestIndex + 1);
	const excerpt = lines.slice(first, last + 1).map((line) => normalizeWhitespace(line.text)).filter((text) => text !== "").join("\n");
	if (excerpt === "") return void 0;
	return excerpt.length <= 900 ? excerpt : `${excerpt.slice(0, 900)}…`;
}
function promptFor(refs) {
	return [
		"Annotate the references below for one citation manager. Use only the excerpts given.",
		"",
		refs.map(({ ref, excerpt }, index) => {
			const authors = ref.authors.map((author) => author.literal ?? [author.family, author.given].filter(Boolean).join(", ")).filter((name) => name !== "");
			const head = {
				index: index + 1,
				title: stripMarkup(ref.title),
				authors,
				...ref.year === void 0 ? {} : { year: ref.year },
				...ref.containerTitle === void 0 ? {} : { container: stripMarkup(ref.containerTitle) },
				...ref.identifiers.doi === void 0 ? {} : { doi: ref.identifiers.doi }
			};
			return `Reference ${String(index + 1)}:\n${JSON.stringify(head)}\nConversation excerpt:\n${excerpt}`;
		}).join("\n\n"),
		"",
		"Reply with a JSON array and nothing else. One object per reference:",
		"{\"index\": 1, \"summary\": \"…\", \"relevance\": \"…\", \"evidence\": \"…\", \"caveats\": \"…\"}",
		"- summary: what the work is or says, one sentence, in the language of the excerpt.",
		"- relevance: why this conversation cites or relies on it, one sentence.",
		"- evidence: the exact sentence from that reference's excerpt that cites or relies on it, copied verbatim. Use \"\" when the excerpt does not say.",
		"- caveats: a limit or uncertainty, one sentence. Use \"\" when there is none.",
		"Never invent DOIs, years, page numbers, or quotes.",
		"When the excerpt does not support a field, answer \"\" for that field. Never describe the excerpt, the context, or what is missing: no \"the excerpt does not mention\", no \"no citation sentence is available\", no \"cannot be determined\". An empty field is the correct answer; a sentence about absence is not.",
		"Empty strings are expected answers, not placeholders."
	].join("\n");
}
/** Model text → array of annotations. Tolerates fences and surrounding prose. */
function parseAnnotations(text) {
	const start = text.indexOf("[");
	const end = text.lastIndexOf("]");
	if (start < 0 || end <= start) return void 0;
	let parsed;
	try {
		parsed = JSON.parse(text.slice(start, end + 1));
	} catch {
		return;
	}
	if (!Array.isArray(parsed)) return void 0;
	const out = [];
	for (const item of parsed) {
		if (typeof item !== "object" || item === null) continue;
		const record = item;
		const index = typeof record["index"] === "number" ? record["index"] : NaN;
		if (!Number.isInteger(index) || index < 1) continue;
		const text_ = (key) => {
			const value = record[key];
			if (typeof value !== "string") return "";
			return usefulAnnotationText(normalizeWhitespace(stripMarkup(value)));
		};
		out.push({
			index,
			summary: text_("summary").slice(0, 600),
			relevance: text_("relevance").slice(0, 400),
			evidence: text_("evidence").slice(0, 600),
			caveats: text_("caveats").slice(0, 400)
		});
	}
	return out.length === 0 ? void 0 : out;
}
async function collectCompletion(deps, route, prompt) {
	const llm = deps.llm;
	if (llm === void 0) throw new Error("no model service");
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	const forward = () => controller.abort();
	deps.signal?.addEventListener("abort", forward, { once: true });
	try {
		let text = "";
		let failure = "";
		const stream = llm.stream({
			provider: route.provider,
			model: route.model,
			messages: [{
				role: "user",
				content: [{
					type: "text",
					text: prompt
				}]
			}],
			system: "You annotate bibliographic references. You answer with a JSON array only, using only the text you were given.",
			temperature: .2,
			maxTokens: MAX_TOKENS,
			signal: controller.signal
		});
		for await (const chunk of stream) {
			if (typeof chunk !== "object" || chunk === null) continue;
			const record = chunk;
			if (record["type"] === "text-delta" && typeof record["text"] === "string") text += record["text"];
			if (record["type"] === "finish") {
				const reason = record["reason"];
				if (reason?.kind === "error" || reason?.kind === "aborted") failure = reason.failure?.message ?? reason.kind;
				break;
			}
		}
		if (failure !== "") throw new Error(failure);
		return text;
	} finally {
		clearTimeout(timer);
		deps.signal?.removeEventListener("abort", forward);
	}
}
function mergeAnnotation(previous, next, now) {
	const keep = previous?.source === "user";
	const pick = (field) => {
		const old = usefulAnnotationText(previous?.[field]);
		if (keep && old !== "") return old;
		const fresh = usefulAnnotationText(next[field]);
		if (fresh !== "") return fresh;
		return old === "" ? void 0 : old;
	};
	const merged = {
		...pick("summary") === void 0 ? {} : { summary: pick("summary") },
		...pick("relevance") === void 0 ? {} : { relevance: pick("relevance") },
		...pick("evidence") === void 0 ? {} : { evidence: pick("evidence") },
		...pick("caveats") === void 0 ? {} : { caveats: pick("caveats") }
	};
	if (Object.keys(merged).length === 0) return void 0;
	return {
		...merged,
		source: keep ? "hybrid" : "model",
		status: "complete",
		updatedAt: now
	};
}
/**
* Annotate stored references from transcript grounding.
*
* Returns counts instead of throwing: capture must succeed even when the model
* is unavailable, because the bibliography is the durable part and the
* annotation is the enrichment.
*/
async function annotateReferences(refs, deps) {
	const considered = refs.length;
	if (considered === 0) return {
		annotated: 0,
		considered: 0,
		model: "",
		reason: "nothing to annotate",
		ids: []
	};
	if (deps.llm === void 0) return {
		annotated: 0,
		considered,
		model: "",
		reason: "this host exposes no model service",
		ids: []
	};
	const route = deps.selection?.();
	if (route === void 0 || route.provider === "" || route.model === "") return {
		annotated: 0,
		considered,
		model: "",
		reason: "no default model is selected in this profile",
		ids: []
	};
	const lines = deps.lines ?? [];
	const grounded = [];
	let budget = MAX_EXCERPT_CHARS;
	for (const ref of refs) {
		if (grounded.length >= MAX_REFS) break;
		const excerpt = groundingFor(ref, lines);
		if (excerpt === void 0) continue;
		if (excerpt.length > budget) continue;
		budget -= excerpt.length;
		grounded.push({
			ref,
			excerpt
		});
	}
	if (grounded.length === 0) return {
		annotated: 0,
		considered,
		model: `${route.provider}/${route.model}`,
		reason: "the conversation excerpt for these entries is not in this capture, so there is nothing to ground an annotation in",
		ids: []
	};
	let reply;
	try {
		reply = await collectCompletion(deps, route, promptFor(grounded));
	} catch (error) {
		return {
			annotated: 0,
			considered,
			model: `${route.provider}/${route.model}`,
			reason: `the model call failed (${error instanceof Error ? error.message : String(error)})`,
			ids: []
		};
	}
	const parsed = parseAnnotations(reply);
	if (parsed === void 0) return {
		annotated: 0,
		considered,
		model: `${route.provider}/${route.model}`,
		reason: "the model did not return a JSON array of annotations",
		ids: []
	};
	return withStoreLock(storePaths(deps.workspace).dir, async () => {
		const now = (deps.now?.() ?? /* @__PURE__ */ new Date()).toISOString();
		const store = await loadStore(deps.workspace, { now });
		const quarantine = await loadQuarantine(deps.workspace, { now });
		const storedAnnotations = /* @__PURE__ */ new Map();
		for (const stored of [...store.state.references, ...quarantine.entries]) storedAnnotations.set(stored.id, stored.annotation);
		const answers = new Map(parsed.map((item) => [item.index, item]));
		/** True when an annotation still says something after meta-commentary is removed. */
		const usable = (annotation) => annotation !== void 0 && [
			annotation.summary,
			annotation.relevance,
			annotation.evidence,
			annotation.caveats
		].some((field) => usefulAnnotationText(field) !== "");
		const wanted = /* @__PURE__ */ new Map();
		const drop = /* @__PURE__ */ new Set();
		grounded.forEach(({ ref, excerpt }, index) => {
			const previous = storedAnnotations.get(ref.id);
			const stale = previous !== void 0 && !usable(previous);
			const answer = answers.get(index + 1);
			if (answer === void 0) {
				if (stale) drop.add(ref.id);
				return;
			}
			const haystack = normalizeWhitespace(excerpt);
			const quoted = answer.evidence;
			const evidence = quoted.length >= 12 && haystack.toLowerCase().includes(quoted.toLowerCase()) ? quoted : "";
			if (answer.summary === "" && answer.relevance === "" && evidence === "" && answer.caveats === "") {
				if (stale) drop.add(ref.id);
				return;
			}
			wanted.set(ref.id, {
				summary: answer.summary,
				relevance: answer.relevance,
				evidence,
				caveats: answer.caveats
			});
		});
		if (wanted.size === 0 && drop.size === 0) return {
			annotated: 0,
			considered,
			model: `${route.provider}/${route.model}`,
			reason: "the model returned no usable annotation for these entries",
			ids: []
		};
		const touched = [];
		const annotatedIds = [];
		const apply = (list) => list.map((ref) => {
			const next = wanted.get(ref.id);
			const removeThis = drop.has(ref.id);
			if (next === void 0 && !removeThis) return ref;
			touched.push(ref.id);
			if (next === void 0) {
				const rest = { ...ref };
				delete rest.annotation;
				return {
					...rest,
					updatedAt: now
				};
			}
			const annotation = mergeAnnotation(ref.annotation, next, now);
			if (annotation === void 0) {
				const rest = { ...ref };
				delete rest.annotation;
				return {
					...rest,
					updatedAt: now
				};
			}
			annotatedIds.push(ref.id);
			return {
				...ref,
				annotation,
				updatedAt: now
			};
		});
		const references = apply(store.state.references);
		const entries = apply(quarantine.entries);
		if (touched.length === 0) return {
			annotated: 0,
			considered,
			model: `${route.provider}/${route.model}`,
			reason: "the annotated entries are no longer in the library",
			ids: []
		};
		if (references !== store.state.references) await writeStore(deps.workspace, {
			...store.state,
			updatedAt: now,
			references
		});
		if (entries !== quarantine.entries) await writeQuarantine(deps.workspace, {
			...quarantine,
			updatedAt: now,
			entries
		});
		return {
			annotated: annotatedIds.length,
			considered,
			model: `${route.provider}/${route.model}`,
			...annotatedIds.length === 0 ? { reason: "the stored annotations only described the missing evidence, so they were removed" } : {},
			ids: annotatedIds
		};
	});
}
/**
* Annotate what a capture just stored, and mark the batch entries that gained
* an annotation so the panel can show it without a second read.
*/
async function annotateCaptured(entries, deps) {
	const ids = entries.filter((entry) => entry.id !== void 0 && (entry.status === "saved" || entry.status === "quarantined")).map((entry) => entry.id);
	if (ids.length === 0) return {
		entries: [...entries],
		outcome: {
			annotated: 0,
			considered: 0,
			model: "",
			reason: "nothing was stored",
			ids: []
		}
	};
	const now = (deps.now?.() ?? /* @__PURE__ */ new Date()).toISOString();
	const store = await loadStore(deps.workspace, { now });
	const quarantine = await loadQuarantine(deps.workspace, { now });
	const pool = /* @__PURE__ */ new Map();
	for (const ref of [...store.state.references, ...quarantine.entries]) pool.set(ref.id, ref);
	const outcome = await annotateReferences(ids.map((id) => pool.get(id)).filter((ref) => ref !== void 0), deps);
	const annotated = new Set(outcome.ids);
	return {
		entries: entries.map((entry) => entry.id !== void 0 && annotated.has(entry.id) ? {
			...entry,
			annotated: true
		} : entry),
		outcome
	};
}
const MESSAGE_TYPES = {
	"user/message": "user",
	"assistant/message": "assistant",
	"tool/result": "tool"
};
function isRecord(value) {
	return typeof value === "object" && value !== null;
}
/** Concatenate text blocks; thinking, images and tool inputs are ignored. */
function blocksText(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	const parts = [];
	for (const block of content) {
		if (!isRecord(block)) continue;
		if (block["type"] !== "text") continue;
		const text = block["text"];
		if (typeof text === "string" && text !== "") parts.push(text);
	}
	return parts.join("\n");
}
/**
* Text of one message-shaped event.
*
* The persisted log uses two shapes and both are in the wild:
*
* - `user/message` carries the blocks directly under `data.content`
* - `assistant/message` and `tool/result` carry a whole message under
*   `data.message`, so their blocks live at `data.message.content`
*
* Reading only the flat shape silently dropped every assistant reply — the one
* place citations usually appear — so both are tried here.
*/
function textOfEvent(event) {
	if (MESSAGE_TYPES[event.type] === void 0 || !isRecord(event.data)) return "";
	const data = event.data;
	const direct = blocksText(data["content"]);
	if (direct !== "") return direct;
	const message = data["message"];
	if (isRecord(message)) {
		const nested = blocksText(message["content"]);
		if (nested !== "") return nested;
		const output = message["output"];
		if (typeof output === "string") return output;
	}
	return "";
}
/** Collect segments, keeping only non-empty text in the requested window. */
function segmentsFrom(events, startSeq, includeTools = false) {
	const segments = [];
	for (const event of events) {
		if (event.seq < startSeq) continue;
		const role = MESSAGE_TYPES[event.type];
		if (role === void 0 || role === "tool" && !includeTools) continue;
		const text = textOfEvent(event);
		if (text.trim() === "") continue;
		segments.push({
			seq: event.seq,
			role,
			text
		});
	}
	return segments;
}
/** Keep the newest content that fits the budget, dropping older segments whole. */
function applyBudget(segments, maxChars) {
	let total = 0;
	let cut = segments.length;
	for (let index = segments.length - 1; index >= 0; index -= 1) {
		const segment = segments[index];
		if (segment === void 0) break;
		const cost = segment.text.length;
		if (total + cost > maxChars) {
			cut = index + 1;
			break;
		}
		total += cost;
		cut = index;
	}
	return {
		segments: segments.slice(cut),
		truncated: cut > 0,
		chars: total
	};
}
/** Seqs of `turn/start` events, ascending. */
function turnStartsOf(records) {
	return records.filter((record) => record.type === "turn/start").map((record) => record.seq);
}
/**
* Message segments from the live session surface.
*
* The persisted event log can be segmented, so a long conversation's older
* messages may not be readable through `sessionQuery`. The surface is the
* in-process view of everything the transcript shows, which is exactly what
* "capture what we discussed" means — it is the fallback text source.
*/
function surfaceSegments(session, startSeq, includeTools = false) {
	if (typeof session.eventAt !== "function") return [];
	const events = [];
	for (const seq of session.surface.nodes) {
		if (seq < startSeq) continue;
		const event = session.eventAt(seq);
		if (event !== void 0) events.push(event);
	}
	return segmentsFrom(events, startSeq, includeTools);
}
/**
* Read one scope of a conversation.
*
* `query` is the preferred seam. When it is absent and `allowLegacyRead` is
* true, the deprecated `session.eventAt` path is used and `readMode` reports it;
* with neither, the result is empty and `readMode` is `'none'` — the caller is
* expected to say so instead of pretending nothing was found.
*/
async function readTranscript(options) {
	const maxChars = options.maxChars ?? 2e5;
	const empty = (resolution, readMode) => ({
		segments: [],
		readMode,
		resolution,
		truncated: false,
		chars: 0
	});
	const readViaLog = async () => {
		if (options.query === void 0) return void 0;
		try {
			return await readLogWindow(options.query);
		} catch (error) {
			if (options.session === void 0) throw error;
			return;
		}
	};
	const readLogWindow = async (query) => {
		const records = await query.listEvents(options.sessionId);
		const lastSeq = records.at(-1)?.seq ?? -1;
		if (lastSeq < 0) return empty(resolveScope([], -1, options.scope), "sessionQuery");
		const fromLog = turnStartsOf(records);
		const fromProjection = options.turnStarts?.filter((seq) => seq <= lastSeq);
		const resolution = resolveScope(fromProjection !== void 0 && fromProjection.length > 0 ? fromProjection : fromLog, lastSeq, options.scope);
		const live = options.session === void 0 ? [] : surfaceSegments(options.session, resolution.startSeq, options.includeTools ?? false);
		if (live.length > 0) {
			const budgetedLive = applyBudget(live, maxChars);
			return {
				segments: budgetedLive.segments,
				readMode: "session-surface",
				resolution,
				truncated: budgetedLive.truncated,
				chars: budgetedLive.chars
			};
		}
		const inWindow = records.filter((record) => record.seq >= resolution.startSeq).length;
		if (inWindow === 0) return empty(resolution, "sessionQuery");
		const collected = [];
		const seen = /* @__PURE__ */ new Set();
		let anchor = lastSeq;
		for (let page = 0; page < 4; page += 1) {
			const remaining = inWindow - collected.length;
			if (remaining <= 0) break;
			const want = Math.min(remaining, 50);
			const window = await query.readEvent({
				sessionId: options.sessionId,
				seq: anchor,
				before: Math.max(0, want - 1)
			});
			if (window.events.length === 0) break;
			let added = 0;
			for (const event of window.events) {
				if (seen.has(event.seq)) continue;
				seen.add(event.seq);
				collected.push(event);
				added += 1;
			}
			collected.sort((left, right) => left.seq - right.seq);
			const earliest = window.events[0]?.seq;
			if (earliest === void 0 || earliest <= resolution.startSeq) break;
			if (earliest === anchor) break;
			anchor = earliest;
			if (added === 0) break;
		}
		const capped = collected.length < inWindow;
		const budgeted = applyBudget(segmentsFrom(collected, resolution.startSeq, options.includeTools ?? false), maxChars);
		return {
			segments: budgeted.segments,
			readMode: "sessionQuery",
			resolution,
			truncated: capped || budgeted.truncated,
			chars: budgeted.chars
		};
	};
	const logged = await readViaLog();
	if (logged !== void 0) return logged;
	const session = options.session;
	if (session === void 0) return empty(resolveScope([], -1, options.scope), "none");
	if (options.allowLegacyRead !== true) {
		const resolution = resolveScope([], session.seq, options.scope);
		const budgeted = applyBudget(surfaceSegments(session, resolution.startSeq, options.includeTools ?? false), maxChars);
		if (budgeted.segments.length === 0) return empty(resolution, "none");
		return {
			segments: budgeted.segments,
			readMode: "session-surface",
			resolution,
			truncated: budgeted.truncated,
			chars: budgeted.chars
		};
	}
	const nodes = session.surface.nodes;
	const events = [];
	for (const seq of nodes) {
		const event = session.eventAt(seq);
		if (event !== void 0) events.push(event);
	}
	const resolution = resolveScope(turnStartsOf(events.map((event) => ({
		seq: event.seq,
		type: event.type
	}))), nodes.at(-1) ?? -1, options.scope);
	const budgeted = applyBudget(segmentsFrom(events, resolution.startSeq, options.includeTools ?? false), maxChars);
	return {
		segments: budgeted.segments,
		readMode: "legacy-eventAt",
		resolution,
		truncated: budgeted.truncated,
		chars: budgeted.chars
	};
}
// src/host/refs-command.ts
const REFS_USAGE = [
	"usage:",
	"  /refs                                  show capture readiness",
	"  /refs capture [--scope=turn|lastN|all] [--turns=N] [--save] [--dry-run] [--include-tools]",
	"  /refs verify --doi=… | --arxiv=… | --title=… [--json]",
	"",
	"scope: turn (default, current turn) · lastN (previous N turns, default 5) · all",
	"--save verifies each candidate and stores the ones that pass; the rest go to refs/quarantine.json."
].join("\n");
function parseRefsCommand(raw) {
	const tokens = raw.split(/\s+/u).filter((token) => token !== "");
	const sub = tokens.shift() ?? "status";
	if (sub !== "status" && sub !== "capture") return { error: `unknown subcommand "${sub}"\n${REFS_USAGE}` };
	let scopeArg = "";
	let turnsArg = "";
	let save = false;
	let dryRun = false;
	let includeTools = false;
	for (const token of tokens) {
		if (token === "--dry-run") {
			dryRun = true;
			continue;
		}
		if (token === "--save") {
			save = true;
			continue;
		}
		if (token === "--include-tools") {
			includeTools = true;
			continue;
		}
		const match = /^--(scope|turns)=(.*)$/u.exec(token);
		if (match === null) return { error: `unknown option "${token}"\n${REFS_USAGE}` };
		if (match[1] === "scope") scopeArg = match[2] ?? "";
		else turnsArg = match[2] ?? "";
	}
	return {
		sub,
		scopeArg,
		turnsArg,
		save,
		dryRun,
		includeTools
	};
}
/**
* Read the requested scope and extract candidates.
*
* One implementation serves the command and the tool so the two entry points can
* never disagree about scope semantics or dedupe.
*/
async function collectCapture(session, scopeArg, turnsArg, query, turnStarts, includeTools = false) {
	const scope = parseScope(scopeArg, turnsArg);
	if ("error" in scope) return { error: scope.error };
	const read = await readTranscript({
		sessionId: session.id,
		scope,
		query,
		session,
		allowLegacyRead: false,
		turnStarts,
		includeTools
	});
	return {
		scope,
		read,
		candidates: extractCandidates(read.segments.map((segment) => ({
			seq: segment.seq,
			text: segment.text,
			role: segment.role
		})), { includeTools })
	};
}
function formatCandidate(candidate, index) {
	const names = candidate.authors.length === 0 ? "(authors unknown)" : candidate.authors.slice(0, 3).join("; ");
	const year = candidate.year === void 0 ? "n.d." : String(candidate.year);
	const ids = [
		candidate.doi === "" ? "" : `doi:${candidate.doi}`,
		candidate.arxivId === "" ? "" : `arXiv:${candidate.arxivId}`,
		candidate.isbn === "" ? "" : `ISBN:${candidate.isbn}`,
		candidate.reportNumber === "" ? "" : `report:${candidate.reportNumber}`,
		candidate.url === "" ? "" : candidate.url
	].filter((part) => part !== "");
	return [
		`${String(index)}. [${candidate.type}] ${candidate.title === "" ? "(title unknown)" : candidate.title}`,
		`   ${names} (${year})${candidate.container === "" ? "" : ` · ${candidate.container}`}`,
		`   ${ids.length === 0 ? "no identifier" : ids.join(" · ")} · confidence ${candidate.confidence.toFixed(2)} · origins ${candidate.origins.join("+")}${candidate.needsModelEnrichment ? " · needs model" : ""}`,
		`   evidence seq ${candidate.evidence.join(",")}`
	];
}
/** Human-readable capture result shared by `/refs capture` and the tool. */
function renderCapture(run, saving = false) {
	const { read } = run;
	const resolution = read.resolution;
	const degraded = resolution.degraded === "" ? "" : resolution.degraded === "no-turn-boundaries" ? " (no turn boundaries in this session — scope widened to the whole conversation)" : ` (requested ${String(resolution.requestedTurns)} turns, session has ${String(resolution.turns)})`;
	const lines = [
		saving ? "dsh-refkeeper capture — candidates queued for verification and saving" : "dsh-refkeeper capture — candidates only, nothing saved yet",
		`scope: ${describeScope(run.scope)}${degraded}`,
		`window: seq ${String(resolution.startSeq)}..${String(resolution.endSeq)}, ${String(resolution.turns)} turn(s), read via ${read.readMode}`,
		`scanned: ${String(read.segments.length)} message(s), ${String(read.chars)} chars${read.truncated ? ` (${captureWindowNotice(read.chars)})` : ""}`,
		`candidates: ${String(run.candidates.length)}`
	];
	if (run.candidates.length === 0) lines.push(read.readMode === "none" ? "no read path available: this host exposes neither sessionQuery nor a live session." : "no DOI / arXiv id / ISBN / report number / citation string found in this scope.");
	else for (const [index, candidate] of run.candidates.entries()) lines.push(...formatCandidate(candidate, index + 1));
	if (!saving) lines.push("run `/refs verify --doi=…` on one candidate, or `/refs save` to store it");
	return lines.join("\n");
}
/** Execute one `/refs` line against a session. Pure I/O through `deps.query`. */
async function runRefsCommand(raw, session, deps) {
	const parsed = parseRefsCommand(raw.trim());
	if ("error" in parsed) return {
		kind: "error",
		text: parsed.error
	};
	if (parsed.sub === "status") {
		const records = deps.query === void 0 ? void 0 : await deps.query.listEvents(session.id);
		const turnCount = records === void 0 ? -1 : records.filter((record) => record.type === "turn/start").length;
		return {
			kind: "success",
			text: [
				`dsh-refkeeper · sdk ${deps.sdkVersion}`,
				`session ${session.id}`,
				records === void 0 ? "read seam: sessionQuery unavailable on this host (capture will report readMode=none)" : `read seam: sessionQuery · ${String(records.length)} events · ${String(turnCount)} turn(s)`,
				"storage: refs/refs.json (verified) + refs/quarantine.json (⚠) · verification: /refs verify (Crossref, OpenAlex, arXiv, DataCite)",
				REFS_USAGE
			].join("\n")
		};
	}
	const run = await collectCapture(session, parsed.scopeArg, parsed.turnsArg, deps.query, deps.turnStarts?.(session), parsed.includeTools);
	if ("error" in run) return {
		kind: "error",
		text: `${run.error}\n${REFS_USAGE}`
	};
	const preview = renderCapture(run, parsed.save);
	if (!parsed.save) return {
		kind: "success",
		text: preview
	};
	if (deps.save === void 0) return {
		kind: "error",
		text: "capture --save is unavailable on this host build; restart or update dsh-refkeeper, then retry. No references were saved."
	};
	const transcript = run.read.segments.map((segment) => ({
		seq: segment.seq,
		text: segment.text,
		role: segment.role
	}));
	const summary = await deps.save(run.candidates, {
		lines: transcript,
		truncated: run.read.truncated,
		chars: run.read.chars
	});
	const stored = summary.saved + summary.quarantined;
	const lines = [
		preview,
		`saved: ${String(summary.saved)} · quarantine: ${String(summary.quarantined)} · skipped (no title): ${String(summary.skipped)} · failed: ${String(summary.failed)}`,
		summary.skipped > 0 ? "Candidates without a title cannot be verified: fill them in via 手动添加 or ask the model to complete them." : stored > 0 ? "This capture is now the default export scope: `/refs export` writes just these entries; `/refs export --all` writes the whole library." : "Nothing was stored, so the export scope is unchanged."
	];
	const outcome = summary.annotations;
	if (outcome !== void 0) lines.push(outcome.reason === void 0 ? `annotations: ${String(outcome.annotated)} of ${String(outcome.considered)} annotated by ${outcome.model}` : `annotations: skipped — ${outcome.reason}`);
	if (summary.batch !== void 0) lines.push(encodeBatch(summary.batch));
	return {
		kind: "success",
		text: lines.join("\n")
	};
}
// src/host/verify-command.ts
const VERIFY_USAGE = [
	"usage:",
	"  /refs verify --doi=10.1000/xyz",
	"  /refs verify --arxiv=2301.00001",
	"  /refs verify --title=\"论文标题\" [--year=2024] [--author=Zhang] [--json]",
	"",
	"Routes: DOI→Crossref/DataCite/OpenAlex; arXiv→arXiv; PMID→PubMed; PMCID→PMC",
	"search + PMID crosswalk; ISBN→Open Library; report number→DataCite; title-only→",
	"Crossref/OpenAlex/arXiv (at most three sources concurrently). PMID/PMCID are",
	"available through ref_verify; slash-command flags above remain DOI/arXiv/title.",
	"Checks title / year (±1) / first author; anything short of 3/3 with a real source",
	"goes to the ⚠ region."
].join("\n");
/** Split on whitespace but keep `--title="two words"` as one token. */
function tokenize(raw) {
	const out = [];
	let current = "";
	let quoted = false;
	for (const char of raw) {
		if (char === "\"") {
			quoted = !quoted;
			continue;
		}
		if (!quoted && /\s/u.test(char)) {
			if (current !== "") out.push(current);
			current = "";
			continue;
		}
		current += char;
	}
	if (current !== "") out.push(current);
	return out;
}
function parseVerifyArgs(raw) {
	const tokens = tokenize(raw);
	const parsed = {
		doi: "",
		arxivId: "",
		title: "",
		year: void 0,
		authors: [],
		json: false
	};
	for (const token of tokens) {
		if (token === "--json") {
			parsed.json = true;
			continue;
		}
		const match = /^--(doi|arxiv|title|year|author)=(.*)$/u.exec(token);
		if (match === null) return { error: `unknown option "${token}"\n${VERIFY_USAGE}` };
		const option = match[1] ?? "";
		const value = match[2] ?? "";
		if (value === "") return { error: `--${option} needs a value\n${VERIFY_USAGE}` };
		if (option === "doi") parsed.doi = value;
		else if (option === "arxiv") parsed.arxivId = value;
		else if (option === "title") parsed.title = value;
		else if (option === "author") parsed.authors.push(value);
		else {
			if (!/^\d{4}$/u.test(value)) return { error: `--year expects a 4-digit year, got "${value}"\n${VERIFY_USAGE}` };
			parsed.year = Number(value);
		}
	}
	if (parsed.doi === "" && parsed.arxivId === "" && parsed.title === "") return { error: `supply --doi, --arxiv or --title\n${VERIFY_USAGE}` };
	return parsed;
}
function mark(pass) {
	return pass ? "✓" : "✗";
}
function condition(label, check) {
	const score = check.score < 0 ? "" : ` (${check.score.toFixed(2)})`;
	return `  ${mark(check.pass)} ${label}: ${check.ours} ↔ ${check.theirs}${score}`;
}
const STATUS_LABEL = {
	verified: "verified — enters the main table",
	warning: "⚠ warning — needs a human look before export",
	quarantined: "⚠ quarantined — no authoritative source confirms this work",
	unverified: "⚠ unverified — the registries could not be reached; retry later"
};
/** Human-readable verdict, shared by the command and the tool renderer. */
function renderVerify(outcome, privateMode = false) {
	const { report } = outcome;
	const lines = [
		`dsh-refkeeper verify — ${privateMode && report.status === "unverified" ? "⚠ unverified — private mode prevented registry requests" : STATUS_LABEL[report.status]}`,
		`passed ${String(report.passed)}/3 · sources: ${report.sources.length === 0 ? "none" : report.sources.join(", ")}${report.matchedSource === void 0 ? "" : ` · matched ${report.matchedSource}`}`,
		condition("title ", report.title),
		condition("year  ", report.year),
		condition("author", report.firstAuthor)
	];
	if (report.reasons.length > 0) lines.push(`reasons: ${report.reasons.join(", ")}`);
	if (report.partial) lines.push("partial: at least one registry errored or timed out");
	if (outcome.lookup.records.length > 0) {
		lines.push("records:");
		for (const record of outcome.lookup.records.slice(0, 5)) {
			const year = record.year === void 0 ? "n.d." : String(record.year);
			lines.push(`  · ${record.source} · ${year} · ${record.title}`);
		}
	}
	return lines.join("\n");
}
async function runVerifyCommand(raw, deps) {
	const parsed = parseVerifyArgs(raw.trim());
	if ("error" in parsed) return {
		kind: "error",
		text: parsed.error
	};
	const claim = {
		doi: parsed.doi,
		arxivId: parsed.arxivId,
		title: parsed.title,
		year: parsed.year,
		authors: parsed.authors
	};
	const outcome = await deps.verify(claim);
	const privateNotice = "Private mode prevented registry requests; this result is not verified.";
	if (parsed.json) return {
		kind: "success",
		text: JSON.stringify({
			report: outcome.report,
			records: outcome.lookup.records,
			...deps.privateMode === true ? {
				privateMode: true,
				notice: privateNotice
			} : {}
		}, null, 2)
	};
	return {
		kind: "success",
		text: `${renderVerify(outcome, deps.privateMode === true)}${deps.privateMode === true ? `\n${privateNotice}` : ""}`
	};
}
// src/index.ts
/** Process-local fallback for calls that do not expose a workspace path. */
const verifyCache = new LookupCache();
const verifyCachesByWorkspace = /* @__PURE__ */ new Map();
function lookupCacheForWorkspace(workspace) {
	if (workspace.trim() === "") return verifyCache;
	const root = resolve(workspace);
	let cache = verifyCachesByWorkspace.get(root);
	if (cache === void 0) {
		cache = new PersistentLookupCache(join(root, "refs", "cache", "registry-lookups.json"));
		verifyCachesByWorkspace.set(root, cache);
	}
	return cache;
}
/**
* Human label for the scope flags on a `/refs capture …` line, reused for the
* persisted batch so the panel can show what was captured.
*/
function scopeLabelOf(raw) {
	const parsed = parseRefsCommand(raw);
	if ("error" in parsed) return "last capture";
	const scope = parseScope(parsed.scopeArg, parsed.turnsArg);
	return "error" in scope ? "last capture" : describeScope(scope);
}
function oneLineError(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu, " ").replace(/\s+/gu, " ").trim().slice(0, 240) || "unknown error";
}
const PACKAGE_NAME = "dsh-refkeeper";
/** Cordis service key this plugin provides. */
const SERVICE_KEY = "refkeeper";
/**
* Reports which SDK build the plugin is actually running against.
*
* The host version is deliberately not read from `package.json` top-level
* `version` (that is the plugin's own), and not assumed from an env var (the
* desktop app does not export one). Resolving the peer package that carries
* the tool/session contracts answers the question that matters: which API
* surface is live in this process.
*/
function probeSdkVersion() {
	const fromEnv = process.env["DSH_VERSION"];
	if (fromEnv !== void 0 && fromEnv !== "") return fromEnv;
	try {
		return createRequire(import.meta.url)("@deepseek-ai/dsh-tools/package.json").version;
	} catch {
		return;
	}
}
const probeSchema = {
	type: "object",
	additionalProperties: false,
	properties: {
		plugin: { type: "string" },
		dshVersion: { type: "string" },
		agent: { type: "boolean" },
		sessionId: { type: "string" },
		cwd: { type: "string" },
		surfaceNodes: { type: "integer" },
		firstSeq: { type: "integer" },
		lastSeq: { type: "integer" },
		turnStarts: { type: "integer" },
		currentTurnStartSeq: { type: "integer" },
		currentTurnEvents: { type: "integer" },
		nodeTypes: { type: "string" },
		outlineTurns: { type: "integer" },
		turnOutline: { type: "string" },
		writeOk: { type: "boolean" },
		writePath: { type: "string" },
		writeError: { type: "string" }
	}
};
function errorCode(error) {
	if (typeof error === "object" && error !== null && "code" in error) return String(error.code);
	return error instanceof Error ? error.message : String(error);
}
async function writeProbe(cwd) {
	if (cwd === "") return {
		writeOk: false,
		writePath: "",
		writeError: "no-cwd"
	};
	const dir = join(cwd, ".refkeeper");
	const path = join(dir, "probe.json");
	try {
		await mkdir(dir, { recursive: true });
		await writeFile(path, `${JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString() })}\n`, "utf8");
		return {
			writeOk: true,
			writePath: path,
			writeError: ""
		};
	} catch (error) {
		return {
			writeOk: false,
			writePath: path,
			writeError: errorCode(error)
		};
	}
}
/** Set when the host exposes `sessionProjections`; `undefined` on hosts without it. */
let projections;
/**
* Set when the host exposes `sessionQuery`. This is the sanctioned async read
* seam for the session log (turn boundaries + event payloads); when absent, the
* capture paths degrade loudly instead of guessing.
*/
let sessionQuery;
let directoryPickerController;
let hostFs;
let llmService;
let defaultModelService;
/**
* `currentSelection()` returns a detached model selection whose shape belongs to
* the host; only provider and model matter here, and they are read defensively.
*/
function routeOf(selection) {
	if (typeof selection !== "object" || selection === null) return void 0;
	const raw = selection;
	const provider = typeof raw["provider"] === "string" ? raw["provider"] : void 0;
	const model = typeof raw["model"] === "string" ? raw["model"] : void 0;
	return provider === void 0 || model === void 0 ? void 0 : {
		provider,
		model
	};
}
/**
* Optional host services may mount after this plugin's constructor runs, so a
* value captured at mount time can stay undefined for the whole process. Probe
* again on demand instead of trusting the first look.
*/
let serviceLookup;
/**
* Turn boundaries from the `turnOutline` projection.
*
* The persisted event log can be segmented, so a long session's older
* `turn/start` events may not be visible through `sessionQuery.listEvents`.
* The projection is folded by the host itself and therefore still knows them.
*/
function outlineTurnStarts(session) {
	if (session === void 0 || projections === void 0) return void 0;
	const turns = projections.stateOf(session, "turnOutline")?.turns;
	if (turns === void 0 || turns.length === 0) return void 0;
	return turns.map((entry) => entry.seq);
}
/** Diagnostic tool: reports the live-session contract this plugin builds on. */
const refPingTool = defineTool({
	name: "ref_ping",
	description: "Diagnose the dsh-refkeeper plugin: report whether the tool can reach the live session, how many model-visible surface nodes and turns it sees, and whether the session workspace is writable from a tool. Reads only; writes at most .refkeeper/probe.json inside the session workspace.",
	parameters: {},
	output: {
		schema: probeSchema,
		render(_args, value) {
			return [{
				type: "text",
				text: [
					`plugin: ${value.plugin}`,
					`dsh: ${value.dshVersion}`,
					`agent: ${value.agent}`,
					`session: ${value.sessionId === "" ? "(none)" : value.sessionId}`,
					`cwd: ${value.cwd === "" ? "(none)" : value.cwd}`,
					`surface nodes: ${value.surfaceNodes} (seq ${value.firstSeq}..${value.lastSeq})`,
					`turns: ${value.turnStarts} total, current turn starts at seq ${value.currentTurnStartSeq} with ${value.currentTurnEvents} events`,
					`node types: ${value.nodeTypes}`,
					`turnOutline: ${value.outlineTurns === -1 ? "(unit not registered)" : `${value.outlineTurns} turn(s) [${value.turnOutline}]`}`,
					`workspace write: ${value.writeOk ? "ok" : `failed (${value.writeError})`}${value.writePath === "" ? "" : ` at ${value.writePath}`}`
				].join("\n")
			}];
		}
	},
	async execute(_args, exec) {
		const agent = exec.agent;
		const session = agent?.session;
		const nodes = session?.surface.nodes ?? [];
		let turnStartSeqs = [];
		if (session !== void 0 && sessionQuery !== void 0) turnStartSeqs = (await sessionQuery.listEvents(session.id)).filter((record) => record.type === "turn/start").map((record) => record.seq);
		else if (session !== void 0) {
			for (const seq of nodes) if (session.eventAt(seq)?.type === "turn/start") turnStartSeqs.push(seq);
		}
		const currentTurnStartSeq = turnStartSeqs.at(-1);
		const currentTurnEvents = currentTurnStartSeq === void 0 ? 0 : nodes.filter((seq) => seq >= currentTurnStartSeq).length;
		const outline = session === void 0 || projections === void 0 ? void 0 : projections.stateOf(session, "turnOutline");
		const cwd = session?.header.cwd ?? "";
		const write = await writeProbe(cwd);
		return {
			plugin: PACKAGE_NAME,
			dshVersion: probeSdkVersion() ?? "unknown",
			agent: agent !== void 0,
			sessionId: session?.id ?? "",
			cwd,
			surfaceNodes: nodes.length,
			firstSeq: nodes.at(0) ?? -1,
			lastSeq: nodes.at(-1) ?? -1,
			turnStarts: turnStartSeqs.length,
			currentTurnStartSeq: currentTurnStartSeq ?? -1,
			currentTurnEvents,
			nodeTypes: session === void 0 ? "" : nodes.map((seq) => `${seq}:${session.eventAt(seq)?.type ?? "?"}`).join(" "),
			outlineTurns: outline === void 0 ? -1 : outline.turns?.length ?? 0,
			turnOutline: outline?.turns?.map((entry) => `${entry.turn}@${entry.seq}`).join(" ") ?? "",
			...write
		};
	}
});
/**
* Verification as a model-facing tool.
*
* Same three conditions as `/refs verify`: a title alone that "looks right" is
* not enough, and a candidate never becomes `verified` without a registry that
* actually returns the work. The ⚠ statuses are deliberately distinct so the
* model can say "the network failed, retry" instead of "this citation is fake".
*/
const refVerifyTool = defineTool({
	name: "ref_verify",
	description: "Identifier routing across Refkeeper: DOI→Crossref/DataCite/OpenAlex; arXiv id→arXiv; PMID→PubMed; PMCID→PMC search and PMID crosswalk; ISBN→Open Library; report number→DataCite; title-only→Crossref/OpenAlex/arXiv. ISBN and report-number routes are candidate discovery only and do not count as verification evidence. At most three sources are queried concurrently. The ref_verify inputs are title, authors, year, doi, arxivId, pmid and pmcid. The verdict is `verified` only when title strongly matches, year is within ±1, the first author matches AND at least one registry returns the work; `warning` (2/3), `quarantined` (0-1/3 or no registry hit) and `unverified` (registries unreachable) all belong in the ⚠ region and must not be exported. A bare DOI/arXiv id/PMID/PMCID with no title is an existence check: the matched record supplies the claim.",
	parameters: {
		title: {
			type: "string",
			description: "Claimed title, as written in the conversation."
		},
		authors: {
			type: "array",
			items: { type: "string" },
			description: "Claimed author names in citation order; only the first is compared."
		},
		alternateTitles: {
			type: "array",
			items: { type: "string" },
			description: "Optional known title spellings; no automatic translation is performed."
		},
		alternateAuthors: {
			type: "array",
			items: { type: "string" },
			description: "Optional alternate author names in citation order; only the first is compared. Equivalent first-author spellings may also be read from the workspace refs/aliases.json."
		},
		year: {
			type: "integer",
			description: "Claimed publication year."
		},
		doi: {
			type: "string",
			description: "DOI without the https://doi.org/ prefix."
		},
		arxivId: {
			type: "string",
			description: "arXiv identifier, e.g. 2401.01234."
		},
		pmid: {
			type: "string",
			description: "PubMed identifier, e.g. 25882522."
		},
		pmcid: {
			type: "string",
			description: "PubMed Central identifier, e.g. PMC7840891."
		}
	},
	output: {
		schema: {
			type: "object",
			additionalProperties: false,
			properties: {
				status: { type: "string" },
				passed: { type: "integer" },
				matchedSource: { type: "string" },
				partial: { type: "boolean" },
				reasonsJson: { type: "string" },
				reportJson: { type: "string" },
				note: { type: "string" }
			}
		},
		render(_args, value) {
			return [{
				type: "text",
				text: [
					`${value.status} · passed ${String(value.passed)}/3${value.matchedSource === "" ? "" : ` · matched ${value.matchedSource}`}${value.partial ? " · partial" : ""}`,
					value.reportJson,
					value.note
				].join("\n")
			}];
		}
	},
	async execute(args, exec) {
		if ((args.title ?? "") === "" && (args.doi ?? "") === "" && (args.arxivId ?? "") === "" && (args.pmid ?? "") === "" && (args.pmcid ?? "") === "") return {
			status: "unverified",
			passed: 0,
			matchedSource: "",
			partial: false,
			reasonsJson: "[\"no-identity\"]",
			reportJson: JSON.stringify({
				status: "unverified",
				passed: 0,
				note: "Rejected: supply a title, a DOI, an arXiv id, a PMID or a PMCID. Verification needs an identity to look up."
			}),
			note: "Nothing was queried: the claim had no identity."
		};
		const session = exec?.agent?.session;
		const cwd = workspaceOf(session);
		const config = cwd === "" ? normalizeRegistrySettings({}) : await readRegistrySettings(cwd);
		const outcome = await verifyCandidate({
			title: args.title,
			authors: args.authors,
			alternateTitles: args.alternateTitles,
			alternateAuthors: args.alternateAuthors,
			year: args.year,
			doi: args.doi,
			arxivId: args.arxivId,
			pmid: args.pmid,
			pmcid: args.pmcid
		}, {
			cache: lookupCacheForWorkspace(cwd),
			mailto: config.settings.mailto,
			registryBaseUrls: config.settings.registryBaseUrls,
			privateMode: config.settings.privateMode,
			aliases: cwd === "" ? emptyAliasTable : await loadAliasTable(cwd)
		});
		const report = outcome.report;
		const note = config.settings.privateMode ? "Private mode prevented registry requests; this result is not verified and does not indicate whether the citation is correct." : report.status === "verified" ? "All three conditions passed against a live registry; this reference may enter the table." : report.status === "unverified" ? "The registries could not be reached; this is not evidence the citation is wrong. Retry later." : "Kept out of the main table: the claim is not confirmed by a registry (⚠ region).";
		const warnings = config.warnings.length > 0 ? `\nRegistry settings warning: ${config.warnings.join(", ")}; defaults were used for invalid values.` : "";
		return {
			status: report.status,
			passed: report.passed,
			matchedSource: report.matchedSource ?? "",
			partial: report.partial,
			reasonsJson: JSON.stringify(report.reasons),
			reportJson: JSON.stringify({
				report,
				records: outcome.lookup.records
			}),
			note: `${note}${warnings}`
		};
	}
});
const captureSchema = {
	type: "object",
	additionalProperties: false,
	properties: {
		accepted: { type: "boolean" },
		scope: { type: "string" },
		readMode: { type: "string" },
		turns: { type: "integer" },
		messages: { type: "integer" },
		chars: { type: "integer" },
		truncated: { type: "boolean" },
		candidatesJson: { type: "string" },
		note: { type: "string" }
	}
};
/**
* Pass 3 of extraction: the model states what a reference is.
*
* Structured fields supplied here outrank regex guesses during merge, and
* `scope` optionally widens the answer with everything regex found in the same
* window so the model and the scanner never produce two competing tables.
*/
function workspaceOf(session) {
	return session?.header?.cwd ?? "";
}
function optionalService(name, current, remember) {
	if (current !== void 0) return current;
	if (serviceLookup === void 0) return void 0;
	try {
		const found = serviceLookup(name);
		if (found !== void 0) remember(found);
		return found;
	} catch {
		return;
	}
}
async function storeDeps(cwd, signal) {
	const picker = optionalService("directoryPickerController", directoryPickerController, (value) => {
		directoryPickerController = value;
	});
	const fs = optionalService("fs", hostFs, (value) => {
		hostFs = value;
	});
	const config = cwd === "" ? normalizeRegistrySettings({}) : await readRegistrySettings(cwd);
	const privateMode = config.settings.privateMode;
	const aliases = cwd === "" ? emptyAliasTable : await loadAliasTable(cwd);
	const verificationOptions = {
		cache: lookupCacheForWorkspace(cwd),
		mailto: config.settings.mailto,
		registryBaseUrls: config.settings.registryBaseUrls,
		privateMode,
		aliases,
		...signal === void 0 ? {} : { signal }
	};
	return {
		workspace: cwd,
		...picker === void 0 ? {} : { directoryPicker: picker },
		...fs === void 0 ? {} : { fs },
		...signal === void 0 ? {} : { signal },
		privateMode,
		allowManualConfirm: privateMode,
		resolveIdentifiers: async (doi, arxivId, pmid, pmcid, reportNumber, isbn, url) => {
			if (privateMode) return void 0;
			if (doi === "" && arxivId === "" && pmid === "" && pmcid === "" && isbn === "" && reportNumber === "") return void 0;
			const outcome = await verifyCandidate({
				...doi === "" ? {} : { doi },
				...arxivId === "" ? {} : { arxivId },
				...pmid === "" ? {} : { pmid },
				...pmcid === "" ? {} : { pmcid },
				...reportNumber === "" ? {} : { reportNumber },
				...isbn === "" ? {} : { isbn },
				...url === "" ? {} : { url }
			}, verificationOptions);
			const wanted = doi.toLowerCase();
			return outcome.records.find((record) => (record.doi ?? "").toLowerCase() === wanted && wanted !== "") ?? outcome.records.find((record) => record.source === "arxiv" && record.id.toLowerCase() === arxivId.toLowerCase()) ?? outcome.records[0];
		},
		verify: async (ref) => {
			return (await verifyCandidate(verificationClaimOf(ref), verificationOptions)).report;
		}
	};
}
const saveSchema = {
	type: "object",
	additionalProperties: false,
	properties: {
		accepted: { type: "boolean" },
		status: { type: "string" },
		id: { type: "string" },
		quarantined: { type: "boolean" },
		message: { type: "string" }
	}
};
const exportSchema = {
	type: "object",
	additionalProperties: false,
	properties: {
		ok: { type: "boolean" },
		message: { type: "string" }
	}
};
/** Persist one reference: verify first, then main table or ⚠ quarantine. */
const refSaveTool = defineTool({
	name: "ref_save",
	description: "Save one bibliographic reference to this workspace's refs/refs.json after running the three-condition verification (title + year ±1 + first author, all against a real registry record). Verified references enter the main table; anything else is written to refs/quarantine.json and excluded from export. Supply the annotation fields grounded in the conversation: summary (what the work says), relevance (why it matters for the user's task), evidence (the exact claim or quote from the conversation), caveats (limits the user should know).",
	parameters: {
		title: {
			type: "string",
			required: true,
			description: "Work title, in its original language."
		},
		authors: {
			type: "array",
			items: { type: "string" },
			description: "Author names in citation order."
		},
		year: {
			type: "integer",
			description: "Publication year."
		},
		type: {
			type: "string",
			enum: [
				"journalArticle",
				"conferencePaper",
				"preprint",
				"report",
				"thesis",
				"book",
				"webpage"
			],
			description: "Reference type; defaults to journalArticle."
		},
		doi: {
			type: "string",
			description: "DOI without the https://doi.org/ prefix."
		},
		arxivId: {
			type: "string",
			description: "arXiv identifier, e.g. 2401.01234."
		},
		isbn: {
			type: "string",
			description: "ISBN for books. On its own it cannot be verified — supply a title so the registries can be searched."
		},
		lccn: {
			type: "string",
			description: "Library of Congress Control Number for a book; stored as an identifier, not verification evidence."
		},
		oclc: {
			type: "string",
			description: "WorldCat OCLC number for a book; stored as an identifier, not verification evidence."
		},
		openlibraryId: {
			type: "string",
			description: "Open Library book ID (e.g. OL123M); stored as an identifier, not verification evidence."
		},
		reportNumber: {
			type: "string",
			description: "Technical report number, e.g. NUREG/CR-1234, PB123456. On its own it cannot be verified — supply a title, or the DOI if the report has one."
		},
		url: {
			type: "string",
			description: "Landing page URL. A URL carrying a DOI or arXiv id is resolved from it; one that does not cannot be verified."
		},
		container: {
			type: "string",
			description: "Journal, conference, publisher or report series."
		},
		volume: { type: "string" },
		issue: { type: "string" },
		pages: { type: "string" },
		language: {
			type: "string",
			description: "ISO 639-1 code when the work is not English, e.g. \"zh\"."
		},
		tags: {
			type: "array",
			items: { type: "string" }
		},
		summary: {
			type: "string",
			description: "Annotation: what the work says, in the user's language."
		},
		relevance: {
			type: "string",
			description: "Annotation: why it matters for the current task."
		},
		evidence: {
			type: "string",
			description: "Annotation: the conversation claim or quote that grounds it."
		},
		caveats: {
			type: "string",
			description: "Annotation: limits, biases or open questions."
		}
	},
	output: {
		schema: saveSchema,
		render(_args, value) {
			return [{
				type: "text",
				text: value.message
			}];
		}
	},
	async execute(args, exec) {
		const session = exec?.agent?.session;
		const cwd = workspaceOf(session);
		if (cwd === "") return {
			accepted: false,
			status: "error",
			id: "",
			quarantined: false,
			message: "no workspace: the session has no cwd, so refs/ cannot be written."
		};
		const annotation = {
			...args.summary ? { summary: args.summary } : {},
			...args.relevance ? { relevance: args.relevance } : {},
			...args.evidence ? { evidence: args.evidence } : {},
			...args.caveats ? { caveats: args.caveats } : {},
			source: "model",
			status: "complete"
		};
		const payload = {
			title: args.title,
			authors: args.authors ?? [],
			...args.year !== void 0 ? { year: args.year } : {},
			type: args.type ?? "journalArticle",
			...args.doi ? { identifiers: { doi: args.doi } } : {},
			...args.arxivId ? { identifiers: { arxiv: args.arxivId } } : {},
			...args.isbn ? { identifiers: { isbn: args.isbn } } : {},
			...args.reportNumber ? { identifiers: { reportNumber: args.reportNumber } } : {},
			...args.container ? { containerTitle: args.container } : {},
			...args.volume ? { volume: args.volume } : {},
			...args.issue ? { issue: args.issue } : {},
			...args.pages ? { pages: args.pages } : {},
			...args.language ? { language: args.language } : {},
			...args.url ? { url: args.url } : {},
			...args.tags ? { tags: args.tags } : {},
			annotation,
			provenance: {
				...session && "id" in session ? {} : {},
				trigger: "tool",
				capturedAt: (/* @__PURE__ */ new Date()).toISOString()
			}
		};
		const ids = {
			doi: args.doi,
			arxiv: args.arxivId,
			isbn: args.isbn,
			lccn: args.lccn,
			oclc: args.oclc,
			openlibraryId: args.openlibraryId,
			reportNumber: args.reportNumber
		};
		const withIds = {
			...payload,
			identifiers: Object.fromEntries(Object.entries(ids).filter(([, value]) => value !== void 0 && value !== ""))
		};
		const result = await saveFromPayload(withIds, await storeDeps(cwd));
		return {
			accepted: result.kind === "success",
			status: result.status ?? (result.kind === "success" ? "stored" : "error"),
			id: result.id ?? "",
			quarantined: result.quarantined === true,
			message: result.text
		};
	}
});
/** Export the library as BibTeX and/or RIS inside the workspace. */
const refExportTool = defineTool({
	name: "ref_export",
	description: "Export this workspace's verified references to refs/exports/ as BibTeX and/or RIS. Quarantined (⚠) entries are excluded unless includeQuarantine is true. Both exporters are deterministic: re-exporting an unchanged library yields identical bytes, which keeps diffs and golden tests meaningful.",
	parameters: {
		format: {
			type: "string",
			enum: [
				"bibtex",
				"bbt-bibtex",
				"ris",
				"both"
			],
			description: "Defaults to both. Use bbt-bibtex for Better BibTeX citekeys."
		},
		out: {
			type: "string",
			description: "Workspace-relative path; only valid with a single format. Defaults to refs/exports/refs-<timestamp>.<ext>."
		},
		includeQuarantine: {
			type: "boolean",
			description: "Include ⚠ entries. Default false: they never leave the workspace by default."
		},
		all: {
			type: "boolean",
			description: "Export the whole library. Default false exports only the last capture batch (what the user just captured); pass true when the user asks for the complete bibliography."
		}
	},
	output: {
		schema: exportSchema,
		render(_args, value) {
			return [{
				type: "text",
				text: value.message
			}];
		}
	},
	async execute(args, exec) {
		const session = exec?.agent?.session;
		const cwd = workspaceOf(session);
		if (cwd === "") return {
			ok: false,
			message: "no workspace: the session has no cwd."
		};
		const result = await exportLibrary({
			format: args.format ?? "both",
			...args.out ? { out: args.out } : {},
			includeQuarantine: args.includeQuarantine ?? false,
			all: args.all ?? false
		}, { workspace: cwd });
		return {
			ok: result.kind === "success",
			message: result.text
		};
	}
});
const refCaptureTool = defineTool({
	name: "ref_capture",
	description: "Capture a bibliographic reference from the current conversation. Pass the fields you can ground in the conversation (title, authors, year, DOI, arXiv id, ISBN, LCCN, OCLC, Open Library ID, report number, container, pages); fields you omit are left for regex extraction. LCCN, OCLC and Open Library IDs are stored as identifiers only and are not verification evidence. With scope=\"turn\"|\"lastN\"|\"all\" the result is merged with every reference found in that conversation window. This tool only previews candidates; `/refs capture --save` or ref_save verifies and stores them.",
	parameters: {
		title: {
			type: "string",
			description: "Work title, in the language it appears in the conversation."
		},
		authors: {
			type: "array",
			items: { type: "string" },
			description: "Author names in citation order, e.g. [\"Zhang, S.\", \"Li, W.\"]."
		},
		year: {
			type: "integer",
			description: "Publication year (four digits)."
		},
		type: {
			type: "string",
			enum: [
				"journalArticle",
				"conferencePaper",
				"preprint",
				"report",
				"thesis",
				"book",
				"webpage"
			],
			description: "Reference type; defaults to journalArticle."
		},
		doi: {
			type: "string",
			description: "DOI without the https://doi.org/ prefix."
		},
		arxivId: {
			type: "string",
			description: "arXiv identifier, e.g. 2401.01234 or 2401.01234v2."
		},
		isbn: {
			type: "string",
			description: "ISBN for books. On its own it cannot be verified — supply a title so the registries can be searched."
		},
		lccn: {
			type: "string",
			description: "Library of Congress Control Number for a book; stored as an identifier, not verification evidence."
		},
		oclc: {
			type: "string",
			description: "WorldCat OCLC number for a book; stored as an identifier, not verification evidence."
		},
		openlibraryId: {
			type: "string",
			description: "Open Library book ID (e.g. OL123M); stored as an identifier, not verification evidence."
		},
		reportNumber: {
			type: "string",
			description: "Technical report number, e.g. NUREG/CR-1234, PB123456. On its own it cannot be verified — supply a title, or the DOI if the report has one."
		},
		url: {
			type: "string",
			description: "Landing page URL. A URL carrying a DOI or arXiv id is resolved from it; one that does not cannot be verified."
		},
		container: {
			type: "string",
			description: "Journal, conference, publisher or report series name."
		},
		volume: { type: "string" },
		issue: { type: "string" },
		pages: {
			type: "string",
			description: "Page range or article number, e.g. 45-67 or e12345."
		},
		scope: {
			type: "string",
			enum: [
				"turn",
				"lastN",
				"all"
			],
			description: "Also scan this conversation window with regex extraction and merge the results."
		},
		turns: {
			type: "integer",
			description: "N for scope=\"lastN\" (1..500, default 5)."
		},
		includeTools: {
			type: "boolean",
			description: "Include tool outputs in the scan. Default false because search results and plugin output are noisy."
		},
		evidence: {
			type: "array",
			items: { type: "integer" },
			description: "Session seq numbers where the reference appears, when known."
		}
	},
	output: {
		schema: captureSchema,
		render(_args, value) {
			const candidates = JSON.parse(value.candidatesJson);
			return [{
				type: "text",
				text: [
					`accepted: ${String(value.accepted)} · scope: ${value.scope} · read: ${value.readMode} · truncated: ${String(value.truncated)}${value.truncated ? ` · ${captureWindowNotice(value.chars)}` : ""}`,
					`candidates: ${String(candidates.length)}`,
					value.candidatesJson,
					value.note
				].join("\n")
			}];
		}
	},
	async execute(args, exec) {
		const hasIdentity = (args.title ?? "") !== "" || (args.doi ?? "") !== "" || (args.arxivId ?? "") !== "" || (args.isbn ?? "") !== "" || (args.lccn ?? "") !== "" || (args.oclc ?? "") !== "" || (args.openlibraryId ?? "") !== "" || (args.reportNumber ?? "") !== "" || (args.url ?? "") !== "";
		if (!hasIdentity && args.scope === void 0) return {
			accepted: false,
			scope: "none",
			readMode: "none",
			turns: 0,
			messages: 0,
			chars: 0,
			truncated: false,
			candidatesJson: "[]",
			note: "Rejected: supply at least one of title, doi, arxivId, isbn, lccn, oclc, openlibraryId, reportNumber or url. isbn, reportNumber and url identify a work but cannot be looked up on their own — add a title, or a DOI where the work has one. lccn, oclc and openlibraryId are stored identifiers only, not verification evidence."
		};
		const modelInput = {
			title: args.title ?? "",
			authors: args.authors,
			year: args.year,
			type: args.type,
			doi: args.doi,
			arxivId: args.arxivId,
			isbn: args.isbn,
			lccn: args.lccn,
			oclc: args.oclc,
			openlibraryId: args.openlibraryId,
			reportNumber: args.reportNumber,
			url: args.url,
			container: args.container,
			volume: args.volume,
			issue: args.issue,
			pages: args.pages,
			evidence: args.evidence
		};
		const fromModel = hasIdentity ? candidateFromModel({
			...modelInput,
			evidence: sanitizeEvidence(modelInput.evidence ?? [], void 0)
		}) : void 0;
		const scopeArg = args.scope ?? "";
		const session = exec.agent?.session;
		if (scopeArg === "") return {
			accepted: true,
			scope: "model-only",
			readMode: "none",
			turns: 0,
			messages: 0,
			chars: 0,
			truncated: false,
			candidatesJson: JSON.stringify(fromModel === void 0 ? [] : [fromModel]),
			note: "Nothing persisted by this tool: it previews candidates. `/refs capture --save` verifies and stores them; entries that fail verification go to refs/quarantine.json."
		};
		if (session === void 0) return {
			accepted: true,
			scope: scopeArg,
			readMode: "none",
			turns: 0,
			messages: 0,
			chars: 0,
			truncated: false,
			candidatesJson: JSON.stringify(fromModel === void 0 ? [] : [fromModel]),
			note: "No live session is reachable from this tool, so scope scanning was skipped; only the model-supplied fields are reported."
		};
		const run = await collectCapture(session, scopeArg, args.turns === void 0 ? "" : String(args.turns), sessionQuery, outlineTurnStarts(session), args.includeTools ?? false);
		if ("error" in run) return {
			accepted: false,
			scope: scopeArg,
			readMode: "none",
			turns: 0,
			messages: 0,
			chars: 0,
			truncated: false,
			candidatesJson: JSON.stringify(fromModel === void 0 ? [] : [fromModel]),
			note: `Rejected: ${run.error}`
		};
		const window = new Set(run.read.segments.map((segment) => segment.seq));
		const groundedModel = hasIdentity ? candidateFromModel({
			...modelInput,
			evidence: sanitizeEvidence(modelInput.evidence ?? [], window)
		}) : void 0;
		const byKey = /* @__PURE__ */ new Map();
		const found = groundedModel === void 0 ? run.candidates : [...run.candidates, groundedModel];
		for (const candidate of found) {
			const existing = byKey.get(candidate.key);
			byKey.set(candidate.key, existing === void 0 ? candidate : mergeCandidates(existing, candidate));
		}
		const merged = rankCandidates([...byKey.values()]);
		return {
			accepted: true,
			scope: describeScope(run.scope),
			readMode: run.read.readMode,
			turns: run.read.resolution.turns,
			messages: run.read.segments.length,
			chars: run.read.chars,
			truncated: run.read.truncated,
			candidatesJson: JSON.stringify(merged),
			note: "Nothing persisted by this tool: candidate preview only. Model-supplied fields outrank regex guesses on merge; `/refs capture --save` stores the verified ones."
		};
	}
});
/**
* Host plugin. Registers the diagnostic tool, the capture tool, and the `/refs`
* command over one shared read/extract path.
*/
var src_default = {
	name: "refkeeper",
	apply(ctx) {
		ctx.inject(["tools"], (toolCtx) => {
			mount(toolCtx);
		});
	}
};
function mount(ctx) {
	ctx.inject(["sessionProjections"], (projectionCtx) => {
		projections = projectionCtx.sessionProjections;
	});
	ctx.inject(["sessionQuery"], (queryCtx) => {
		sessionQuery = queryCtx.sessionQuery;
	});
	const getOptionalService = ctx.get;
	serviceLookup = getOptionalService === void 0 ? void 0 : (name) => getOptionalService.call(ctx, name);
	try {
		directoryPickerController = getOptionalService?.call(ctx, "directoryPickerController");
	} catch {
		directoryPickerController = void 0;
	}
	try {
		hostFs = getOptionalService?.call(ctx, "fs");
	} catch {
		hostFs = void 0;
	}
	if (process.env["REFKEEPER_DEBUG"] !== void 0) console.error(`[refkeeper] mounted ${PACKAGE_NAME} (sdk ${probeSdkVersion() ?? "unknown"})`);
	ctx.effect(() => ctx.tools.register(refPingTool), "dsh-refkeeper: ref_ping tool");
	ctx.effect(() => ctx.tools.register(refCaptureTool), "dsh-refkeeper: ref_capture tool");
	ctx.effect(() => ctx.tools.register(refVerifyTool), "dsh-refkeeper: ref_verify tool");
	ctx.effect(() => ctx.tools.register(refSaveTool), "dsh-refkeeper: ref_save tool");
	ctx.effect(() => ctx.tools.register(refExportTool), "dsh-refkeeper: ref_export tool");
	ctx.inject(["commands"], (commandCtx) => {
		commandCtx.effect(() => commandCtx.commands.register({
			definitionId: CommandDefinitionId(`${PACKAGE_NAME}/refs`),
			name: "refs",
			description: "Capture, verify, store and export references for this workspace",
			input: { hint: "[status|capture|verify|save|list|export|dir|promote] …" },
			handler: async (invocation) => {
				const raw = invocation.rawInput.trim();
				const session = invocation.agent.session;
				const cwd = workspaceOf(session);
				const registryConfig = cwd === "" ? normalizeRegistrySettings({}) : await readRegistrySettings(cwd);
				const aliases = cwd === "" ? emptyAliasTable : await loadAliasTable(cwd);
				const verificationOptions = {
					cache: lookupCacheForWorkspace(cwd),
					mailto: registryConfig.settings.mailto,
					registryBaseUrls: registryConfig.settings.registryBaseUrls,
					privateMode: registryConfig.settings.privateMode,
					aliases,
					signal: invocation.signal
				};
				if (raw === "verify" || raw.startsWith("verify ") || raw.startsWith("verify	")) return await runVerifyCommand(raw.slice(6), {
					privateMode: registryConfig.settings.privateMode,
					verify: (claim) => verifyCandidate(claim, verificationOptions)
				});
				const sub = /^([a-z]+)/u.exec(raw)?.[1] ?? "";
				if (isStoreSubcommand(sub)) {
					if (cwd === "") return {
						kind: "error",
						text: "no workspace: the session has no cwd."
					};
					return await runStoreCommand(raw, await storeDeps(cwd, invocation.signal));
				}
				let batchPersistenceFailure;
				const result = await runRefsCommand(raw, session, {
					query: sessionQuery,
					sdkVersion: probeSdkVersion() ?? "unknown",
					turnStarts: outlineTurnStarts,
					save: async (candidates, context) => {
						const summary = await saveCaptured(candidates, {
							signal: invocation.signal,
							resolveIdentifier: async (candidate) => {
								if (registryConfig.settings.privateMode) return void 0;
								const outcome = await verifyCandidate({
									doi: candidate.doi,
									arxivId: candidate.arxivId,
									...candidate.pmid === void 0 ? {} : { pmid: candidate.pmid },
									...candidate.pmcid === void 0 ? {} : { pmcid: candidate.pmcid },
									...candidate.reportNumber === void 0 ? {} : { reportNumber: candidate.reportNumber },
									...candidate.isbn === void 0 ? {} : { isbn: candidate.isbn },
									...candidate.url === void 0 ? {} : { url: candidate.url }
								}, verificationOptions);
								return outcome.records.find((record) => record.source === outcome.report.matchedSource && record.title.trim() !== "") ?? outcome.records.find((record) => record.title.trim() !== "");
							},
							save: async (payload) => {
								const stored = await saveFromPayload(payload, await storeDeps(cwd, invocation.signal));
								return {
									kind: stored.kind,
									quarantined: stored.quarantined,
									id: stored.id,
									reason: stored.status,
									fields: fieldsOfReference(stored.reference)
								};
							}
						});
						if (summary.entries === void 0 || summary.entries.length === 0) return summary;
						const llm = optionalService("llm", llmService, (value) => {
							llmService = value;
						});
						const models = optionalService("agentDefaultModel", defaultModelService, (value) => {
							defaultModelService = value;
						});
						let annotated = {
							entries: [...summary.entries],
							outcome: void 0
						};
						try {
							annotated = await annotateCaptured(summary.entries, {
								workspace: cwd,
								...llm === void 0 ? {} : { llm },
								selection: () => routeOf(models?.currentSelection()),
								lines: context.lines
							});
						} catch {}
						const batch = {
							capturedAt: (/* @__PURE__ */ new Date()).toISOString(),
							scope: scopeLabelOf(raw),
							entries: annotated.entries,
							truncated: context.truncated,
							chars: context.chars
						};
						let persisted = false;
						try {
							persisted = await writeBatch(cwd, batch);
						} catch (error) {
							batchPersistenceFailure = oneLineError(error);
						}
						const base = {
							...summary,
							entries: annotated.entries
						};
						const withBatch = persisted ? {
							...base,
							batch
						} : base;
						return annotated.outcome === void 0 ? withBatch : {
							...withBatch,
							annotations: annotated.outcome
						};
					}
				});
				if (batchPersistenceFailure === void 0) return result;
				return {
					...result,
					text: `${result.text}\nBatch persistence failed: ${batchPersistenceFailure}`
				};
			}
		}), "dsh-refkeeper: /refs command");
	});
}
export { SERVICE_KEY, src_default as default, probeSdkVersion, refCaptureTool, refExportTool, refPingTool, refSaveTool, refVerifyTool, verifyCache };
