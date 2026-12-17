import { A as orderReferences, At as normalizeArxiv, B as makeCiteKey, C as openalexSearchUrl, Ct as jaccard, D as pubmedIdUrl, Dt as extractIdentifiers, E as pmcSummaryUrl, Et as titleTokens, F as renderZoteroCslJson, G as summarizeAudit, H as citationOrderNotice, I as renderRis, K as dedupeAuthorNames, L as renderRisEntry, M as renderReference, Mt as normalizeIsbn, N as renderReferenceList, O as EXPORT_EXTENSIONS, Ot as isValidIsbn10, P as renderCslJson, R as escapeBibtex, S as openalexDoiUrl, St as hasCjk, T as pmcSearchUrl, Tt as titleKey, U as emptyLibraryNotice, V as checkCitationConsistency, W as renderAuditReport, Y as REF_TYPES, _ as arxivSearchUrl, _t as clip, a as MIN_RECORD_SCORE, at as candidateFromIdentifier, b as dataciteDoiUrl, bt as foldText, c as TITLE, ct as extractCandidates, d as familyName, dt as rankCandidates, f as firstAuthorMatches, ft as sanitizeEvidence, g as arxivIdUrl, gt as splitAuthors, h as yearMatches, ht as parseBibtexBlocks, i as planRegistryTasks, it as candidateFromCitation, j as orderReferencesByCitations, jt as normalizeDoi, k as renderExport, kt as isValidIsbn13, l as editDistance, lt as hasIdentity, m as titleSimilarity, mt as parseBibtexBlock, o as judgeCandidate, ot as candidateFromModel, p as titleMatches, pt as extractCitations, q as usefulAnnotationText, r as verifyCandidate, s as scoreRecord, st as dedupeKey, u as editSimilarity, ut as mergeCandidates, v as crossrefDoiUrl, vt as collapseSpace, w as openlibraryIsbnUrl, wt as stripMarkup, x as dataciteQueryUrl, xt as formatAuthorName, y as crossrefSearchUrl, yt as diceBigrams, z as renderBibtex } from "./lookup-a61hcRnI.js";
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
// src/verify/types.ts
/**
* Types for the verification stage (M2).
*
* The shape is deliberately record-in / report-out: no network type appears
* here, so the judgement can be tested exhaustively against fixtures and the
* HTTP clients can be tested separately by parsing canned payloads.
*/
/** The known verification registries; plugin extensions may add other sources. */
const SOURCE_IDS = [
	"crossref",
	"openalex",
	"arxiv",
	"datacite",
	"pubmed"
];
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, citationOrderNotice, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, emptyLibraryNotice, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, orderReferences, orderReferencesByCitations, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCitationMacros, renderCslJson, renderExport, renderReference, renderReferenceList, renderRis, renderRisEntry, renderZoteroCslJson, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
