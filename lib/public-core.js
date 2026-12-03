import { $ as rankCandidates, A as renderRis, C as openlibraryIsbnUrl, D as EXPORT_EXTENSIONS, E as pubmedIdUrl, F as usefulAnnotationText, J as candidateFromModel, K as candidateFromCitation, L as REF_TYPES, M as escapeBibtex, N as makeCiteKey, O as renderExport, P as renderBibtex, Q as mergeCandidates, S as openalexSearchUrl, T as pmcSummaryUrl, X as extractCandidates, Y as dedupeKey, Z as hasIdentity, _ as crossrefDoiUrl, _t as isValidIsbn13, a as judgeCandidate, at as clip, b as dataciteQueryUrl, bt as normalizeIsbn, c as editDistance, ct as foldText, d as firstAuthorMatches, dt as jaccard, et as sanitizeEvidence, f as titleMatches, ft as stripMarkup, g as arxivSearchUrl, gt as isValidIsbn10, h as arxivIdUrl, ht as extractIdentifiers, i as MIN_RECORD_SCORE, it as splitAuthors, j as renderRisEntry, k as renderCslJson, l as editSimilarity, lt as formatAuthorName, m as yearMatches, mt as titleTokens, n as verifyCandidate, nt as parseBibtexBlock, o as scoreRecord, ot as collapseSpace, p as titleSimilarity, pt as titleKey, q as candidateFromIdentifier, r as planRegistryTasks, rt as parseBibtexBlocks, s as TITLE, st as diceBigrams, tt as extractCitations, u as familyName, ut as hasCjk, v as crossrefSearchUrl, vt as normalizeArxiv, w as pmcSearchUrl, x as openalexDoiUrl, y as dataciteDoiUrl, yt as normalizeDoi } from "./lookup-BiWCfial.js";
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
