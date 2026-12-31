import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { McpServer } from '@modelcontextprotocol/server'
import packageJson from '../../package.json'
import { z } from 'zod'
import { dedupeAuthorNames } from '../core/authors.ts'
import { loadAliasTable } from '../core/aliases.ts'
import { checkCitationConsistency, renderAuditReport, summarizeAudit } from '../core/audit.ts'
import type { AuditEntry } from '../core/audit.ts'
import { saveFromPayload } from '../host/store-command.ts'
import { extractCandidates } from '../core/candidates.ts'
import { renderExport } from '../export/index.ts'
import type { CitekeyStrategy } from '../export/citekey.ts'
import { loadQuarantine, loadStore } from '../store/io.ts'
import type { StoredReference } from '../store/types.ts'
import { verifyCandidate } from '../verify/lookup.ts'
import type { LookupOptions } from '../verify/lookup.ts'
import { PersistentLookupCache } from '../verify/persistent-cache.ts'

export function containerTitleForRegistryRecord(container: string | undefined, publisher: string | undefined): string | undefined {
  if (!container) return undefined
  if (!publisher) return container
  const normalize = (value: string): string => value.replace(/\s/gu, '').toLowerCase()
  return normalize(container) === normalize(publisher) ? undefined : container
}

const refTypeSchema = z.enum([
  'journalArticle', 'conferencePaper', 'preprint', 'report', 'thesis', 'book', 'webpage',
])
const authorSchema = z.object({
  family: z.string().optional(),
  given: z.string().optional(),
  literal: z.string().optional(),
  sequence: z.number().int().optional(),
}).strict()
const identifiersSchema = z.object({
  doi: z.string().optional(),
  arxiv: z.string().optional(),
  pmid: z.string().optional(),
  pmcid: z.string().optional(),
  isbn: z.string().optional(),
  lccn: z.string().optional(),
  oclc: z.string().optional(),
  openlibraryId: z.string().optional(),
  reportNumber: z.string().optional(),
}).strict()
const provenanceSchema = z.object({
  sessionId: z.string().optional(),
  seqStart: z.number().int().optional(),
  seqEnd: z.number().int().optional(),
  scope: z.string().optional(),
  trigger: z.enum(['button', 'command', 'tool']).optional(),
  capturedAt: z.string(),
}).strict()
const verificationSchema = z.object({
  status: z.enum(['verified', 'warning', 'unverified', 'quarantined', 'manual']),
  checkedAt: z.string().optional(),
  passed: z.number().int().optional(),
  checks: z.object({
    title: z.number().optional(),
    yearDelta: z.number().optional(),
    firstAuthor: z.boolean().optional(),
  }).strict().optional(),
  sources: z.array(z.string()).optional(),
  reasons: z.array(z.string()).optional(),
  note: z.string().optional(),
}).strict()
const annotationSchema = z.object({
  summary: z.string().optional(),
  relevance: z.string().optional(),
  evidence: z.string().optional(),
  caveats: z.string().optional(),
  source: z.enum(['model', 'user', 'hybrid']).optional(),
  status: z.enum(['complete', 'pending']).optional(),
  updatedAt: z.string().optional(),
}).strict()
const storedReferenceSchema = z.object({
  id: z.string(),
  type: refTypeSchema,
  language: z.string().optional(),
  title: z.string(),
  alternateTitles: z.array(z.string()).optional(),
  containerTitle: z.string().optional(),
  alternateContainers: z.array(z.string()).optional(),
  authors: z.array(authorSchema),
  alternateAuthors: z.array(z.string()).optional(),
  year: z.number().int().optional(),
  volume: z.string().optional(),
  issue: z.string().optional(),
  pages: z.string().optional(),
  publisher: z.string().optional(),
  publisherPlace: z.string().optional(),
  identifiers: identifiersSchema,
  url: z.string().optional(),
  accessed: z.string().optional(),
  provenance: provenanceSchema,
  verification: verificationSchema,
  annotation: annotationSchema.optional(),
  tags: z.array(z.string()).optional(),
  bibtexKey: z.string().optional(),
  addedAt: z.string(),
  updatedAt: z.string(),
}).strict()

