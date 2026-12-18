import { A as orderReferences, At as extractIdentifiers, B as renderRisEntry, C as openalexSearchUrl, Ct as foldText, D as pubmedIdUrl, Dt as stripMarkup, E as pmcSummaryUrl, Et as jaccard, F as renderReferenceList, Ft as normalizeIsbn, G as citationOrderNotice, H as renderBibtex, I as renderCitationMacros, J as summarizeAudit, K as emptyLibraryNotice, L as renderCslJson, M as orderReferencesByCitations, Mt as isValidIsbn13, N as renderOrderedReferenceList, Nt as normalizeArxiv, O as EXPORT_EXTENSIONS, Ot as titleKey, P as renderReference, Pt as normalizeDoi, Q as REF_TYPES, R as renderZoteroCslJson, S as openalexDoiUrl, St as diceBigrams, T as pmcSearchUrl, Tt as hasCjk, U as makeCiteKey, V as escapeBibtex, W as checkCitationConsistency, X as usefulAnnotationText, Y as dedupeAuthorNames, _ as arxivSearchUrl, _t as parseBibtexBlock, a as MIN_RECORD_SCORE, b as dataciteDoiUrl, bt as clip, c as TITLE, ct as candidateFromIdentifier, d as familyName, dt as extractCandidates, f as firstAuthorMatches, ft as hasIdentity, g as arxivIdUrl, gt as extractCitations, h as yearMatches, ht as sanitizeEvidence, i as planRegistryTasks, j as orderReferencesByCitationText, jt as isValidIsbn10, k as renderExport, kt as titleTokens, l as editDistance, lt as candidateFromModel, m as titleSimilarity, mt as rankCandidates, o as judgeCandidate, p as titleMatches, pt as mergeCandidates, q as renderAuditReport, r as verifyCandidate, s as scoreRecord, st as candidateFromCitation, u as editSimilarity, ut as dedupeKey, v as crossrefDoiUrl, vt as parseBibtexBlocks, w as openlibraryIsbnUrl, wt as formatAuthorName, x as dataciteQueryUrl, xt as collapseSpace, y as crossrefSearchUrl, yt as splitAuthors, z as renderRis } from "./lookup-DNKaxleF.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, citationOrderNotice, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, emptyLibraryNotice, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, orderReferences, orderReferencesByCitationText, orderReferencesByCitations, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCitationMacros, renderCslJson, renderExport, renderOrderedReferenceList, renderReference, renderReferenceList, renderRis, renderRisEntry, renderZoteroCslJson, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
