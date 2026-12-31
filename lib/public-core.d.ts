import { a as VerifyOutcome, c as ReasonCode, d as SourceRecord, f as VerificationReport, g as RegistryId, h as RegistryBaseUrls, i as VerificationClaim, l as SOURCE_IDS, m as AliasTable, n as LookupOptions, o as verifyCandidate, p as VerificationStatus, r as LookupResult, s as ConditionCheck, u as SourceId } from "./lookup-DL7zQszX.js";
import { a as RefAuthor, c as StoredReference, i as REF_TYPES, l as StoredVerificationStatus, n as makeCiteKey, o as RefType, r as QuarantineState, s as StoreState, t as CitekeyStrategy } from "./citekey-ASSIlxIb.js";
/** Optional contact and endpoint overrides for public registry URL construction. */
export interface ContactOptions {
  readonly mailto?: string | undefined;
  readonly registryBaseUrls?: Partial<RegistryBaseUrls> | undefined;
}
export declare function crossrefDoiUrl(doi: string, options?: ContactOptions): string;
export declare function crossrefSearchUrl(query: string, rows?: number, options?: ContactOptions): string;
export declare function dataciteQueryUrl(query: string, options?: ContactOptions): string;
export declare function openalexDoiUrl(doi: string, options?: ContactOptions): string;
export declare function openalexSearchUrl(query: string, perPage?: number, options?: ContactOptions): string;
export declare function arxivSearchUrl(query: string, maxResults?: number, options?: ContactOptions): string;
/** Exact arXiv lookup, using the documented id_list form rather than fuzzy search. */
export declare function arxivIdUrl(arxivId: string, options?: ContactOptions): string;
export declare function dataciteDoiUrl(doi: string, options?: ContactOptions): string;
export declare function pubmedIdUrl(pmid: string, options?: ContactOptions): string;
export declare function pmcSearchUrl(pmcid: string, options?: ContactOptions): string;
export declare function pmcSummaryUrl(uid: string, options?: ContactOptions): string;
export declare function openlibraryIsbnUrl(isbn: string, options?: ContactOptions): string;
/** Identity fields accepted by the host-independent registry route planner. */
export interface LookupIdentity {
  readonly doi?: string | undefined;
  readonly arxivId?: string | undefined;
  readonly pmid?: string | undefined;
  readonly pmcid?: string | undefined;
  readonly reportNumber?: string | undefined;
  readonly isbn?: string | undefined;
  readonly url?: string | undefined;
  readonly title?: string | undefined;
}
export type RegistryTaskBasis = 'doi' | 'search' | 'id';
/** Pure URL work descriptor. It contains no fetch, cache, or transport callback. */
export interface RegistryTaskDescriptor {
  readonly source: RegistryId;
  readonly url: string;
  readonly basis: RegistryTaskBasis;
  readonly pmcid?: string | undefined;
}
/**
 * Every arXiv paper carries a DataCite DOI under the `10.48550/arXiv.` prefix.
 *
 * The arXiv feed itself exposes nothing but full names, so a reference list
 * built from it alone cannot name an author as "VASWANI A". The DataCite
 * record holds the structured `givenName`/`familyName` pair that the reference
 * styles need.
 */
export declare function arxivDoi(arxivId: string): string;
/**
 * Plan registry work for one identity. This is deliberately pure: network,
 * timeout, retry, cache and response parsing behavior belongs to verify.
 */
export declare function planRegistryTasks(identity: LookupIdentity, options?: ContactOptions): readonly RegistryTaskDescriptor[];
/**
 * Pass 1 extraction: identifiers that pin one work without parsing prose.
 *
 * The goal is recall on things a verifier can resolve exactly (DOI, arXiv,
 * ISBN, report numbers) and a *ranked* list of URLs, because a bare link is
 * evidence of interest, not evidence of a citation. Confidence encodes that
 * distinction so later stages can decide what deserves a model round-trip.
 */