const verifyInputSchema = z.object({
  title: z.string().optional(),
  authors: z.array(z.string()).optional(),
  alternateTitles: z.array(z.string()).optional(),
  alternateAuthors: z.array(z.string()).optional(),
  year: z.number().int().optional(),
  doi: z.string().optional(),
  arxivId: z.string().optional(),
  pmid: z.string().optional(),
  pmcid: z.string().optional(),
  reportNumber: z.string().optional(),
  isbn: z.string().optional(),
  url: z.string().optional(),
  privateMode: z.boolean().optional(),
}).strict()

const libraryListInputSchema = z.object({
  status: z.enum(['verified', 'manual', 'quarantined']).optional(),
  idPrefix: z.string().min(1).max(500).optional(),
}).strict()

const auditInputSchema = z.object({
  includeQuarantine: z.boolean().optional().default(true),
}).strict()

const consistencyInputSchema = z.object({
  text: z.string().min(1).max(100_000),
  includeUncited: z.boolean().optional().default(true),
}).strict()

const libraryGetInputSchema = z.object({
  id: z.string().min(1).max(1000),
}).strict()

const librarySaveInputSchema = z.object({
  title: z.string().trim().min(1).max(4000),
  authors: z.array(z.string().trim().min(1).max(1000)).max(100).optional(),
  alternateTitles: z.array(z.string().trim().min(1).max(4000)).max(100).optional(),
  alternateAuthors: z.array(z.string().trim().min(1).max(1000)).max(100).optional(),
  year: z.number().int().optional(),
  doi: z.string().trim().min(1).max(1000).optional(),
  arxivId: z.string().trim().min(1).max(1000).optional(),
  pmid: z.string().trim().min(1).max(1000).optional(),
  pmcid: z.string().trim().min(1).max(1000).optional(),
  isbn: z.string().trim().min(1).max(1000).optional(),
  reportNumber: z.string().trim().min(1).max(1000).optional(),
  containerTitle: z.string().trim().min(1).max(4000).optional(),
  alternateContainers: z.array(z.string().trim().min(1).max(4000)).max(100).optional(),
  publisher: z.string().trim().min(1).max(4000).optional(),
  publisherPlace: z.string().trim().min(1).max(1000).optional(),
  pages: z.string().trim().min(1).max(1000).optional(),
  volume: z.string().trim().min(1).max(1000).optional(),
  issue: z.string().trim().min(1).max(1000).optional(),
  language: z.string().trim().min(1).max(100).optional(),
  url: z.string().trim().min(1).max(8000).optional(),
  type: refTypeSchema.optional(),
  note: z.string().max(20_000).optional(),
  verifyFirst: z.boolean().optional(),
}).strict()

export function resolveLibraryDirectory(
  args: readonly string[] = [],
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd(),
  home = homedir(),
): string {
  let cliDirectory: string | undefined
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === undefined) continue
    if (arg === '--library') {
      const value = args[index + 1]
      if (value === undefined || value.trim() === '' || value.startsWith('--')) {
        throw new Error('--library requires a directory path')
      }
      if (cliDirectory !== undefined) throw new Error('--library may be specified only once')
      cliDirectory = value
      index += 1
      continue
    }
    if (arg.startsWith('--library=')) {
      const value = arg.slice('--library='.length)
      if (value.trim() === '') throw new Error('--library requires a directory path')
      if (cliDirectory !== undefined) throw new Error('--library may be specified only once')
      cliDirectory = value
      continue
    }
    throw new Error(`Unknown MCP option: ${arg}`)
  }

  const configured = env['REFKEEPER_LIBRARY_DIR']?.trim()
  const directory = cliDirectory ?? (configured ? configured : resolve(home, '.dsh-refkeeper'))
  return resolve(cwd, directory)
}

function summaryOf(reference: StoredReference, status: string) {
  return {
    id: reference.id,
    status,
    type: reference.type,
    title: reference.title,
    authors: reference.authors,
    ...(reference.year !== undefined ? { year: reference.year } : {}),
    identifiers: reference.identifiers,
  }
}

