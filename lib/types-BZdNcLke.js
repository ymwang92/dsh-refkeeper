import { it as stripMarkup } from "./lookup-p34EHI6A.js";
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
export { emptyStore as a, sortReferences as c, emptyQuarantine as i, REF_TYPES as n, referenceId as o, StoreError as r, referenceIdentityKey as s, DEFAULT_MAX_REFERENCES as t };