/** What kind of identifier a hit pins down. */
export type IdentifierKind = 'doi' | 'arxiv' | 'pmid' | 'pmcid' | 'isbn' | 'lccn' | 'oclc' | 'openlibrary' | 'report' | 'url';
/** One identifier occurrence inside the scanned text. */
export interface IdentifierHit {
  readonly kind: IdentifierKind;
  /** Canonical identifier value: bare DOI, bare arXiv id, digits-only ISBN. */
  readonly value: string;
  /** Original matched text, useful for showing the user what was found. */
  readonly raw: string;
  /** Host of a URL hit, lowercase; empty for non-URL hits. */
  readonly host: string;
  /** 0..1 — how much this alone justifies creating a candidate. */
  readonly confidence: number;
}
/** Bare-DOI normal form: lowercase (DOIs are case-insensitive) and trimmed. */
export declare function normalizeDoi(raw: string): string;
/** arXiv ids are compared without the version suffix. */
export declare function normalizeArxiv(raw: string): string;
/** ISBN comparison form: digits and X only. */
export declare function normalizeIsbn(raw: string): string;
/**
 * ISBN-13 check digit, alternating 1/3 weights over the first twelve digits.
 *
 * Validation is the only cheap way to tell an ISBN from any 13-digit number
 * (order ids, timestamps), and a mistyped ISBN is a bad row rather than a
 * missed one — so a failed checksum drops the hit.
 */
export declare function isValidIsbn13(value: string): boolean;
/** ISBN-10 check digit: weights 10..1, `X` counts as 10. */
export declare function isValidIsbn10(value: string): boolean;
/**
 * Extract every identifier occurrence in one text block.
 *
 * Ordering is by kind priority (doi, arxiv, pmid, pmcid, isbn, report, url)
 * rather than by position, because later stages want "what did we pin down"
 * first and "what might be interesting" last.
 */
export declare function extractIdentifiers(text: string): IdentifierHit[];
export interface AuditEntry {
  readonly id: string;
  readonly title: string;
  readonly status: StoredVerificationStatus;
  readonly passed?: number;
  readonly checks?: {
    readonly title?: number;
    readonly yearDelta?: number;
    readonly firstAuthor?: boolean;
  };
  readonly sources?: readonly string[];
  readonly reasons?: readonly string[];
  readonly note?: string;
  readonly checkedAt?: string;
}
export interface AuditSummary {
  readonly total: number;
  readonly verified: number;
  readonly warning: number;
  readonly unverified: number;
  readonly quarantined: number;
  readonly manual: number;
  readonly unchecked: number;
  readonly uncheckedIds: readonly string[];
  readonly entries: readonly AuditEntry[];
}
export interface ConsistencyIssue {
  readonly kind: 'cited-but-missing' | 'in-library-not-cited' | 'malformed-citation';
  readonly citation?: string;
  readonly id?: string;
  readonly detail: string;
}
export declare function citationOrderNotice(locale?: 'zh' | 'en'): string;
export declare function emptyLibraryNotice(locale?: 'zh' | 'en'): string;
export declare function summarizeAudit(entries: readonly AuditEntry[]): AuditSummary;
export declare function checkCitationConsistency(text: string, entries: readonly AuditEntry[], includeUncited?: boolean, locale?: 'zh' | 'en'): ConsistencyIssue[];
export declare function renderAuditReport(summary: AuditSummary, issues: readonly ConsistencyIssue[], locale?: 'zh' | 'en'): string;
/** Keep the first spelling and citation order while collapsing equivalent author names. */
export declare function dedupeAuthorNames(authors: readonly string[]): string[];
/**
 * Pass 2 extraction: reference strings that are already formatted as citations.
 *
 * Structured styles include GB/T 7714, APA, IEEE, Vancouver, and BibTeX;
 * journal-style quoted references are parsed by a separate constrained pass.
 * The parser is
 * deliberately shallow — it fills title/year/authors/container and leaves the
 * authoritative fields to the identifier pass or the model (Pass 3). A citation
 * string that misses a year or a plausible title is dropped rather than stored
 * half-parsed, because a wrong year is worse than no entry.
 */