function auditEntryOf(reference: StoredReference): AuditEntry {
  const verification = reference.verification
  return {
    id: reference.id,
    title: reference.title,
    status: verification.status,
    ...(verification.passed === undefined ? {} : { passed: verification.passed }),
    ...(verification.checks === undefined ? {} : { checks: verification.checks }),
    ...(verification.sources === undefined ? {} : { sources: verification.sources }),
    ...(verification.reasons === undefined ? {} : { reasons: verification.reasons }),
    ...(verification.note === undefined ? {} : { note: verification.note }),
    ...(verification.checkedAt === undefined ? {} : { checkedAt: verification.checkedAt }),
  }
}

async function loadStoreReadOnly(libraryDir: string) {
  // A legacy store normally creates a migration backup while loading. Audit
  // tools only need its in-memory normalized state and must never write files.
  return loadStore(libraryDir, { backup: async () => {} })
}

export interface RefkeeperMcpOptions {
  /** Forces private mode on for every verification in this server process. */
  readonly privateMode?: boolean
  /** Optional workspace root for the shared refs/ library. */
  readonly libraryDir?: string
  /** Injectable lookup options for embedders and deterministic tests. */
  readonly lookupOptions?: Omit<LookupOptions, 'privateMode'>
  /** Injectable verifier for deterministic tests; defaults to verifyCandidate. */
  readonly verifier?: typeof verifyCandidate
  /** Configured citekey strategy used when ref_export omits citekeyStrategy. */
  readonly defaultCitekeyStrategy?: CitekeyStrategy
}

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] }
}

