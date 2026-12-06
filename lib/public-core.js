import { $ as hasIdentity, A as renderCslJson, C as openalexSearchUrl, D as pubmedIdUrl, E as pmcSummaryUrl, F as makeCiteKey, I as dedupeAuthorNames, J as candidateFromCitation, L as usefulAnnotationText, M as renderRisEntry, N as escapeBibtex, O as EXPORT_EXTENSIONS, P as renderBibtex, Q as extractCandidates, S as openalexDoiUrl, St as normalizeIsbn, T as pmcSearchUrl, X as candidateFromModel, Y as candidateFromIdentifier, Z as dedupeKey, _ as arxivSearchUrl, _t as extractIdentifiers, a as MIN_RECORD_SCORE, at as parseBibtexBlocks, b as dataciteDoiUrl, bt as normalizeArxiv, c as TITLE, ct as collapseSpace, d as familyName, dt as formatAuthorName, et as mergeCandidates, f as firstAuthorMatches, ft as hasCjk, g as arxivIdUrl, gt as titleTokens, h as yearMatches, ht as titleKey, i as planRegistryTasks, it as parseBibtexBlock, j as renderRis, k as renderExport, l as editDistance, lt as diceBigrams, m as titleSimilarity, mt as stripMarkup, nt as sanitizeEvidence, o as judgeCandidate, ot as splitAuthors, p as titleMatches, pt as jaccard, r as verifyCandidate, rt as extractCitations, s as scoreRecord, st as clip, tt as rankCandidates, u as editSimilarity, ut as foldText, v as crossrefDoiUrl, vt as isValidIsbn10, w as openlibraryIsbnUrl, x as dataciteQueryUrl, xt as normalizeDoi, y as crossrefSearchUrl, yt as isValidIsbn13, z as REF_TYPES } from "./lookup-BQYt4nZU.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderBibtex, renderCslJson, renderExport, renderRis, renderRisEntry, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