/** Recognized reference-string styles. */
export type CitationStyle = 'gbt7714' | 'apa' | 'ieee' | 'vancouver' | 'bibtex' | 'journal';
/** Item type carried into BibTeX/RIS mapping later. */
export type ItemType = 'journalArticle' | 'conferencePaper' | 'preprint' | 'report' | 'thesis' | 'book' | 'webpage';
/** One parsed reference string. */
export interface CitationHit {
  readonly style: CitationStyle;
  readonly type: ItemType;
  readonly title: string;
  readonly authors: readonly string[];
  /** Undefined when the string carries no plausible year. */
  readonly year: number | undefined;
  readonly container: string;
  readonly volume: string;
  readonly issue: string;
  readonly pages: string;
  readonly doi: string;
  readonly url?: string | undefined;
  readonly arxivId?: string | undefined;
  readonly raw: string;
  readonly confidence: number;
}
/**
 * Split authors while preserving comma-delimited surname/given-name pairs.
 *
 * APA and GB/T write both `Surname, I. I.` and, in some records, `Surname,
 * Given Names` inside comma-separated lists. Initials fold into the preceding
 * surname; full Latin given names pair with their surname. Explicit `&`,
 * `and`, semicolon, and Chinese author separators remain hard boundaries, and
 * trailing `et al.` / `等` markers are not treated as authors.
 */
export declare function splitAuthors(raw: string): string[];
/** Parse BibTeX records in a text block, expanding @string definitions first. */
export declare function parseBibtexBlocks(text: string): CitationHit[];
/** Parse one BibTeX record; throws when a referenced macro cannot be expanded. */
export declare function parseBibtexBlock(block: string, macros?: ReadonlyMap<string, string>): CitationHit | undefined;
export declare function extractCitations(text: string): CitationHit[];
/** Where a candidate's fields came from. Higher priority wins on merge. */
export type CandidateOrigin = 'identifier' | 'citation' | 'record' | 'model';
/** Which channel a text slice came from; tool output is read more narrowly. */
export type SourceRole = 'user' | 'assistant' | 'tool';
/** One text-bearing slice of the conversation. */
export interface SourcedText {
  /** Session event seq the text came from, for evidence links. */
  readonly seq: number;
  readonly text: string;
  /** Omitted by callers that only have text (tests, ad-hoc probes). */
  readonly role?: SourceRole | undefined;
}
/** A reference this plugin might store, before any external verification. */
export interface Candidate {
  /** Dedupe key: the identity rule for "is this the same work". */
  readonly key: string;
  readonly type: ItemType;
  readonly origins: readonly CandidateOrigin[];
  readonly doi: string;
  readonly arxivId: string;
  readonly pmid?: string | undefined;
  readonly pmcid?: string | undefined;
  readonly lccn?: string | undefined;
  readonly oclc?: string | undefined;
  readonly openlibraryId?: string | undefined;
  readonly isbn: string;
  readonly reportNumber: string;
  readonly url: string;
  readonly title: string;
  readonly authors: readonly string[];
  readonly year: number | undefined;
  readonly container: string;
  readonly volume: string;
  readonly issue: string;
  readonly pages: string;
  /** Source-language variants retained for later matching, not exported yet. */
  readonly alternateTitles?: readonly string[] | undefined;
  readonly alternateContainers?: readonly string[] | undefined;
  readonly alternateAuthors?: readonly string[] | undefined;
  /** 0..1 — extraction confidence, not verification status. */
  readonly confidence: number;
  /** True when a model round-trip is needed to make this record useful. */
  readonly needsModelEnrichment: boolean;
  /** Session seqs this candidate was observed in. */
  readonly evidence: readonly number[];
}
/**
 * Identity of a work: DOI, arXiv, PMID, PMCID, ISBN, LCCN, OCLC, Open Library
 * ID, report number, then normalized title+year, then the URL. Mirrors §5.2 of the plan.
 */
export declare function dedupeKey(candidate: Pick<Candidate, 'doi' | 'arxivId' | 'pmid' | 'pmcid' | 'isbn' | 'lccn' | 'oclc' | 'openlibraryId' | 'reportNumber' | 'title' | 'year' | 'url' | 'key'>): string;
/** True when a candidate can at least be named: an identifier, a title or a URL. */
export declare function hasIdentity(candidate: Pick<Candidate, 'doi' | 'arxivId' | 'pmid' | 'pmcid' | 'isbn' | 'lccn' | 'oclc' | 'openlibraryId' | 'reportNumber' | 'title' | 'url'>): boolean;
/**
 * Keep only evidence seqs that actually exist in the window that was read.
 *
 * A model can name seq 999 for a 12-event session; storing that would make the
 * annotation point at nothing. Unknown seqs are dropped, not guessed at.
 */
