import { $ as candidateFromCitation, A as renderCslJson, B as summarizeAudit, C as openalexSearchUrl, Ct as isValidIsbn10, D as pubmedIdUrl, Dt as normalizeIsbn, E as pmcSummaryUrl, Et as normalizeDoi, F as makeCiteKey, H as usefulAnnotationText, I as checkCitationConsistency, L as citationOrderNotice, M as renderRisEntry, N as escapeBibtex, O as EXPORT_EXTENSIONS, P as renderBibtex, R as emptyLibraryNotice, S as openalexDoiUrl, St as extractIdentifiers, T as pmcSearchUrl, Tt as normalizeArxiv, V as dedupeAuthorNames, W as REF_TYPES, _ as arxivSearchUrl, _t as hasCjk, a as MIN_RECORD_SCORE, at as mergeCandidates, b as dataciteDoiUrl, bt as titleKey, c as TITLE, ct as extractCitations, d as familyName, dt as splitAuthors, et as candidateFromIdentifier, f as firstAuthorMatches, ft as clip, g as arxivIdUrl, gt as formatAuthorName, h as yearMatches, ht as foldText, i as planRegistryTasks, it as hasIdentity, j as renderRis, k as renderExport, l as editDistance, lt as parseBibtexBlock, m as titleSimilarity, mt as diceBigrams, nt as dedupeKey, o as judgeCandidate, ot as rankCandidates, p as titleMatches, pt as collapseSpace, r as verifyCandidate, rt as extractCandidates, s as scoreRecord, st as sanitizeEvidence, tt as candidateFromModel, u as editSimilarity, ut as parseBibtexBlocks, v as crossrefDoiUrl, vt as jaccard, w as openlibraryIsbnUrl, wt as isValidIsbn13, x as dataciteQueryUrl, xt as titleTokens, y as crossrefSearchUrl, yt as stripMarkup, z as renderAuditReport } from "./lookup-D7Q6Ww0z.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, citationOrderNotice, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, emptyLibraryNotice, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCslJson, renderExport, renderRis, renderRisEntry, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