/** Create the MCP server with an optional workspace-backed reference library. */
export function createRefkeeperMcpServer(options: RefkeeperMcpOptions = {}): McpServer {
  const envPrivateMode = /^(1|true|yes)$/iu.test(process.env.REFKEEPER_PRIVATE_MODE ?? '')
  const privateMode = options.privateMode === true || envPrivateMode
  const libraryDir = options.libraryDir === undefined
    ? resolveLibraryDirectory()
    : resolve(options.libraryDir)
  const serverLookupOptions: Omit<LookupOptions, 'privateMode'> = {
    ...options.lookupOptions,
    cache: options.lookupOptions?.cache ?? new PersistentLookupCache(
      join(libraryDir, 'refs', 'cache', 'registry-lookups.json'),
    ),
  }
  let aliasTablePromise: ReturnType<typeof loadAliasTable> | undefined
  const aliasesForLibrary = (): ReturnType<typeof loadAliasTable> =>
    (aliasTablePromise ??= loadAliasTable(libraryDir))
  const server = new McpServer({ name: 'dsh-refkeeper', version: packageJson.version })

  server.registerTool('ref_extract', {
    description: 'Extract reference candidates from identifiers (DOI, arXiv, PMID/PMCID, ISBN, report number, LCCN, OCLC, Open Library ID) and citation text (BibTeX, Vancouver, APA, GB/T 7714, IEEE, EndNote tagged records, RefWorks tagged records, CNKI/Wanfang field records, and quoted journal references with authors, title, venue, year, volume, issue, and pages). It parses only caller-supplied text: it does not read DSH session history or the workspace library, does not query CNKI/Wanfang/CQVIP or other registries, and does not automatically translate text.',
    inputSchema: z.object({ text: z.string().min(1).max(100_000) }).strict(),
  }, async ({ text }) => {
    const candidates = extractCandidates([{ seq: 0, role: 'user', text }])
    return textResult(candidates.length > 0
      ? { candidates }
      : { candidates, note: 'No candidates were found in the supplied text. Try a DOI/arXiv identifier, PMID/PMCID, an ISBN or report number with a title, or a complete bibliographic citation such as BibTeX, Vancouver, APA, GB/T 7714, IEEE, an EndNote/RefWorks tagged record, a CNKI/Wanfang field record, or a quoted journal-style citation.' })
  })

  server.registerTool('ref_verify', {
    description: 'Verify one bibliographic claim against registries. Optional alternateTitles are known title forms; alternateAuthors is an alternate author list in citation order, of which only the first entry is compared. Known bidirectional first-author/title aliases may also be read from the library refs/aliases.json. No automatic translation is performed. Claim data may be sent to public registries. Set privateMode=true or REFKEEPER_PRIVATE_MODE=1 to prevent all registry requests.',
    inputSchema: verifyInputSchema,
  }, async (input) => {
    const { privateMode: requestPrivateMode, ...claim } = input
    const hasIdentity = [claim.title, claim.doi, claim.arxivId, claim.pmid, claim.pmcid, claim.reportNumber, claim.isbn, claim.url]
      .some((value) => typeof value === 'string' && value.trim() !== '')
    if (!hasIdentity) throw new Error('Provide a title or identifier to verify.')
    const effectivePrivateMode = privateMode || requestPrivateMode === true
    const aliases = serverLookupOptions.aliases ?? await aliasesForLibrary()
    const result = await verifyCandidate(claim, {
      ...serverLookupOptions,
      aliases,
      privateMode: effectivePrivateMode,
    })
    return textResult({ ...result, privateMode: effectivePrivateMode })
  })

  server.registerTool('ref_export', {
    description: 'Render caller-supplied StoredReference records as BibTeX, RIS, CSL-JSON, Zotero CSL-JSON, GB/T 7714, APA 7, IEEE, or citation macros. Pass citationText to number the reference list by the first appearance of identifiers, generated LaTeX citekeys, or author-year citations in the manuscript body. Stateless: does not read or write workspace refs/ files.',
    inputSchema: z.object({
      format: z.enum(['bibtex', 'bbt-bibtex', 'ris', 'csl-json', 'zotero-csl', 'gbt-7714', 'apa', 'ieee', 'citation-macro', 'citation-macro-word']),
      references: z.array(storedReferenceSchema).max(500),
      citekeyStrategy: z.enum(['legacy', 'better-bibtex', 'unicode']).optional(),
      citationText: z.string().max(200_000).optional(),
    }).strict(),
  }, async ({ format, references, citekeyStrategy, citationText }) => {
    const formatDefault = format === 'citation-macro' || format === 'citation-macro-word' || format === 'zotero-csl'
      ? 'unicode'
      : 'legacy'
    const effectiveCitekeyStrategy = citekeyStrategy
      ?? options.defaultCitekeyStrategy
      ?? formatDefault
    return textResult({
      format,
      count: references.length,
      output: renderExport(format, references, effectiveCitekeyStrategy, { citationText }),
    })
  })

  server.registerTool('ref_library_list', {
    description: `List reference summaries from ${libraryDir}/refs/ and ${libraryDir}/refs/quarantine.json. Reads only; a missing library remains uncreated. Filter by stored status or ID prefix.`,
    inputSchema: libraryListInputSchema,
  }, async ({ status, idPrefix }) => {
    const [store, quarantine] = await Promise.all([
      loadStore(libraryDir),
      loadQuarantine(libraryDir),
    ])
    const byId = new Map<string, { reference: StoredReference; status: string }>()
    for (const reference of quarantine.entries) {
      byId.set(reference.id, { reference, status: 'quarantined' })
    }
    for (const reference of store.state.references) {
      byId.set(reference.id, { reference, status: reference.verification.status })
    }
    const prefix = idPrefix?.toLowerCase()
    const references = [...byId.values()]
      .filter((entry) => (status === undefined || entry.status === status)
        && (prefix === undefined || entry.reference.id.toLowerCase().startsWith(prefix)))
      .sort((left, right) => left.reference.id.localeCompare(right.reference.id))
      .map((entry) => summaryOf(entry.reference, entry.status))
    return textResult({ directory: libraryDir, count: references.length, references })
  })

  server.registerTool('ref_library_get', {
    description: `Read one full reference, including verification and annotation, from ${libraryDir}/refs/ or refs/quarantine.json.`,
    inputSchema: libraryGetInputSchema,
  }, async ({ id }) => {
    const [store, quarantine] = await Promise.all([
      loadStore(libraryDir),
      loadQuarantine(libraryDir),
    ])
    const reference = store.state.references.find((entry) => entry.id === id)
    if (reference) {
      return textResult({ directory: libraryDir, found: true, collection: 'refs', status: reference.verification.status, reference })
    }
    const quarantined = quarantine.entries.find((entry) => entry.id === id)
    return quarantined
      ? textResult({ directory: libraryDir, found: true, collection: 'quarantine', status: 'quarantined', reference: quarantined })
      : textResult({ directory: libraryDir, found: false, id })
  })

  server.registerTool('ref_audit', {
    description: `Audit local references in ${libraryDir}/refs/. Read-only; optionally include refs/quarantine.json.`,
    inputSchema: auditInputSchema,
  }, async ({ includeQuarantine }) => {
    const [store, quarantine] = await Promise.all([
      loadStoreReadOnly(libraryDir),
      includeQuarantine ? loadQuarantine(libraryDir) : Promise.resolve({ entries: [] as StoredReference[] }),
    ])
    const entries = [...store.state.references, ...quarantine.entries].map(auditEntryOf)
    const summary = summarizeAudit(entries)
    return textResult({
      directory: libraryDir,
      summary,
      report: renderAuditReport(summary, [], 'en'),
    })
  })

  server.registerTool('ref_consistency', {
    description: `Check citation numbers in body text against local references in ${libraryDir}/refs/ and refs/quarantine.json. Read-only; no registry requests are made.`,
    inputSchema: consistencyInputSchema,
  }, async ({ text, includeUncited }) => {
    const [store, quarantine] = await Promise.all([
      loadStoreReadOnly(libraryDir),
      loadQuarantine(libraryDir),
    ])
    const entries = [...store.state.references, ...quarantine.entries].map(auditEntryOf)
    const summary = summarizeAudit(entries)
    const issues = checkCitationConsistency(text, entries, includeUncited, 'en')
    return textResult({
      directory: libraryDir,
      summary,
      issues,
      report: renderAuditReport(summary, issues, 'en'),
    })
  })

  server.registerTool('ref_library_save', {
    description: `Save one reference to ${libraryDir}/refs/ using the shared DSH store. Optional alternateTitles and alternateContainers are known spellings; alternateAuthors is an alternate author list in citation order. No automatic translation is performed. By default this is a local manual save. Set verifyFirst=true to send citation fields to public registries for verification; only verified registry metadata is saved, and only the first author entry is compared. verifyFirst is refused in private mode.`,
    inputSchema: librarySaveInputSchema,
  }, async (input) => {
    const { note, verifyFirst, ...fields } = input
    const now = new Date().toISOString()
    const annotation = note !== undefined && note.trim() !== ''
      ? { annotation: { summary: note, source: 'user' as const, status: 'complete' as const, updatedAt: now } }
      : {}

    if (verifyFirst === true) {
      if (privateMode) {
        return textResult({ directory: libraryDir, privateMode, saved: false, reason: 'verifyFirst is unavailable in private mode; no registry request or save was made.' })
      }
      const claim = {
        title: fields.title,
        ...(fields.authors ? { authors: fields.authors } : {}),
        ...(fields.alternateTitles ? { alternateTitles: fields.alternateTitles } : {}),
        ...(fields.alternateAuthors ? { alternateAuthors: fields.alternateAuthors } : {}),
        ...(fields.year !== undefined ? { year: fields.year } : {}),
        ...(fields.doi ? { doi: fields.doi } : {}),
        ...(fields.arxivId ? { arxivId: fields.arxivId } : {}),
        ...(fields.pmid ? { pmid: fields.pmid } : {}),
        ...(fields.pmcid ? { pmcid: fields.pmcid } : {}),
        ...(fields.reportNumber ? { reportNumber: fields.reportNumber } : {}),
        ...(fields.isbn ? { isbn: fields.isbn } : {}),
        ...(fields.url ? { url: fields.url } : {}),
        ...(fields.containerTitle ? { container: fields.containerTitle } : {}),
        ...(fields.type ? { type: fields.type } : {}),
      }
      let outcome
      try {
        const aliases = serverLookupOptions.aliases ?? await aliasesForLibrary()
        outcome = await (options.verifier ?? verifyCandidate)(claim, {
          ...serverLookupOptions,
          aliases,
          privateMode: false,
        })
      } catch (error) {
        return textResult({ directory: libraryDir, privateMode, saved: false, reason: error instanceof Error ? error.message : String(error) })
      }
      if (outcome.report.status !== 'verified' || outcome.records.length === 0) {
        return textResult({
          directory: libraryDir,
          privateMode,
          saved: false,
          reason: outcome.records.length === 0 && outcome.report.status === 'verified'
            ? 'Verification reported verified but returned no registry record.'
            : `Verification status was ${outcome.report.status}; only verified records are saved.`,
          report: outcome.report,
        })
      }
      const record = outcome.report.matchedSource === undefined
        ? outcome.records[0]!
        : outcome.records.find((candidate) => candidate.source === outcome.report.matchedSource)
      if (!record) {
        return textResult({
          directory: libraryDir,
          privateMode,
          saved: false,
          reason: `Verification selected ${outcome.report.matchedSource} but returned no matching registry record.`,
          report: outcome.report,
        })
      }
      const containerTitle = containerTitleForRegistryRecord(record.container, record.publisher)
      const payload = {
        title: record.title,
        authors: dedupeAuthorNames(record.authors),
        ...(fields.alternateTitles ? { alternateTitles: fields.alternateTitles } : {}),
        ...(fields.alternateContainers ? { alternateContainers: fields.alternateContainers } : {}),
        ...(fields.alternateAuthors ? { alternateAuthors: fields.alternateAuthors } : {}),
        ...(record.year !== undefined ? { year: record.year } : {}),
        ...(fields.doi ? { doi: fields.doi } : {}),
        ...(fields.arxivId ? { arxivId: fields.arxivId } : {}),
        ...(fields.pmid ? { pmid: fields.pmid } : {}),
        ...(fields.pmcid ? { pmcid: fields.pmcid } : {}),
        ...(fields.isbn ? { isbn: fields.isbn } : {}),
        ...(fields.reportNumber ? { reportNumber: fields.reportNumber } : {}),
        ...(record.doi ? { doi: record.doi } : {}),
        ...(record.source === 'arxiv' && record.id ? { arxivId: record.id } : {}),
        ...(record.source === 'pubmed' && record.id ? { pmid: record.id } : {}),
        ...(containerTitle ? { containerTitle } : {}),
        ...(record.publisher ? { publisher: record.publisher } : {}),
        ...(record.pages ? { pages: record.pages } : {}),
        ...(record.volume ? { volume: record.volume } : {}),
        ...(record.issue ? { issue: record.issue } : {}),
        ...(record.language ? { language: record.language } : {}),
        ...(record.url ? { url: record.url } : {}),
        ...(record.type ? { type: record.type } : {}),
        provenance: { capturedAt: now, trigger: 'tool' as const, scope: 'mcp' },
        ...annotation,
      }
      const result = await saveFromPayload(payload, {
        workspace: libraryDir,
        allowManualConfirm: true,
        privateMode: false,
        verify: async () => outcome.report,
      })
      const saved = result.kind === 'success' && result.status === 'verified' && result.quarantined !== true
      return textResult({
        directory: libraryDir,
        privateMode,
        saved,
        ...(!saved ? { reason: result.text } : {}),
        report: outcome.report,
        result,
      })
    }

    const payload = {
      ...fields,
      provenance: { capturedAt: now, trigger: 'tool' as const, scope: 'mcp' },
      ...annotation,
    }
    const result = await saveFromPayload(payload, {
      workspace: libraryDir,
      allowManualConfirm: true,
      privateMode,
    })
    return textResult({ directory: libraryDir, privateMode, result })
  })

  return server
}
