import { $ as candidateFromModel, A as renderCslJson, B as usefulAnnotationText, C as openalexSearchUrl, Ct as normalizeArxiv, D as pubmedIdUrl, E as pmcSummaryUrl, F as makeCiteKey, H as REF_TYPES, I as checkCitationConsistency, L as renderAuditReport, M as renderRisEntry, N as escapeBibtex, O as EXPORT_EXTENSIONS, P as renderBibtex, Q as candidateFromIdentifier, R as summarizeAudit, S as openalexDoiUrl, St as isValidIsbn13, T as pmcSearchUrl, Tt as normalizeIsbn, Z as candidateFromCitation, _ as arxivSearchUrl, _t as stripMarkup, a as MIN_RECORD_SCORE, at as sanitizeEvidence, b as dataciteDoiUrl, bt as extractIdentifiers, c as TITLE, ct as parseBibtexBlocks, d as familyName, dt as collapseSpace, et as dedupeKey, f as firstAuthorMatches, ft as diceBigrams, g as arxivIdUrl, gt as jaccard, h as yearMatches, ht as hasCjk, i as planRegistryTasks, it as rankCandidates, j as renderRis, k as renderExport, l as editDistance, lt as splitAuthors, m as titleSimilarity, mt as formatAuthorName, nt as hasIdentity, o as judgeCandidate, ot as extractCitations, p as titleMatches, pt as foldText, r as verifyCandidate, rt as mergeCandidates, s as scoreRecord, st as parseBibtexBlock, tt as extractCandidates, u as editSimilarity, ut as clip, v as crossrefDoiUrl, vt as titleKey, w as openlibraryIsbnUrl, wt as normalizeDoi, x as dataciteQueryUrl, xt as isValidIsbn10, y as crossrefSearchUrl, yt as titleTokens, z as dedupeAuthorNames } from "./lookup-BzFzsVzq.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCslJson, renderExport, renderRis, renderRisEntry, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
