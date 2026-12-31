import { $ as REF_TYPES, A as renderExport, At as stripMarkup, B as renderRis, C as openalexDoiUrl, Ct as clip, D as pmcSummaryUrl, Dt as formatAuthorName, E as pmcSearchUrl, Et as foldText, F as renderReference, Ft as isValidIsbn13, G as checkCitationConsistency, H as escapeBibtex, I as renderReferenceList, It as normalizeArxiv, J as renderAuditReport, K as citationOrderNotice, L as renderCitationMacros, Lt as normalizeDoi, M as orderReferencesByCitationText, Mt as titleTokens, N as orderReferencesByCitations, Nt as extractIdentifiers, O as pubmedIdUrl, Ot as hasCjk, P as renderOrderedReferenceList, Pt as isValidIsbn10, R as renderCslJson, Rt as normalizeIsbn, S as dataciteQueryUrl, St as splitAuthors, T as openlibraryIsbnUrl, Tt as diceBigrams, U as renderBibtex, V as renderRisEntry, W as makeCiteKey, X as dedupeAuthorNames, Y as summarizeAudit, Z as usefulAnnotationText, _ as arxivIdUrl, _t as rankCandidates, a as planRegistryTasks, b as crossrefSearchUrl, bt as parseBibtexBlock, c as scoreRecord, d as editSimilarity, dt as candidateFromIdentifier, f as familyName, ft as candidateFromModel, g as yearMatches, gt as mergeCandidates, h as titleSimilarity, ht as hasIdentity, i as arxivDoi, j as orderReferences, jt as titleKey, k as EXPORT_EXTENSIONS, kt as jaccard, l as TITLE, m as titleMatches, mt as extractCandidates, o as MIN_RECORD_SCORE, p as firstAuthorMatches, pt as dedupeKey, q as emptyLibraryNotice, r as verifyCandidate, s as judgeCandidate, u as editDistance, ut as candidateFromCitation, v as arxivSearchUrl, vt as sanitizeEvidence, w as openalexSearchUrl, wt as collapseSpace, x as dataciteDoiUrl, xt as parseBibtexBlocks, y as crossrefDoiUrl, yt as extractCitations, z as renderZoteroCslJson } from "./lookup-DcQojiEV.js";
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
export { EXPORT_EXTENSIONS, MIN_RECORD_SCORE, REF_TYPES, SOURCE_IDS, TITLE, arxivDoi, arxivIdUrl, arxivSearchUrl, candidateFromCitation, candidateFromIdentifier, candidateFromModel, checkCitationConsistency, citationOrderNotice, clip, collapseSpace, crossrefDoiUrl, crossrefSearchUrl, dataciteDoiUrl, dataciteQueryUrl, dedupeAuthorNames, dedupeKey, diceBigrams, editDistance, editSimilarity, emptyLibraryNotice, escapeBibtex, extractCandidates, extractCitations, extractIdentifiers, familyName, firstAuthorMatches, foldText, formatAuthorName, hasCjk, hasIdentity, isValidIsbn10, isValidIsbn13, jaccard, judgeCandidate, makeCiteKey, mergeCandidates, normalizeArxiv, normalizeDoi, normalizeIsbn, openalexDoiUrl, openalexSearchUrl, openlibraryIsbnUrl, orderReferences, orderReferencesByCitationText, orderReferencesByCitations, parseBibtexBlock, parseBibtexBlocks, planRegistryTasks, pmcSearchUrl, pmcSummaryUrl, pubmedIdUrl, rankCandidates, renderAuditReport, renderBibtex, renderCitationMacros, renderCslJson, renderExport, renderOrderedReferenceList, renderReference, renderReferenceList, renderRis, renderRisEntry, renderZoteroCslJson, sanitizeEvidence, scoreRecord, splitAuthors, stripMarkup, summarizeAudit, titleKey, titleMatches, titleSimilarity, titleTokens, usefulAnnotationText, verifyCandidate, yearMatches };
