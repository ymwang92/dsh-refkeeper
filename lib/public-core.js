import { $ as REF_TYPES, A as renderExport, At as titleTokens, B as renderRis, C as openalexDoiUrl, Ct as diceBigrams, D as pmcSummaryUrl, Dt as jaccard, E as pmcSearchUrl, Et as hasCjk, F as renderReference, Ft as normalizeDoi, G as checkCitationConsistency, H as escapeBibtex, I as renderReferenceList, It as normalizeIsbn, J as renderAuditReport, K as citationOrderNotice, L as renderCitationMacros, M as orderReferencesByCitationText, Mt as isValidIsbn10, N as orderReferencesByCitations, Nt as isValidIsbn13, O as pubmedIdUrl, Ot as stripMarkup, P as renderOrderedReferenceList, Pt as normalizeArxiv, R as renderCslJson, S as dataciteQueryUrl, St as collapseSpace, T as openlibraryIsbnUrl, Tt as formatAuthorName, U as renderBibtex, V as renderRisEntry, W as makeCiteKey, X as dedupeAuthorNames, Y as summarizeAudit, Z as usefulAnnotationText, _ as arxivIdUrl, _t as extractCitations, a as planRegistryTasks, b as crossrefSearchUrl, bt as splitAuthors, c as scoreRecord, ct as candidateFromCitation, d as editSimilarity, dt as dedupeKey, f as familyName, ft as extractCandidates, g as yearMatches, gt as sanitizeEvidence, h as titleSimilarity, ht as rankCandidates, i as arxivDoi, j as orderReferences, jt as extractIdentifiers, k as EXPORT_EXTENSIONS, kt as titleKey, l as TITLE, lt as candidateFromIdentifier, m as titleMatches, mt as mergeCandidates, o as MIN_RECORD_SCORE, p as firstAuthorMatches, pt as hasIdentity, q as emptyLibraryNotice, r as verifyCandidate, s as judgeCandidate, u as editDistance, ut as candidateFromModel, v as arxivSearchUrl, vt as parseBibtexBlock, w as openalexSearchUrl, wt as foldText, x as dataciteDoiUrl, xt as clip, y as crossrefDoiUrl, yt as parseBibtexBlocks, z as renderZoteroCslJson } from "./lookup-DPZ9EioP.js";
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