export declare function sanitizeEvidence(seqs: readonly number[], window: ReadonlySet<number> | undefined): number[];
/** Identifier-only candidate: pins the work, says nothing about the prose. */
export declare function candidateFromIdentifier(hit: IdentifierHit, seq: number): Candidate;
/** Citation-string candidate: has prose fields, usually lacks an identifier. */
export declare function candidateFromCitation(hit: CitationHit, seq: number, identifiers: readonly IdentifierHit[]): Candidate;
/** Structured fields a model supplies for Pass 3 (everything but the identity). */
export interface ModelCandidateInput {
  readonly title: string;
  readonly authors?: readonly string[] | undefined;
  readonly year?: number | undefined;
  readonly type?: ItemType | undefined;
  readonly doi?: string | undefined;
  readonly arxivId?: string | undefined;
  readonly pmid?: string | undefined;
  readonly pmcid?: string | undefined;
  readonly isbn?: string | undefined;
  readonly lccn?: string | undefined;
  readonly oclc?: string | undefined;
  readonly openlibraryId?: string | undefined;
  readonly reportNumber?: string | undefined;
  readonly url?: string | undefined;
  readonly container?: string | undefined;
  readonly volume?: string | undefined;
  readonly issue?: string | undefined;
  readonly pages?: string | undefined;
  /** Session seqs the model grounded this record in, when it can point at them. */
  readonly evidence?: readonly number[] | undefined;
}
/**
 * Model-supplied candidate (Pass 3).
 *
 * Confidence is 0.9, not 1: it means "the model stated these fields", which
 * earns precedence over regex guesses during merge but says nothing about
 * whether the work exists. Only verification (M2) can raise that.
 */
export declare function candidateFromModel(input: ModelCandidateInput): Candidate;
/**
 * Merge two observations of the same work.
 *
 * Field-level rule: an incoming value wins only when the current one is empty,
 * unless the incoming origin outranks the current best origin (a model-supplied
 * title beats a regex guess). Evidence and origins always accumulate.
 */
export declare function mergeCandidates(current: Candidate, incoming: Candidate): Candidate;
/** Order candidates for review: most trustworthy and most complete first. */
export declare function rankCandidates(candidates: readonly Candidate[]): Candidate[];
/**
 * Extract and dedupe candidates from conversation text slices.
 *
 * Per slice: parse citation strings first, then attach any identifier found in
 * the same line; identifiers not consumed by a citation become their own
 * candidates. Across slices: merge by `dedupeKey` so the same paper cited in
 * three turns is one candidate with three evidence seqs.
 */
export declare function extractCandidates(sources: readonly SourcedText[], options?: {
  readonly includeTools?: boolean;
}): Candidate[];
export interface NumberedReference {
  readonly number: number;
  readonly ref: StoredReference;
}
export type ReferenceStyle = 'gbt-7714' | 'apa' | 'ieee';
/** Add one-based numbers after the capture-order sort; never mutates the input. */
export declare function orderReferences(refs: readonly StoredReference[]): NumberedReference[];
/** Put cited stable IDs first, then append all other records in capture order. */
export declare function orderReferencesByCitations(refs: readonly StoredReference[], citedOrder: readonly string[]): NumberedReference[];
/**
 * Order records by the first identifier mention in citation text. Unmatched
 * records retain the standard capture-order fallback; IDs, not array indexes,
 * bridge extracted aliases to persisted references.
 */
export declare function orderReferencesByCitationText(refs: readonly StoredReference[], citationText: string, _citekeyStrategy?: CitekeyStrategy): NumberedReference[];
/**
 * Render one reference in GB/T 7714-2015, APA 7, or IEEE plain-text form.
 * APA 7 lists up to 20 authors, then the first 19, an ellipsis, and the last;
 * GB/T and IEEE use the requested first-three-author shortening policy.
 */
