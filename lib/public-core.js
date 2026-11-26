import { $ as diceBigrams, A as renderRis, B as candidateFromModel, C as openlibraryIsbnUrl, D as EXPORT_EXTENSIONS, E as pubmedIdUrl, F as usefulAnnotationText, G as rankCandidates, H as extractCandidates, J as parseBibtexBlock, K as sanitizeEvidence, M as escapeBibtex, N as makeCiteKey, O as renderExport, P as renderBibtex, Q as collapseSpace, R as candidateFromCitation, S as openalexSearchUrl, T as pmcSummaryUrl, U as hasIdentity, V as dedupeKey, W as mergeCandidates, X as splitAuthors, Y as parseBibtexBlocks, Z as clip, _ as crossrefDoiUrl, a as judgeCandidate, at as titleKey, b as dataciteQueryUrl, c as editDistance, ct as isValidIsbn10, d as firstAuthorMatches, dt as normalizeDoi, et as foldText, f as titleMatches, ft as normalizeIsbn, g as arxivSearchUrl, h as arxivIdUrl, i as MIN_RECORD_SCORE, it as stripMarkup, j as renderRisEntry, k as renderCslJson, l as editSimilarity, lt as isValidIsbn13, m as yearMatches, n as verifyCandidate, nt as hasCjk, o as scoreRecord, ot as titleTokens, p as titleSimilarity, q as extractCitations, r as planRegistryTasks, rt as jaccard, s as TITLE, st as extractIdentifiers, tt as formatAuthorName, u as familyName, ut as normalizeArxiv, v as crossrefSearchUrl, w as pmcSearchUrl, x as openalexDoiUrl, y as dataciteDoiUrl, z as candidateFromIdentifier } from "./lookup-p34EHI6A.js";
import { n as REF_TYPES } from "./types-BZdNcLke.js";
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
