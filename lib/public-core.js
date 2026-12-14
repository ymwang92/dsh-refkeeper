import { $ as candidateFromIdentifier, A as renderCslJson, B as dedupeAuthorNames, C as openalexSearchUrl, Ct as isValidIsbn13, D as pubmedIdUrl, E as pmcSummaryUrl, Et as normalizeIsbn, F as makeCiteKey, I as checkCitationConsistency, L as citationOrderNotice, M as renderRisEntry, N as escapeBibtex, O as EXPORT_EXTENSIONS, P as renderBibtex, Q as candidateFromCitation, R as renderAuditReport, S as openalexDoiUrl, St as isValidIsbn10, T as pmcSearchUrl, Tt as normalizeDoi, U as REF_TYPES, V as usefulAnnotationText, _ as arxivSearchUrl, _t as jaccard, a as MIN_RECORD_SCORE, at as rankCandidates, b as dataciteDoiUrl, bt as titleTokens, c as TITLE, ct as parseBibtexBlock, d as familyName, dt as clip, et as candidateFromModel, f as firstAuthorMatches, ft as collapseSpace, g as arxivIdUrl, gt as hasCjk, h as yearMatches, ht as formatAuthorName, i as planRegistryTasks, it as mergeCandidates, j as renderRis, k as renderExport, l as editDistance, lt as parseBibtexBlocks, m as titleSimilarity, mt as foldText, nt as extractCandidates, o as judgeCandidate, ot as sanitizeEvidence, p as titleMatches, pt as diceBigrams, r as verifyCandidate, rt as hasIdentity, s as scoreRecord, st as extractCitations, tt as dedupeKey, u as editSimilarity, ut as splitAuthors, v as crossrefDoiUrl, vt as stripMarkup, w as openlibraryIsbnUrl, wt as normalizeArxiv, x as dataciteQueryUrl, xt as extractIdentifiers, y as crossrefSearchUrl, yt as titleKey, z as summarizeAudit } from "./lookup-BqSLldrQ.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, citationOrderNotice, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCslJson, renderExport, renderRis, renderRisEntry, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
