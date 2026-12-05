import { $ as mergeCandidates, A as renderCslJson, C as openalexSearchUrl, D as pubmedIdUrl, E as pmcSummaryUrl, F as makeCiteKey, I as usefulAnnotationText, J as candidateFromIdentifier, M as renderRisEntry, N as escapeBibtex, O as EXPORT_EXTENSIONS, P as renderBibtex, Q as hasIdentity, R as REF_TYPES, S as openalexDoiUrl, T as pmcSearchUrl, X as dedupeKey, Y as candidateFromModel, Z as extractCandidates, _ as arxivSearchUrl, _t as isValidIsbn10, a as MIN_RECORD_SCORE, at as splitAuthors, b as dataciteDoiUrl, bt as normalizeDoi, c as TITLE, ct as diceBigrams, d as familyName, dt as hasCjk, et as rankCandidates, f as firstAuthorMatches, ft as jaccard, g as arxivIdUrl, gt as extractIdentifiers, h as yearMatches, ht as titleTokens, i as planRegistryTasks, it as parseBibtexBlocks, j as renderRis, k as renderExport, l as editDistance, lt as foldText, m as titleSimilarity, mt as titleKey, nt as extractCitations, o as judgeCandidate, ot as clip, p as titleMatches, pt as stripMarkup, q as candidateFromCitation, r as verifyCandidate, rt as parseBibtexBlock, s as scoreRecord, st as collapseSpace, tt as sanitizeEvidence, u as editSimilarity, ut as formatAuthorName, v as crossrefDoiUrl, vt as isValidIsbn13, w as openlibraryIsbnUrl, x as dataciteQueryUrl, xt as normalizeIsbn, y as crossrefSearchUrl, yt as normalizeArxiv } from "./lookup-B-RctBiQ.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeKey, diceBigrams, editDistance, editSimilarity, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderBibtex, renderCslJson, renderExport, renderRis, renderRisEntry, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
