/** Persistent shapes for `refs/refs.json` and `refs/quarantine.json`.
 *
 * The wire format is versioned: `schemaVersion` is bumped whenever a field's
 * meaning changes. Readers migrate older payloads forward; writers always
 * emit the current version.
 */
declare const SCHEMA_VERSION: 1;
type RefType = 'journalArticle' | 'conferencePaper' | 'preprint' | 'report' | 'thesis' | 'book' | 'webpage';
declare const REF_TYPES: readonly RefType[];
interface RefAuthor {
  readonly family?: string;
  readonly given?: string;
  /** Organizations and CJK names that do not split into family/given. */
  readonly literal?: string;
  readonly sequence?: number;
}
interface RefIdentifiers {
  readonly doi?: string;
  readonly arxiv?: string;
  readonly pmid?: string;
  readonly pmcid?: string;
  readonly isbn?: string;
  readonly lccn?: string;
  readonly oclc?: string;
  readonly openlibraryId?: string;
  readonly reportNumber?: string;
}
interface RefProvenance {
  readonly sessionId?: string;
  readonly seqStart?: number;
  readonly seqEnd?: number;
  readonly scope?: string;
  readonly trigger?: 'button' | 'command' | 'tool';
  readonly capturedAt: string;
}
type StoredVerificationStatus = 'verified' | 'warning' | 'unverified' | 'quarantined' | 'manual';
interface RefVerification {
  readonly status: StoredVerificationStatus;
  readonly checkedAt?: string;
  readonly passed?: number;
  readonly checks?: {
    readonly title?: number;
    readonly yearDelta?: number;
    readonly firstAuthor?: boolean;
  };
  readonly sources?: readonly string[];
  readonly reasons?: readonly string[];
  readonly note?: string;
}
interface RefAnnotation {
  readonly summary?: string;
  readonly relevance?: string;
  readonly evidence?: string;
  readonly caveats?: string;
  readonly source?: 'model' | 'user' | 'hybrid';
  readonly status?: 'complete' | 'pending';
  readonly updatedAt?: string;
}
interface StoredReference {
  readonly id: string;
  readonly type: RefType;
  readonly language?: string;
  readonly title: string;
  readonly alternateTitles?: readonly string[] | undefined;
  readonly containerTitle?: string;
  readonly alternateContainers?: readonly string[] | undefined;
  readonly authors: readonly RefAuthor[];
  readonly alternateAuthors?: readonly string[] | undefined;
  readonly year?: number;
  readonly volume?: string;
  readonly issue?: string;
  readonly pages?: string;
  readonly publisher?: string;
  readonly publisherPlace?: string;
  readonly identifiers: RefIdentifiers;
  readonly url?: string;
  readonly accessed?: string;
  readonly provenance: RefProvenance;
  readonly verification: RefVerification;
  readonly annotation?: RefAnnotation;
  readonly tags?: readonly string[];
  readonly bibtexKey?: string;
  readonly addedAt: string;
  readonly updatedAt: string;
}
interface StoreState {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly updatedAt: string;
  readonly references: readonly StoredReference[];
}
interface QuarantineState {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly updatedAt: string;
  readonly entries: readonly StoredReference[];
}
type CitekeyStrategy = 'legacy' | 'better-bibtex' | 'unicode';
/**
 * Generate a stable citekey. The legacy branch intentionally reproduces the
 * original byte-for-byte formula; Better BibTeX and Unicode are explicit opt-in strategies.
 */
declare function makeCiteKey(ref: StoredReference, taken: Set<string>, strategy?: CitekeyStrategy): string;
export { RefAuthor as a, StoredReference as c, REF_TYPES as i, StoredVerificationStatus as l, makeCiteKey as n, RefType as o, QuarantineState as r, StoreState as s, CitekeyStrategy as t };