export declare function renderReference(ref: StoredReference, style: ReferenceStyle, number: number): string;
/** Render a complete one-entry-per-line reference list, without a final newline. */
export declare function renderReferenceList(refs: readonly StoredReference[], style: ReferenceStyle): string;
/** Render a caller-supplied numbering/order, without re-sorting it. */
export declare function renderOrderedReferenceList(ordered: readonly NumberedReference[], style: ReferenceStyle): string;
/**
 * Text normalization shared by extraction, dedupe and (later) verification.
 *
 * Every comparison in this plugin — is this the same paper, is this title the
 * same as the source's — goes through these helpers, so the rules live in one
 * place instead of being re-guessed per call site.
 */
/** Collapse every whitespace run (including full-width spaces) to one space. */
export declare function collapseSpace(input: string): string;
/** NFKC + lowercase + collapsed spaces: the comparison form for Latin text. */
export declare function foldText(input: string): string;
/** True when the string carries CJK characters (switches the similarity metric). */
export declare function hasCjk(input: string): boolean;
/**
 * Dedupe key for titles: letters and digits only.
 *
 * Punctuation differs wildly between a chat message and a registry record
 * ("Attention Is All You Need" vs "Attention is all you need."), so the key
 * drops everything else rather than trying to normalize punctuation.
 */
export declare function titleKey(input: string): string;
/** Token set for Jaccard similarity; single characters are dropped. */
export declare function titleTokens(input: string): Set<string>;
/**
 * Token Jaccard similarity in `[0, 1]`.
 *
 * Used for Latin titles; returns 0 when either side has no tokens so callers
 * never treat "nothing to compare" as a match.
 */
export declare function jaccard(a: string, b: string): number;
/** Sørensen–Dice on character bigrams, the CJK title metric. */
export declare function diceBigrams(a: string, b: string): number;
/**
 * Strip Markdown decoration that chat text carries but a reference field must
 * not: blockquote markers (`> Daly, C.`), list bullets, emphasis asterisks
 * (`*International Journal of Climatology*`), backticks and scriptio continua
 * underscores, and paired lowercase registry `<scp>...</scp>` wrappers
 * (retaining their text). Model answers often quote citation lines, so cleanup
 * runs before parsing; otherwise markup could become part of a stored author or
 * journal name.
 */
export declare function stripMarkup(input: string): string;
/**
 * Normalize a personal author name to family-first form while preserving
 * already-comma-separated names. Corporate names must be recognized by the
 * caller before using this helper.
 */
export declare function formatAuthorName(input: string): string;
/** Truncate to `limit` characters, appending `…` when it actually cut. */
export declare function clip(input: string, limit: number): string;
/** Annotation text with meta-commentary removed; empty string means "leave the field out". */
export declare function usefulAnnotationText(value: string | undefined): string;
/**
 * The three comparison predicates of §5.3, isolated from anything that fetches.
 *
 * Every predicate answers "do these two describe the same work" using the
 * candidate's own fields against one registry record. Thresholds are the plan's
 * defaults; they are constants here so a report can cite the number that failed.
 */
/** Title thresholds from §5.3 (Jaccard / edit similarity / CJK Dice). */
export declare const TITLE: {
  readonly latinJaccard: 0.85;
  readonly latinEdit: 0.85;
  readonly latinStrong: 0.95;
  readonly cjkDice: 0.9;
};
/** Levenshtein distance over code points, iterative two-row implementation. */
export declare function editDistance(a: string, b: string): number;
/** 1 - distance/len, computed on the folded strings so case/punctuation do not count. */
export declare function editSimilarity(a: string, b: string): number;
/**
 * Title similarity 0..1.
 *
 * CJK titles are compared as character bigrams (word tokenization does not
 * exist for them); Latin titles use token overlap, which is robust to word order
 * and to the subtitle suffixes registries add.
 */
export declare function titleSimilarity(a: string, b: string): number;
/**
 * Pass rule is distinct from the numeric `titleSimilarity` report score.
 * Latin titles pass if Jaccard OR edit similarity is >= 0.95, otherwise both
 * must be >= 0.85; CJK titles use Dice >= 0.90. Since `editSimilarity` runs on
 * `titleKey` (letters/digits only), it ignores whitespace: `Coweeta` vs
 * `C oweeta` can report Jaccard 0.7222 yet edit similarity 1.0 and pass.
 * The judge's MIN_RECORD_SCORE 0.75 is a separate record-selection gate, not
 * this title predicate. This existing spacing tolerance is documented, not changed.
 */
