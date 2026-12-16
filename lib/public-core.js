import { A as orderReferences, At as normalizeIsbn, B as citationOrderNotice, C as openalexSearchUrl, Ct as titleKey, D as pubmedIdUrl, Dt as isValidIsbn13, E as pmcSummaryUrl, Et as isValidIsbn10, F as renderRisEntry, G as usefulAnnotationText, H as renderAuditReport, I as escapeBibtex, L as renderBibtex, M as renderReferenceList, N as renderCslJson, O as EXPORT_EXTENSIONS, Ot as normalizeArxiv, P as renderRis, R as makeCiteKey, S as openalexDoiUrl, St as stripMarkup, T as pmcSearchUrl, Tt as extractIdentifiers, U as summarizeAudit, V as emptyLibraryNotice, W as dedupeAuthorNames, _ as arxivSearchUrl, _t as diceBigrams, a as MIN_RECORD_SCORE, at as dedupeKey, b as dataciteDoiUrl, bt as hasCjk, c as TITLE, ct as mergeCandidates, d as familyName, dt as extractCitations, f as firstAuthorMatches, ft as parseBibtexBlock, g as arxivIdUrl, gt as collapseSpace, h as yearMatches, ht as clip, i as planRegistryTasks, it as candidateFromModel, j as renderReference, k as renderExport, kt as normalizeDoi, l as editDistance, lt as rankCandidates, m as titleSimilarity, mt as splitAuthors, nt as candidateFromCitation, o as judgeCandidate, ot as extractCandidates, p as titleMatches, pt as parseBibtexBlocks, q as REF_TYPES, r as verifyCandidate, rt as candidateFromIdentifier, s as scoreRecord, st as hasIdentity, u as editSimilarity, ut as sanitizeEvidence, v as crossrefDoiUrl, vt as foldText, w as openlibraryIsbnUrl, wt as titleTokens, x as dataciteQueryUrl, xt as jaccard, y as crossrefSearchUrl, yt as formatAuthorName, z as checkCitationConsistency } from "./lookup-9shABn04.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, citationOrderNotice, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, emptyLibraryNotice, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, orderReferences, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCslJson, renderExport, renderReference, renderReferenceList, renderRis, renderRisEntry, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
