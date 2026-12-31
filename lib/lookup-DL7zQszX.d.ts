declare const REGISTRY_IDS: readonly ["crossref", "datacite", "openalex", "arxiv", "pubmed", "openlibrary"];
type RegistryId = (typeof REGISTRY_IDS)[number];
type RegistryBaseUrls = Readonly<Record<RegistryId, string>>;
interface AliasTable {
  readonly titles: ReadonlyMap<string, readonly string[]>;
  readonly authors: ReadonlyMap<string, readonly string[]>;
  readonly containers: ReadonlyMap<string, readonly string[]>;
}
/**
 * Types for the verification stage (M2).
 *
 * The shape is deliberately record-in / report-out: no network type appears
 * here, so the judgement can be tested exhaustively against fixtures and the
 * HTTP clients can be tested separately by parsing canned payloads.
 */
/** The known verification registries; plugin extensions may add other sources. */
declare const SOURCE_IDS: readonly ["crossref", "openalex", "arxiv", "datacite", "pubmed"];
type SourceId = (typeof SOURCE_IDS)[number] | (string & {});
/** One work as a registry reported it, normalized to the fields we compare. */
interface SourceRecord {
  readonly source: SourceId;
  /** Registry's identifier for this record (DOI, arXiv id, OpenAlex id). */
  readonly id: string;
  readonly title: string;
  /** Author names in the registry's order; only the first one is compared. */
  readonly authors: readonly string[];
  readonly year: number | undefined;
  readonly container: string;
  readonly doi: string;
  /** Registry-native type string, kept for the report rather than mapped. */
  readonly type: string;
  readonly url: string;
  /**
   * Bibliographic detail the registries also publish.
   *
   * Only the four compared fields used to be parsed, so an entry captured from
   * a bare DOI reached the panel's detail form with nothing but its title —
   * verification "had" the metadata and then threw it away. These stay optional
   * so a registry that omits them changes nothing.
   */
  readonly volume?: string | undefined;
  readonly issue?: string | undefined;
  readonly pages?: string | undefined;
  readonly publisher?: string | undefined;
  readonly language?: string | undefined;
}
/** Why a record failed to earn a place in the main table. */
type ReasonCode = 'no-identity' | 'no-source-hit' | 'source-error' | 'ambiguous-record' | 'title-mismatch' | 'year-mismatch' | 'author-mismatch' | 'timeout';
/** Outcome of one condition, with the values that produced it. */
interface ConditionCheck {
  readonly pass: boolean;
  /** Candidate-side value, already normalized for display. */
  readonly ours: string;
  /** Registry-side value of the same field. */
  readonly theirs: string;
  /** 0..1 where a similarity is meaningful; -1 otherwise. */
  readonly score: number;
}
/** Where a candidate ends up after verification. */
type VerificationStatus = 'verified' | 'warning' | 'unverified' | 'quarantined';
/** The full verification verdict for one candidate. */
interface VerificationReport {
  readonly status: VerificationStatus;
  readonly title: ConditionCheck;
  readonly year: ConditionCheck;
  readonly firstAuthor: ConditionCheck;
  /** How many of the three conditions passed (0..3). */
  readonly passed: number;
  /** Registries that returned at least one record. */
  readonly sources: readonly SourceId[];
  /** Registry of the record the verdict was computed against. */
  readonly matchedSource?: SourceId | undefined;
  /** True when at least one source errored or timed out. */
  readonly partial: boolean;
  readonly reasons: readonly ReasonCode[];
}
/** Minimal response shape; `fetch` satisfies it. */
interface HttpResult {
  readonly ok: boolean;
  readonly status: number;
  readonly body: string;
  readonly headers?: {
    get(name: string): string | null;
  } | undefined;
}
type Fetcher = (url: string, init: {
  signal?: AbortSignal;
}) => Promise<HttpResult>;
interface LookupOptions {
  readonly fetcher?: Fetcher | undefined;
  readonly aliases?: AliasTable | undefined;
  /** Sent to registries that support it as `mailto` or `email`. */
  readonly mailto?: string | undefined;
  readonly registryBaseUrls?: Partial<RegistryBaseUrls> | undefined;
  /** Return an empty, not-verified result before tasks, cache reads, or fetches. */
  readonly privateMode?: boolean | undefined;
  readonly sourceTimeoutMs?: number | undefined;
  readonly totalBudgetMs?: number | undefined;
  readonly retries?: number | undefined;
  readonly retryDelayMs?: number | undefined;
  readonly cache?: LookupCache | undefined;
  readonly now?: (() => number) | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
  readonly signal?: AbortSignal | undefined;
}
interface LookupResult {
  readonly records: readonly SourceRecord[];
  readonly errors: readonly SourceId[];
  readonly timedOut: boolean;
  /** Sources that answered, whether or not they found anything. */
  readonly answered: readonly SourceId[];
}
interface LookupCacheEntry {
  readonly body: string;
  readonly expiresAt: number;
}
/** Tiny TTL cache keyed by URL; only successful responses are stored. */
declare class LookupCache {
  protected readonly entries: Map<string, LookupCacheEntry>;
  protected readonly ttlMs: number;
  constructor(ttlMs?: number);
  get(url: string, now: number): string | undefined;
  set(url: string, body: string, now: number): void;
  /** Persistent caches hydrate once before a lookup; memory caches do nothing. */
  initialize(_now: number): Promise<void>;
  /** Persistent caches flush successful parsed responses; memory caches do nothing. */
  persist(_now: number): Promise<void>;
  get size(): number;
}
interface VerifyOutcome {
  readonly report: VerificationReport;
  readonly records: readonly SourceRecord[];
  readonly lookup: LookupResult;
}
/** A claim to check: everything is optional except one identity or a title. */
interface VerificationClaim {
  readonly title?: string | undefined;
  readonly alternateTitles?: readonly string[] | undefined;
  readonly authors?: readonly string[] | undefined;
  readonly alternateAuthors?: readonly string[] | undefined;
  readonly year?: number | undefined;
  readonly doi?: string | undefined;
  readonly arxivId?: string | undefined;
  readonly pmid?: string | undefined;
  readonly pmcid?: string | undefined;
  readonly reportNumber?: string | undefined;
  readonly isbn?: string | undefined;
  readonly url?: string | undefined;
}
/** Look the candidate up and judge it. The only network entry point in M2. */
declare function verifyCandidate(input: VerificationClaim, options?: LookupOptions): Promise<VerifyOutcome>;
export { VerifyOutcome as a, ReasonCode as c, SourceRecord as d, VerificationReport as f, RegistryId as g, RegistryBaseUrls as h, VerificationClaim as i, SOURCE_IDS as l, AliasTable as m, LookupOptions as n, verifyCandidate as o, VerificationStatus as p, LookupResult as r, ConditionCheck as s, LookupCache as t, SourceId as u };