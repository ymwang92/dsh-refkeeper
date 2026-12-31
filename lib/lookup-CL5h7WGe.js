import { readFile } from "node:fs/promises";
import { join } from "node:path";
// src/core/identifiers.ts
/** Hosts whose pages are almost always a citable work landing page. */
const STRONG_HOSTS = [
	"doi.org",
	"dx.doi.org",
	"arxiv.org",
	"pubmed.ncbi.nlm.nih.gov",
	"ncbi.nlm.nih.gov",
	"nature.com",
	"science.org",
	"cell.com",
	"sciencedirect.com",
	"link.springer.com",
	"springer.com",
	"wiley.com",
	"onlinelibrary.wiley.com",
	"tandfonline.com",
	"sagepub.com",
	"ieeexplore.ieee.org",
	"dl.acm.org",
	"aclanthology.org",
	"cnki.net",
	"kns.cnki.net",
	"wanfangdata.com.cn",
	"cqvip.com",
	"jstor.org",
	"ncbi.nlm.nih.gov",
	"europepmc.org",
	"openalex.org",
	"semanticscholar.org"
];
/** Host suffix match, so `www.nature.com` and `nature.com` both count. */
function hostIsStrong(host) {
	return STRONG_HOSTS.some((known) => host === known || host.endsWith(`.${known}`));
}
/** Strip punctuation that prose glues onto a trailing identifier. */
function trimTrailing(raw) {
	let value = raw;
	for (;;) {
		const last = value.at(-1);
		if (last === void 0) return value;
		if (".,;:'\"”’、，。；：".includes(last)) {
			value = value.slice(0, -1);
			continue;
		}
		if (last === ")" && (value.match(/\(/gu)?.length ?? 0) < (value.match(/\)/gu)?.length ?? 0)) {
			value = value.slice(0, -1);
			continue;
		}
		if (last === ">" && (value.match(/</gu)?.length ?? 0) < (value.match(/>/gu)?.length ?? 0)) {
			value = value.slice(0, -1);
			continue;
		}
		return value;
	}
}
const DOI = /\b10\.\d{4,9}\/[-._;()/:a-z0-9<>]+/giu;
const ARXIV_BARE = /\barxiv\s*:\s*(\d{4}\.\d{4,5})(?:v\d+)?/giu;
const ARXIV_OLD_ID = `(?:astro-ph|cond-mat|cs|econ|gr-qc|hep-ex|hep-lat|hep-ph|hep-th|math-ph|math|nlin|nucl-ex|nucl-th|physics|q-bio|q-fin|stat)(?:\\.[a-z0-9-]+)?/\\d{7,8}`;
const ARXIV_OLD = new RegExp(`(?<![/\\w])(?:arxiv\\s*:\\s*)?(${ARXIV_OLD_ID})(?:v\\d+)?\\b`, "giu");
const ARXIV_URL_SOURCE = `\\barxiv\\.org\\/(?:abs|pdf|format)\\/((?:\\d{4}\\.\\d{4,5})|${ARXIV_OLD_ID})(?:v\\d+)?`;
const ARXIV_URL = new RegExp(ARXIV_URL_SOURCE, "giu");
const ARXIV_URL_IN_URL = new RegExp(ARXIV_URL_SOURCE, "iu");
/** PMID and PMCID identifiers must be explicitly labeled to avoid numeric false positives. */
const PMID = /\bPMID[:\s]\s*(\d{6,8})\b/giu;
const PMCID = /\bPMCID[:\s]\s*(PMC\d+)\b/giu;
const ISBN13 = /\b(97[89][\d\-\s]{8,16}[\dXx])\b/gu;
/**
* Bare ISBN-10 only counts when the text labels it: the shape test alone
* accepts any 10-digit number, and the checksum only rejects 10 in 11.
*/
const ISBN10 = /\bISBN(?:-1[03])?\s*[:：]?\s*(\d[\d\-\s]{7,12}[\dXx])\b/giu;
const REPORT = /\b(PB\d{6,}|NUREG-\d{3,}|WHO\/[A-Z]{2,}\/\d{1,4}|GB\/T\s?\d{1,6}(?:[-.]\d{1,4})?|ISO\s?\d{1,6}(?:[-:]\d{1,4})?)\b/gu;
/** New report families are case-insensitive but retain the matched spelling. */
const ADDITIONAL_REPORT = /\b(?:RFC-\d{1,5}|DOE\/[A-Z]{2,}-?\d{3,}|NASA\/[A-Z]{2,}-?\d{3,}(?:-\d{3,})?|NTRS[ -]?\d{6,}|NACA[ -]?\d{4,6}|AD-?A\d{6,}|EPA-?\d{3}-[A-Z]-\d{3}|EPA-?\d{3}\/[A-Z]-\d{2}\/\d{3})\b/giu;
const URL_PATTERN = /\bhttps?:\/\/[^\s"'”）】\]]+/giu;
/** Bare-DOI normal form: lowercase (DOIs are case-insensitive) and trimmed. */
function normalizeDoi(raw) {
	return trimTrailing(raw).trim().toLowerCase();
}
/** arXiv ids are compared without the version suffix. */
function normalizeArxiv(raw) {
	return raw.replace(/v\d+$/u, "");
}
/** ISBN comparison form: digits and X only. */
function normalizeIsbn(raw) {
	return raw.replace(/[^\dXx]/gu, "").toUpperCase();
}
/**
* ISBN-13 check digit, alternating 1/3 weights over the first twelve digits.
*
* Validation is the only cheap way to tell an ISBN from any 13-digit number
* (order ids, timestamps), and a mistyped ISBN is a bad row rather than a
* missed one — so a failed checksum drops the hit.
*/
function isValidIsbn13(value) {
	if (!/^\d{13}$/u.test(value)) return false;
	let sum = 0;
	for (const [index, char] of value.split("").entries()) sum += Number(char) * (index % 2 === 0 ? 1 : 3);
	return sum % 10 === 0;
}
/** ISBN-10 check digit: weights 10..1, `X` counts as 10. */
function isValidIsbn10(value) {
	if (!/^\d{9}[\dX]$/u.test(value)) return false;
	let sum = 0;
	for (const [index, char] of value.split("").entries()) sum += (char === "X" ? 10 : Number(char)) * (10 - index);
	return sum % 11 === 0;
}
function push(hits, seen, hit) {
	const key = `${hit.kind}:${hit.value}`;
	if (seen.has(key)) return;
	seen.add(key);
	hits.push(hit);
}
/**
* Extract every identifier occurrence in one text block.
*
* Ordering is by kind priority (doi, arxiv, pmid, pmcid, isbn, report, url)
* rather than by position, because later stages want "what did we pin down"
* first and "what might be interesting" last.
*/
function extractIdentifiers(text) {
	const hits = [];
	const seen = /* @__PURE__ */ new Set();
	for (const match of text.matchAll(URL_PATTERN)) {
		const raw = trimTrailing(match[0]);
		let host = "";
		try {
			host = new URL(raw).hostname.toLowerCase();
		} catch {
			continue;
		}
		const doiInUrl = raw.match(/10\.\d{4,9}\/[-._;()/:a-z0-9<>]+/iu);
		if (doiInUrl !== null) {
			push(hits, seen, {
				kind: "doi",
				value: normalizeDoi(doiInUrl[0]),
				raw,
				host,
				confidence: .95
			});
			continue;
		}
		const arxivInUrl = ARXIV_URL_IN_URL.exec(raw);
		if (arxivInUrl?.[1] !== void 0) {
			push(hits, seen, {
				kind: "arxiv",
				value: normalizeArxiv(arxivInUrl[1]),
				raw,
				host,
				confidence: .95
			});
			continue;
		}
		const pathname = new URL(raw).pathname;
		if (host === "openlibrary.org" || host === "www.openlibrary.org") {
			const match = /^\/books\/(OL[A-Z0-9]+)(?:\/|$)/iu.exec(pathname);
			if (match?.[1] !== void 0) {
				push(hits, seen, {
					kind: "openlibrary",
					value: match[1].toUpperCase(),
					raw,
					host,
					confidence: .9
				});
				continue;
			}
		}
		if (host === "worldcat.org" || host === "www.worldcat.org" || host === "search.worldcat.org") {
			const oclc = /(?:^|\/)oclc\/(\d+)(?:\/|$)/iu.exec(pathname);
			if (oclc?.[1] !== void 0) {
				push(hits, seen, {
					kind: "oclc",
					value: oclc[1],
					raw,
					host,
					confidence: .9
				});
				continue;
			}
			const title = /^\/title\/(\d+)\/?$/u.exec(pathname);
			if (title?.[1] !== void 0) {
				push(hits, seen, {
					kind: "oclc",
					value: title[1],
					raw,
					host,
					confidence: .9
				});
				continue;
			}
		}
		if (host === "lccn.loc.gov" || host === "www.lccn.loc.gov") {
			const lccn = /^\/(\d+(?:-\d+)?)(?:\/|$)/u.exec(pathname);
			if (lccn?.[1] !== void 0) {
				push(hits, seen, {
					kind: "lccn",
					value: lccn[1],
					raw,
					host,
					confidence: .9
				});
				continue;
			}
		}
		push(hits, seen, {
			kind: "url",
			value: raw,
			raw,
			host,
			confidence: hostIsStrong(host) ? .7 : .3
		});
	}
	for (const match of text.matchAll(DOI)) push(hits, seen, {
		kind: "doi",
		value: normalizeDoi(match[0]),
		raw: match[0],
		host: "",
		confidence: .95
	});
	for (const match of text.matchAll(ARXIV_BARE)) {
		const id = match[1];
		if (id === void 0) continue;
		push(hits, seen, {
			kind: "arxiv",
			value: normalizeArxiv(id),
			raw: match[0],
			host: "",
			confidence: .92
		});
	}
	for (const match of text.matchAll(ARXIV_OLD)) {
		const id = match[1];
		if (id === void 0) continue;
		push(hits, seen, {
			kind: "arxiv",
			value: normalizeArxiv(id),
			raw: match[0],
			host: "",
			confidence: .92
		});
	}
	for (const match of text.matchAll(ARXIV_URL)) {
		const id = match[1];
		if (id === void 0) continue;
		push(hits, seen, {
			kind: "arxiv",
			value: normalizeArxiv(id),
			raw: match[0],
			host: "arxiv.org",
			confidence: .92
		});
	}
	for (const match of text.matchAll(PMID)) {
		const value = match[1];
		if (value === void 0) continue;
		push(hits, seen, {
			kind: "pmid",
			value,
			raw: match[0],
			host: "",
			confidence: .98
		});
	}
	for (const match of text.matchAll(PMCID)) {
		const value = match[1];
		if (value === void 0) continue;
		push(hits, seen, {
			kind: "pmcid",
			value: value.toUpperCase(),
			raw: match[0],
			host: "",
			confidence: .98
		});
	}
	for (const match of text.matchAll(ISBN13)) {
		const value = normalizeIsbn(match[1] ?? "");
		if (!isValidIsbn13(value)) continue;
		push(hits, seen, {
			kind: "isbn",
			value,
			raw: match[0],
			host: "",
			confidence: .85
		});
	}
	for (const match of text.matchAll(ISBN10)) {
		const value = normalizeIsbn(match[1] ?? "");
		if (!isValidIsbn10(value)) continue;
		push(hits, seen, {
			kind: "isbn",
			value,
			raw: match[1] ?? match[0],
			host: "",
			confidence: .8
		});
	}
	const reportMatches = [...Array.from(text.matchAll(REPORT), (match) => ({
		index: match.index ?? -1,
		value: collapseReport(match[1] ?? ""),
		raw: match[0],
		confidence: confidenceForReport(match[0])
	})), ...Array.from(text.matchAll(ADDITIONAL_REPORT), (match) => ({
		index: match.index ?? -1,
		value: collapseReport(match[0]),
		raw: match[0],
		confidence: confidenceForReport(match[0])
	}))].sort((left, right) => left.index - right.index);
	for (const match of reportMatches) push(hits, seen, {
		kind: "report",
		value: match.value,
		raw: match.raw,
		host: "",
		confidence: match.confidence
	});
	return hits;
}
function confidenceForReport(raw) {
	return /^(?:GB\/T|ISO)/iu.test(raw) ? .4 : .8;
}
/** Report numbers vary by spacing/case; comparing a compact form avoids misses. */
function collapseReport(raw) {
	return raw.replace(/\s+/gu, "").toUpperCase();
}
// src/core/text.ts
/**
* Text normalization shared by extraction, dedupe and (later) verification.
*
* Every comparison in this plugin — is this the same paper, is this title the
* same as the source's — goes through these helpers, so the rules live in one
* place instead of being re-guessed per call site.
*/
/** Collapse every whitespace run (including full-width spaces) to one space. */
function collapseSpace(input) {
	return input.replace(/[\s\u3000]+/gu, " ").trim();
}
/** NFKC + lowercase + collapsed spaces: the comparison form for Latin text. */
function foldText(input) {
	return collapseSpace(input.normalize("NFKC")).toLowerCase();
}
const CJK = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/u;
/** True when the string carries CJK characters (switches the similarity metric). */
function hasCjk(input) {
	return CJK.test(input);
}
/**
* Dedupe key for titles: letters and digits only.
*
* Punctuation differs wildly between a chat message and a registry record
* ("Attention Is All You Need" vs "Attention is all you need."), so the key
* drops everything else rather than trying to normalize punctuation.
*/
function titleKey(input) {
	return foldText(input).replace(/[^\p{L}\p{N}]+/gu, "");
}
/** Token set for Jaccard similarity; single characters are dropped. */
function titleTokens(input) {
	const tokens = foldText(input).split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 1);
	return new Set(tokens);
}
/**
* Token Jaccard similarity in `[0, 1]`.
*
* Used for Latin titles; returns 0 when either side has no tokens so callers
* never treat "nothing to compare" as a match.
*/
function jaccard(a, b) {
	const left = titleTokens(a);
	const right = titleTokens(b);
	if (left.size === 0 || right.size === 0) return 0;
	let shared = 0;
	for (const token of left) if (right.has(token)) shared += 1;
	return shared / (left.size + right.size - shared);
}
/** Character bigrams, ignoring spaces; CJK titles have no word boundaries. */
function bigrams(input) {
	const compact = foldText(input).replace(/[\s\u3000]+/gu, "");
	const grams = /* @__PURE__ */ new Set();
	for (let i = 0; i + 1 < compact.length; i += 1) grams.add(compact.slice(i, i + 2));
	return grams;
}
/** Sørensen–Dice on character bigrams, the CJK title metric. */
function diceBigrams(a, b) {
	const left = bigrams(a);
	const right = bigrams(b);
	if (left.size === 0 || right.size === 0) return 0;
	let shared = 0;
	for (const gram of left) if (right.has(gram)) shared += 1;
	return 2 * shared / (left.size + right.size);
}
/**
* Strip Markdown decoration that chat text carries but a reference field must
* not: blockquote markers (`> Daly, C.`), list bullets, emphasis asterisks
* (`*International Journal of Climatology*`), backticks and scriptio continua
* underscores, and paired lowercase registry `<scp>...</scp>` wrappers
* (retaining their text). Model answers often quote citation lines, so cleanup
* runs before parsing; otherwise markup could become part of a stored author or
* journal name.
*/
function stripMarkup(input) {
	return collapseSpace(input.replace(/^(?:[ \t]*>)+[ \t]*/gmu, "").replace(/^[ \t]*[•·][ \t]*/gmu, "").replace(/^[ \t]*[-+][ \t]+/gmu, "").replace(/\\([_&%$#{}])/gu, "$1").replace(/<scp>([\s\S]*?)<\/scp>/gu, "$1").replace(/[*`]+/gu, "").replace(/(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])/gu, "$1")).replace(/^[\s>•*]+/u, "").replace(/[\s*]+$/u, "");
}
/**
* Normalize a personal author name to family-first form while preserving
* already-comma-separated names. Corporate names must be recognized by the
* caller before using this helper.
*/
function formatAuthorName(input) {
	const cleaned = collapseSpace(input);
	if (cleaned === "" || cleaned.includes(",")) return cleaned;
	const words = cleaned.split(" ");
	if (words.length < 2) return cleaned;
	return `${words.pop() ?? ""}, ${words.join(" ")}`;
}
/** Truncate to `limit` characters, appending `…` when it actually cut. */
function clip(input, limit) {
	return input.length <= limit ? input : `${input.slice(0, Math.max(0, limit - 1))}…`;
}
// src/core/citations.ts
/**
* Pass 2 extraction: reference strings that are already formatted as citations.
*
* Structured styles include GB/T 7714, APA, IEEE, Vancouver, and BibTeX;
* journal-style quoted references are parsed by a separate constrained pass.
* The parser is
* deliberately shallow — it fills title/year/authors/container and leaves the
* authoritative fields to the identifier pass or the model (Pass 3). A citation
* string that misses a year or a plausible title is dropped rather than stored
* half-parsed, because a wrong year is worse than no entry.
*/
/** GB/T 7714 type codes on the `[J]` marker. */
const GBT_TYPE = {
	J: "journalArticle",
	C: "conferencePaper",
	M: "book",
	D: "thesis",
	"D/OL": "thesis",
	R: "report",
	"EB/OL": "webpage",
	"J/OL": "journalArticle",
	"M/OL": "book",
	"C/OL": "conferencePaper"
};
/**
* A journal name left with a dangling separator (`International Journal of
* Climatology,`) or emphasis residue is not the journal name.
*/
function cleanContainer(raw) {
	return stripMarkup(raw).replace(/^[\s,.;:，。；：]+/u, "").replace(/[\s,;:，。；：]+$/u, "").replace(/^[([（【]+/u, "").replace(/[)\]）】]+$/u, "");
}
function plausibleYear(raw) {
	if (raw === void 0) return void 0;
	const year = Number.parseInt(raw, 10);
	if (!Number.isFinite(year) || year < 1800 || year > 2100) return void 0;
	return year;
}
/**
* A title is plausible when it is long enough to be a title rather than a label.
* CJK titles pack the same information into far fewer characters, so the floor
* is 4 rather than 6 there: "数据结构" is a real book, "Data" is not a title.
*/
function plausibleTitle$1(title) {
	const trimmed = title.trim();
	return hasCjk(trimmed) ? trimmed.length >= 4 : trimmed.length >= 6;
}
/** "S.", "S. A.", "J.-P." — an initials fragment, never a surname on its own. */
const INITIALS_ONLY = /^(?:[A-Z]\.\s*-?\s*)+$/u;
/**
* Split authors while preserving comma-delimited surname/given-name pairs.
*
* APA and GB/T write both `Surname, I. I.` and, in some records, `Surname,
* Given Names` inside comma-separated lists. Initials fold into the preceding
* surname; full Latin given names pair with their surname. Explicit `&`,
* `and`, semicolon, and Chinese author separators remain hard boundaries, and
* trailing `et al.` / `等` markers are not treated as authors.
*/
function splitAuthors(raw) {
	const authors = [];
	const groups = raw.replace(/(?:[,，;；、]?\s*)(?:et\s+al\.?|等(?:著|人)?)\s*$/iu, "").replace(/\s*(?:&|\band\b)\s*/giu, ";").split(/[;；、]/u);
	for (const group of groups) {
		const parts = group.split(/[,，]/u).map((part) => stripMarkup(part).trim()).filter((part) => part !== "");
		const groupAuthors = [];
		for (let index = 0; index < parts.length; index += 1) {
			const part = parts[index];
			if (part === void 0) continue;
			const previous = groupAuthors.at(-1);
			if (previous !== void 0 && INITIALS_ONLY.test(part)) {
				groupAuthors[groupAuthors.length - 1] = `${previous}, ${part}`;
				continue;
			}
			const given = parts[index + 1];
			const latinNamePart = /^[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*)*$/u.test(part);
			if (given !== void 0 && latinNamePart && /^[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*)*$/u.test(given) && !INITIALS_ONLY.test(given)) {
				groupAuthors.push(`${part}, ${given}`);
				index += 1;
				continue;
			}
			groupAuthors.push(part);
		}
		authors.push(...groupAuthors);
	}
	return authors.filter((author) => author.length < 80).slice(0, 50);
}
/** Grab volume/issue/pages out of a `, 47(3): 1-15` style tail. */
function parseVolumeIssuePages(tail) {
	const volumeIssue = tail.match(/(\d{1,5})\s*[（(]\s*(\d{1,4})\s*[)）]/u);
	const pages = tail.match(/(?:[:：]\s*|pp?\.?\s*|,\s*)([A-Za-z]?\d{1,6}\s*[-–—~]\s*[A-Za-z]?\d{1,6})/u);
	return {
		volume: volumeIssue?.[1] ?? "",
		issue: volumeIssue?.[2] ?? "",
		pages: pages?.[1]?.replace(/\s+/gu, "") ?? ""
	};
}
const DOI_IN_TEXT = /\b10\.\d{4,9}\/[-._;()/:a-z0-9<>]+/iu;
function urlInText(raw) {
	return (raw.match(/https?:\/\/[^\s<>"']+/iu)?.[0] ?? "").replace(/[)\]}>.,;!?，。；：！？]+$/u, "");
}
function gbtConferenceContainer(tail) {
	let collection = tail.replace(/^\s*\/\/\s*/u, "");
	collection = collection.replace(/^.*?(?:主编|编者|编著)\s*[.．。]\s*/u, "");
	collection = collection.replace(/^.*?\b(?:editors?|eds?)\.?\s+/iu, "");
	return cleanContainer(collection.split(/[.．。,，]/u)[0] ?? "");
}
/** GB/T 7714: `作者. 标题[J]. 刊名, 2024, 47(3): 1-15.` */
function parseGbt7714(line) {
	const match = line.match(/^(.{2,300}?)[.．。]\s*(.{4,300}?)\s*(?:\[([A-Z]{1,2}(?:\/OL)?)\]|【([A-Z]{1,2}(?:\/OL)?)】|［([A-Z]{1,2}(?:\/OL)?)］)\s*[.．。]?\s*(.*)$/u);
	if (match === null) return void 0;
	const typeCode = match[3] ?? match[4] ?? match[5] ?? "";
	const type = GBT_TYPE[typeCode];
	if (type === void 0) return void 0;
	const title = stripMarkup(match[2] ?? "");
	if (!plausibleTitle$1(title)) return void 0;
	const tail = stripMarkup(match[6] ?? "");
	const year = plausibleYear(tail.match(/\b(1[89]\d{2}|20\d{2})\b/u)?.[1]);
	if (year === void 0) return void 0;
	const container = typeCode === "C" || typeCode === "C/OL" ? gbtConferenceContainer(tail) : cleanContainer(tail.split(/[,，]/u)[0] ?? "");
	const url = urlInText(tail);
	return {
		style: "gbt7714",
		type,
		title,
		authors: splitAuthors(match[1] ?? ""),
		year,
		container,
		...parseVolumeIssuePages(tail),
		doi: normalizeDoiIn(tail),
		...url === "" ? {} : { url },
		raw: line,
		confidence: .55
	};
}
const APA = /^(.{2,200}?)\(\s*(1[89]\d{2}|20\d{2})\s*\)\s*[.．]\s*(.{4,300}?)[.．]\s*(.*)$/u;
/** Drop prose that introduces the citation (`Please cite: Wells, N., …`). */
function trimLeadIn(block) {
	const at = Math.max(block.lastIndexOf(":"), block.lastIndexOf("："));
	if (at < 0) return block;
	const tail = block.slice(at + 1).trim();
	return tail === "" ? block : tail;
}
/** APA: `Author, A. A. (2024). Title. Journal, 12(3), 45–67.` */
function parseApa(line) {
	const match = line.match(APA);
	if (match === null) return void 0;
	const title = stripMarkup(match[3] ?? "");
	if (!plausibleTitle$1(title)) return void 0;
	const tail = stripMarkup(match[4] ?? "");
	return {
		style: "apa",
		type: "journalArticle",
		title,
		authors: splitAuthors(trimLeadIn(match[1] ?? "")),
		year: plausibleYear(match[2]),
		container: cleanContainer(tail.split(/[,，.]/u)[0] ?? ""),
		...parseVolumeIssuePages(tail),
		doi: normalizeDoiIn(line),
		raw: line,
		confidence: .5
	};
}
const CONFERENCE_HINT = /\b(proc\.?|proceedings|conference|symposium|workshop|congress)\b/iu;
const IEEE = /^\[\d{1,3}\]\s*(.{2,200}?)\s*["“”](.{4,300}?)["“”]\s*[,，]?\s*(.*)$/u;
/** IEEE: `[1] A. Author, "Title," Journal, vol. 12, no. 3, pp. 45–67, 2024.` */
function parseIeee(line) {
	const match = line.match(IEEE);
	if (match === null) return void 0;
	const title = stripMarkup(match[2] ?? "").replace(/[,，.．]\s*$/u, "");
	if (!plausibleTitle$1(title)) return void 0;
	const tail = stripMarkup(match[3] ?? "");
	const year = plausibleYear(tail.match(/\b(1[89]\d{2}|20\d{2})\b/u)?.[1]);
	if (year === void 0) return void 0;
	const volume = tail.match(/vol\.?\s*(\d{1,5})/iu)?.[1] ?? "";
	const issue = tail.match(/no\.?\s*(\d{1,4})/iu)?.[1] ?? "";
	const pages = tail.match(/pp\.?\s*([A-Za-z]?\d{1,6}\s*[-–—~]\s*[A-Za-z]?\d{1,6})/iu)?.[1] ?? "";
	return {
		style: "ieee",
		type: CONFERENCE_HINT.test(tail) ? "conferencePaper" : "journalArticle",
		title,
		authors: splitAuthors(match[1] ?? ""),
		year,
		container: cleanContainer(tail.split(/[,，]/u)[0] ?? ""),
		volume,
		issue,
		pages: pages.replace(/\s+/gu, ""),
		doi: normalizeDoiIn(line),
		raw: line,
		confidence: .6
	};
}
const VANCOUVER = /^(?:[1-9]|1[0-9]|2[0-5])\.\s*(.{2,500}?)\.\s*(.{6,300}?)\.\s*(.{2,200}?)\.\s*(1[89]\d{2}|20\d{2})(?:\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?\s*;\s*(.*)$/iu;
/** Convert Vancouver surname-first names without changing legacy author parsing. */
function splitVancouverAuthors(raw) {
	return raw.split(/[,，]/u).map((part) => stripMarkup(part).trim()).filter((author) => author !== "").map((author) => {
		const match = author.match(/^(.*?)\s+([A-Z](?:[A-Z.-]{0,4}))$/u);
		if (match === null) return author;
		const surname = match[1]?.trim() ?? "";
		const initials = match[2]?.replace(/[^A-Z]/gu, "") ?? "";
		return surname !== "" && initials.length > 0 && initials.length <= 3 ? `${surname}, ${initials}` : author;
	}).slice(0, 50);
}
/** Numbered Vancouver: `1. Author J. Title. Journal. 2024 Mar;47(3):1-15.` */
function parseVancouver(line) {
	const match = line.match(VANCOUVER);
	if (match === null) return void 0;
	const title = stripMarkup(match[2] ?? "");
	if (!plausibleTitle$1(title)) return void 0;
	const year = plausibleYear(match[4]);
	if (year === void 0) return void 0;
	const tail = stripMarkup(match[6] ?? "");
	const parsed = parseVolumeIssuePages(tail);
	const pagination = tail.match(/^\s*(\d{1,5})(?:\s*[（(]\s*(\d{1,4})\s*[)）])?\s*[:：]\s*(e?\d{1,6}(?:\s*[-–—~]\s*e?\d{1,6})?)/iu);
	return {
		style: "vancouver",
		type: "journalArticle",
		title,
		authors: splitVancouverAuthors(match[1] ?? ""),
		year,
		container: cleanContainer(match[3] ?? ""),
		volume: parsed.volume || pagination?.[1] || "",
		issue: parsed.issue || pagination?.[2] || "",
		pages: parsed.pages || pagination?.[3]?.replace(/\s+/gu, "") || "",
		doi: normalizeDoiIn(line),
		raw: line,
		confidence: .5
	};
}
/** Parse the surname/given-name author convention used by quoted-title journal citations. */
function splitJournalAuthors(raw) {
	const cleaned = raw.replace(/,?\s*et\s+al\.?\s*$/iu, "").trim();
	if (cleaned === "") return [];
	return cleaned.split(/\s*(?:;|\band\b|&)\s*/iu).flatMap((group) => {
		const parts = group.split(/[,，]/u).map((part) => stripMarkup(part).trim()).filter(Boolean);
		if (parts.length <= 1) return parts.map((part) => part.replace(/\.+$/u, ""));
		return [`${parts[0]}, ${parts.slice(1).join(" ")}`];
	}).filter((author) => author.length < 80).slice(0, 50);
}
/** Quoted-title journal form, including volume-before-year and MLA-style vol./no./pp. tails. */
function parseJournal(line) {
	const quoted = line.match(/^(.{2,300}?)\s*["“](.{6,300}?)["”]\s*[.,]?\s*(.*)$/u);
	if (quoted === null) return void 0;
	const title = stripMarkup(quoted[2] ?? "").replace(/[.,;:，。；：]+$/u, "").trim();
	if (!plausibleTitle$1(title)) return void 0;
	const tail = stripMarkup(quoted[3] ?? "");
	const yearMatch = tail.match(/\b(1[89]\d{2}|20\d{2})\b/u);
	const year = plausibleYear(yearMatch?.[1]);
	const yearIndex = yearMatch?.index;
	if (year === void 0 || yearMatch === null || yearIndex === void 0) return void 0;
	const beforeYear = tail.slice(0, yearIndex).replace(/[,，\s(（]+$/u, "").trim();
	const afterYear = tail.slice(yearIndex + yearMatch[0].length).trim();
	const labeledBeforeYear = beforeYear.match(/^(.*?)[,，]\s*vol(?:ume)?\.?\s*(\d{1,5})[,，\s]+no\.?\s*(\d{1,4})$/iu);
	const beforeVolume = beforeYear.match(/^(.*?)[,，\s]+(\d{1,5})[.(（](\d{1,4})[)）]?$/u);
	const afterVolume = afterYear.match(/^[,，\s]*(\d{1,5})[.(（](\d{1,4})[)）]?/u);
	const labeledPages = afterYear.match(/^[,，\s]*pp?\.?\s*(e?\d{1,6}(?:\s*[-–—~]\s*e?\d{1,6})?)/iu);
	let container = "";
	let volume = "";
	let issue = "";
	if (labeledBeforeYear !== null) {
		container = cleanContainer(labeledBeforeYear[1] ?? "");
		volume = labeledBeforeYear[2] ?? "";
		issue = labeledBeforeYear[3] ?? "";
	} else if (beforeVolume !== null) {
		container = cleanContainer(beforeVolume[1] ?? "");
		volume = beforeVolume[2] ?? "";
		issue = beforeVolume[3] ?? "";
	} else if (afterVolume !== null) {
		container = cleanContainer(beforeYear);
		volume = afterVolume[1] ?? "";
		issue = afterVolume[2] ?? "";
	} else return;
	if (container === "") return void 0;
	return {
		style: "journal",
		type: "journalArticle",
		title,
		authors: splitJournalAuthors(quoted[1] ?? ""),
		year,
		container,
		volume,
		issue,
		pages: labeledPages?.[1]?.replace(/\s+/gu, "") ?? parseVolumeIssuePages(tail).pages,
		doi: normalizeDoiIn(line),
		raw: line,
		confidence: .5
	};
}
function normalizeDoiIn(text) {
	const match = text.match(DOI_IN_TEXT);
	return match === null ? "" : normalizeDoi(match[0]);
}
/** Lines longer than this are prose that happens to contain brackets. */
const MAX_LINE = 600;
/**
* Parse reference strings out of a text block, one per line.
*
* Only lines that parse end-to-end become hits: a partial match is exactly the
* failure mode that produces plausible-looking wrong entries.
*/
/**
* Citation strings wrap: a chat bubble or a PDF copy puts the year on one line
* and the page range on the next. `^...$` parsers then miss every wrapped
* reference, so each line is also tried glued to its successor when the first
* line clearly continues (no terminal punctuation, or the next line opens with
* a URL, a digit or a lowercase word).
*/
function candidateLines(text) {
	const lines = text.split(/\r?\n/u).map((line) => line.trim()).filter((line) => line !== "");
	const out = [];
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? "";
		out.push(line);
		const next = lines[index + 1];
		if (next === void 0) continue;
		if (!(!/[.。!?！？;；]$/u.test(line) || /^(https?:\/\/|\d|\(|\[|[a-z])/u.test(next))) continue;
		const glued = `${line} ${next}`;
		if (glued.length <= MAX_LINE) out.push(glued);
	}
	return out;
}
/** How much a parse actually filled in; used to prefer the richer duplicate. */
function scoreHit(hit) {
	let score = 0;
	if (hit.doi !== "") score += 4;
	if (hit.pages !== "") score += 2;
	if (hit.volume !== "") score += 1;
	if (hit.issue !== "") score += 1;
	if (hit.authors.length > 0) score += 1;
	return score;
}
var BibtexParseError = class extends Error {};
/** Find complete @records without being confused by nested braces or quotes. */
function scanBibtexBlocks(text) {
	const matcher = /@([a-z][a-z0-9_-]*)\s*([({])/giu;
	const blocks = [];
	let match = matcher.exec(text);
	while (match !== null) {
		const start = match.index;
		const type = (match[1] ?? "").toLowerCase();
		const opening = match[2] ?? "";
		let braceDepth = opening === "{" ? 1 : 0;
		let parenDepth = opening === "(" ? 1 : 0;
		let quoted = false;
		let escaped = false;
		let end = -1;
		for (let index = matcher.lastIndex; index < text.length; index += 1) {
			const character = text[index] ?? "";
			if (quoted) {
				if (escaped) escaped = false;
				else if (character.charCodeAt(0) === 92) escaped = true;
				else if (character === "\"") quoted = false;
				continue;
			}
			if (character === "\"" && (opening === "{" ? braceDepth === 1 : braceDepth === 0)) {
				quoted = true;
				continue;
			}
			if (character === "{") {
				braceDepth += 1;
				continue;
			}
			if (character === "}" && braceDepth > 0) {
				braceDepth -= 1;
				if (opening === "{" && braceDepth === 0) {
					end = index + 1;
					break;
				}
				continue;
			}
			if (opening === "(" && braceDepth === 0) {
				if (character === "(") parenDepth += 1;
				else if (character === ")") {
					parenDepth -= 1;
					if (parenDepth === 0) {
						end = index + 1;
						break;
					}
				}
			}
		}
		if (end < 0) {
			matcher.lastIndex = start + 1;
			match = matcher.exec(text);
			continue;
		}
		const raw = text.slice(start, end).trim();
		const bodyStart = matcher.lastIndex;
		const bodyEnd = end - 1;
		blocks.push({
			start,
			end,
			type,
			raw,
			body: text.slice(bodyStart, bodyEnd).trim()
		});
		matcher.lastIndex = end;
		match = matcher.exec(text);
	}
	return blocks;
}
function splitBibtexTopLevel(value, delimiter) {
	const parts = [];
	let start = 0;
	let braceDepth = 0;
	let quoted = false;
	let escaped = false;
	for (let index = 0; index < value.length; index += 1) {
		const character = value[index] ?? "";
		if (quoted) {
			if (escaped) escaped = false;
			else if (character.charCodeAt(0) === 92) escaped = true;
			else if (character === "\"") quoted = false;
			continue;
		}
		if (character === "\"" && braceDepth === 0) {
			quoted = true;
			continue;
		}
		if (character === "{") braceDepth += 1;
		else if (character === "}" && braceDepth > 0) braceDepth -= 1;
		else if (character === delimiter && braceDepth === 0) {
			parts.push(value.slice(start, index));
			start = index + 1;
		}
	}
	parts.push(value.slice(start));
	return parts;
}
function topLevelIndex(value, delimiter) {
	let braceDepth = 0;
	let quoted = false;
	let escaped = false;
	for (let index = 0; index < value.length; index += 1) {
		const character = value[index] ?? "";
		if (quoted) {
			if (escaped) escaped = false;
			else if (character.charCodeAt(0) === 92) escaped = true;
			else if (character === "\"") quoted = false;
			continue;
		}
		if (character === "\"" && braceDepth === 0) {
			quoted = true;
			continue;
		}
		if (character === "{") braceDepth += 1;
		else if (character === "}" && braceDepth > 0) braceDepth -= 1;
		else if (character === delimiter && braceDepth === 0) return index;
	}
	return -1;
}
function parseBibtexFields(block, includeFirstAssignment) {
	const parts = splitBibtexTopLevel(block.body, ",");
	const fields = /* @__PURE__ */ new Map();
	for (const part of parts.slice(includeFirstAssignment ? 0 : 1)) {
		const trimmed = part.trim();
		if (trimmed === "") continue;
		const equals = topLevelIndex(trimmed, "=");
		if (equals < 0) {
			if (includeFirstAssignment) throw new BibtexParseError(`Invalid @string definition: ${trimmed}`);
			continue;
		}
		const name = trimmed.slice(0, equals).trim().toLowerCase();
		if (!/^[a-z][a-z0-9_-]*$/u.test(name)) throw new BibtexParseError(`Invalid BibTeX field name: ${name || trimmed}`);
		fields.set(name, trimmed.slice(equals + 1).trim());
	}
	return fields;
}
function isWrappedByBraces(value) {
	if (!value.startsWith("{") || !value.endsWith("}")) return false;
	let depth = 0;
	for (let index = 0; index < value.length; index += 1) {
		const character = value[index] ?? "";
		if (character === "{") depth += 1;
		else if (character === "}") depth -= 1;
		if (depth === 0 && index < value.length - 1) return false;
		if (depth < 0) return false;
	}
	return depth === 0;
}
function cleanBibtexText(value) {
	return value.replace(/\\([{}#%&_$])/gu, "$1").replace(/\\(["\\])/gu, "$1").replace(/[{}]/gu, "").replace(/\s+/gu, " ").trim();
}
function cleanBibtexLiteral(value) {
	const cleaned = cleanBibtexText(value);
	if (cleaned === "") return "";
	return `${/^\s/u.test(value) ? " " : ""}${cleaned}${/\s$/u.test(value) ? " " : ""}`;
}
function cleanBibtexAuthorText(value) {
	return value.replace(/\s+/gu, " ").trim();
}
function expandBibtexValue(expression, macros, field, stack = [], preserveAuthorBraces = false) {
	return splitBibtexTopLevel(expression, "#").map((part) => {
		const value = part.trim();
		if (value === "") return "";
		if (isWrappedByBraces(value)) {
			const inner = value.slice(1, -1);
			return preserveAuthorBraces ? cleanBibtexAuthorText(inner) : cleanBibtexLiteral(inner);
		}
		if (value.startsWith("\"") && value.endsWith("\"")) {
			const inner = value.slice(1, -1);
			return preserveAuthorBraces ? cleanBibtexAuthorText(inner) : cleanBibtexLiteral(inner);
		}
		if (/^\d+$/u.test(value) || /^\d+[a-z0-9./:+_-]*$/iu.test(value)) return value;
		if (/^[a-z][a-z0-9_-]*$/iu.test(value)) {
			const macro = value.toLowerCase();
			const expansion = macros.get(macro);
			if (expansion === void 0) throw new BibtexParseError(`Unexpandable BibTeX macro "${value}" in field "${field}"`);
			if (stack.includes(macro)) throw new BibtexParseError(`Cyclic BibTeX macro "${value}" in field "${field}"`);
			return expandBibtexValue(expansion, macros, field, [...stack, macro], preserveAuthorBraces);
		}
		if (/^[a-z][a-z0-9+.-]*:\/\/\S+$/iu.test(value)) return value;
		throw new BibtexParseError(`Unexpandable BibTeX value "${value}" in field "${field}"`);
	}).join("");
}
function splitBibtexAuthors(raw) {
	const names = [];
	let start = 0;
	let braceDepth = 0;
	for (let index = 0; index < raw.length; index += 1) {
		const character = raw[index] ?? "";
		if (character === "{") braceDepth += 1;
		else if (character === "}" && braceDepth > 0) braceDepth -= 1;
		if (braceDepth !== 0) continue;
		const separator = raw.slice(index).match(/^\s+and\s+/iu)?.[0];
		if (separator === void 0) continue;
		names.push(raw.slice(start, index).trim());
		index += separator.length - 1;
		start = index + 1;
	}
	names.push(raw.slice(start).trim());
	return names.filter((name) => name !== "").map((name) => {
		const corporate = isWrappedByBraces(name);
		const cleaned = cleanBibtexText(name);
		if (corporate) return cleaned;
		return formatAuthorName(cleaned);
	});
}
const BIBTEX_TYPES = {
	article: "journalArticle",
	inproceedings: "conferencePaper",
	conference: "conferencePaper",
	book: "book",
	inbook: "book",
	incollection: "book",
	techreport: "report",
	report: "report",
	unpublished: "report",
	phdthesis: "thesis",
	mastersthesis: "thesis",
	misc: "webpage"
};
const BIBTEX_MONTHS = {
	jan: "{January}",
	feb: "{February}",
	mar: "{March}",
	apr: "{April}",
	may: "{May}",
	jun: "{June}",
	jul: "{July}",
	aug: "{August}",
	sep: "{September}",
	oct: "{October}",
	nov: "{November}",
	dec: "{December}"
};
function normalizeBibtexDoi(value) {
	const normalizedValue = value.trim();
	const lowercase = normalizedValue.toLowerCase();
	const prefix = [
		"https://doi.org/",
		"http://doi.org/",
		"https://dx.doi.org/",
		"http://dx.doi.org/"
	].find((candidate) => lowercase.startsWith(candidate));
	return normalizeDoi(prefix === void 0 ? normalizedValue : normalizedValue.slice(prefix.length));
}
const BIBTEX_ARXIV_EPRINT = /^(?:\d{4}\.\d{4,5}|[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)?\/\d{7,8})(?:v\d+)?$/iu;
function normalizeBibtexArxiv(value) {
	if (value === void 0) return void 0;
	const identifier = value.trim().replace(/^arXiv:\s*/iu, "");
	if (!BIBTEX_ARXIV_EPRINT.test(identifier)) return void 0;
	return normalizeArxiv(identifier);
}
function parseBibtexRecord(block, macros) {
	if (block.type === "comment" || block.type === "string" || block.type === "preamble") return void 0;
	const rawFields = parseBibtexFields(block, false);
	const fields = /* @__PURE__ */ new Map();
	for (const [name, expression] of rawFields) {
		const preserveAuthorBraces = name === "author";
		const expanded = expandBibtexValue(expression, macros, name, [], preserveAuthorBraces);
		fields.set(name, preserveAuthorBraces ? expanded.trim() : cleanBibtexText(expanded));
	}
	const title = fields.get("title") ?? "";
	if (title === "") return void 0;
	const yearMatch = (fields.get("year") ?? "").match(/^((?:18|19|20|21)\d{2})(?:-(?:0[1-9]|1[0-2])|\/(?:0[1-9]|1[0-2]))?$/u);
	const year = yearMatch === null ? void 0 : plausibleYear(yearMatch[1]);
	const doiText = fields.get("doi") ?? "";
	const arxivId = normalizeBibtexArxiv(fields.get("eprint"));
	return {
		style: "bibtex",
		type: BIBTEX_TYPES[block.type] ?? "webpage",
		title,
		authors: splitBibtexAuthors(fields.get("author") ?? ""),
		year,
		container: fields.get("journal") ?? fields.get("booktitle") ?? "",
		volume: fields.get("volume") ?? "",
		issue: fields.get("number") ?? "",
		pages: fields.get("pages") ?? "",
		doi: doiText === "" ? "" : normalizeBibtexDoi(doiText),
		...arxivId === void 0 ? {} : { arxivId },
		raw: block.raw,
		confidence: .9
	};
}
function reportBibtexFailure(error) {
	const message = error instanceof Error ? error.message : String(error);
	console.warn("[refkeeper] BibTeX parse failed:", message);
}
function bibtexMacros(blocks) {
	const macros = new Map(Object.entries(BIBTEX_MONTHS));
	for (const block of blocks) {
		if (block.type !== "string") continue;
		try {
			for (const [name, expression] of parseBibtexFields(block, true)) macros.set(name, expression);
		} catch (error) {
			reportBibtexFailure(error);
		}
	}
	return macros;
}
function parseBibtexRecords(blocks) {
	const macros = bibtexMacros(blocks);
	const hits = [];
	for (const block of blocks) try {
		const hit = parseBibtexRecord(block, macros);
		if (hit !== void 0) hits.push(hit);
	} catch (error) {
		reportBibtexFailure(error);
	}
	return hits;
}
/** Parse BibTeX records in a text block, expanding @string definitions first. */
function parseBibtexBlocks(text) {
	return parseBibtexRecords(scanBibtexBlocks(text));
}
/** Parse one BibTeX record; throws when a referenced macro cannot be expanded. */
function parseBibtexBlock(block, macros = /* @__PURE__ */ new Map()) {
	const located = scanBibtexBlocks(block)[0];
	return located === void 0 ? void 0 : parseBibtexRecord(located, macros);
}
function removeBibtexBlocks(text, blocks) {
	if (blocks.length === 0) return text;
	const remaining = [];
	let cursor = 0;
	for (const block of blocks) {
		remaining.push(text.slice(cursor, block.start));
		cursor = block.end;
	}
	remaining.push(text.slice(cursor));
	return remaining.join("\n");
}
function extractCitations(text) {
	const blocks = scanBibtexBlocks(text);
	const hits = parseBibtexRecords(blocks);
	const seen = /* @__PURE__ */ new Set();
	for (const line of candidateLines(removeBibtexBlocks(text, blocks))) {
		if (line.length < 12 || line.length > MAX_LINE) continue;
		const hit = parseGbt7714(line) ?? parseIeee(line) ?? parseVancouver(line) ?? parseApa(line) ?? parseJournal(line);
		if (hit === void 0) continue;
		const key = `${hit.style}:${hit.title.toLowerCase()}`;
		if (seen.has(key)) {
			const index = hits.findIndex((existing) => `${existing.style}:${existing.title.toLowerCase()}` === key);
			if (index >= 0 && scoreHit(hit) > scoreHit(hits[index])) hits[index] = hit;
			continue;
		}
		seen.add(key);
		hits.push(hit);
	}
	return hits;
}
// src/core/record-formats.ts
const SINGLE_VALUE_FIELDS = /* @__PURE__ */ new Set([
	"type",
	"authors",
	"alternateAuthors",
	"container",
	"alternateContainer",
	"year",
	"yearVolumeIssue",
	"volume",
	"issue",
	"pages",
	"startPage",
	"endPage",
	"doi",
	"url",
	"publisher",
	"place"
]);
const ENDNOTE_FIELDS = {
	"0": "type",
	A: "authors",
	T: "title",
	J: "container",
	B: "container",
	D: "year",
	"8": "year",
	V: "volume",
	N: "issue",
	P: "pages",
	R: "doi",
	U: "url",
	I: "publisher",
	C: "place",
	K: "keywords",
	X: "abstract"
};
const REFWORKS_FIELDS = {
	RT: "type",
	A1: "authors",
	AU: "authors",
	T1: "title",
	TI: "title",
	JF: "container",
	JO: "container",
	T2: "container",
	YR: "year",
	FD: "year",
	VO: "volume",
	IS: "issue",
	SP: "startPage",
	OP: "endPage",
	EP: "endPage",
	DO: "doi",
	LK: "url",
	PB: "publisher",
	K1: "keywords"
};
function linesOf(text) {
	const lines = [];
	let start = 0;
	for (let index = 0; index < text.length; index += 1) {
		const character = text[index];
		if (character !== "\n" && character !== "\r") continue;
		const end = character === "\r" && text[index + 1] === "\n" ? index + 2 : index + 1;
		lines.push({
			text: text.slice(start, index),
			start,
			end
		});
		start = end;
		if (end === index + 2) index += 1;
	}
	if (start < text.length || text.length === 0 || /[\r\n]$/u.test(text)) lines.push({
		text: text.slice(start),
		start,
		end: text.length
	});
	return lines.map((line, index) => index === 0 ? {
		...line,
		text: line.text.replace(/^\uFEFF/u, "")
	} : line);
}
function cleanValue(value) {
	return collapseSpace(stripMarkup(value).replace(/[\u200B-\u200D\uFEFF]/gu, ""));
}
function endnoteLine(line) {
	const match = line.match(/^\s*%([0-9A-Za-z])\s*(.*)$/u);
	if (match === null) return void 0;
	return {
		tag: (match[1] ?? "").toUpperCase(),
		value: match[2] ?? ""
	};
}
function refworksLine(line) {
	const match = line.match(/^\s*([A-Za-z][A-Za-z0-9])\s+(.+?)\s*$/u);
	if (match === null) return void 0;
	return {
		tag: (match[1] ?? "").toUpperCase(),
		value: match[2] ?? ""
	};
}
function fieldForLabel(rawLabel) {
	const label = rawLabel.normalize("NFKC").toLowerCase().replace(/[\s_\-./]+/gu, "");
	if (label === "") return void 0;
	if (label.includes("titleen") || label.includes("英文题名") || label.includes("英文标题") || label.includes("英文题目")) return "alternateTitle";
	if (label.includes("authoren") || label.includes("英文作者")) return "alternateAuthors";
	if (label.includes("英文刊名") || label.includes("英文期刊") || label.includes("sourceen")) return "alternateContainer";
	if (label.includes("title") || label.includes("题名") || label.includes("标题") || label.includes("题目")) return "title";
	if (label.includes("author") || label.includes("作者")) return "authors";
	if (label.includes("yearvolumeissue") || label.includes("年卷期")) return "yearVolumeIssue";
	if (label.includes("source") || label.includes("journal") || label.includes("刊名") || label.includes("期刊") || label === "来源" || label === "文献来源") return "container";
	if (label.includes("year") || label === "年" || label === "出版年") return "year";
	if (label.includes("volume") || label === "卷" || label === "卷号") return "volume";
	if (label.includes("period") || label.includes("issue") || label === "期" || label === "期号") return "issue";
	if (label.includes("page") || label === "页" || label === "页码") return "pages";
	if (label === "doi" || label.includes("doidoi") || label === "doi号") return "doi";
	if (label === "url" || label.includes("网址") || label.includes("链接")) return "url";
	if (label.includes("type") || label.includes("文献类型") || label === "类型") return "type";
	if (label.includes("publisher") || label.includes("出版者") || label.includes("出版社")) return "publisher";
	if (label.includes("place") || label.includes("出版地") || label.includes("出版地点")) return "place";
	if (label.includes("keyword") || label.includes("关键词")) return "keywords";
	if (label.includes("summary") || label.includes("abstract") || label.includes("摘要")) return "abstract";
	if (label.includes("organ") || label.includes("机构") || label === "单位") return "publisher";
}
function fieldLine(line) {
	const match = line.match(/^\s*([^:：]{1,80})\s*[:：]\s*(.*?)\s*$/u);
	if (match === null) return void 0;
	const field = fieldForLabel(match[1] ?? "");
	if (field === void 0) return void 0;
	return {
		field,
		value: match[2] ?? ""
	};
}
function hasLabelSyntax(line) {
	return /^\s*[^:：]{1,80}\s*[:：]/u.test(line);
}
function fieldBlockHasTitleAndIdentifier(block) {
	const hasTitle = all(block.fields.title).length > 0;
	const yearVolumeIssue = parseYearVolumeIssue(first(block.fields.yearVolumeIssue) ?? "");
	const hasYear = all(block.fields.year).some((value) => parseYear(value) !== void 0) || yearVolumeIssue.year !== void 0;
	return hasTitle && (hasYear || doiValue(block.fields.doi) !== "");
}
function appendField(block, field, rawValue, end) {
	const value = cleanValue(rawValue);
	if (value !== "") {
		block.fields[field] = [...block.fields[field] ?? [], value];
		block.lastField = field;
	}
	block.end = end;
}
function appendContinuation(block, rawValue, end) {
	if (block.lastField !== void 0) {
		const values = block.fields[block.lastField] ?? [];
		const previous = values.at(-1);
		if (previous !== void 0) values[values.length - 1] = cleanValue(`${previous} ${rawValue}`);
	}
	block.end = end;
}
function first(values) {
	return values?.find((value) => value !== "");
}
function all(values) {
	return (values ?? []).filter((value) => value !== "");
}
function plausibleTitle(value) {
	return hasCjk(value) ? value.length >= 4 : value.length >= 6;
}
function parseYear(value) {
	const match = value.match(/(?:^|\D)(18\d{2}|19\d{2}|20\d{2}|2100)(?:\D|$)/u);
	if (match === null) return void 0;
	const year = Number.parseInt(match[1] ?? "", 10);
	return Number.isInteger(year) && year >= 1800 && year <= 2100 ? year : void 0;
}
function parseYearVolumeIssue(value) {
	const match = value.normalize("NFKC").match(/^\s*(18\d{2}|19\d{2}|20\d{2}|2100)\s*(?:,\s*(\d{1,5}))?\s*(?:\(\s*(\d{1,4})\s*\))?\s*$/u);
	if (match === null) return {
		year: parseYear(value),
		volume: "",
		issue: ""
	};
	return {
		year: parseYear(match[1] ?? ""),
		volume: match[2] ?? "",
		issue: match[3] ?? ""
	};
}
function itemType(raw) {
	const value = (raw ?? "").normalize("NFKC").toLowerCase();
	if (/(?:thesis|dissertation|学位论文|硕士|博士|\[d\])/u.test(value)) return "thesis";
	if (/(?:conference|proceedings|会议论文|会议录|会议|\[c\])/u.test(value)) return "conferencePaper";
	if (/(?:book|monograph|图书|专著|\[m\])/u.test(value)) return "book";
	if (/(?:report|技术报告|研究报告|\[r\])/u.test(value)) return "report";
	if (/(?:preprint|预印本)/u.test(value)) return "preprint";
	if (/(?:web\s*page|webpage|website|网页|网络资源|\[eb\/ol\])/u.test(value)) return "webpage";
	return "journalArticle";
}
function normalizedPages(values) {
	const direct = first(values.pages);
	const start = first(values.startPage);
	const end = first(values.endPage);
	return (direct ?? (start === void 0 ? "" : end === void 0 ? start : `${start}-${end}`)).normalize("NFKC").replace(/\s*[-–—~]+\s*/gu, "-").replace(/\s+/gu, "");
}
function looksLikeCjkSurnameGiven(left, right) {
	const leftLength = [...left].length;
	const rightLength = [...right].length;
	return hasCjk(left) && leftLength > 0 && leftLength <= 2 && (hasCjk(right) && rightLength === 1 || !hasCjk(right) && /^[\p{L}][\p{L}.'’-]*$/u.test(right));
}
function normalizeAuthorList(raw) {
	const explicit = cleanValue(raw).replace(/\s+(?:&|and)\s+/giu, ";").split(/[;；、]/u).map((part) => part.trim()).filter((part) => part !== "");
	const result = [];
	for (const part of explicit) {
		if (hasCjk(part)) {
			const commaParts = part.split(/[，,]/u).map((name) => cleanValue(name)).filter((name) => name !== "");
			if (commaParts.length === 2 && looksLikeCjkSurnameGiven(commaParts[0] ?? "", commaParts[1] ?? "")) {
				result.push(`${commaParts[0]}, ${commaParts[1]}`);
				continue;
			}
			if (commaParts.length > 2 && commaParts.length % 2 === 0) {
				const pairs = Array.from({ length: commaParts.length / 2 }, (_, index) => ({
					left: commaParts[index * 2] ?? "",
					right: commaParts[index * 2 + 1] ?? ""
				}));
				if (pairs.every(({ left, right }) => looksLikeCjkSurnameGiven(left, right))) {
					result.push(...pairs.map(({ left, right }) => `${left}, ${right}`));
					continue;
				}
			}
			result.push(...commaParts);
			continue;
		}
		const commaParts = part.split(/\s*,\s*/u).map((name) => name.trim()).filter((name) => name !== "");
		const simpleLatinName = (name) => /^[\p{L}][\p{L}.'’-]*$/u.test(name);
		if (commaParts.length === 2 && commaParts.every(simpleLatinName)) {
			result.push(`${commaParts[0]}, ${commaParts[1]}`);
			continue;
		}
		if (commaParts.length >= 4 && commaParts.length % 2 === 0 && commaParts.every(simpleLatinName)) {
			for (let index = 0; index < commaParts.length; index += 2) result.push(`${commaParts[index]}, ${commaParts[index + 1]}`);
			continue;
		}
		result.push(...splitAuthors(part));
	}
	return [...new Set(result.map(cleanValue).filter((author) => author !== "" && author.length < 80))].slice(0, 50);
}
function taggedAuthors(values) {
	const authors = [];
	for (const value of values ?? []) if (/[;；、，]/u.test(value)) authors.push(...normalizeAuthorList(value));
	else {
		const author = cleanValue(value);
		if (author !== "" && author.length < 80) authors.push(author);
	}
	return [...new Set(authors)].slice(0, 50);
}
function doiValue(values) {
	for (const value of values ?? []) {
		const match = value.match(/10\.\d{4,9}\/[^\s<>"'“”]+/iu);
		if (match !== null) return normalizeDoi(match[0]);
	}
	return "";
}
function urlValue(values) {
	for (const value of values ?? []) {
		const match = value.match(/https?:\/\/[^\s<>"'“”]+/iu);
		if (match !== null) return match[0].replace(/[),.;，。；）】]+$/u, "");
	}
	return "";
}
function recordFrom(block) {
	const primaryTitleValues = all(block.fields.title);
	const alternateTitleValues = all(block.fields.alternateTitle);
	const title = first(primaryTitleValues) ?? first(alternateTitleValues) ?? "";
	const alternateTitles = [.../* @__PURE__ */ new Set([...primaryTitleValues.slice(1), ...alternateTitleValues.filter((value) => value !== title)])];
	const primaryAuthors = block.kind === "field" ? normalizeAuthorList(all(block.fields.authors).join(";")) : taggedAuthors(block.fields.authors);
	const alternateAuthors = normalizeAuthorList(all(block.fields.alternateAuthors).join(";"));
	const authors = primaryAuthors.length > 0 ? primaryAuthors : alternateAuthors.slice(0, 50);
	const keptAlternateAuthors = primaryAuthors.length > 0 ? alternateAuthors : [];
	const primaryContainerValues = all(block.fields.container);
	const alternateContainerValues = all(block.fields.alternateContainer);
	const container = first(primaryContainerValues) ?? first(alternateContainerValues) ?? "";
	const alternateContainers = [.../* @__PURE__ */ new Set([...primaryContainerValues.slice(1), ...alternateContainerValues.filter((value) => value !== container)])];
	const yearVolumeIssue = parseYearVolumeIssue(first(block.fields.yearVolumeIssue) ?? "");
	const year = all(block.fields.year).map(parseYear).find((value) => value !== void 0) ?? yearVolumeIssue.year;
	const doi = doiValue(block.fields.doi);
	if (!plausibleTitle(title) || year === void 0 && doi === "") return void 0;
	return {
		type: itemType(first(block.fields.type)),
		title,
		authors,
		year,
		container,
		volume: first(block.fields.volume) ?? yearVolumeIssue.volume,
		issue: first(block.fields.issue) ?? yearVolumeIssue.issue,
		pages: normalizedPages(block.fields),
		doi,
		url: urlValue(block.fields.url),
		...alternateTitles.length === 0 ? {} : { alternateTitles },
		...alternateContainers.length === 0 ? {} : { alternateContainers },
		...keptAlternateAuthors.length === 0 ? {} : { alternateAuthors: keptAlternateAuthors }
	};
}
function newBlock(kind, start, end) {
	return {
		kind,
		start,
		end,
		lastField: void 0,
		fields: {}
	};
}
/** Parse valid records and report every recognized block span for de-duplication. */
function parseRecordFormats(text) {
	const blocks = [];
	let current;
	let pendingFields = [];
	const flush = () => {
		if (current === void 0) return;
		blocks.push({
			start: current.start,
			end: current.end,
			record: recordFrom(current)
		});
		current = void 0;
	};
	for (const line of linesOf(text)) {
		const raw = line.text;
		if (raw.trim() === "") {
			flush();
			pendingFields = [];
			continue;
		}
		const taggedEndnote = endnoteLine(raw);
		if (taggedEndnote?.tag === "0") {
			flush();
			pendingFields = [];
			current = newBlock("endnote", line.start, line.end);
			appendField(current, ENDNOTE_FIELDS["0"] ?? "type", taggedEndnote.value, line.end);
			continue;
		}
		if (current?.kind === "endnote" && taggedEndnote !== void 0) {
			const field = ENDNOTE_FIELDS[taggedEndnote.tag];
			if (field !== void 0) appendField(current, field, taggedEndnote.value, line.end);
			else current.end = line.end;
			continue;
		}
		const taggedRefworks = refworksLine(raw);
		if (taggedRefworks?.tag === "RT") {
			flush();
			pendingFields = [];
			current = newBlock("refworks", line.start, line.end);
			appendField(current, "type", taggedRefworks.value, line.end);
			continue;
		}
		if (current?.kind === "refworks" && taggedRefworks !== void 0) {
			const field = REFWORKS_FIELDS[taggedRefworks.tag];
			if (field !== void 0 && field !== "type") appendField(current, field, taggedRefworks.value, line.end);
			else current.end = line.end;
			continue;
		}
		const parsedField = fieldLine(raw);
		if (parsedField !== void 0) {
			if (current?.kind === "field" && SINGLE_VALUE_FIELDS.has(parsedField.field) && all(current.fields[parsedField.field]).length > 0 && fieldBlockHasTitleAndIdentifier(current)) {
				flush();
				pendingFields = [{
					...parsedField,
					start: line.start,
					end: line.end
				}];
				continue;
			}
			if (current?.kind === "field" && parsedField.field === "title" && all(current.fields.title).length > 0) flush();
			if (current !== void 0 && current.kind !== "field") flush();
			if (current === void 0 && (parsedField.field === "title" || parsedField.field === "alternateTitle")) {
				current = newBlock("field", pendingFields[0]?.start ?? line.start, line.end);
				for (const pending of pendingFields) appendField(current, pending.field, pending.value, pending.end);
				pendingFields = [];
			}
			if (current?.kind === "field") appendField(current, parsedField.field, parsedField.value, line.end);
			else pendingFields.push({
				...parsedField,
				start: line.start,
				end: line.end
			});
			continue;
		}
		if (current?.kind === "field") {
			if (fieldBlockHasTitleAndIdentifier(current)) {
				if (!hasLabelSyntax(raw)) {
					flush();
					pendingFields = [];
				}
				continue;
			}
			current.end = line.end;
			continue;
		}
		if (current === void 0 && pendingFields.length > 0) continue;
		if (current === void 0 && hasLabelSyntax(raw)) continue;
		if (current?.kind === "endnote" || current?.kind === "refworks") appendContinuation(current, raw, line.end);
		else {
			flush();
			pendingFields = [];
		}
	}
	flush();
	return blocks;
}
// src/core/candidates.ts
const ORIGIN_PRIORITY = {
	model: 3,
	record: 2.5,
	citation: 2,
	identifier: 1
};
function firstNonNull(...values) {
	return values.find((value) => value !== void 0);
}
/**
* Identity of a work: DOI, arXiv, PMID, PMCID, ISBN, LCCN, OCLC, Open Library
* ID, report number, then normalized title+year, then the URL. Mirrors §5.2 of the plan.
*/
function dedupeKey(candidate) {
	if (candidate.doi !== "") return `doi:${candidate.doi}`;
	if (candidate.arxivId !== "") return `arxiv:${candidate.arxivId}`;
	if (candidate.pmid !== void 0 && candidate.pmid !== "") return `pmid:${candidate.pmid}`;
	if (candidate.pmcid !== void 0 && candidate.pmcid !== "") return `pmcid:${candidate.pmcid}`;
	if (candidate.isbn !== "") return `isbn:${candidate.isbn}`;
	if (candidate.lccn !== void 0 && candidate.lccn !== "") return `lccn:${candidate.lccn}`;
	if (candidate.oclc !== void 0 && candidate.oclc !== "") return `oclc:${candidate.oclc}`;
	if (candidate.openlibraryId !== void 0 && candidate.openlibraryId !== "") return `openlibrary:${candidate.openlibraryId}`;
	if (candidate.reportNumber !== "") return `report:${candidate.reportNumber}`;
	const title = titleKey(candidate.title);
	if (title !== "") return `title:${title}|${candidate.year ?? ""}`;
	if (candidate.url !== "") return `url:${candidate.url}`;
	return candidate.key;
}
/** True when a candidate can at least be named: an identifier, a title or a URL. */
function hasIdentity(candidate) {
	return candidate.doi !== "" || candidate.arxivId !== "" || candidate.pmid !== void 0 && candidate.pmid !== "" || candidate.pmcid !== void 0 && candidate.pmcid !== "" || candidate.isbn !== "" || candidate.lccn !== void 0 && candidate.lccn !== "" || candidate.oclc !== void 0 && candidate.oclc !== "" || candidate.openlibraryId !== void 0 && candidate.openlibraryId !== "" || candidate.reportNumber !== "" || titleKey(candidate.title) !== "" || candidate.url !== "";
}
/**
* Keep only evidence seqs that actually exist in the window that was read.
*
* A model can name seq 999 for a 12-event session; storing that would make the
* annotation point at nothing. Unknown seqs are dropped, not guessed at.
*/
function sanitizeEvidence(seqs, window) {
	const kept = seqs.filter((seq) => Number.isInteger(seq) && seq >= 0 && (window === void 0 || window.has(seq)));
	return [...new Set(kept)].sort((a, b) => a - b);
}
function emptyCandidate(type, origin, confidence) {
	return {
		key: "",
		type,
		origins: [origin],
		doi: "",
		arxivId: "",
		isbn: "",
		reportNumber: "",
		url: "",
		title: "",
		authors: [],
		year: void 0,
		container: "",
		volume: "",
		issue: "",
		pages: "",
		confidence,
		needsModelEnrichment: true,
		evidence: []
	};
}
/** Identifier-only candidate: pins the work, says nothing about the prose. */
function candidateFromIdentifier(hit, seq) {
	const filled = {
		...emptyCandidate(typeForIdentifier(hit.kind), "identifier", hit.confidence),
		doi: hit.kind === "doi" ? hit.value : "",
		arxivId: hit.kind === "arxiv" ? hit.value : "",
		...hit.kind === "pmid" ? { pmid: hit.value } : {},
		...hit.kind === "pmcid" ? { pmcid: hit.value.toUpperCase() } : {},
		...hit.kind === "lccn" ? { lccn: hit.value } : {},
		...hit.kind === "oclc" ? { oclc: hit.value } : {},
		...hit.kind === "openlibrary" ? { openlibraryId: hit.value } : {},
		isbn: hit.kind === "isbn" ? hit.value : "",
		reportNumber: hit.kind === "report" ? hit.value : "",
		url: hit.kind === "url" ? hit.value : "",
		evidence: [seq]
	};
	return {
		...filled,
		key: dedupeKey(filled)
	};
}
function typeForIdentifier(kind) {
	switch (kind) {
		case "arxiv": return "preprint";
		case "isbn":
		case "lccn":
		case "oclc":
		case "openlibrary": return "book";
		case "report": return "report";
		case "url": return "webpage";
		default: return "journalArticle";
	}
}
/** Citation-string candidate: has prose fields, usually lacks an identifier. */
function candidateFromCitation(hit, seq, identifiers) {
	const attached = (kind) => identifiers.find((identifier) => identifier.kind === kind)?.value ?? "";
	const pmid = attached("pmid");
	const pmcid = attached("pmcid").toUpperCase();
	const lccn = attached("lccn");
	const oclc = attached("oclc");
	const openlibraryId = attached("openlibrary");
	const filled = {
		...emptyCandidate(lccn !== "" || oclc !== "" || openlibraryId !== "" ? "book" : hit.type, "citation", hit.confidence),
		doi: hit.doi !== "" ? hit.doi : attached("doi"),
		arxivId: hit.arxivId ?? attached("arxiv"),
		...hit.url === void 0 ? {} : { url: hit.url },
		...pmid === "" ? {} : { pmid },
		...pmcid === "" ? {} : { pmcid },
		...lccn === "" ? {} : { lccn },
		...oclc === "" ? {} : { oclc },
		...openlibraryId === "" ? {} : { openlibraryId },
		isbn: attached("isbn"),
		reportNumber: attached("report"),
		title: hit.title,
		authors: hit.authors,
		year: hit.year,
		container: hit.container,
		volume: hit.volume,
		issue: hit.issue,
		pages: hit.pages,
		evidence: [seq],
		needsModelEnrichment: hit.authors.length === 0 || hit.container === ""
	};
	return {
		...filled,
		key: dedupeKey(filled)
	};
}
/** Structured bibliography record (Pass 0), before prose citation fallbacks. */
function candidateFromRecord(record, seq) {
	const filled = {
		...emptyCandidate(record.type, "record", .88),
		doi: normalizeDoi(record.doi),
		url: record.url,
		title: record.title,
		authors: record.authors,
		year: record.year,
		container: record.container,
		volume: record.volume,
		issue: record.issue,
		pages: record.pages,
		evidence: [seq],
		needsModelEnrichment: record.authors.length === 0 || record.container === "",
		...record.alternateTitles === void 0 ? {} : { alternateTitles: record.alternateTitles },
		...record.alternateContainers === void 0 ? {} : { alternateContainers: record.alternateContainers },
		...record.alternateAuthors === void 0 ? {} : { alternateAuthors: record.alternateAuthors }
	};
	return {
		...filled,
		key: dedupeKey(filled)
	};
}
function nonEmpty(value, fallback) {
	return value !== "" ? value : fallback;
}
function mergeAliases(left, right, primary) {
	const primaryKeys = new Set(primary.map((value) => value.toLowerCase()));
	const values = [...new Set([...left ?? [], ...right ?? []].map((value) => collapseSpace(value)).filter((value) => value !== "" && !primaryKeys.has(value.toLowerCase())))];
	return values.length === 0 ? void 0 : values;
}
/**
* Model-supplied candidate (Pass 3).
*
* Confidence is 0.9, not 1: it means "the model stated these fields", which
* earns precedence over regex guesses during merge but says nothing about
* whether the work exists. Only verification (M2) can raise that.
*/
function candidateFromModel(input) {
	const authors = (input.authors ?? []).map((author) => collapseSpace(author)).filter((author) => author !== "");
	const pmid = (input.pmid ?? "").trim();
	const pmcid = (input.pmcid ?? "").trim().toUpperCase();
	const lccn = (input.lccn ?? "").trim();
	const oclc = (input.oclc ?? "").trim();
	const openlibraryId = (input.openlibraryId ?? "").trim().toUpperCase();
	const bookIdPresent = /^\d+(?:-\d+)?$/u.test(lccn) || /^\d+$/u.test(oclc) || /^OL[A-Z0-9]+$/u.test(openlibraryId);
	const filled = {
		...emptyCandidate(input.type ?? (bookIdPresent ? "book" : "journalArticle"), "model", .9),
		doi: normalizeDoi(input.doi ?? ""),
		arxivId: normalizeArxiv(input.arxivId ?? ""),
		.../^\d{6,8}$/u.test(pmid) ? { pmid } : {},
		.../^PMC\d+$/u.test(pmcid) ? { pmcid } : {},
		.../^\d+(?:-\d+)?$/u.test(lccn) ? { lccn } : {},
		.../^\d+$/u.test(oclc) ? { oclc } : {},
		.../^OL[A-Z0-9]+$/u.test(openlibraryId) ? { openlibraryId } : {},
		isbn: normalizeIsbn(input.isbn ?? ""),
		reportNumber: collapseSpace(input.reportNumber ?? ""),
		url: (input.url ?? "").trim(),
		title: collapseSpace(input.title),
		authors,
		year: input.year,
		container: collapseSpace(input.container ?? ""),
		volume: (input.volume ?? "").trim(),
		issue: (input.issue ?? "").trim(),
		pages: (input.pages ?? "").trim(),
		evidence: [...new Set(input.evidence ?? [])].sort((a, b) => a - b)
	};
	return {
		...filled,
		key: dedupeKey(filled),
		needsModelEnrichment: filled.title === "" || filled.year === void 0 || authors.length === 0
	};
}
/**
* Merge two observations of the same work.
*
* Field-level rule: an incoming value wins only when the current one is empty,
* unless the incoming origin outranks the current best origin (a model-supplied
* title beats a regex guess). Evidence and origins always accumulate.
*/
function mergeCandidates(current, incoming) {
	const bestOrigin = (candidate) => [...candidate.origins].sort((a, b) => ORIGIN_PRIORITY[b] - ORIGIN_PRIORITY[a])[0] ?? "identifier";
	const incomingWins = ORIGIN_PRIORITY[bestOrigin(incoming)] > ORIGIN_PRIORITY[bestOrigin(current)];
	const pick = (mine, theirs) => mine === "" || incomingWins && theirs !== "" ? nonEmpty(theirs, mine) : mine;
	const pickOptional = (mine, theirs) => {
		if (mine === void 0 || mine === "") return theirs;
		return incomingWins && theirs !== void 0 && theirs !== "" ? theirs : mine;
	};
	const title = pick(current.title, incoming.title);
	const container = pick(current.container, incoming.container);
	const authors = incomingWins && incoming.authors.length > 0 ? incoming.authors : current.authors.length > 0 ? current.authors : incoming.authors;
	const alternateTitles = mergeAliases(current.alternateTitles, incoming.alternateTitles, title === "" ? [] : [title]);
	const alternateContainers = mergeAliases(current.alternateContainers, incoming.alternateContainers, container === "" ? [] : [container]);
	const alternateAuthors = mergeAliases(current.alternateAuthors, incoming.alternateAuthors, authors);
	const merged = {
		key: current.key,
		type: incomingWins ? incoming.type : current.type,
		origins: [.../* @__PURE__ */ new Set([...current.origins, ...incoming.origins])],
		doi: pick(current.doi, incoming.doi),
		arxivId: pick(current.arxivId, incoming.arxivId),
		pmid: pickOptional(current.pmid, incoming.pmid),
		pmcid: pickOptional(current.pmcid, incoming.pmcid),
		isbn: pick(current.isbn, incoming.isbn),
		lccn: pickOptional(current.lccn, incoming.lccn),
		oclc: pickOptional(current.oclc, incoming.oclc),
		openlibraryId: pickOptional(current.openlibraryId, incoming.openlibraryId),
		reportNumber: pick(current.reportNumber, incoming.reportNumber),
		url: pick(current.url, incoming.url),
		title,
		authors,
		year: incomingWins && incoming.year !== void 0 ? incoming.year : firstNonNull(current.year, incoming.year) ?? incoming.year,
		container,
		volume: pick(current.volume, incoming.volume),
		issue: pick(current.issue, incoming.issue),
		pages: pick(current.pages, incoming.pages),
		confidence: Math.max(current.confidence, incoming.confidence),
		needsModelEnrichment: false,
		evidence: [.../* @__PURE__ */ new Set([...current.evidence, ...incoming.evidence])].sort((a, b) => a - b),
		...alternateTitles === void 0 ? {} : { alternateTitles },
		...alternateContainers === void 0 ? {} : { alternateContainers },
		...alternateAuthors === void 0 ? {} : { alternateAuthors }
	};
	return {
		...merged,
		key: dedupeKey(merged),
		needsModelEnrichment: merged.title === "" || merged.year === void 0 || merged.authors.length === 0
	};
}
/** Order candidates for review: most trustworthy and most complete first. */
function rankCandidates(candidates) {
	const typeRank = {
		journalArticle: 0,
		conferencePaper: 1,
		preprint: 2,
		report: 3,
		thesis: 4,
		book: 5,
		webpage: 6
	};
	return [...candidates].sort((a, b) => {
		if (b.confidence !== a.confidence) return b.confidence - a.confidence;
		if (typeRank[a.type] !== typeRank[b.type]) return typeRank[a.type] - typeRank[b.type];
		if (a.title !== b.title) return a.title < b.title ? -1 : 1;
		return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
	});
}
/**
* Extract and dedupe candidates from conversation text slices.
*
* Per slice: parse citation strings first, then attach any identifier found in
* the same line; identifiers not consumed by a citation become their own
* candidates. Across slices: merge by `dedupeKey` so the same paper cited in
* three turns is one candidate with three evidence seqs.
*/
function extractCandidates(sources, options = {}) {
	const byKey = /* @__PURE__ */ new Map();
	const byTitle = /* @__PURE__ */ new Map();
	const titleSlot = (candidate) => {
		if (candidate.title === "") return void 0;
		return `${titleKey(candidate.title)}|${String(candidate.year ?? "")}`;
	};
	const rebuildByTitle = () => {
		byTitle.clear();
		for (const [key, existing] of byKey) {
			const slot = titleSlot(existing);
			if (slot !== void 0 && !byTitle.has(slot)) byTitle.set(slot, key);
		}
	};
	const absorb = (candidate) => {
		if (!hasIdentity(candidate) || candidate.key === "") return;
		let merged = candidate;
		const absorbedKeys = /* @__PURE__ */ new Set();
		let absorbed = true;
		while (absorbed) {
			absorbed = false;
			const slot = titleSlot(merged);
			const titleTwin = slot === void 0 ? void 0 : byTitle.get(slot);
			for (const key of [merged.key, titleTwin]) {
				if (key === void 0 || absorbedKeys.has(key)) continue;
				const existing = byKey.get(key);
				if (existing === void 0) continue;
				absorbedKeys.add(key);
				merged = mergeCandidates(existing, merged);
				absorbed = true;
			}
		}
		for (const key of absorbedKeys) byKey.delete(key);
		byKey.set(merged.key, merged);
		rebuildByTitle();
	};
	for (const source of sources) {
		const identifiers = extractIdentifiers(source.text);
		if (source.role === "tool") {
			if (options.includeTools !== true) continue;
			for (const identifier of identifiers) {
				if (identifier.kind !== "doi" && identifier.kind !== "arxiv" && identifier.kind !== "pmid" && identifier.kind !== "pmcid" && identifier.kind !== "lccn" && identifier.kind !== "oclc" && identifier.kind !== "openlibrary" && identifier.kind !== "url") continue;
				if (identifier.kind === "url" && identifier.confidence < .7) continue;
				absorb(candidateFromIdentifier(identifier, source.seq));
			}
			continue;
		}
		const recordBlocks = parseRecordFormats(source.text);
		const validRecordBlocks = recordBlocks.filter((block) => block.record !== void 0);
		const textWithoutRecordBlocks = maskRecordBlocks(source.text, validRecordBlocks);
		const visibleIdentifiers = extractIdentifiers(textWithoutRecordBlocks);
		for (const block of recordBlocks) if (block.record !== void 0) absorb(candidateFromRecord(block.record, source.seq));
		const citations = extractCitations(textWithoutRecordBlocks);
		const consumed = /* @__PURE__ */ new Set();
		for (const citation of citations) {
			const inLine = visibleIdentifiers.filter((identifier) => citation.raw.includes(identifier.raw));
			for (const identifier of inLine) consumed.add(identifier);
			absorb(candidateFromCitation(citation, source.seq, inLine));
		}
		for (const identifier of visibleIdentifiers) {
			if (consumed.has(identifier)) continue;
			if (identifier.kind === "url" && identifier.confidence < .7 && !validRecordBlocks.some((block) => textWithoutRecordBlocks.slice(block.end).includes(identifier.raw))) continue;
			if (identifier.kind === "report" && identifier.confidence < .5) continue;
			absorb(candidateFromIdentifier(identifier, source.seq));
		}
	}
	return rankCandidates([...byKey.values()]);
}
function maskRecordBlocks(text, blocks) {
	if (blocks.length === 0) return text;
	const characters = text.split("");
	for (const block of blocks) for (let index = block.start; index < block.end; index += 1) if (characters[index] !== "\r" && characters[index] !== "\n") characters[index] = " ";
	return characters.join("");
}
// src/core/aliases.ts
const emptyIndex = /* @__PURE__ */ new Map();
const emptyAliasTable = Object.freeze({
	titles: emptyIndex,
	authors: emptyIndex,
	containers: emptyIndex
});
function normalizedKey(value) {
	return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}
function isRecord$1(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isAliasSection(value) {
	return isRecord$1(value);
}
function optionalAliasSection(raw, key) {
	if (!Object.prototype.hasOwnProperty.call(raw, key)) return {};
	return isAliasSection(raw[key]) ? raw[key] : void 0;
}
function addAlias(index, from, to) {
	const fromKey = normalizedKey(from);
	const toKey = normalizedKey(to);
	if (fromKey === "" || toKey === "" || fromKey === toKey) return;
	const values = index.get(fromKey) ?? /* @__PURE__ */ new Map();
	values.set(toKey, to);
	index.set(fromKey, values);
}
function buildIndex(raw) {
	const index = /* @__PURE__ */ new Map();
	for (const [rawKey, rawValue] of Object.entries(raw)) {
		const key = rawKey.trim();
		if (key === "") continue;
		const cleanValues = (typeof rawValue === "string" ? [rawValue] : Array.isArray(rawValue) ? rawValue.filter((value) => typeof value === "string") : []).map((value) => value.trim()).filter((value) => value !== "");
		for (const value of cleanValues) {
			addAlias(index, key, value);
			addAlias(index, value, key);
		}
	}
	return new Map([...index].map(([key, values]) => [key, [...values.values()]]));
}
function aliasValues(table, kind, term) {
	const key = normalizedKey(term);
	if (key === "") return [];
	return [...table[kind].get(key) ?? []];
}
async function loadAliasTable(dir) {
	let parsed;
	try {
		const source = await readFile(join(dir, "refs", "aliases.json"), "utf8");
		parsed = JSON.parse(source);
	} catch {
		return emptyAliasTable;
	}
	if (!isRecord$1(parsed) || parsed.version !== 1) return emptyAliasTable;
	const titles = optionalAliasSection(parsed, "titles");
	const authors = optionalAliasSection(parsed, "authors");
	const containers = optionalAliasSection(parsed, "containers");
	if (titles === void 0 || authors === void 0 || containers === void 0) return emptyAliasTable;
	return {
		titles: buildIndex(titles),
		authors: buildIndex(authors),
		containers: buildIndex(containers)
	};
}
// src/core/registry-settings.ts
const REGISTRY_IDS = [
	"crossref",
	"datacite",
	"openalex",
	"arxiv",
	"pubmed",
	"openlibrary"
];
const DEFAULT_REGISTRY_BASE_URLS = {
	crossref: "https://api.crossref.org",
	datacite: "https://api.datacite.org",
	openalex: "https://api.openalex.org",
	arxiv: "https://export.arxiv.org",
	pubmed: "https://eutils.ncbi.nlm.nih.gov",
	openlibrary: "https://openlibrary.org"
};
function normalizeBaseUrl(value) {
	if (typeof value !== "string") return void 0;
	const text = value.trim();
	if (text === "") return void 0;
	try {
		const parsed = new URL(text);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return void 0;
		if (parsed.hostname === "" || parsed.username !== "" || parsed.password !== "") return void 0;
		if (parsed.search !== "" || parsed.hash !== "") return void 0;
		return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
	} catch {
		return;
	}
}
function normalizeRegistrySettings(input) {
	const candidate = typeof input === "object" && input !== null ? input : {};
	const rawBases = typeof candidate.registryBaseUrls === "object" && candidate.registryBaseUrls !== null ? candidate.registryBaseUrls : {};
	const warnings = [];
	const customRegistryIds = [];
	const registryBaseUrls = { ...DEFAULT_REGISTRY_BASE_URLS };
	for (const id of REGISTRY_IDS) {
		const rawValue = rawBases[id];
		if (rawValue === void 0 || rawValue === null || rawValue === "") continue;
		const normalized = normalizeBaseUrl(rawValue);
		if (normalized === void 0) {
			warnings.push(`invalid-registry-base-url:${id}`);
			continue;
		}
		registryBaseUrls[id] = normalized;
		if (normalized !== DEFAULT_REGISTRY_BASE_URLS[id]) customRegistryIds.push(id);
	}
	return {
		settings: {
			registryBaseUrls,
			mailto: typeof candidate.mailto === "string" ? candidate.mailto.trim() : "",
			privateMode: candidate.privateMode === true,
			citekeyStrategy: candidate.citekeyStrategy === "better-bibtex" || candidate.citekeyStrategy === "unicode" ? candidate.citekeyStrategy : "legacy"
		},
		warnings,
		customRegistryIds
	};
}
const DEFAULT_MAX_REFERENCES = 5e3;
const REF_TYPES = [
	"journalArticle",
	"conferencePaper",
	"preprint",
	"report",
	"thesis",
	"book",
	"webpage"
];
/** Raised for anything the caller must surface verbatim: corrupt file,
* unsupported schema, capacity overflow, lock contention. */
var StoreError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.name = "StoreError";
		this.code = code;
	}
};
function emptyStore(now) {
	return {
		schemaVersion: 1,
		updatedAt: now,
		references: []
	};
}
function emptyQuarantine(now) {
	return {
		schemaVersion: 1,
		updatedAt: now,
		entries: []
	};
}
/** Canonical identity: prefer persistent identifiers, then normalized title+year. */
function referenceIdentityKey(ref) {
	const { doi, arxiv, isbn, lccn, oclc, openlibraryId, reportNumber } = ref.identifiers;
	if (doi?.trim()) return `doi:${doi.trim().toLowerCase()}`;
	if (arxiv?.trim()) return `arxiv:${arxiv.trim().toLowerCase()}`;
	if (isbn?.trim()) return `isbn:${isbn.replace(/[-\s]/gu, "").toLowerCase()}`;
	if (lccn?.trim()) return `lccn:${lccn.trim().toLowerCase()}`;
	if (oclc?.trim()) return `oclc:${oclc.trim()}`;
	if (openlibraryId?.trim()) return `openlibrary:${openlibraryId.trim().toUpperCase()}`;
	if (reportNumber?.trim()) return `report:${reportNumber.trim().toLowerCase()}`;
	return `title:${stripMarkup(ref.title).normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim()}|${ref.year ?? ""}`;
}
function referenceId(ref) {
	return referenceIdentityKey(ref);
}
/** Deterministic order: addedAt then id, so two exports of one store are byte-identical. */
function sortReferences(refs) {
	return [...refs].sort((a, b) => {
		if (a.addedAt !== b.addedAt) return a.addedAt < b.addedAt ? -1 : 1;
		return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
	});
}
// src/core/annotation-text.ts
/**
* Reject model text that talks about the evidence instead of the work.
*
* Asked for "why this work is cited", a model with a thin excerpt tends to
* answer meta-questions: "the excerpt does not mention this reference", "no
* citation sentence is available", "cannot be determined from the given text".
* Those sentences say nothing about the reference, and in BibTeX `note`, RIS
* `N1` or `annotated.md` they read as if the library believed them. A field
* that is absent is honest; a field that explains its own absence is noise.
*
* The check is deliberately blunt: any sentence about "the excerpt", "the
* context" or "the given text" is commentary, because a real annotation talks
* about the paper, not about the material the annotator was handed.
*/
const META_COMMENTARY = [
	/\b(?:the|this|that|supplied|given|provided|available|above|conversation)\s+(?:excerpt|text|context|passage|snippet|transcript)\b/iu,
	/\bruntime and workspace context\b/iu,
	/\b(?:does|do|did)\s+not\s+(?:mention|cite|state|say|contain|include|provide|describe|specify|refer)\b/iu,
	/\bno\s+(?:citation|reference|mention)\s+(?:sentence|statement|is|was)\b/iu,
	/\b(?:cannot|can\s+not|can't)\s+be\s+(?:determined|inferred|established|known)\b/iu,
	/\b(?:no|without)\s+(?:statement|indication|evidence)\s+(?:of|that|why)\b/iu,
	/\bnot\s+(?:available|present|provided)\s+in\s+(?:the|this)\b/iu,
	/\bno\s+(?:relevant\s+)?(?:information|details|content|context)\s+(?:is|was|are|were)\s+(?:available|provided|given)\b/iu,
	/\bnothing\s+in\s+(?:the|this)\s+(?:excerpt|context|passage|text)\b/iu,
	/\bthe\s+(?:excerpt|context|passage)\s+(?:is|only|consists|contains)\b/iu,
	/(?:摘录|片段|上下文|原文|对话内容)/u,
	/未(?:提及|提到|说明|提供|包含|涉及)/u,
	/(?:无法|不能)(?:确定|判断|推断|得知)/u,
	/(?:没有|无)(?:可用的)?\s*(?:引用|出处|依据|相关信息|相关内容)/u
];
/** Annotation text with meta-commentary removed; empty string means "leave the field out". */
function usefulAnnotationText(value) {
	const text = (value ?? "").trim();
	if (text === "") return "";
	return META_COMMENTARY.some((pattern) => pattern.test(text)) ? "" : text;
}
// src/core/authors.ts
function normalizePart(value) {
	return value.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}]+/gu, " ").trim().replace(/\s+/gu, " ");
}
function familyGivenKey(author) {
	const value = author.trim();
	if (value === "") return void 0;
	const comma = value.indexOf(",");
	let family;
	let given;
	if (comma >= 0) {
		family = value.slice(0, comma);
		given = value.slice(comma + 1);
	} else {
		const parts = value.split(/\s+/u);
		family = parts.pop() ?? "";
		given = parts.join(" ");
	}
	const normalizedFamily = normalizePart(family);
	const normalizedGiven = normalizePart(given);
	if (normalizedFamily === "") return void 0;
	return `${normalizedFamily}\u0000${normalizedGiven}`;
}
/** Keep the first spelling and citation order while collapsing equivalent author names. */
function dedupeAuthorNames(authors) {
	const seen = /* @__PURE__ */ new Set();
	const result = [];
	for (const author of authors) {
		const key = familyGivenKey(author);
		if (key !== void 0) {
			if (seen.has(key)) continue;
			seen.add(key);
		}
		result.push(author);
	}
	return result;
}
// src/core/audit.ts
function citationOrderNotice(locale = "zh") {
	return locale === "zh" ? "编号按文献表当前顺序，正文里的编号须与这个顺序对应（如包含隔离库，则主库在前、隔离库在后）。" : "Citation numbers follow the current reference-list order; body citations must match (main library first, then quarantine when included).";
}
function emptyLibraryNotice(locale = "zh") {
	return locale === "zh" ? "文献库为空：目前没有已保存或隔离的文献条目；这不代表本次捕获失败。" : "The reference library is empty: there are no saved or quarantined items. This does not mean the latest capture failed.";
}
const STATUSES = /* @__PURE__ */ new Set([
	"verified",
	"warning",
	"unverified",
	"quarantined",
	"manual"
]);
function summarizeAudit(entries) {
	let verified = 0;
	let warning = 0;
	let unverified = 0;
	let quarantined = 0;
	let manual = 0;
	let unchecked = 0;
	const uncheckedIds = [];
	for (const entry of entries) {
		const status = entry.status;
		if (!STATUSES.has(status)) {
			unchecked += 1;
			uncheckedIds.push(entry.id);
			continue;
		}
		switch (status) {
			case "verified":
				verified += 1;
				break;
			case "warning":
				warning += 1;
				break;
			case "unverified":
				unverified += 1;
				break;
			case "quarantined":
				quarantined += 1;
				break;
			case "manual": manual += 1;
		}
	}
	return {
		total: entries.length,
		verified,
		warning,
		unverified,
		quarantined,
		manual,
		unchecked,
		uncheckedIds,
		entries: [...entries]
	};
}
function parseNumericMarker(body, bracketed) {
	const trimmed = body.trim();
	if (trimmed === "") return bracketed ? {
		ok: false,
		detail: "空的引用标记"
	} : { ok: "ignore" };
	if (!/\d/u.test(trimmed)) return { ok: "ignore" };
	const pieces = trimmed.split(",");
	const ranges = [];
	for (const piece of pieces) {
		const match = piece.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/u);
		if (match === null) return bracketed ? {
			ok: false,
			detail: `无法解析引用编号“${trimmed}”`
		} : { ok: "ignore" };
		const start = Number(match[1]);
		const end = Number(match[2] ?? match[1]);
		if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) return bracketed ? {
			ok: false,
			detail: `引用编号必须是从 1 开始的递增整数：“${trimmed}”`
		} : { ok: "ignore" };
		ranges.push({
			start,
			end
		});
	}
	return {
		ok: true,
		ranges
	};
}
function isNumericParentheticalMarker(body) {
	const compact = body.replace(/\s+/gu, "");
	if (/^(?:18|19|20|21)\d{2}$/u.test(compact)) return false;
	return /^\d+(?:[-–—]\d+)?(?:,\d+(?:[-–—]\d+)?)*$/u.test(compact);
}
function checkCitationConsistency(text, entries, includeUncited = true, locale = "zh") {
	const citedIndexes = /* @__PURE__ */ new Set();
	const missing = /* @__PURE__ */ new Map();
	const issues = [];
	for (const match of text.matchAll(/\[([^\]]*)\]|\(([^)]*)\)/gu)) {
		const isBracket = match[1] !== void 0;
		const body = match[1] ?? match[2] ?? "";
		if (!isBracket && !isNumericParentheticalMarker(body)) continue;
		const citation = match[0];
		const parsed = parseNumericMarker(body, isBracket);
		if (parsed.ok === "ignore") continue;
		if (!parsed.ok) {
			if (!isBracket) continue;
			issues.push({
				kind: "malformed-citation",
				citation,
				detail: locale === "zh" ? parsed.detail : `Could not parse numeric citation marker ${citation}.`
			});
			continue;
		}
		for (const range of parsed.ranges) {
			const lastExisting = Math.min(range.end, entries.length);
			for (let number = range.start; number <= lastExisting; number += 1) citedIndexes.add(number - 1);
			if (range.end > entries.length) {
				const firstMissing = Math.max(range.start, entries.length + 1);
				const missingCitation = firstMissing === range.end ? String(firstMissing) : `${firstMissing}-${range.end}`;
				missing.set(missingCitation, citation);
			}
		}
	}
	for (const [number, marker] of missing) issues.push({
		kind: "cited-but-missing",
		citation: number,
		detail: locale === "zh" ? `${marker} 引用了文献表中不存在的编号 ${number}（共 ${entries.length} 条）` : `Citation number ${number} is not present in the reference list (${entries.length} ${entries.length === 1 ? "reference" : "references"}).`
	});
	if (includeUncited) entries.forEach((entry, index) => {
		if (citedIndexes.has(index)) return;
		const number = String(index + 1);
		issues.push({
			kind: "in-library-not-cited",
			citation: number,
			id: entry.id,
			detail: locale === "zh" ? `文献表第 ${number} 条未在正文中引用：${entry.title || entry.id}` : `Reference number ${number} (ID ${entry.id}) is in the list but is not cited in the body.`
		});
	});
	return issues;
}
const STATUS_LABELS_ZH = {
	verified: "已核实",
	warning: "需复核",
	unverified: "未核验",
	quarantined: "隔离",
	manual: "手动录入"
};
const STATUS_LABELS_EN = {
	verified: "Verified",
	warning: "Needs review",
	unverified: "Unverified",
	quarantined: "Quarantined",
	manual: "Manual"
};
const STATUS_ORDER = [
	"verified",
	"warning",
	"unverified",
	"quarantined",
	"manual"
];
function countForStatus(summary, status) {
	return summary[status];
}
function displayEntry(entry, index, locale) {
	const labels = locale === "zh" ? STATUS_LABELS_ZH : STATUS_LABELS_EN;
	const status = STATUSES.has(entry.status) ? labels[entry.status] : locale === "zh" ? "状态未知" : "Unknown status";
	const passed = entry.passed === void 0 ? locale === "zh" ? "未提供" : "not provided" : `${entry.passed}/3 ${locale === "zh" ? "通过" : "passed"}`;
	const lines = [`  ${index + 1}. ${entry.title || entry.id} — ${status}, ${passed}`];
	if (entry.sources !== void 0 && entry.sources.length > 0) lines.push(locale === "zh" ? `     来源：${entry.sources.join("、")}` : `     Sources: ${entry.sources.join(", ")}`);
	if (entry.reasons !== void 0 && entry.reasons.length > 0) lines.push(locale === "zh" ? `     原因：${entry.reasons.join("；")}` : `     Reasons: ${entry.reasons.join("; ")}`);
	if (entry.note !== void 0 && entry.note.trim() !== "") lines.push(locale === "zh" ? `     备注：${entry.note}` : `     Note: ${entry.note}`);
	return lines;
}
function issueDetail(issue, summary, locale) {
	if (locale === "zh") return issue.detail;
	switch (issue.kind) {
		case "cited-but-missing": return `Citation number ${issue.citation ?? "unknown"} is not present in the reference list (${summary.total} ${summary.total === 1 ? "reference" : "references"}).`;
		case "in-library-not-cited": return `Reference number ${issue.citation ?? "unknown"} (ID ${issue.id ?? "unknown"}) is in the list but is not cited in the body.`;
		case "malformed-citation": return `Could not parse numeric citation marker ${issue.citation ?? "(unknown)"}.`;
	}
}
function renderAuditReport(summary, issues, locale = "zh") {
	const pending = summary.warning + summary.quarantined;
	const unchecked = summary.unverified + summary.manual + summary.unchecked;
	const labels = locale === "zh" ? STATUS_LABELS_ZH : STATUS_LABELS_EN;
	const lines = [
		citationOrderNotice(locale),
		"",
		locale === "zh" ? `文献共 ${summary.total} 条：${summary.verified} 条核实通过，${pending} 条待查，${unchecked} 条未核验。` : `${summary.total} reference${summary.total === 1 ? "" : "s"}: ${summary.verified} verified, ${pending} pending review, ${unchecked} unverified.`
	];
	if (summary.total === 0) lines.push("", emptyLibraryNotice(locale));
	for (const status of STATUS_ORDER) {
		const count = countForStatus(summary, status);
		if (count === 0) continue;
		lines.push("", locale === "zh" ? `${labels[status]}（${count}）` : `${labels[status]} (${count})`);
		let shown = 0;
		summary.entries.forEach((entry, index) => {
			if (entry.status !== status || shown >= 10) return;
			lines.push(...displayEntry(entry, index, locale));
			shown += 1;
		});
		if (count > shown) lines.push(locale === "zh" ? `  ……另有 ${count - shown} 条未显示` : `  … ${count - shown} more not shown`);
	}
	if (summary.unchecked > 0) {
		lines.push("", locale === "zh" ? `状态未知（${summary.unchecked}）` : `Unknown status (${summary.unchecked})`);
		summary.uncheckedIds.slice(0, 10).forEach((id, index) => lines.push(`  ${index + 1}. ${id}`));
		if (summary.unchecked > 10) lines.push(locale === "zh" ? `  ……另有 ${summary.unchecked - 10} 条未显示` : `  … ${summary.unchecked - 10} more not shown`);
	}
	lines.push("", locale === "zh" ? "正文与文献表一致性" : "Citation consistency");
	if (issues.length === 0) lines.push(locale === "zh" ? "  未发现正文与文献表的不一致。" : "  No inconsistency found between the body and reference list.");
	else for (const issue of issues) {
		const label = locale === "zh" ? issue.kind === "cited-but-missing" ? "引用编号缺失" : issue.kind === "in-library-not-cited" ? "文献表条目未引用" : "引用格式错误" : issue.kind === "cited-but-missing" ? "Cited number missing" : issue.kind === "in-library-not-cited" ? "Reference not cited" : "Malformed citation";
		const reference = [issue.citation === void 0 ? "" : `${locale === "zh" ? "编号" : "Number"} ${issue.citation}`, issue.id === void 0 ? "" : `ID ${issue.id}`].filter(Boolean).join(locale === "zh" ? "；" : "; ");
		const detail = issueDetail(issue, summary, locale);
		lines.push(locale === "zh" ? `  - ${label}${reference === "" ? "" : `（${reference}）`}：${detail}` : `  - ${label}${reference === "" ? "" : ` (${reference})`}: ${detail}`);
	}
	return lines.join("\n");
}
// src/export/citekey.ts
const LEGACY_STOPWORDS = [
	"the",
	"and",
	"for",
	"with",
	"from"
];
const BBT_STOPWORDS = /* @__PURE__ */ new Set([
	"the",
	"and",
	"for",
	"with",
	"from",
	"a",
	"an"
]);
const UNICODE_STOPWORDS = /* @__PURE__ */ new Set([
	"the",
	"and",
	"for",
	"with",
	"from",
	"a",
	"an"
]);
function asciiKeyPart(text) {
	return text.normalize("NFKD").replace(/[\u0300-\u036f]/gu, "").toLowerCase().replace(/[^a-z0-9]/gu, "");
}
function bbtTitlePart(text) {
	return text.normalize("NFKD").replace(/[\u0300-\u036f]/gu, "").replace(/[^A-Za-z0-9]/gu, "");
}
function legacyBase(ref) {
	const first = ref.authors[0];
	return `${asciiKeyPart(first ? first.family ?? first.literal ?? "" : "") || "anon"}${ref.year !== void 0 ? String(ref.year) : "nd"}${ref.title.split(/\s+/u).map((part) => asciiKeyPart(part)).find((part) => part.length > 2 && !LEGACY_STOPWORDS.includes(part)) ?? ""}`;
}
function betterBibtexBase(ref) {
	const first = ref.authors[0];
	const surname = asciiKeyPart(first ? first.family?.trim() || first.literal || "" : "") || "anon";
	const year = ref.year !== void 0 ? String(ref.year) : "nd";
	return `${surname}${ref.title.split(/\s+/u).map((part) => bbtTitlePart(part)).filter((part) => part.length > 2 && !BBT_STOPWORDS.has(part.toLowerCase())).slice(0, 3).map((part) => part.slice(0, 3)).join("")}${year}`;
}
function unicodeKeyPart(text) {
	return Array.from(text.normalize("NFC")).filter((character) => /[\p{L}\p{N}]/u.test(character)).join("");
}
function unicodeCase(text) {
	let sawCasedLetter = false;
	return Array.from(text).map((character) => {
		if (!/\p{Cased_Letter}/u.test(character)) return character;
		if (!sawCasedLetter) {
			sawCasedLetter = true;
			return character.toLocaleUpperCase("en-US");
		}
		return character.toLocaleLowerCase("en-US");
	}).join("");
}
function unicodeBase(ref) {
	const first = ref.authors[0];
	return unicodeCase(`${unicodeKeyPart(first ? first.family?.trim() || first.literal || "" : "") || "anon"}${ref.year !== void 0 ? String(ref.year) : "nd"}${ref.title.split(/\s+/u).map((part) => unicodeKeyPart(part)).find((part) => Array.from(part).length > 2 && !UNICODE_STOPWORDS.has(part.toLocaleLowerCase("en-US"))) ?? ""}`);
}
function unicodeCollisionSuffix(index) {
	let current = index;
	let suffix = "";
	while (current > 0) {
		current -= 1;
		suffix = `${String.fromCharCode(97 + current % 26)}${suffix}`;
		current = Math.floor(current / 26);
	}
	return suffix;
}
/**
* Generate a stable citekey. The legacy branch intentionally reproduces the
* original byte-for-byte formula; Better BibTeX and Unicode are explicit opt-in strategies.
*/
function makeCiteKey(ref, taken, strategy = "legacy") {
	if (ref.bibtexKey && !taken.has(ref.bibtexKey)) return ref.bibtexKey;
	const base = strategy === "better-bibtex" ? betterBibtexBase(ref) : strategy === "unicode" ? unicodeBase(ref) : legacyBase(ref);
	let key = base;
	let suffix = 0;
	while (taken.has(key)) {
		suffix += 1;
		key = `${base}${strategy === "unicode" ? unicodeCollisionSuffix(suffix) : String.fromCharCode(96 + suffix)}`;
	}
	return key;
}
// src/export/bibtex.ts
const MANUAL_NOTE = "Manual entry: stored without registry verification.";
const REGISTRY_PARTIAL_NOTE = "Some registries did not answer during verification.";
const TYPE_MAP = {
	journalArticle: "article",
	conferencePaper: "inproceedings",
	preprint: "misc",
	report: "techreport",
	thesis: "phdthesis",
	book: "book",
	webpage: "misc"
};
/** BibTeX specials. Braces are escaped too: reference titles occasionally carry
* literal braces, and an unbalanced brace silently breaks the whole entry. */
const SPECIALS = {
	"\\": "\\textbackslash{}",
	"{": "\\{",
	"}": "\\}",
	"&": "\\&",
	"%": "\\%",
	"#": "\\#",
	_: "\\_",
	$: "\\$",
	"~": "\\textasciitilde{}",
	"^": "\\textasciicircum{}"
};
function escapeBibtex(value) {
	let out = "";
	for (const char of value) out += SPECIALS[char] ?? char;
	return out.replace(/\s+/gu, " ").trim();
}
function bibtexAuthor(author) {
	if (author.literal) return escapeBibtex(author.literal);
	const family = author.family ?? "";
	const given = author.given ?? "";
	if (family && given) return `${escapeBibtex(family)}, ${escapeBibtex(given)}`;
	return escapeBibtex(family || given);
}
function normalisePages(pages) {
	if (pages.includes("--")) return pages;
	return pages.replace(/\s*[-–—]\s*/gu, "--");
}
function bibtexFields(ref) {
	const fields = [];
	const push = (name, value) => {
		if (value !== void 0 && value !== "") fields.push([name, value]);
	};
	if (ref.authors.length > 0) push("author", ref.authors.map(bibtexAuthor).join(" and "));
	push("title", escapeBibtex(ref.title));
	if (ref.type === "journalArticle") push("journal", ref.containerTitle ? escapeBibtex(ref.containerTitle) : void 0);
	if (ref.type === "conferencePaper") push("booktitle", ref.containerTitle ? escapeBibtex(ref.containerTitle) : void 0);
	if (ref.year !== void 0) push("year", String(ref.year));
	push("volume", ref.volume);
	push("number", ref.issue);
	push("pages", ref.pages ? normalisePages(ref.pages) : void 0);
	if (ref.type === "report") {
		push("number", ref.identifiers.reportNumber ?? ref.issue);
		push("institution", ref.publisher);
	} else if (ref.type === "thesis") push("school", ref.publisher);
	else if (ref.type === "book") {
		push("publisher", ref.publisher);
		push("address", ref.publisherPlace);
	} else push("publisher", ref.publisher);
	if (ref.identifiers.isbn) push("isbn", ref.identifiers.isbn);
	if (ref.identifiers.doi) push("doi", ref.identifiers.doi);
	if (ref.identifiers.arxiv) {
		push("eprint", ref.identifiers.arxiv);
		push("archivePrefix", "arXiv");
	}
	if (ref.type === "preprint") push("howpublished", "arXiv preprint");
	if (ref.type === "webpage") push("howpublished", "web");
	push("url", ref.url);
	if (ref.accessed) push("urldate", ref.accessed);
	push("language", ref.language);
	const annotation = ref.annotation;
	if (annotation?.summary) push("abstract", escapeBibtex(annotation.summary));
	const noteParts = [
		annotation?.caveats ?? "",
		ref.verification.status === "manual" ? MANUAL_NOTE : "",
		ref.identifiers.pmid ? `PMID: ${ref.identifiers.pmid}` : "",
		ref.identifiers.pmcid ? `PMC: ${ref.identifiers.pmcid}` : "",
		ref.identifiers.lccn ? `LCCN: ${ref.identifiers.lccn}` : "",
		ref.identifiers.oclc ? `OCLC: ${ref.identifiers.oclc}` : "",
		ref.identifiers.openlibraryId ? `Open Library: ${ref.identifiers.openlibraryId}` : "",
		ref.verification.reasons?.some((reason) => reason === "timeout" || reason === "source-error") ? REGISTRY_PARTIAL_NOTE : ""
	].filter((part) => part !== "");
	if (noteParts.length > 0) push("note", escapeBibtex(noteParts.join(" ")));
	return fields;
}
function renderBibtexEntry(ref, taken, strategy = "legacy") {
	if (strategy === "unicode") throw new Error("Unicode citekeys are only supported by CSL-JSON and Zotero CSL exports.");
	const key = makeCiteKey(ref, taken, strategy);
	taken.add(key);
	const body = bibtexFields(ref).map(([name, value]) => `  ${name} = {${value}}`).join(",\n");
	return `@${TYPE_MAP[ref.type]}{${key},\n${body}\n}\n`;
}
/** Entries are ordered by author-year-title so repeated exports are byte-stable. */
function renderBibtex(refs, strategy = "legacy") {
	if (strategy === "unicode") throw new Error("Unicode citekeys are only supported by CSL-JSON and Zotero CSL exports.");
	const sorted = [...refs].sort((a, b) => {
		const left = `${bibtexAuthor(a.authors[0] ?? {})}|${String(a.year ?? 0)}|${a.title}`;
		const right = `${bibtexAuthor(b.authors[0] ?? {})}|${String(b.year ?? 0)}|${b.title}`;
		return left < right ? -1 : left > right ? 1 : 0;
	});
	const taken = /* @__PURE__ */ new Set();
	return `% Generated by dsh-refkeeper. Verified entries only.\n\n${sorted.map((ref) => renderBibtexEntry(ref, taken, strategy)).join("\n")}`;
}
// src/export/ris.ts
const RIS_TYPE = {
	journalArticle: "JOUR",
	conferencePaper: "CONF",
	preprint: "UNPB",
	report: "RPRT",
	thesis: "THES",
	book: "BOOK",
	webpage: "ELEC"
};
function risAuthor(author) {
	if (author.literal) return author.literal;
	const family = author.family ?? "";
	const given = author.given ?? "";
	if (family && given) return `${family}, ${given}`;
	return family || given;
}
function pages(pages) {
	if (!pages) return [];
	const [start, end] = pages.split(/\s*(?:--|[-–—])\s*/u, 2);
	if (!start) return [];
	const rows = [["SP", start]];
	if (end) rows.push(["EP", end]);
	return rows;
}
function renderRisEntry(ref) {
	const rows = [["TY", RIS_TYPE[ref.type]]];
	for (const author of ref.authors) {
		const value = risAuthor(author);
		if (value) rows.push(["AU", value]);
	}
	rows.push(["TI", ref.title]);
	if (ref.containerTitle) rows.push(["T2", ref.containerTitle]);
	if (ref.year !== void 0) rows.push(["PY", String(ref.year)]);
	if (ref.volume) rows.push(["VL", ref.volume]);
	if (ref.issue) rows.push(["IS", ref.issue]);
	rows.push(...pages(ref.pages));
	if (ref.publisher) rows.push(["PB", ref.publisher]);
	if (ref.publisherPlace) rows.push(["CY", ref.publisherPlace]);
	if (ref.identifiers.doi) rows.push(["DO", ref.identifiers.doi]);
	if (ref.identifiers.arxiv) rows.push(["AN", `arXiv:${ref.identifiers.arxiv}`]);
	if (ref.identifiers.isbn) rows.push(["SN", ref.identifiers.isbn]);
	if (ref.identifiers.reportNumber) rows.push(["AN", ref.identifiers.reportNumber]);
	if (ref.identifiers.pmid) rows.push(["AN", `PMID:${ref.identifiers.pmid}`]);
	if (ref.identifiers.pmcid) rows.push(["AN", `PMC:${ref.identifiers.pmcid}`]);
	if (ref.identifiers.lccn) rows.push(["AN", `LCCN:${ref.identifiers.lccn}`]);
	if (ref.identifiers.oclc) rows.push(["AN", `OCLC:${ref.identifiers.oclc}`]);
	if (ref.identifiers.openlibraryId) rows.push(["AN", `Open Library:${ref.identifiers.openlibraryId}`]);
	if (ref.url) rows.push(["UR", ref.url]);
	const annotation = ref.annotation;
	if (annotation?.summary) rows.push(["AB", annotation.summary]);
	if (annotation?.relevance) rows.push(["N1", annotation.relevance]);
	if (annotation?.evidence) rows.push(["N1", `Evidence: ${annotation.evidence}`]);
	if (annotation?.caveats) rows.push(["N1", `Caveats: ${annotation.caveats}`]);
	if (ref.verification.status === "manual") rows.push(["N1", "Status: manual entry, stored without registry verification."]);
	if (ref.verification.reasons?.some((reason) => reason === "timeout" || reason === "source-error")) rows.push(["N1", REGISTRY_PARTIAL_NOTE]);
	if (ref.language) rows.push(["LA", ref.language]);
	for (const tag of ref.tags ?? []) rows.push(["KW", tag]);
	rows.push(["ER", ""]);
	return `${rows.map(([tag, value]) => `${tag}  - ${value}`).join("\n")}\n`;
}
/** Same ordering rule as BibTeX: author, year, title. */
function renderRis(refs) {
	return [...refs].sort((a, b) => {
		const left = `${risAuthor(a.authors[0] ?? {})}|${String(a.year ?? 0)}|${a.title}`;
		const right = `${risAuthor(b.authors[0] ?? {})}|${String(b.year ?? 0)}|${b.title}`;
		return left < right ? -1 : left > right ? 1 : 0;
	}).map((ref) => renderRisEntry(ref)).join("\n");
}
// src/export/csl-json.ts
const CSL_TYPES = {
	journalArticle: "article-journal",
	conferencePaper: "paper-conference",
	preprint: "article",
	report: "report",
	thesis: "thesis",
	book: "book",
	webpage: "webpage"
};
function keyPart(value) {
	return value.normalize("NFKC").toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/gu, "");
}
/** A CSL id is independent of the ASCII-only BibTeX citekey and keeps Unicode names/titles. */
function cslId(ref, used) {
	const first = ref.authors[0];
	const author = first?.family ?? first?.literal ?? first?.given ?? "anon";
	const title = Array.from(keyPart(ref.title)).slice(0, 80).join("");
	const base = [
		keyPart(author) || "anon",
		ref.year === void 0 ? "nd" : String(ref.year),
		title
	].filter((part) => part !== "").join("-");
	let id = base || "reference";
	let suffix = 2;
	while (used.has(id)) id = `${base || "reference"}-${String(suffix++)}`;
	used.add(id);
	return id;
}
function issuedDate(year) {
	return year === void 0 ? void 0 : { "date-parts": [[year]] };
}
function accessedDate(value) {
	if (value === void 0) return void 0;
	const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/u.exec(value);
	if (match === null) return void 0;
	const parts = [Number(match[1])];
	if (match[2] !== void 0) parts.push(Number(match[2]));
	if (match[3] !== void 0) parts.push(Number(match[3]));
	return { "date-parts": [parts] };
}
function addText(target, key, value) {
	if (value !== void 0 && value !== "") target[key] = value;
}
function itemOf(ref, used) {
	const item = {
		id: cslId(ref, used),
		type: CSL_TYPES[ref.type],
		title: ref.title
	};
	if (ref.authors.length > 0) item["author"] = ref.authors.map((author) => {
		if (author.literal !== void 0 && author.literal !== "") return { literal: author.literal };
		return {
			...author.family === void 0 || author.family === "" ? {} : { family: author.family },
			...author.given === void 0 || author.given === "" ? {} : { given: author.given }
		};
	});
	const issued = issuedDate(ref.year);
	if (issued !== void 0) item["issued"] = issued;
	const accessed = accessedDate(ref.accessed);
	if (accessed !== void 0) item["accessed"] = accessed;
	addText(item, "container-title", ref.containerTitle);
	addText(item, "volume", ref.volume);
	addText(item, "issue", ref.issue);
	addText(item, "page", ref.pages);
	addText(item, "publisher", ref.publisher);
	addText(item, "publisher-place", ref.publisherPlace);
	addText(item, "number", ref.identifiers.reportNumber);
	addText(item, "DOI", ref.identifiers.doi);
	addText(item, "ISBN", ref.identifiers.isbn);
	addText(item, "PMID", ref.identifiers.pmid);
	addText(item, "PMCID", ref.identifiers.pmcid);
	addText(item, "URL", ref.url);
	if (ref.identifiers.arxiv !== void 0 && ref.identifiers.arxiv !== "") {
		item["archive"] = "arXiv";
		item["archive_location"] = ref.identifiers.arxiv;
	}
	addText(item, "language", ref.language);
	addText(item, "abstract", ref.annotation?.summary);
	if (ref.tags !== void 0 && ref.tags.length > 0) item["keyword"] = ref.tags.join("; ");
	const notes = [
		ref.annotation?.relevance === void 0 ? void 0 : `Relevance: ${ref.annotation.relevance}`,
		ref.annotation?.evidence === void 0 ? void 0 : `Evidence: ${ref.annotation.evidence}`,
		ref.annotation?.caveats === void 0 ? void 0 : `Caveats: ${ref.annotation.caveats}`,
		ref.identifiers.lccn === void 0 ? void 0 : `LCCN: ${ref.identifiers.lccn}`,
		ref.identifiers.oclc === void 0 ? void 0 : `OCLC: ${ref.identifiers.oclc}`,
		ref.identifiers.openlibraryId === void 0 ? void 0 : `Open Library: ${ref.identifiers.openlibraryId}`
	].filter((note) => note !== void 0 && note !== "");
	if (notes.length > 0) item["note"] = notes.join(" ");
	return item;
}
const ZOTERO_FIELDS = [
	"type",
	"title",
	"author",
	"issued",
	"container-title",
	"volume",
	"issue",
	"page",
	"publisher",
	"publisher-place",
	"DOI",
	"URL",
	"language"
];
function zoteroItemOf(ref, usedIds, usedKeys, citekeyStrategy) {
	const mapped = itemOf(ref, usedIds);
	const citationKey = makeCiteKey(ref, usedKeys, citekeyStrategy);
	usedKeys.add(citationKey);
	const item = {
		id: ref.id,
		"citation-key": citationKey
	};
	for (const field of ZOTERO_FIELDS) {
		const value = mapped[field];
		if (value === void 0 || value === "") continue;
		item[field] = value;
	}
	return item;
}
/** Render a deterministic CSL-JSON array, preserving input order and Unicode text. */
function renderCslJson(refs) {
	const used = /* @__PURE__ */ new Set();
	return `${JSON.stringify(refs.map((ref) => itemOf(ref, used)), null, 2)}\n`;
}
/** Render CSL-JSON for Zotero with stable stored IDs and generated citekeys. */
function renderZoteroCslJson(refs, citekeyStrategy = "unicode") {
	const usedIds = /* @__PURE__ */ new Set();
	const usedKeys = /* @__PURE__ */ new Set();
	return `${JSON.stringify(refs.map((ref) => zoteroItemOf(ref, usedIds, usedKeys, citekeyStrategy)), null, 2)}\n`;
}
// src/export/citation-macros.ts
/** Render one independent citation macro per ordered reference. */
function renderCitationMacros(ordered, style, citekeyStrategy = "unicode") {
	const taken = /* @__PURE__ */ new Set();
	return ordered.map(({ ref }) => {
		const key = makeCiteKey(ref, taken, citekeyStrategy);
		taken.add(key);
		return style === "latex" ? `\\cite{${key}}` : `{ \\cite{${key}} }`;
	}).join("\n");
}
// src/core/author-year-citations.ts
function normalizeAuthor(value) {
	return value.normalize("NFKC").toLowerCase().replace(/,?\s*et\s*\.?\s*al\s*\.?/giu, " et al").replace(/\s+/gu, " ").trim().replace(/[.,\s]+$/u, "");
}
function firstAuthor(ref) {
	const author = ref.authors[0];
	const family = author?.family?.trim();
	const literal = author?.literal?.trim();
	const name = family || literal;
	return name === "" ? void 0 : name;
}
function authorNames(ref) {
	return ref.authors.map((author) => {
		const family = author.family?.trim();
		const literal = author.literal?.trim();
		return family || literal || "";
	}).filter(Boolean);
}
function authorForms(ref) {
	const names = authorNames(ref);
	const first = firstAuthor(ref);
	if (first === void 0) return [];
	if (ref.authors.length === 1) return [first];
	if (ref.authors.length === 2) {
		const second = names[1];
		return second === void 0 ? [] : [`${first} & ${second}`, `${first} and ${second}`];
	}
	return [`${first} et al.`, `${first} et al`];
}
function yearNumber(value) {
	const match = /^(\d{4})[a-z]?$/iu.exec(value.trim());
	return match?.[1] === void 0 ? void 0 : Number(match[1]);
}
function identity(name, year) {
	return `${normalizeAuthor(name)}\u0000${year}`;
}
function escapeRegex(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
function flexibleAuthorPattern(value) {
	return value.normalize("NFKC").split(/\s+/u).filter(Boolean).map((token) => {
		if (/^et$/iu.test(token)) return "et";
		if (/^al\.?$/iu.test(token)) return "al\\.?";
		return escapeRegex(token);
	}).join("\\s+");
}
function originalOffset(text, normalizedOffset) {
	let low = 0;
	let high = text.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (text.slice(0, middle).normalize("NFKC").length < normalizedOffset) low = middle + 1;
		else high = middle;
	}
	return low;
}
/** Match parenthetical and narrative author-year citations against structured authors. */
function authorYearCitationOccurrences(refs, citationText) {
	if (citationText === "") return [];
	const idsByFirstYear = /* @__PURE__ */ new Map();
	for (const ref of refs) {
		const first = firstAuthor(ref);
		if (first === void 0 || ref.year === void 0 || !Number.isFinite(ref.year)) continue;
		const key = identity(first, ref.year);
		const ids = idsByFirstYear.get(key) ?? /* @__PURE__ */ new Set();
		ids.add(ref.id);
		idsByFirstYear.set(key, ids);
	}
	const validForms = /* @__PURE__ */ new Map();
	for (const ref of refs) {
		const first = firstAuthor(ref);
		if (first === void 0 || ref.year === void 0 || !Number.isFinite(ref.year)) continue;
		if (idsByFirstYear.get(identity(first, ref.year))?.size !== 1) continue;
		for (const form of authorForms(ref)) validForms.set(identity(form, ref.year), {
			id: ref.id,
			first,
			year: ref.year
		});
	}
	const occurrences = [];
	const normalizedText = citationText.normalize("NFKC");
	for (const match of citationText.matchAll(/\(([^()]*)\)/gu)) {
		const full = match[0];
		const content = match[1];
		const open = match.index;
		if (full === void 0 || content === void 0 || open === void 0) continue;
		let segmentOffset = 0;
		for (const segment of content.split(";")) {
			const leading = segment.search(/\S/u);
			const trimmed = segment.trim();
			const authorYear = /^(.+?)\s*,\s*(\d{4}[a-z]?)$/iu.exec(trimmed);
			const author = authorYear?.[1];
			const yearText = authorYear?.[2];
			const year = yearText === void 0 ? void 0 : yearNumber(yearText);
			if (author !== void 0 && year !== void 0) {
				const found = validForms.get(identity(author, year));
				if (found !== void 0 && leading >= 0) occurrences.push({
					id: found.id,
					offset: open + 1 + segmentOffset + leading
				});
			}
			segmentOffset += segment.length + 1;
		}
	}
	for (const [formKey, found] of validForms) {
		const separator = formKey.lastIndexOf("\0");
		const pattern = flexibleAuthorPattern(formKey.slice(0, separator));
		const narrative = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}\\s*\\(\\s*${found.year}[a-z]?\\s*\\)`, "giu");
		for (const match of normalizedText.matchAll(narrative)) {
			if (match.index === void 0) continue;
			occurrences.push({
				id: found.id,
				offset: originalOffset(citationText, match.index)
			});
		}
	}
	return occurrences;
}
// src/core/reference-list.ts
/** GB/T 7714-2015 source codes; preprints and web pages use online codes. */
const GB_T_TYPE = {
	journalArticle: "J",
	conferencePaper: "C",
	preprint: "J/OL",
	report: "R",
	thesis: "D",
	book: "M",
	webpage: "EB/OL"
};
function clean(value) {
	return value === void 0 ? "" : collapseSpace(stripMarkup(value)).trim();
}
function cleanUnescaped(value) {
	return value === void 0 ? "" : collapseSpace(value).trim();
}
function withoutFinalPeriod(value) {
	return value.trimEnd().replace(/\.+$/u, "");
}
function cleanField(value) {
	return withoutFinalPeriod(clean(value));
}
/** A trailing period would be read as part of the path, so it never survives. */
function cleanUrl(value) {
	return withoutFinalPeriod(cleanUnescaped(value));
}
function compare(left, right) {
	return left < right ? -1 : left > right ? 1 : 0;
}
/** Add one-based numbers after the capture-order sort; never mutates the input. */
function orderReferences(refs) {
	return refs.map((ref, index) => ({
		ref,
		index
	})).sort((left, right) => {
		const byAddedAt = compare(left.ref.addedAt, right.ref.addedAt);
		if (byAddedAt !== 0) return byAddedAt;
		const byTitle = compare(clean(left.ref.title).normalize("NFKC").toLowerCase(), clean(right.ref.title).normalize("NFKC").toLowerCase());
		return byTitle !== 0 ? byTitle : left.index - right.index;
	}).map(({ ref }, index) => ({
		number: index + 1,
		ref
	}));
}
/** Put cited stable IDs first, then append all other records in capture order. */
function orderReferencesByCitations(refs, citedOrder) {
	const byId = /* @__PURE__ */ new Map();
	for (const ref of refs) if (!byId.has(ref.id)) byId.set(ref.id, ref);
	const seen = /* @__PURE__ */ new Set();
	const ordered = [];
	for (const id of citedOrder) {
		if (seen.has(id)) continue;
		const ref = byId.get(id);
		if (ref === void 0) continue;
		seen.add(id);
		ordered.push(ref);
	}
	for (const { ref } of orderReferences(refs)) {
		if (seen.has(ref.id)) continue;
		seen.add(ref.id);
		ordered.push(ref);
	}
	return ordered.map((ref, index) => ({
		number: index + 1,
		ref
	}));
}
function canonicalIdentifier(kind, value) {
	switch (kind) {
		case "doi": return normalizeDoi(value);
		case "arxiv": return normalizeArxiv(value);
		case "pmid": return value.trim();
		case "pmcid": return value.trim().toUpperCase();
		case "isbn": return normalizeIsbn(value);
		case "lccn": return value.replace(/\s+/gu, "").toLowerCase();
		case "oclc": return value.trim();
		case "openlibrary": return value.trim().toUpperCase();
		case "report": return value.replace(/\s+/gu, "").toUpperCase();
		case "url": try {
			const url = new URL(value);
			url.hash = "";
			return url.toString();
		} catch {
			return value.trim();
		}
	}
}
function identifiersFor(ref) {
	return [
		["doi", ref.identifiers.doi],
		["arxiv", ref.identifiers.arxiv],
		["pmid", ref.identifiers.pmid],
		["pmcid", ref.identifiers.pmcid],
		["isbn", ref.identifiers.isbn],
		["lccn", ref.identifiers.lccn],
		["oclc", ref.identifiers.oclc],
		["openlibrary", ref.identifiers.openlibraryId],
		["report", ref.identifiers.reportNumber],
		["url", ref.url]
	];
}
/**
* Order records by the first identifier mention in citation text. Unmatched
* records retain the standard capture-order fallback; IDs, not array indexes,
* bridge extracted aliases to persisted references.
*/
function orderReferencesByCitationText(refs, citationText, _citekeyStrategy) {
	const byIdentifier = /* @__PURE__ */ new Map();
	for (const ref of refs) for (const [kind, raw] of identifiersFor(ref)) {
		if (raw === void 0 || raw.trim() === "") continue;
		const key = `${kind}:${canonicalIdentifier(kind, raw)}`;
		if (!byIdentifier.has(key)) byIdentifier.set(key, ref.id);
	}
	const occurrences = [];
	let parseOrder = 0;
	for (const hit of extractIdentifiers(citationText)) {
		const offset = citationText.indexOf(hit.raw);
		if (offset < 0) continue;
		const id = byIdentifier.get(`${hit.kind}:${canonicalIdentifier(hit.kind, hit.value)}`);
		if (id !== void 0) occurrences.push({
			id,
			offset,
			order: parseOrder
		});
		parseOrder += 1;
	}
	const strategies = [
		"legacy",
		"better-bibtex",
		"unicode"
	];
	const idsByKey = /* @__PURE__ */ new Map();
	for (const strategy of strategies) {
		const taken = /* @__PURE__ */ new Set();
		for (const { ref } of orderReferences(refs)) {
			const key = makeCiteKey(ref, taken, strategy);
			taken.add(key);
			const ids = idsByKey.get(key) ?? /* @__PURE__ */ new Set();
			ids.add(ref.id);
			idsByKey.set(key, ids);
		}
	}
	for (const match of citationText.matchAll(/\\(cite|citep|citet|citealp|citeauthor|citeyear|nocite)\*?(?:\s*\[[^\]]*\]){0,2}\s*\{([^{}]*)\}/gu)) {
		const commandOffset = match.index;
		const command = match[1];
		const body = match[2];
		if (commandOffset === void 0 || command === void 0 || body === void 0) continue;
		let withinGroupOffset = match[0].lastIndexOf("{") + 1;
		for (const rawKey of body.split(",")) {
			const key = rawKey.trim();
			const offset = commandOffset + withinGroupOffset + rawKey.search(/\S/u);
			withinGroupOffset += rawKey.length + 1;
			if (key === "" || command === "nocite" && key === "*") continue;
			const ids = idsByKey.get(key);
			if (ids?.size === 1) occurrences.push({
				id: [...ids][0],
				offset,
				order: parseOrder++
			});
		}
	}
	for (const occurrence of authorYearCitationOccurrences(refs, citationText)) occurrences.push({
		...occurrence,
		order: parseOrder++
	});
	return orderReferencesByCitations(refs, occurrences.sort((left, right) => left.offset - right.offset || left.order - right.order).map(({ id }) => id));
}
function initials(given, dotted = true) {
	const value = clean(given);
	if (value === "" || hasCjk(value)) return value;
	return value.split(/\s+/u).map((part) => {
		return part.split("-").map((piece) => {
			const first = piece.match(/[\p{L}\p{N}]/u)?.[0];
			if (first === void 0) return piece;
			return `${first.toLocaleUpperCase()}${dotted ? "." : ""}`;
		}).join("-");
	}).join(" ");
}
/**
* GB/T 7714 uppercases family names and uses dotless initials; APA and IEEE
* preserve family-name casing and use dotted initials. Chinese names stay literal.
*/
function authorName(author, style) {
	const literal = clean(author.literal);
	if (literal !== "") return literal;
	const family = clean(author.family);
	const given = clean(author.given);
	if (family === "" && given === "") return "";
	if (hasCjk(`${family}${given}`)) {
		if (family === "") return given;
		if (given === "" || family.includes(given)) return family;
		if (given.includes(family)) return given;
		return `${family}${given}`;
	}
	if (style === "gbt-7714") return [family.toLocaleUpperCase(), initials(given, false)].filter(Boolean).join(" ");
	const givenInitials = initials(given);
	if (style === "apa") {
		if (family !== "" && givenInitials !== "") return `${family}, ${givenInitials}`;
		return family || givenInitials;
	}
	if (style === "ieee") return [givenInitials, family].filter(Boolean).join(" ");
	return family === "" ? givenInitials : givenInitials === "" ? family : `${family}, ${givenInitials}`;
}
function apaAuthors(names) {
	if (names.length <= 1) return names[0] ?? "";
	if (names.length > 20) return `${names.slice(0, 19).join(", ")}, …, ${names[names.length - 1]}`;
	return `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1]}`;
}
function ieeeAuthors(names) {
	if (names.length > 3) return `${names.slice(0, 3).join(", ")}, et al.`;
	if (names.length <= 1) return names[0] ?? "";
	if (names.length === 2) return `${names[0]} and ${names[1]}`;
	return `${names[0]}, ${names[1]}, and ${names[2]}`;
}
function withFinalPeriod(value) {
	const trimmed = withoutFinalPeriod(value);
	return trimmed === "" ? "" : `${trimmed}.`;
}
/**
* IEEE puts a comma straight after the author list, so the list keeps its own
* abbreviations ("B. L. McGlynn", "et al.") and only loses redundant trailing
* periods left by upstream metadata ("Shazeer, N..").
*/
function trimTrailingNamePeriod(value) {
	const trimmed = value.trimEnd();
	if (/\.{2,}$/u.test(trimmed)) return trimmed.replace(/\.{2,}$/u, ".");
	if (/[A-Z]\.$/u.test(trimmed)) return trimmed;
	if (/et al\.$/u.test(trimmed)) return trimmed;
	return trimmed.replace(/\.$/u, "");
}
function formattedAuthors(ref, style) {
	const names = ref.authors.map((author) => authorName(author, style)).filter(Boolean);
	if (style === "apa") return apaAuthors(names);
	if (style === "ieee") return ieeeAuthors(names);
	if (names.length > 3) {
		const chinese = names.some((name) => hasCjk(name)) || hasCjk(clean(ref.title));
		return `${names.slice(0, 3).join(", ")}, ${chinese ? "等" : "et al"}`;
	}
	return names.join(", ");
}
function doi(ref) {
	return cleanUnescaped(ref.identifiers.doi).replace(/^doi:\s*/iu, "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, "").replace(/[.,;:!?]+$/u, "");
}
function doiUrl(value) {
	return `https://doi.org/${value}`;
}
function volumeIssue(ref) {
	const volume = cleanField(ref.volume);
	const issue = cleanField(ref.issue);
	if (volume !== "" && issue !== "") return `${volume}(${issue})`;
	return volume || issue;
}
function gbtMetadata(ref) {
	const year = ref.year === void 0 ? "" : String(ref.year);
	const publisherName = cleanField(ref.publisher);
	if (ref.type === "book" || ref.type === "report" || ref.type === "thesis") return [[cleanField(ref.publisherPlace), publisherName].filter(Boolean).join(": "), year].filter(Boolean).join(", ");
	const container = cleanField(ref.containerTitle);
	const comparable = (value) => withoutFinalPeriod(value).normalize("NFKC").toLowerCase();
	const publisher = publisherName !== "" && container !== "" && comparable(publisherName) === comparable(container) ? "" : [cleanField(ref.publisherPlace), publisherName].filter(Boolean).join(": ");
	let result = [
		container,
		year,
		volumeIssue(ref)
	].filter(Boolean).join(", ");
	const pages = cleanField(ref.pages);
	if (pages !== "") result = result === "" ? pages : `${result}: ${pages}`;
	if (ref.type !== "journalArticle" && ref.type !== "preprint" && publisher !== "") result = result === "" ? publisher : `${result}; ${publisher}`;
	return result;
}
function renderGbt(ref, number) {
	const authors = formattedAuthors(ref, "gbt-7714");
	const title = withoutFinalPeriod(clean(ref.title));
	const head = `[${number}] ${authors === "" ? "" : `${withFinalPeriod(authors)} `}${title}[${GB_T_TYPE[ref.type]}].`;
	const metadata = gbtMetadata(ref);
	const identifier = doi(ref);
	const url = identifier === "" ? cleanUrl(ref.url) : "";
	const finalLink = identifier === "" ? url : withFinalPeriod(`DOI:${identifier}`);
	return `${head}${metadata === "" ? "" : ` ${withFinalPeriod(metadata)}`}${finalLink === "" ? "" : ` ${finalLink}`}`;
}
function apaMetadata(ref) {
	const parts = [
		cleanField(ref.containerTitle),
		volumeIssue(ref),
		cleanField(ref.pages)
	].filter(Boolean);
	if (parts.length > 0) return parts.join(", ");
	return cleanField(ref.publisher);
}
function renderApa(ref) {
	const authors = formattedAuthors(ref, "apa");
	const year = ref.year === void 0 ? "" : `(${ref.year})`;
	const title = withoutFinalPeriod(clean(ref.title));
	const metadata = apaMetadata(ref);
	const identifier = doi(ref);
	const url = identifier === "" ? cleanUrl(ref.url) : "";
	const parts = [];
	if (authors !== "") {
		parts.push(withFinalPeriod(authors));
		if (year !== "") parts.push(`${year}.`);
		if (title !== "") parts.push(`${title}.`);
	} else {
		if (title !== "") parts.push(`${title}.`);
		if (year !== "") parts.push(`${year}.`);
	}
	if (metadata !== "") parts.push(withFinalPeriod(metadata));
	const link = identifier === "" ? url : doiUrl(identifier);
	return `${parts.join(" ")}${link === "" ? "" : `${parts.length > 0 ? " " : ""}${link}`}`;
}
function ieeeMetadata(ref) {
	const parts = [];
	const container = cleanField(ref.containerTitle);
	if (container !== "") parts.push(container);
	if (cleanField(ref.volume) !== "") parts.push(`vol. ${cleanField(ref.volume)}`);
	if (cleanField(ref.issue) !== "") parts.push(`no. ${cleanField(ref.issue)}`);
	if (cleanField(ref.pages) !== "") parts.push(`pp. ${cleanField(ref.pages)}`);
	const publisher = [cleanField(ref.publisherPlace), cleanField(ref.publisher)].filter(Boolean).join(": ");
	if (publisher !== "") parts.push(publisher);
	if (ref.year !== void 0) parts.push(String(ref.year));
	return parts;
}
function renderIeee(ref, number) {
	const authors = formattedAuthors(ref, "ieee");
	const title = withoutFinalPeriod(clean(ref.title));
	const head = `[${number}] ${authors === "" ? "" : `${trimTrailingNamePeriod(authors)}, `}${title === "" ? "" : `"${title}"`}`;
	const metadata = ieeeMetadata(ref);
	const identifier = doi(ref);
	const url = identifier === "" ? cleanUrl(ref.url) : "";
	let output = [head, ...metadata].filter(Boolean).join(", ");
	if (output !== "") output = withFinalPeriod(output);
	if (identifier !== "") output += `${output === "" ? "" : " "}doi: ${identifier}.`;
	else if (url !== "") output += `${output === "" ? "" : " "}URL: ${url}`;
	return output;
}
/**
* Render one reference in GB/T 7714-2015, APA 7, or IEEE plain-text form.
* APA 7 lists up to 20 authors, then the first 19, an ellipsis, and the last;
* GB/T and IEEE use the requested first-three-author shortening policy.
*/
function renderReference(ref, style, number) {
	switch (style) {
		case "gbt-7714": return renderGbt(ref, number);
		case "apa": return renderApa(ref);
		case "ieee": return renderIeee(ref, number);
	}
}
/** Render a complete one-entry-per-line reference list, without a final newline. */
function renderReferenceList(refs, style) {
	return renderOrderedReferenceList(orderReferences(refs), style);
}
/** Render a caller-supplied numbering/order, without re-sorting it. */
function renderOrderedReferenceList(ordered, style) {
	return ordered.map(({ number, ref }) => renderReference(ref, style, number)).join("\n");
}
// src/export/index.ts
const EXPORT_EXTENSIONS = {
	bibtex: "bib",
	"bbt-bibtex": "bib",
	ris: "ris",
	"csl-json": "json",
	"zotero-csl": "json",
	"gbt-7714": "txt",
	apa: "txt",
	ieee: "txt",
	"citation-macro": "tex",
	"citation-macro-word": "txt"
};
/**
* Strip Markdown decoration that slipped in before the parsers cleaned it.
*
* The library outlives the parser: rows written by an earlier version still
* carry `> Daly, C.` in the author list and `*International Journal of
* Climatology*` in the journal, and re-capturing every paper to fix a stray
* character is not a reasonable ask. Cleaning at the render boundary keeps one
* rule — what leaves the plugin is clean — without rewriting the user's library
* behind their back. Identifiers and URLs stay untouched: `*` is legal in a
* quarantine id and `_` is legal in a DOI.
*/
function cleanAnnotation(annotation) {
	if (annotation === void 0) return void 0;
	const kept = {
		summary: usefulAnnotationText(annotation.summary),
		relevance: usefulAnnotationText(annotation.relevance),
		evidence: usefulAnnotationText(annotation.evidence),
		caveats: usefulAnnotationText(annotation.caveats)
	};
	const rows = {
		...kept.summary === "" ? {} : { summary: kept.summary },
		...kept.relevance === "" ? {} : { relevance: kept.relevance },
		...kept.evidence === "" ? {} : { evidence: kept.evidence },
		...kept.caveats === "" ? {} : { caveats: kept.caveats }
	};
	if (Object.keys(rows).length === 0) return void 0;
	return {
		...annotation.source === void 0 ? {} : { source: annotation.source },
		...annotation.status === void 0 ? {} : { status: annotation.status },
		...annotation.updatedAt === void 0 ? {} : { updatedAt: annotation.updatedAt },
		...rows
	};
}
function cleanForExport(ref) {
	return {
		...ref,
		...ref.annotation === void 0 ? {} : { annotation: cleanAnnotation(ref.annotation) },
		title: stripMarkup(ref.title),
		...ref.containerTitle === void 0 ? {} : { containerTitle: stripMarkup(ref.containerTitle) },
		...ref.publisher === void 0 ? {} : { publisher: stripMarkup(ref.publisher) },
		...ref.publisherPlace === void 0 ? {} : { publisherPlace: stripMarkup(ref.publisherPlace) },
		authors: ref.authors.map((author) => author.literal !== void 0 && author.literal !== "" ? {
			...author,
			literal: stripMarkup(author.literal)
		} : {
			...author,
			...author.family === void 0 ? {} : { family: stripMarkup(author.family) },
			...author.given === void 0 ? {} : { given: stripMarkup(author.given) }
		})
	};
}
/**
* Order the records for the manuscript-facing formats.
*
* The structural exports deliberately ignore the body text: their byte output
* must stay stable for the same library, whatever the manuscript looks like.
*/
function orderForExport(refs, citationText) {
	const text = citationText?.trim() ?? "";
	return text === "" ? orderReferences(refs) : orderReferencesByCitationText(refs, text);
}
function renderExport(format, refs, citekeyStrategy, options) {
	const clean = refs.map(cleanForExport);
	if ((format === "bibtex" || format === "bbt-bibtex") && citekeyStrategy === "unicode") throw new Error("Unicode citekeys are only supported by CSL-JSON and Zotero CSL exports.");
	if (format === "bibtex") return renderBibtex(clean, citekeyStrategy ?? "legacy");
	if (format === "bbt-bibtex") return renderBibtex(clean, "better-bibtex");
	if (format === "ris") return renderRis(clean);
	if (format === "csl-json") return renderCslJson(clean);
	if (format === "zotero-csl") return renderZoteroCslJson(clean, citekeyStrategy ?? "unicode");
	const strategy = citekeyStrategy ?? "unicode";
	const ordered = orderForExport(clean, options?.citationText);
	if (format === "citation-macro") {
		if ((options?.citationText?.trim() ?? "") === "") return renderCitationMacros(ordered, "latex", strategy);
		const capture = orderReferences(clean);
		const lines = renderCitationMacros(capture, "latex", strategy).split("\n");
		const lineById = new Map(capture.map(({ ref }, index) => [ref.id, lines[index] ?? ""]));
		return ordered.map(({ ref }) => lineById.get(ref.id) ?? "").join("\n");
	}
	if (format === "citation-macro-word") {
		if ((options?.citationText?.trim() ?? "") === "") return renderCitationMacros(ordered, "word", strategy);
		const capture = orderReferences(clean);
		const lines = renderCitationMacros(capture, "word", strategy).split("\n");
		const lineById = new Map(capture.map(({ ref }, index) => [ref.id, lines[index] ?? ""]));
		return ordered.map(({ ref }) => lineById.get(ref.id) ?? "").join("\n");
	}
	return renderOrderedReferenceList(ordered, format);
}
// src/core/registry-urls.ts
function registryBase(options, id) {
	const candidate = options?.registryBaseUrls?.[id];
	if (typeof candidate === "string") try {
		const parsed = new URL(candidate);
		if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname !== "" && parsed.username === "" && parsed.password === "" && parsed.search === "" && parsed.hash === "") return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
	} catch {}
	return DEFAULT_REGISTRY_BASE_URLS[id];
}
function registryEndpoint(options, id, path) {
	return `${registryBase(options, id).replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}
function withMailto(url, options) {
	const mailto = options?.mailto?.trim();
	if (mailto === void 0 || mailto === "") return url;
	return `${url}${url.includes("?") ? "&" : "?"}mailto=${encodeURIComponent(mailto)}`;
}
function withPubMedEmail(url, options) {
	const mailto = options?.mailto?.trim();
	if (mailto === void 0 || mailto === "") return url;
	return `${url}&email=${encodeURIComponent(mailto)}`;
}
function crossrefDoiUrl(doi, options) {
	return withMailto(registryEndpoint(options, "crossref", `works/${encodeURIComponent(doi)}`), options);
}
function crossrefSearchUrl(query, rows = 5, options) {
	return withMailto(`${registryEndpoint(options, "crossref", "works")}?query.bibliographic=${encodeURIComponent(query)}&rows=${String(rows)}&select=DOI,title,author,issued,container-title,type,URL,volume,issue,page,publisher,language`, options);
}
function dataciteQueryUrl(query, options) {
	return withMailto(`${registryEndpoint(options, "datacite", "dois")}?query=${encodeURIComponent(query)}&page[size]=5`, options);
}
function openalexDoiUrl(doi, options) {
	return withMailto(registryEndpoint(options, "openalex", `works/doi:${encodeURIComponent(doi)}`), options);
}
function openalexSearchUrl(query, perPage = 5, options) {
	return withMailto(`${registryEndpoint(options, "openalex", "works")}?search=${encodeURIComponent(query)}&per-page=${String(perPage)}`, options);
}
function arxivSearchUrl(query, maxResults = 5, options) {
	const scoped = /^[a-z]+:/u.test(query) ? query : `all:${query}`;
	return `${registryEndpoint(options, "arxiv", "api/query")}?search_query=${encodeURIComponent(scoped)}&max_results=${String(maxResults)}`;
}
/** Exact arXiv lookup, using the documented id_list form rather than fuzzy search. */
function arxivIdUrl(arxivId, options) {
	const bare = arxivId.replace(/^arxiv:/iu, "").replace(/v\d+$/u, "");
	return `${registryEndpoint(options, "arxiv", "api/query")}?id_list=${encodeURIComponent(bare)}&max_results=1`;
}
function dataciteDoiUrl(doi, options) {
	return registryEndpoint(options, "datacite", `dois/${encodeURIComponent(doi)}`);
}
function pubmedIdUrl(pmid, options) {
	return withPubMedEmail(`${registryEndpoint(options, "pubmed", "entrez/eutils/esummary.fcgi")}?db=pubmed&id=${encodeURIComponent(pmid)}&retmode=json&tool=dsh-refkeeper`, options);
}
function pmcSearchUrl(pmcid, options) {
	return withPubMedEmail(`${registryEndpoint(options, "pubmed", "entrez/eutils/esearch.fcgi")}?db=pmc&term=${encodeURIComponent(`${pmcid.toUpperCase()}[pmc]`)}&retmode=json&tool=dsh-refkeeper`, options);
}
function pmcSummaryUrl(uid, options) {
	return withPubMedEmail(`${registryEndpoint(options, "pubmed", "entrez/eutils/esummary.fcgi")}?db=pmc&id=${encodeURIComponent(uid)}&retmode=json&tool=dsh-refkeeper`, options);
}
function openlibraryIsbnUrl(isbn, options) {
	return withMailto(`${registryEndpoint(options, "openlibrary", "api/books")}?bibkeys=${encodeURIComponent(`ISBN:${isbn}`)}&format=json&jscmd=data`, options);
}
// src/verify/clients.ts
/**
* Registry clients, split into the two halves that can be tested without a
* network: URL construction and payload parsing.
*
* Transport is deliberately absent. M2 wires `fetch` on top of these; keeping
* the parsing pure means a registry changing its JSON shape shows up as a
* failing fixture test instead of a runtime surprise during a capture.
*/
function isRecord(value) {
	return typeof value === "object" && value !== null;
}
function strings(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((entry) => typeof entry === "string" && entry.trim() !== "");
}
function yearOf(value) {
	if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
	if (typeof value === "string" && /^\d{4}$/u.test(value)) return Number(value);
}
/** A trimmed non-empty string, or undefined; keeps `BatchFields` free of `''`. */
function textOf(value) {
	if (typeof value !== "string") return void 0;
	const trimmed = value.trim();
	return trimmed === "" ? void 0 : trimmed;
}
/** `page: "1-15"`, or OpenAlex's split first/last page pair. */
function pagesOf(first, last) {
	const start = textOf(first);
	if (start === void 0) return void 0;
	const end = textOf(last);
	if (end === void 0 || end === start) return start;
	return `${start}-${end}`;
}
/** `issued: {"date-parts": [[2024, 5]]}` (Crossref) and friends. */
function crossrefYear(issued) {
	if (!isRecord(issued)) return void 0;
	const parts = issued["date-parts"];
	if (!Array.isArray(parts) || parts.length === 0) return void 0;
	const first = parts[0];
	if (!Array.isArray(first) || first.length === 0) return void 0;
	return yearOf(first[0]);
}
/** One item from `message.items[]` or `message` for a single-DOI lookup. */
function parseCrossrefWork(raw) {
	if (!isRecord(raw)) return void 0;
	const work = isRecord(raw["message"]) ? raw["message"] : raw;
	const title = strings(work["title"])[0]?.trim() ?? "";
	const doi = typeof work["DOI"] === "string" ? work["DOI"].trim().toLowerCase() : "";
	if (title === "" && doi === "") return void 0;
	return {
		source: "crossref",
		id: doi,
		title,
		authors: Array.isArray(work["author"]) ? work["author"].flatMap((author) => {
			if (!isRecord(author)) return [];
			const family = typeof author["family"] === "string" ? author["family"] : "";
			const given = typeof author["given"] === "string" ? author["given"] : "";
			const literal = typeof author["name"] === "string" ? author["name"] : "";
			if (literal !== "") return [literal];
			if (family === "") return [];
			return [given === "" ? family : `${family}, ${given}`];
		}) : [],
		year: crossrefYear(work["issued"]),
		container: strings(work["container-title"])[0] ?? "",
		doi,
		type: typeof work["type"] === "string" ? work["type"] : "",
		url: typeof work["URL"] === "string" ? work["URL"] : "",
		...fieldOf("volume", textOf(work["volume"])),
		...fieldOf("issue", textOf(work["issue"])),
		...fieldOf("pages", textOf(work["page"])),
		...fieldOf("publisher", textOf(work["publisher"])),
		...fieldOf("language", textOf(work["language"]))
	};
}
/** Spread helper: omit absent fields so `undefined` never lands in a record. */
function fieldOf(key, value) {
	return value === void 0 ? {} : { [key]: value };
}
function parseCrossrefSearch(raw) {
	if (!isRecord(raw)) return [];
	const message = isRecord(raw["message"]) ? raw["message"] : raw;
	return (Array.isArray(message["items"]) ? message["items"] : []).flatMap((item) => {
		const record = parseCrossrefWork(item);
		return record === void 0 ? [] : [record];
	});
}
function parseOpenAlexWork(raw) {
	if (!isRecord(raw)) return void 0;
	const title = (typeof raw["title"] === "string" ? raw["title"] : typeof raw["display_name"] === "string" ? raw["display_name"] : "").trim();
	const doi = typeof raw["doi"] === "string" ? raw["doi"].replace(/^https?:\/\/doi\.org\//iu, "").trim().toLowerCase() : "";
	if (title === "" && doi === "") return void 0;
	const authors = Array.isArray(raw["authorships"]) ? raw["authorships"].flatMap((entry) => {
		if (!isRecord(entry) || !isRecord(entry["author"])) return [];
		const name = entry["author"]["display_name"];
		return typeof name === "string" && name !== "" ? [name] : [];
	}) : [];
	const primary = isRecord(raw["primary_location"]) ? raw["primary_location"] : void 0;
	const source = primary !== void 0 && isRecord(primary["source"]) ? primary["source"] : void 0;
	const biblio = isRecord(raw["biblio"]) ? raw["biblio"] : void 0;
	return {
		source: "openalex",
		id: typeof raw["id"] === "string" ? raw["id"].replace(/^https?:\/\/openalex\.org\//iu, "") : doi,
		title,
		authors,
		year: yearOf(raw["publication_year"]),
		container: source !== void 0 && typeof source["display_name"] === "string" ? source["display_name"] : "",
		doi,
		type: typeof raw["type"] === "string" ? raw["type"] : "",
		url: doi === "" ? "" : `https://doi.org/${doi}`,
		...fieldOf("volume", biblio === void 0 ? void 0 : textOf(biblio["volume"])),
		...fieldOf("issue", biblio === void 0 ? void 0 : textOf(biblio["issue"])),
		...fieldOf("pages", biblio === void 0 ? void 0 : pagesOf(biblio["first_page"], biblio["last_page"])),
		...fieldOf("publisher", source === void 0 ? void 0 : textOf(source["publisher"]) ?? textOf(source["host_organization_name"])),
		...fieldOf("language", textOf(raw["language"]))
	};
}
function parseOpenAlexSearch(raw) {
	if (!isRecord(raw)) return [];
	return (Array.isArray(raw["results"]) ? raw["results"] : []).flatMap((entry) => {
		const record = parseOpenAlexWork(entry);
		return record === void 0 ? [] : [record];
	});
}
function xmlText(block, tag) {
	const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "u").exec(block);
	if (match === null) return "";
	return (match[1] ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gu, "$1").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&amp;/gu, "&").replace(/\s+/gu, " ").trim();
}
/**
* Parse the arXiv Atom feed.
*
* Hand-rolled rather than pulling an XML dependency: the feed is a fixed shape,
* and the plugin's whole install footprint is currently zero runtime deps.
*/
function parseArxivFeed(xml) {
	return [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gu)].flatMap((match) => {
		const block = match[1] ?? "";
		const title = xmlText(block, "title");
		const idUrl = xmlText(block, "id");
		const arxivId = /\/abs\/((?:[^/\s?#]+\/)?[^/\s?#]+)(?:[?#][^\s]*)?$/u.exec(idUrl)?.[1] ?? "";
		if (title === "" || arxivId === "") return [];
		const authors = [...block.matchAll(/<author\b[^>]*>([\s\S]*?)<\/author>/gu)].flatMap((author) => {
			const name = xmlText(author[1] ?? "", "name");
			return name === "" ? [] : [name];
		});
		const published = xmlText(block, "published");
		return [{
			source: "arxiv",
			id: arxivId,
			title,
			authors,
			year: /^(\d{4})-/u.exec(published)?.[1] === void 0 ? void 0 : Number(published.slice(0, 4)),
			container: "arXiv",
			doi: xmlText(block, "arxiv:doi").toLowerCase(),
			type: "preprint",
			url: idUrl
		}];
	});
}
function parseDataciteWork(raw) {
	if (!isRecord(raw)) return void 0;
	const data = isRecord(raw["data"]) ? raw["data"] : raw;
	const attributes = isRecord(data["attributes"]) ? data["attributes"] : void 0;
	if (attributes === void 0) return void 0;
	const title = Array.isArray(attributes["titles"]) ? attributes["titles"].flatMap((entry) => isRecord(entry) && typeof entry["title"] === "string" ? [entry["title"].trim()] : [])[0] ?? "" : "";
	const doi = typeof attributes["doi"] === "string" ? attributes["doi"].trim().toLowerCase() : "";
	if (title === "" && doi === "") return void 0;
	const authors = Array.isArray(attributes["creators"]) ? attributes["creators"].flatMap((creator) => {
		if (!isRecord(creator)) return [];
		const family = typeof creator["familyName"] === "string" ? creator["familyName"] : "";
		const given = typeof creator["givenName"] === "string" ? creator["givenName"] : "";
		if (family !== "") return [given === "" ? family : `${family}, ${given}`];
		const name = typeof creator["name"] === "string" ? creator["name"] : "";
		return name === "" ? [] : [name];
	}) : [];
	const types = isRecord(attributes["types"]) ? attributes["types"] : void 0;
	return {
		source: "datacite",
		id: doi,
		title,
		authors,
		year: yearOf(attributes["publicationYear"]),
		container: typeof attributes["publisher"] === "string" ? attributes["publisher"] : "",
		doi,
		type: types !== void 0 && typeof types["resourceTypeGeneral"] === "string" ? types["resourceTypeGeneral"] : "",
		url: typeof attributes["url"] === "string" ? attributes["url"] : doi === "" ? "" : `https://doi.org/${doi}`
	};
}
/**
* Raised when a registry answers `200` with something that is not the payload
* we asked for (HTML error page, wrong envelope, truncated XML).
*
* This exists because the earlier code let such a body parse to `[]`, which the
* transport then counted as "source answered, no match" — a transient outage
* would be persisted as a confident `quarantined + no-source-hit`. A body we
* cannot understand is an error, never a negative result.
*/
var SourceBodyError = class extends Error {
	source;
	detail;
	constructor(source, detail) {
		super(`${source}: ${detail}`);
		this.name = "SourceBodyError";
		this.source = source;
		this.detail = detail;
	}
};
function jsonEnvelope(source, body) {
	let raw;
	try {
		raw = JSON.parse(body);
	} catch {
		throw new SourceBodyError(source, "body is not JSON");
	}
	if (!isRecord(raw)) throw new SourceBodyError(source, "body is not a JSON object");
	return raw;
}
function cleanPubMedTitle(value) {
	if (typeof value !== "string") return "";
	return value.replace(/<[^>]*>/gu, " ").replace(/\s+/gu, " ").trim().replace(/\.$/u, "").trim();
}
function pubmedAuthorName(value) {
	const name = textOf(value);
	if (name === void 0 || name.includes(",")) return name;
	const match = /^(.+)\s+(\S+)$/u.exec(name);
	return match === null ? name : `${match[1]}, ${match[2]}`;
}
function pubmedYear(value) {
	if (typeof value !== "string") return void 0;
	const match = /\b(\d{4})\b/u.exec(value);
	return match === null ? void 0 : Number(match[1]);
}
/** Parse the ESearch db=pmc response to its internal PMC UID (not a PMID). */
function parsePmcSearchUid(json) {
	const raw = jsonEnvelope("pubmed", json);
	const result = isRecord(raw["esearchresult"]) ? raw["esearchresult"] : void 0;
	if (result === void 0 || !Array.isArray(result["idlist"])) throw new SourceBodyError("pubmed", "missing esearchresult.idlist[]");
	const ids = result["idlist"];
	if (!ids.every((id) => typeof id === "string" && /^\d+$/u.test(id))) throw new SourceBodyError("pubmed", "esearch result contains invalid PMC UIDs");
	return ids[0];
}
/** PMC ESummary uses an internal UID; extract its linked PubMed identifier. */
function parsePmcSummaryPmid(json, uid) {
	const raw = jsonEnvelope("pubmed", json);
	const result = isRecord(raw["result"]) ? raw["result"] : void 0;
	const work = result !== void 0 && isRecord(result[uid]) ? result[uid] : void 0;
	if (work === void 0) throw new SourceBodyError("pubmed", "missing PMC summary record");
	const articleids = work["articleids"];
	if (!Array.isArray(articleids)) throw new SourceBodyError("pubmed", "missing PMC articleids[]");
	const pmid = articleids.find((entry) => isRecord(entry) && entry["idtype"] === "pmid" && typeof entry["value"] === "string");
	const value = isRecord(pmid) ? textOf(pmid["value"]) : void 0;
	if (value === void 0 || !/^\d{6,8}$/u.test(value)) throw new SourceBodyError("pubmed", "PMC summary has no valid PMID");
	return value;
}
/** Parse one or more PubMed ESummary records into the verifier's common shape. */
/**
* PubMed's `pubtype` mixes publication kinds with study design — a record can
* read `["Comparative Study", "Journal Article", "Research Support, Non-U.S.
* Gov't"]`. The first entry is therefore not the document type. Pick the first
* recognised publication kind and map it onto the reference types the exporters
* know; anything unrecognised falls back to a journal article.
*/
const PUBMED_REF_TYPE = {
	"journal article": "journalArticle",
	review: "journalArticle",
	"review article": "journalArticle",
	"systematic review": "journalArticle",
	letter: "journalArticle",
	comment: "journalArticle",
	editorial: "journalArticle",
	news: "journalArticle",
	"book review": "journalArticle",
	"published erratum": "journalArticle",
	book: "book",
	"book chapter": "book",
	monograph: "book",
	conference: "conferencePaper",
	"conference paper": "conferencePaper",
	"congress": "conferencePaper",
	"proceedings": "conferencePaper",
	preprint: "preprint",
	thesis: "thesis",
	dissertation: "thesis",
	report: "report",
	"technical report": "report",
	"working paper": "report",
	webpage: "webpage",
	"internet resource": "webpage",
	"database": "webpage"
};
function pubmedRefType(pubtypes) {
	for (const raw of pubtypes) {
		const hit = PUBMED_REF_TYPE[raw.trim().toLowerCase()];
		if (hit !== void 0) return hit;
	}
	return "journalArticle";
}
function parsePubMedSummary(json) {
	const raw = jsonEnvelope("pubmed", json);
	const result = isRecord(raw["result"]) ? raw["result"] : void 0;
	if (result === void 0 || !Array.isArray(result["uids"])) throw new SourceBodyError("pubmed", "missing result.uids[]");
	const uids = result["uids"];
	if (!uids.every((uid) => typeof uid === "string" && /^\d{6,8}$/u.test(uid))) throw new SourceBodyError("pubmed", "summary contains invalid PMID values");
	return uids.map((uid) => {
		const work = result[uid];
		if (!isRecord(work)) throw new SourceBodyError("pubmed", "missing summary record");
		const title = cleanPubMedTitle(work["title"]);
		if (title === "") throw new SourceBodyError("pubmed", "summary record has no title");
		const authors = Array.isArray(work["authors"]) ? work["authors"].flatMap((author) => {
			if (!isRecord(author)) return [];
			const name = pubmedAuthorName(author["name"]);
			return name === void 0 ? [] : [name];
		}) : [];
		const doiEntry = (Array.isArray(work["articleids"]) ? work["articleids"] : []).find((entry) => isRecord(entry) && entry["idtype"] === "doi");
		const doi = isRecord(doiEntry) ? textOf(doiEntry["value"])?.replace(/^doi:\s*/iu, "").toLowerCase() ?? "" : "";
		const lang = Array.isArray(work["lang"]) ? strings(work["lang"])[0] : void 0;
		return {
			source: "pubmed",
			id: uid,
			title,
			authors,
			year: pubmedYear(work["pubdate"]),
			container: textOf(work["fulljournalname"]) ?? textOf(work["source"]) ?? "",
			doi,
			type: pubmedRefType(Array.isArray(work["pubtype"]) ? strings(work["pubtype"]) : []),
			url: `https://pubmed.ncbi.nlm.nih.gov/${uid}/`,
			volume: textOf(work["volume"]),
			issue: textOf(work["issue"]),
			pages: textOf(work["pages"]),
			language: lang
		};
	});
}
function workOfWork(source, raw) {
	const work = isRecord(raw["message"]) ? raw["message"] : raw;
	if (!isRecord(work)) throw new SourceBodyError(source, "no work object in response");
	return work;
}
/** XML prologue we tolerate before the root element: declaration, comments, whitespace. */
const ATOM_PROLOGUE = /^\s*(?:<\?xml\b[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*/u;
const XML_COMMENTS = /<!--[\s\S]*?-->/gu;
/** `<name …>`, `</name>`, `<name … />`; attribute values may contain `>`. */
const XML_TAG = /<(\/?)([A-Za-z_][\w.:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gu;
/**
* Reject anything that is not a complete, well-nested Atom feed.
*
* Truncation shows up two ways, and both used to read as "source answered, no
* hits" — which could be persisted as `quarantined + no-source-hit`:
*   1. the closing `</feed>` is missing;
*   2. an inner element is cut or mis-nested while `</feed>` still arrives
*      (`<feed><entry><title>cut</entry></feed>`), leaving `parseArxivFeed`
*      with zero complete entries.
*
* The stack pass below only proves tag balance — it is not a general XML
* parser. Bodies that fail it are treated as damaged, which is the safe
* direction: a retryable `source-error` instead of a permanent verdict.
*/
function assertAtomFeed(source, body) {
	const xml = body.replace(ATOM_PROLOGUE, "").replace(XML_COMMENTS, "");
	const root = /^<feed\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/u.exec(xml);
	if (root === null) throw new SourceBodyError(source, "body is not an Atom feed");
	const attributes = root[1] ?? "";
	if (!/\bxmlns\s*=\s*(?:"http:\/\/www\.w3\.org\/2005\/Atom"|'http:\/\/www\.w3\.org\/2005\/Atom')/u.test(attributes)) throw new SourceBodyError(source, "Atom feed is missing the Atom namespace");
	if (!/<\/feed\s*>/u.test(xml)) throw new SourceBodyError(source, "Atom feed is truncated (no closing </feed>)");
	const open = [];
	let cursor = 0;
	let rootSeen = false;
	for (const match of xml.matchAll(XML_TAG)) {
		const between = xml.slice(cursor, match.index);
		if (between.includes("<") || open.length === 0 && between.trim() !== "") throw new SourceBodyError(source, "body is not well-formed XML");
		cursor = match.index + match[0].length;
		const closing = match[1] === "/";
		const name = match[2] ?? "";
		const selfClosing = (match[3] ?? "").trimEnd().endsWith("/");
		if (closing) {
			const expected = open.pop();
			if (expected === void 0 || expected !== name) throw new SourceBodyError(source, `Atom feed is malformed (unexpected </${name}>)`);
		} else {
			if (open.length === 0) {
				if (rootSeen) throw new SourceBodyError(source, "Atom feed has multiple root elements");
				rootSeen = true;
			}
			if (!selfClosing) open.push(name);
		}
	}
	const tail = xml.slice(cursor);
	if (tail.includes("<") || open.length === 0 && tail.trim() !== "") throw new SourceBodyError(source, "body is not well-formed XML");
	if (!rootSeen) throw new SourceBodyError(source, "body is not an Atom feed");
	const unclosed = open.at(-1);
	if (unclosed !== void 0) throw new SourceBodyError(source, `Atom feed is truncated (unclosed <${unclosed}>)`);
	return xml;
}
const OPEN_LIBRARY_SUFFIX = /(?:,\s*|\s+)(?:Jr|Sr|II|III|IV|V|VI|Ph\.?D|M\.?D|D\.?O|D\.?D\.?S|D\.?V\.?M|Esq|Ed\.?D)\.?$/iu;
function openLibraryAuthorName(value) {
	return formatAuthorName(value.trim().replace(OPEN_LIBRARY_SUFFIX, "").replace(/,\s*$/u, "").trim());
}
function parseOpenLibraryBody(body) {
	const raw = jsonEnvelope("openlibrary", body);
	const records = [];
	for (const item of Object.values(raw)) {
		if (!isRecord(item)) continue;
		const title = textOf(item["title"]) ?? textOf(item["subtitle"]);
		if (title === void 0) continue;
		const identifiers = isRecord(item["identifiers"]) ? item["identifiers"] : void 0;
		const identifier = identifiers === void 0 ? void 0 : strings(identifiers["openlibrary"])[0];
		const key = textOf(item["key"]);
		const id = identifier ?? key?.split("/").filter(Boolean).at(-1);
		if (id === void 0 || id === "") continue;
		const authors = Array.isArray(item["authors"]) ? item["authors"].flatMap((author) => {
			if (!isRecord(author)) return [];
			const name = textOf(author["name"]);
			return name === void 0 ? [] : [openLibraryAuthorName(name)];
		}) : [];
		const firstPublisher = (Array.isArray(item["publishers"]) ? item["publishers"] : []).find(isRecord);
		const publisher = firstPublisher === void 0 ? void 0 : textOf(firstPublisher["name"]);
		const yearText = textOf(item["publish_date"])?.match(/\d{4}/u)?.[0];
		const year = yearText === void 0 ? void 0 : Number(yearText);
		const url = textOf(item["url"]) ?? (key?.startsWith("/") === true ? `https://openlibrary.org${key}` : key) ?? "";
		records.push({
			source: "openlibrary",
			id,
			title,
			authors,
			year,
			container: publisher ?? "",
			doi: "",
			type: "book",
			url,
			...publisher === void 0 ? {} : { publisher }
		});
	}
	return records;
}
/**
* Parse a registry body, distinguishing "valid envelope, no records" from
* "this is not the payload we expected".
*
* The distinction is the whole point: only the first may count as a source
* answering, so only the first can produce `no-source-hit`.
*/
function parseSourceBody(source, basis, body) {
	if (source === "arxiv") {
		const xml = assertAtomFeed(source, body);
		const records = parseArxivFeed(xml);
		const entryCount = [...xml.matchAll(/<(?:[A-Za-z_][\w.-]*:)?entry\b/giu)].length;
		if (records.length !== entryCount) throw new SourceBodyError(source, "Atom feed has entries that could not be read");
		return records;
	}
	if (source === "datacite") {
		const raw = jsonEnvelope(source, body);
		if (basis === "search") {
			const results = raw["data"];
			if (!Array.isArray(results)) throw new SourceBodyError(source, "missing data[]");
			const records = [];
			for (const item of results) {
				if (!isRecord(item) || !isRecord(item["attributes"])) throw new SourceBodyError(source, "search response contains unreadable results");
				const record = parseDataciteWork({ data: item });
				if (record === void 0) throw new SourceBodyError(source, "search response contains unreadable results");
				records.push(record);
			}
			return records;
		}
		if (!isRecord((isRecord(raw["data"]) ? raw["data"] : raw)["attributes"])) throw new SourceBodyError(source, "missing data.attributes");
		const record = parseDataciteWork(raw);
		if (record === void 0) throw new SourceBodyError(source, "work has neither DOI nor title");
		return [record];
	}
	if (source === "openalex") {
		const raw = jsonEnvelope(source, body);
		if (basis === "search") {
			const results = raw["results"];
			if (!Array.isArray(results)) throw new SourceBodyError(source, "missing results[]");
			const records = parseOpenAlexSearch(raw);
			if (records.length !== results.length) throw new SourceBodyError(source, "search response contains unreadable results");
			return records;
		}
		if (typeof raw["id"] !== "string" && typeof raw["doi"] !== "string" && typeof raw["display_name"] !== "string" && typeof raw["title"] !== "string") throw new SourceBodyError(source, "no work object in response");
		const record = parseOpenAlexWork(raw);
		if (record === void 0) throw new SourceBodyError(source, "work has neither DOI nor title");
		return [record];
	}
	if (source === "pubmed") {
		if (basis !== "id") throw new SourceBodyError(source, "only exact-ID lookups are supported");
		return parsePubMedSummary(body);
	}
	if (source === "openlibrary") {
		if (basis !== "id") throw new SourceBodyError(source, "only exact-ID lookups are supported");
		return parseOpenLibraryBody(body);
	}
	const raw = jsonEnvelope(source, body);
	if (basis === "search") {
		const items = (isRecord(raw["message"]) ? raw["message"] : raw)["items"];
		if (!Array.isArray(items)) throw new SourceBodyError(source, "missing message.items[]");
		const records = parseCrossrefSearch(raw);
		if (records.length !== items.length) throw new SourceBodyError(source, "search response contains unreadable items");
		return records;
	}
	const work = workOfWork(source, raw);
	if (!(typeof work["DOI"] === "string" && work["DOI"].trim() !== "") && strings(work["title"]).length === 0) throw new SourceBodyError(source, "work has neither DOI nor title");
	const record = parseCrossrefWork(raw);
	if (record === void 0) throw new SourceBodyError(source, "work has neither DOI nor title");
	return [record];
}
// src/verify/match.ts
/**
* The three comparison predicates of §5.3, isolated from anything that fetches.
*
* Every predicate answers "do these two describe the same work" using the
* candidate's own fields against one registry record. Thresholds are the plan's
* defaults; they are constants here so a report can cite the number that failed.
*/
/** Title thresholds from §5.3 (Jaccard / edit similarity / CJK Dice). */
const TITLE = {
	latinJaccard: .85,
	latinEdit: .85,
	latinStrong: .95,
	cjkDice: .9
};
/** Levenshtein distance over code points, iterative two-row implementation. */
function editDistance(a, b) {
	if (a === b) return 0;
	if (a === "" || b === "") return Math.max(a.length, b.length);
	const left = [...a];
	const right = [...b];
	let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
	for (let i = 1; i <= left.length; i += 1) {
		const current = [i];
		for (let j = 1; j <= right.length; j += 1) {
			const cost = left[i - 1] === right[j - 1] ? 0 : 1;
			const deletion = (previous[j] ?? 0) + 1;
			const insertion = (current[j - 1] ?? 0) + 1;
			const substitution = (previous[j - 1] ?? 0) + cost;
			current[j] = Math.min(deletion, insertion, substitution);
		}
		previous = current;
	}
	return previous[right.length] ?? 0;
}
/** 1 - distance/len, computed on the folded strings so case/punctuation do not count. */
function editSimilarity(a, b) {
	const left = titleKey(a);
	const right = titleKey(b);
	if (left === "" || right === "") return 0;
	if (left === right) return 1;
	const longest = Math.max([...left].length, [...right].length);
	return 1 - editDistance(left, right) / longest;
}
/**
* Title similarity 0..1.
*
* CJK titles are compared as character bigrams (word tokenization does not
* exist for them); Latin titles use token overlap, which is robust to word order
* and to the subtitle suffixes registries add.
*/
function titleSimilarity(a, b) {
	if (titleKey(a) === "" || titleKey(b) === "") return 0;
	if (hasCjk(a) || hasCjk(b)) return diceBigrams(foldText(a), foldText(b));
	return jaccard(a, b);
}
/**
* Pass rule is distinct from the numeric `titleSimilarity` report score.
* Latin titles pass if Jaccard OR edit similarity is >= 0.95, otherwise both
* must be >= 0.85; CJK titles use Dice >= 0.90. Since `editSimilarity` runs on
* `titleKey` (letters/digits only), it ignores whitespace: `Coweeta` vs
* `C oweeta` can report Jaccard 0.7222 yet edit similarity 1.0 and pass.
* The judge's MIN_RECORD_SCORE 0.75 is a separate record-selection gate, not
* this title predicate. This existing spacing tolerance is documented, not changed.
*/
function titleMatches(candidateTitle, recordTitle) {
	if (hasCjk(candidateTitle) || hasCjk(recordTitle)) return diceBigrams(foldText(candidateTitle), foldText(recordTitle)) >= TITLE.cjkDice;
	const tokens = jaccard(candidateTitle, recordTitle);
	const edit = editSimilarity(candidateTitle, recordTitle);
	if (tokens >= TITLE.latinStrong || edit >= TITLE.latinStrong) return true;
	return tokens >= TITLE.latinJaccard && edit >= TITLE.latinEdit;
}
/** Condition 2: years within one, both known. An unknown year never matches. */
function yearMatches(candidateYear, recordYear) {
	if (candidateYear === void 0 || recordYear === void 0) return false;
	return Math.abs(candidateYear - recordYear) <= 1;
}
/**
* Family name of one author string.
*
* Handles the three forms the extractors actually produce: `Zhang, S.` (family
* before the comma), `S. Zhang` (initials first) and `张三` (no split). Anything
* else falls back to the whole string rather than guessing a surname.
*/
function familyName(author) {
	const trimmed = author.trim();
	if (trimmed === "") return "";
	if (trimmed.includes(",")) return (trimmed.split(",")[0] ?? "").trim();
	if (hasCjk(trimmed)) return trimmed;
	const parts = trimmed.split(/\s+/u).filter((part) => part !== "");
	const withoutInitials = parts.filter((part) => !/^[A-Z]\.?$/u.test(part));
	const pool = withoutInitials.length > 0 ? withoutInitials : parts;
	return pool[pool.length - 1] ?? "";
}
/** Condition 3: first author's family name equal, or one edit apart when long. */
function firstAuthorMatches(candidateAuthors, recordAuthors) {
	const ours = familyName(candidateAuthors[0] ?? "");
	const theirs = familyName(recordAuthors[0] ?? "");
	if (ours === "" || theirs === "") return false;
	const left = hasCjk(ours) || hasCjk(theirs) ? foldText(ours).replace(/\s+/gu, "") : titleKey(ours);
	const right = hasCjk(ours) || hasCjk(theirs) ? foldText(theirs).replace(/\s+/gu, "") : titleKey(theirs);
	if (left === "" || right === "") return false;
	if (left === right) return true;
	if ([...left].length < 4 || [...right].length < 4) return false;
	return editDistance(left, right) <= 1;
}
// src/verify/judge.ts
/** Minimum best-record score unless the title condition itself passes. */
const MIN_RECORD_SCORE = .75;
function addTerm(terms, seen, term) {
	if (term === void 0 || term.trim() === "" || seen.has(term)) return;
	seen.add(term);
	terms.push(term);
}
function termForms(terms, kind, aliases) {
	const table = aliases ?? emptyAliasTable;
	const expanded = [];
	const seen = /* @__PURE__ */ new Set();
	for (const term of terms) {
		if (term === void 0 || term.trim() === "") continue;
		addTerm(expanded, seen, term);
		for (const alias of aliasValues(table, kind, term)) addTerm(expanded, seen, alias);
	}
	return expanded;
}
function titleComparison(candidate, record, aliases) {
	const candidateTitles = termForms([candidate.title, ...candidate.alternateTitles ?? []], "titles", aliases);
	const recordTitles = termForms([record.title], "titles", aliases);
	let score = 0;
	let bestOurs = candidate.title;
	let bestTheirs = record.title;
	let matched;
	for (const ours of candidateTitles) for (const theirs of recordTitles) {
		const similarity = titleSimilarity(ours, theirs);
		if (similarity > score) {
			score = similarity;
			bestOurs = ours;
			bestTheirs = theirs;
		}
		if (titleMatches(ours, theirs) && matched === void 0) matched = {
			ours,
			theirs
		};
	}
	return {
		pass: matched !== void 0,
		ours: matched?.ours ?? bestOurs,
		theirs: matched?.theirs ?? bestTheirs,
		score
	};
}
function firstAuthorComparison(candidate, record, aliases) {
	const candidateAuthors = termForms([candidate.authors[0], candidate.alternateAuthors?.[0]], "authors", aliases);
	const recordAuthors = termForms([record.authors[0]], "authors", aliases);
	let matched;
	for (const ours of candidateAuthors) {
		for (const theirs of recordAuthors) if (firstAuthorMatches([ours], [theirs])) {
			matched = {
				ours,
				theirs
			};
			break;
		}
		if (matched !== void 0) break;
	}
	const ours = matched?.ours ?? candidateAuthors[0] ?? "";
	const theirs = matched?.theirs ?? recordAuthors[0] ?? "";
	return {
		pass: matched !== void 0,
		ours: familyName(ours) || "(unknown)",
		theirs: familyName(theirs) || "(unknown)"
	};
}
/** §5.3 candidate selection score for one registry record. */
function scoreRecord(candidate, record, aliases) {
	const title = titleComparison(candidate, record, aliases).score;
	const year = yearMatches(candidate.year, record.year) ? 1 : 0;
	const author = firstAuthorComparison(candidate, record, aliases).pass ? 1 : 0;
	return .6 * title + .25 * year + .15 * author;
}
function check(pass, ours, theirs, score) {
	return {
		pass,
		ours,
		theirs,
		score
	};
}
const EMPTY_CHECK = (ours) => ({
	pass: false,
	ours,
	theirs: "",
	score: 0
});
/**
* Judge one candidate against every record the sources returned.
*
* `errors`/`timedOut` come from the caller's transport layer: they are the only
* way this function can know that "no record" means "the source failed" rather
* than "the work does not exist".
*/
function judgeCandidate(input, aliases) {
	const { candidate, records } = input;
	const errors = input.errors ?? [];
	const sources = [...new Set(records.map((record) => record.source))];
	const partial = errors.length > 0 || input.timedOut === true;
	const base = {
		sources,
		partial,
		matchedSource: void 0
	};
	const best = records.map((record) => ({
		record,
		score: scoreRecord(candidate, record, aliases)
	})).sort((a, b) => b.score - a.score)[0];
	if (best === void 0) {
		const reasons = [];
		if (input.timedOut === true) reasons.push("timeout");
		if (errors.length > 0) reasons.push("source-error");
		const answered = (input.answered ?? (partial ? [] : sources)).length > 0 && !partial;
		if (answered) reasons.push("no-source-hit");
		return {
			...base,
			status: answered ? "quarantined" : "unverified",
			title: EMPTY_CHECK(candidate.title),
			year: EMPTY_CHECK(String(candidate.year ?? "")),
			firstAuthor: EMPTY_CHECK(familyName(candidate.authors[0] ?? "")),
			passed: 0,
			reasons
		};
	}
	if (best.score < .75 && !titleComparison(candidate, best.record, aliases).pass) {
		const reasons = ["ambiguous-record"];
		if (input.timedOut === true) reasons.push("timeout");
		if (errors.length > 0) reasons.push("source-error");
		return {
			...base,
			status: partial ? "unverified" : "quarantined",
			title: EMPTY_CHECK(candidate.title),
			year: EMPTY_CHECK(String(candidate.year ?? "")),
			firstAuthor: EMPTY_CHECK(familyName(candidate.authors[0] ?? "")),
			passed: 0,
			reasons
		};
	}
	const record = best.record;
	const titleComparisonResult = titleComparison(candidate, record, aliases);
	const title = check(titleComparisonResult.pass, titleComparisonResult.ours, titleComparisonResult.theirs, titleComparisonResult.score);
	const year = check(yearMatches(candidate.year, record.year), candidate.year === void 0 ? "(unknown)" : String(candidate.year), record.year === void 0 ? "(unknown)" : String(record.year), -1);
	const firstAuthorComparisonResult = firstAuthorComparison(candidate, record, aliases);
	const firstAuthor = check(firstAuthorComparisonResult.pass, firstAuthorComparisonResult.ours, firstAuthorComparisonResult.theirs, -1);
	const passed = [
		title,
		year,
		firstAuthor
	].filter((entry) => entry.pass).length;
	const reasons = [];
	if (!title.pass) reasons.push("title-mismatch");
	if (!year.pass) reasons.push("year-mismatch");
	if (!firstAuthor.pass) reasons.push("author-mismatch");
	if (input.timedOut === true) reasons.push("timeout");
	if (errors.length > 0) reasons.push("source-error");
	const status = passed === 3 && sources.length >= 1 ? "verified" : passed === 2 ? "warning" : "quarantined";
	return {
		...base,
		matchedSource: record.source,
		status,
		title,
		year,
		firstAuthor,
		passed,
		reasons
	};
}
// src/core/registry-tasks.ts
/**
* Every arXiv paper carries a DataCite DOI under the `10.48550/arXiv.` prefix.
*
* The arXiv feed itself exposes nothing but full names, so a reference list
* built from it alone cannot name an author as "VASWANI A". The DataCite
* record holds the structured `givenName`/`familyName` pair that the reference
* styles need.
*/
function arxivDoi(arxivId) {
	return `10.48550/arXiv.${normalizeArxiv(arxivId)}`;
}
/**
* Plan registry work for one identity. This is deliberately pure: network,
* timeout, retry, cache and response parsing behavior belongs to verify.
*/
function planRegistryTasks(identity, options = {}) {
	const pmid = identity.pmid?.trim();
	const pmcid = identity.pmcid?.trim();
	const doi = identity.doi?.trim();
	const arxivId = identity.arxivId?.trim();
	const reportNumber = identity.reportNumber?.trim();
	const isbn = identity.isbn?.replace(/[-\s]/gu, "");
	const title = identity.title?.trim();
	const hasPubMedId = pmid !== void 0 && pmid !== "";
	const hasPmcId = pmcid !== void 0 && pmcid !== "";
	if (doi !== void 0 && doi !== "") return [
		{
			source: "crossref",
			url: crossrefDoiUrl(doi, options),
			basis: "doi"
		},
		{
			source: "datacite",
			url: dataciteDoiUrl(doi, options),
			basis: "doi"
		},
		{
			source: "openalex",
			url: openalexDoiUrl(doi, options),
			basis: "doi"
		}
	];
	if (arxivId !== void 0 && arxivId !== "") return [{
		source: "arxiv",
		url: arxivIdUrl(arxivId, options),
		basis: "id"
	}, {
		source: "datacite",
		url: dataciteDoiUrl(arxivDoi(arxivId), options),
		basis: "doi"
	}];
	if (hasPubMedId) return [{
		source: "pubmed",
		url: pubmedIdUrl(pmid, options),
		basis: "id"
	}];
	if (hasPmcId) return [{
		source: "pubmed",
		url: pmcSearchUrl(pmcid, options),
		basis: "id",
		pmcid
	}];
	if (isbn !== void 0 && (isValidIsbn10(isbn) || isValidIsbn13(isbn))) return [{
		source: "openlibrary",
		url: openlibraryIsbnUrl(isbn, options),
		basis: "id"
	}];
	if (reportNumber !== void 0 && reportNumber !== "") return [{
		source: "datacite",
		url: dataciteQueryUrl(reportNumber, options),
		basis: "search"
	}];
	if (title !== void 0 && title !== "") return [
		{
			source: "crossref",
			url: crossrefSearchUrl(title, 5, options),
			basis: "search"
		},
		{
			source: "openalex",
			url: openalexSearchUrl(title, 5, options),
			basis: "search"
		},
		{
			source: "arxiv",
			url: arxivSearchUrl(title, 5, options),
			basis: "search"
		}
	];
	return [];
}
// src/verify/lookup.ts
/**
* Transport layer for the registries (§5.3).
*
* Everything here is injectable so the whole verification path can be exercised
* without a network: `fetcher`, clock, timeouts and cache are options. The
* defaults are production-shaped (4s per source, 8s per verification round,
* two retries on 429/5xx, 10-minute read cache).
*
* Failure policy is fail-closed: a source that errors or runs out of time is
* recorded in `errors`/`timedOut`, and the judgement layer can only downgrade
* the verdict because of it.
*/
const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
function containsCjk(value) {
	return CJK_SCRIPT.test(value);
}
function titleForLookup(title, alternateTitles, aliases) {
	if (!containsCjk(title)) return title;
	const forms = [];
	const seen = /* @__PURE__ */ new Set();
	const add = (value) => {
		if (value.trim() === "" || seen.has(value)) return;
		seen.add(value);
		forms.push(value);
	};
	for (const form of [title, ...alternateTitles]) {
		add(form);
		if (aliases !== void 0) for (const alias of aliasValues(aliases, "titles", form)) add(alias);
	}
	return forms.find((form) => !containsCjk(form)) ?? title;
}
const DEFAULT_CACHE_TTL_MS = 6e5;
/** Tiny TTL cache keyed by URL; only successful responses are stored. */
var LookupCache = class {
	entries = /* @__PURE__ */ new Map();
	ttlMs;
	constructor(ttlMs = DEFAULT_CACHE_TTL_MS) {
		this.ttlMs = ttlMs;
	}
	get(url, now) {
		const entry = this.entries.get(url);
		if (entry === void 0) return void 0;
		if (entry.expiresAt <= now) {
			this.entries.delete(url);
			return;
		}
		return entry.body;
	}
	set(url, body, now) {
		this.entries.set(url, {
			body,
			expiresAt: now + this.ttlMs
		});
	}
	/** Persistent caches hydrate once before a lookup; memory caches do nothing. */
	async initialize(_now) {}
	/** Persistent caches flush successful parsed responses; memory caches do nothing. */
	async persist(_now) {}
	get size() {
		return this.entries.size;
	}
};
const defaultFetcher = async (url, init) => {
	const response = await fetch(url, init.signal === void 0 ? {} : { signal: init.signal });
	return {
		ok: response.ok,
		status: response.status,
		body: await response.text(),
		headers: response.headers
	};
};
function sleepMs(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
const NCBI_EUTILS_PREFIX = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const NCBI_MIN_REQUEST_INTERVAL_MS = Math.ceil(1e3 / 3);
let lastNcbiRequestAt = 0;
let ncbiRequestQueue = Promise.resolve();
function throwIfAborted(signal) {
	if (signal?.aborted === true) throw signal.reason ?? new DOMException("The operation was aborted", "AbortError");
}
/** Serialize all E-utilities requests in this process to at most 3 per second. */
async function waitForNcbiRequest(signal) {
	const previous = ncbiRequestQueue;
	let release = () => {};
	ncbiRequestQueue = new Promise((resolve) => {
		release = resolve;
	});
	await previous;
	try {
		throwIfAborted(signal);
		const waitMs = Math.max(0, lastNcbiRequestAt + NCBI_MIN_REQUEST_INTERVAL_MS - Date.now());
		if (waitMs > 0) await sleepMs(waitMs);
		throwIfAborted(signal);
		lastNcbiRequestAt = Date.now();
	} finally {
		release();
	}
}
var AttemptTimeout = class extends Error {
	constructor() {
		super("attempt timed out");
	}
};
/** A 4xx that retrying cannot fix (400, 403, 404). */
var PermanentHttpError = class extends Error {
	status;
	constructor(status) {
		super(`HTTP ${String(status)}`);
		this.status = status;
	}
};
async function withTimeout(work, ms) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new AttemptTimeout()), ms);
		if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
	});
	try {
		return await Promise.race([work, timeout]);
	} finally {
		if (timer !== void 0) clearTimeout(timer);
	}
}
/**
* Fetch with a per-attempt timeout that actually cancels the request.
*
* Racing a promise against a timer only stops *waiting*; the socket and the
* response body keep going. For a 4s budget over three registries that is three
* orphaned requests per verification, so the timer aborts the controller.
*/
async function fetchWithTimeout(fetcher, url, ms, outer) {
	if (outer?.aborted === true) throw outer.reason ?? new DOMException("The operation was aborted", "AbortError");
	const controller = new AbortController();
	let didTimeout = false;
	let onAbort;
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => {
			didTimeout = true;
			reject(new AttemptTimeout());
			controller.abort();
		}, ms);
		if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
	});
	const callerAbort = outer === void 0 ? void 0 : new Promise((_, reject) => {
		onAbort = () => {
			controller.abort(outer.reason);
			reject(outer.reason ?? new DOMException("The operation was aborted", "AbortError"));
		};
		outer.addEventListener("abort", onAbort, { once: true });
	});
	try {
		const work = fetcher(url, { signal: controller.signal }).catch((error) => {
			if (didTimeout) throw new AttemptTimeout();
			throw error;
		});
		return await Promise.race(callerAbort === void 0 ? [work, timeout] : [
			work,
			timeout,
			callerAbort
		]);
	} finally {
		if (timer !== void 0) clearTimeout(timer);
		if (outer !== void 0 && onAbort !== void 0) outer.removeEventListener("abort", onAbort);
	}
}
const MAX_RETRY_DELAY_MS = 4e3;
function retryAfterDelayMs(result, now) {
	const value = result.headers?.get("retry-after")?.trim();
	if (value === void 0 || value === "") return void 0;
	if (/^\d+$/u.test(value)) {
		const delayMs = Number(value) * 1e3;
		return Number.isFinite(delayMs) ? delayMs : void 0;
	}
	const retryAt = Date.parse(value);
	return Number.isFinite(retryAt) ? Math.max(0, retryAt - now) : void 0;
}
function fallbackRetryDelayMs(attempt, initialDelayMs) {
	const multiplier = attempt === 0 ? 1 : 2 ** (attempt + 1);
	return Math.min(initialDelayMs * multiplier, MAX_RETRY_DELAY_MS);
}
const inFlightByFetcher = /* @__PURE__ */ new WeakMap();
function flightsFor(options) {
	let flights = inFlightByFetcher.get(options.fetcher);
	if (flights === void 0) {
		flights = {
			withoutCache: /* @__PURE__ */ new Map(),
			byCache: /* @__PURE__ */ new WeakMap()
		};
		inFlightByFetcher.set(options.fetcher, flights);
	}
	if (options.cache === void 0) return flights.withoutCache;
	let scoped = flights.byCache.get(options.cache);
	if (scoped === void 0) {
		scoped = /* @__PURE__ */ new Map();
		flights.byCache.set(options.cache, scoped);
	}
	return scoped;
}
function flightKey(url, options) {
	return `${url}\n${String(options.timeoutMs)}\n${String(options.retries)}\n${String(options.retryDelayMs)}`;
}
function releaseFlight(request) {
	request.waiters = Math.max(0, request.waiters - 1);
	if (request.waiters === 0 && !request.settled) request.controller.abort(new DOMException("The operation was aborted", "AbortError"));
}
function waitForFlight(request, signal) {
	request.waiters += 1;
	return new Promise((resolve, reject) => {
		let finished = false;
		const finish = (settle, value) => {
			if (finished) return;
			finished = true;
			signal?.removeEventListener("abort", onAbort);
			releaseFlight(request);
			settle(value);
		};
		const onAbort = () => {
			finish(reject, signal?.reason ?? new DOMException("The operation was aborted", "AbortError"));
		};
		if (signal?.aborted === true) {
			onAbort();
			return;
		}
		signal?.addEventListener("abort", onAbort, { once: true });
		request.promise.then((value) => finish(resolve, value), (error) => finish(reject, error));
	});
}
/** GET one URL with cache, shared in-flight work, per-attempt timeout and retry. */
async function fetchText(url, options) {
	if (options.signal?.aborted === true) throw options.signal.reason ?? new DOMException("The operation was aborted", "AbortError");
	const cached = options.cache?.get(url, options.now());
	if (cached !== void 0) return cached;
	const flights = flightsFor(options);
	const key = flightKey(url, options);
	let request = flights.get(key);
	if (request === void 0) {
		const controller = new AbortController();
		const pending = fetchTextUncached(url, {
			...options,
			cache: void 0,
			signal: controller.signal
		});
		request = {
			controller,
			promise: pending,
			waiters: 0,
			settled: false
		};
		const created = request;
		flights.set(key, created);
		const remove = () => {
			created.settled = true;
			if (flights.get(key) === created) flights.delete(key);
		};
		pending.then(remove, remove);
	}
	return waitForFlight(request, options.signal);
}
/** One shared registry request sequence, including its bounded retry policy. */
async function fetchTextUncached(url, options) {
	let lastError;
	for (let attempt = 0; attempt <= options.retries; attempt += 1) {
		let serverRetryAfterMs;
		try {
			if (url.startsWith(NCBI_EUTILS_PREFIX)) await waitForNcbiRequest(options.signal);
			const result = await fetchWithTimeout(options.fetcher, url, options.timeoutMs, options.signal);
			if (result.ok) return result.body;
			if (result.status !== 429 && result.status < 500) throw new PermanentHttpError(result.status);
			lastError = /* @__PURE__ */ new Error(`HTTP ${String(result.status)}`);
			serverRetryAfterMs = retryAfterDelayMs(result, options.now());
		} catch (error) {
			lastError = error;
			if (options.signal?.aborted || error instanceof AttemptTimeout || error instanceof PermanentHttpError || error instanceof Error && error.name === "AbortError") throw error;
		}
		if (attempt < options.retries) await options.sleep(serverRetryAfterMs ?? fallbackRetryDelayMs(attempt, options.retryDelayMs));
	}
	throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
function dedupe(records) {
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const record of records) {
		const key = `${record.source}|${record.id}|${record.doi}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(record);
	}
	return out;
}
/**
* Query the registries for one identity.
*
* Sources run concurrently; when the total budget expires the already-settled
* results are kept and `timedOut` is set, so a slow registry costs precision
* (⚠ region) rather than blocking the capture.
*/
async function lookupRecords(identity, options = {}) {
	if (options.privateMode === true) return {
		records: [],
		errors: [],
		timedOut: false,
		answered: []
	};
	const contact = options.mailto === void 0 && options.registryBaseUrls === void 0 ? void 0 : {
		mailto: options.mailto,
		registryBaseUrls: options.registryBaseUrls
	};
	const tasks = planRegistryTasks(identity, contact);
	if (tasks.length === 0) return {
		records: [],
		errors: [],
		timedOut: false,
		answered: []
	};
	const fetcher = options.fetcher ?? defaultFetcher;
	const cache = options.cache;
	const now = options.now ?? Date.now;
	if (cache !== void 0 && options.signal?.aborted !== true) await cache.initialize(now());
	const sleep = options.sleep ?? sleepMs;
	const retries = options.retries ?? 2;
	const retryDelayMs = options.retryDelayMs ?? 250;
	const sourceTimeoutMs = options.sourceTimeoutMs ?? 4e3;
	const totalBudgetMs = options.totalBudgetMs ?? 8e3;
	const lookupController = new AbortController();
	const callerSignal = options.signal;
	const forwardAbort = () => lookupController.abort(callerSignal?.reason);
	if (callerSignal?.aborted === true) forwardAbort();
	else callerSignal?.addEventListener("abort", forwardAbort, { once: true });
	const fetchOptions = {
		fetcher,
		cache,
		now,
		sleep,
		retries,
		retryDelayMs,
		timeoutMs: sourceTimeoutMs,
		signal: lookupController.signal
	};
	const run = async (task) => {
		try {
			if (task.pmcid !== void 0) {
				const searchBody = await fetchText(task.url, fetchOptions);
				const uid = parsePmcSearchUid(searchBody);
				if (cache !== void 0) {
					cache.set(task.url, searchBody, now());
					await cache.persist(now());
				}
				if (uid === void 0) return {
					source: task.source,
					records: []
				};
				const pmcUrl = pmcSummaryUrl(uid, contact);
				const pmcBody = await fetchText(pmcUrl, fetchOptions);
				const pmid = parsePmcSummaryPmid(pmcBody, uid);
				if (cache !== void 0) {
					cache.set(pmcUrl, pmcBody, now());
					await cache.persist(now());
				}
				const pubmedUrl = pubmedIdUrl(pmid, contact);
				const pubmedBody = await fetchText(pubmedUrl, fetchOptions);
				const records = parsePubMedSummary(pubmedBody);
				if (cache !== void 0) {
					cache.set(pubmedUrl, pubmedBody, now());
					await cache.persist(now());
				}
				return {
					source: task.source,
					records
				};
			}
			const body = await fetchText(task.url, fetchOptions);
			const records = parseSourceBody(task.source, task.basis, body);
			if (cache !== void 0) {
				cache.set(task.url, body, now());
				await cache.persist(now());
			}
			return {
				source: task.source,
				records
			};
		} catch (error) {
			if (error instanceof PermanentHttpError && error.status === 404) return {
				source: task.source,
				records: []
			};
			return {
				source: task.source,
				error
			};
		}
	};
	try {
		const settled = await settleWithin(tasks.map(run), totalBudgetMs, () => {
			lookupController.abort(new AttemptTimeout());
		});
		const records = [];
		const errors = [];
		const answered = [];
		let timedOut = settled.timedOut;
		for (const [index, outcome] of settled.values.entries()) {
			const task = tasks[index];
			if (task === void 0) continue;
			if (outcome === void 0) {
				timedOut = true;
				errors.push(task.source);
				continue;
			}
			if (outcome.error !== void 0) {
				if (outcome.error instanceof AttemptTimeout) timedOut = true;
				errors.push(outcome.source);
				continue;
			}
			answered.push(outcome.source);
			records.push(...outcome.records ?? []);
		}
		return {
			records: dedupe(records),
			errors,
			timedOut,
			answered
		};
	} finally {
		callerSignal?.removeEventListener("abort", forwardAbort);
	}
}
/** Await every promise, but stop waiting after `budgetMs`; unresolved become `undefined`. */
async function settleWithin(promises, budgetMs, onTimeout) {
	const values = promises.map(() => void 0);
	let timedOut = false;
	await Promise.all(promises.map(async (promise, index) => {
		try {
			values[index] = await withTimeout(promise, budgetMs);
		} catch (error) {
			if (error instanceof AttemptTimeout && !timedOut) {
				timedOut = true;
				onTimeout();
			}
			values[index] = void 0;
		}
	}));
	return {
		values,
		timedOut
	};
}
/** Look the candidate up and judge it. The only network entry point in M2. */
async function verifyCandidate(input, options = {}) {
	const candidate = {
		title: input.title ?? "",
		alternateTitles: input.alternateTitles ?? [],
		authors: input.authors ?? [],
		alternateAuthors: input.alternateAuthors ?? [],
		year: input.year,
		doi: input.doi ?? "",
		arxivId: input.arxivId ?? "",
		pmid: input.pmid ?? "",
		pmcid: input.pmcid ?? "",
		reportNumber: input.reportNumber ?? "",
		isbn: input.isbn ?? "",
		url: input.url ?? ""
	};
	const lookup = await lookupRecords({
		doi: candidate.doi,
		arxivId: candidate.arxivId,
		pmid: candidate.pmid,
		pmcid: candidate.pmcid,
		reportNumber: candidate.reportNumber,
		isbn: candidate.isbn,
		url: candidate.url,
		title: titleForLookup(candidate.title, candidate.alternateTitles, options.aliases)
	}, options);
	const hasExistingIdentifier = candidate.doi !== "" || candidate.arxivId !== "" || candidate.pmid !== "" || candidate.pmcid !== "";
	return {
		report: judgeCandidate({
			candidate: candidate.title.trim() === "" && hasExistingIdentifier && lookup.records.length > 0 ? {
				...candidate,
				title: lookup.records[0]?.title ?? "",
				authors: lookup.records[0]?.authors ?? [],
				year: lookup.records[0]?.year
			} : candidate,
			records: lookup.records,
			errors: lookup.errors,
			timedOut: lookup.timedOut,
			answered: lookup.answered
		}, options.aliases),
		records: lookup.records,
		lookup
	};
}
export { REF_TYPES as $, renderExport as A, stripMarkup as At, renderRis as B, openalexDoiUrl as C, clip as Ct, pmcSummaryUrl as D, formatAuthorName as Dt, pmcSearchUrl as E, foldText as Et, renderReference as F, isValidIsbn13 as Ft, checkCitationConsistency as G, escapeBibtex as H, renderReferenceList as I, normalizeArxiv as It, renderAuditReport as J, citationOrderNotice as K, renderCitationMacros as L, normalizeDoi as Lt, orderReferencesByCitationText as M, titleTokens as Mt, orderReferencesByCitations as N, extractIdentifiers as Nt, pubmedIdUrl as O, hasCjk as Ot, renderOrderedReferenceList as P, isValidIsbn10 as Pt, DEFAULT_MAX_REFERENCES as Q, renderCslJson as R, normalizeIsbn as Rt, dataciteQueryUrl as S, splitAuthors as St, openlibraryIsbnUrl as T, diceBigrams as Tt, renderBibtex as U, renderRisEntry as V, makeCiteKey as W, dedupeAuthorNames as X, summarizeAudit as Y, usefulAnnotationText as Z, arxivIdUrl as _, rankCandidates as _t, planRegistryTasks as a, sortReferences as at, crossrefSearchUrl as b, parseBibtexBlock as bt, scoreRecord as c, emptyAliasTable as ct, editSimilarity as d, candidateFromIdentifier as dt, StoreError as et, familyName as f, candidateFromModel as ft, yearMatches as g, mergeCandidates as gt, titleSimilarity as h, hasIdentity as ht, arxivDoi as i, referenceIdentityKey as it, orderReferences as j, titleKey as jt, EXPORT_EXTENSIONS as k, jaccard as kt, TITLE as l, loadAliasTable as lt, titleMatches as m, extractCandidates as mt, lookupRecords as n, emptyStore as nt, MIN_RECORD_SCORE as o, REGISTRY_IDS as ot, firstAuthorMatches as p, dedupeKey as pt, emptyLibraryNotice as q, verifyCandidate as r, referenceId as rt, judgeCandidate as s, normalizeRegistrySettings as st, LookupCache as t, emptyQuarantine as tt, editDistance as u, candidateFromCitation as ut, arxivSearchUrl as v, sanitizeEvidence as vt, openalexSearchUrl as w, collapseSpace as wt, dataciteDoiUrl as x, parseBibtexBlocks as xt, crossrefDoiUrl as y, extractCitations as yt, renderZoteroCslJson as z };