export declare function titleMatches(candidateTitle: string, recordTitle: string): boolean;
/** Condition 2: years within one, both known. An unknown year never matches. */
export declare function yearMatches(candidateYear: number | undefined, recordYear: number | undefined): boolean;
/**
 * Family name of one author string.
 *
 * Handles the three forms the extractors actually produce: `Zhang, S.` (family
 * before the comma), `S. Zhang` (initials first) and `张三` (no split). Anything
 * else falls back to the whole string rather than guessing a surname.
 */
export declare function familyName(author: string): string;
/** Condition 3: first author's family name equal, or one edit apart when long. */
export declare function firstAuthorMatches(candidateAuthors: readonly string[], recordAuthors: readonly string[]): boolean;
/** Minimum best-record score unless the title condition itself passes. */
export declare const MIN_RECORD_SCORE = 0.75;
type Comparable = Pick<Candidate, 'title' | 'authors' | 'year' | 'doi' | 'arxivId' | 'alternateTitles' | 'alternateAuthors'>;
/** §5.3 candidate selection score for one registry record. */
export declare function scoreRecord(candidate: Comparable, record: SourceRecord, aliases?: AliasTable): number;
/**
 * Judge one candidate against every record the sources returned.
 *
 * `errors`/`timedOut` come from the caller's transport layer: they are the only
 * way this function can know that "no record" means "the source failed" rather
 * than "the work does not exist".
 */
export declare function judgeCandidate(input: {
  readonly candidate: Comparable;
  readonly records: readonly SourceRecord[];
  readonly errors?: readonly SourceId[] | undefined;
  readonly timedOut?: boolean | undefined;
  /**
   * Sources that returned a payload we could read, whether or not it contained
   * the work. Needed because "no record" only means "no such work" when at
   * least one source actually answered with a payload we understood.
   */
  readonly answered?: readonly SourceId[] | undefined;
}, aliases?: AliasTable): VerificationReport;
export declare function escapeBibtex(value: string): string;
/** Entries are ordered by author-year-title so repeated exports are byte-stable. */
export declare function renderBibtex(refs: readonly StoredReference[], strategy?: CitekeyStrategy): string;
export declare function renderRisEntry(ref: StoredReference): string;
/** Same ordering rule as BibTeX: author, year, title. */
export declare function renderRis(refs: readonly StoredReference[]): string;
/** Render a deterministic CSL-JSON array, preserving input order and Unicode text. */
export declare function renderCslJson(refs: readonly StoredReference[]): string;
/** Render CSL-JSON for Zotero with stable stored IDs and generated citekeys. */
export declare function renderZoteroCslJson(refs: readonly StoredReference[], citekeyStrategy?: CitekeyStrategy): string;
type CitationMacroStyle = 'latex' | 'word';
/** Render one independent citation macro per ordered reference. */
export declare function renderCitationMacros(ordered: readonly NumberedReference[], style: CitationMacroStyle, citekeyStrategy?: CitekeyStrategy): string;
export type ExportFormat = 'bibtex' | 'bbt-bibtex' | 'ris' | 'csl-json' | 'zotero-csl' | 'gbt-7714' | 'apa' | 'ieee' | 'citation-macro' | 'citation-macro-word';
export declare const EXPORT_EXTENSIONS: Record<ExportFormat, string>;
export interface RenderExportOptions {
  /**
   * Body text of the manuscript. When it carries identifiers (DOI, PMID,
   * arXiv, …) or supported LaTeX citekeys, the reference list and citation
   * macros follow first appearance instead of capture order.
   */
  readonly citationText?: string;
}
export declare function renderExport(format: ExportFormat, refs: readonly StoredReference[], citekeyStrategy?: CitekeyStrategy, options?: RenderExportOptions): string;
export { type CitationMacroStyle, ConditionCheck, type LookupOptions, type LookupResult, type QuarantineState, REF_TYPES, ReasonCode, type RefAuthor, type RefType, SOURCE_IDS, SourceId, SourceRecord, type StoreState, type StoredReference, type VerificationClaim, VerificationReport, VerificationStatus, type VerifyOutcome, makeCiteKey, verifyCandidate };