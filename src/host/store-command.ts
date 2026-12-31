import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'

import { dedupeAuthorNames } from '../core/authors.ts'
import { checkCitationConsistency, citationOrderNotice, emptyLibraryNotice, renderAuditReport, summarizeAudit } from '../core/audit.ts'
import type { AuditEntry, ConsistencyIssue } from '../core/audit.ts'
import { encodeDir, encodeRegistrySettings } from '../core/panel.ts'
import { REGISTRY_IDS, normalizeRegistrySettings } from '../core/registry-settings.ts'
import type { CitekeyStrategy, NormalizedRegistrySettings, RegistryId, RegistrySettings } from '../core/registry-settings.ts'
import { stripMarkup } from '../core/text.ts'
import { EXPORT_EXTENSIONS, renderExport } from '../export/index.ts'
import type { ExportFormat } from '../export/index.ts'
import { withStoreLock, writeFileAtomic } from '../store/atomic.ts'
import {
  coerceReference,
  loadQuarantine,
  loadStore,
  promoteQuarantined,
  saveQuarantined,
  saveReference,
  storePaths,
  writeQuarantine,
  writeStore,
} from '../store/io.ts'
import { encodeBatch, exportableOf, readBatch } from './capture-batch.ts'
import type { CaptureBatch } from './capture-batch.ts'
import { SCHEMA_VERSION, StoreError, referenceId, referenceIdentityKey } from '../store/types.ts'
import type { RefVerification, StoredReference, StoredVerificationStatus } from '../store/types.ts'
import type { SourceRecord, VerificationReport } from '../verify/types.ts'
import type { VerificationClaim } from '../verify/lookup.ts'

export const STORE_USAGE = [
  'usage:',
  '  /refs save {"title":"…","doi":"…","year":2024,…}   verify, then store',
  '  /refs save --payload=<base64url(json)>             lossless, any characters',
  "  /refs save --json='{…}'                            same, but the shell-style",
  '                                                    tokenizer eats the quotes',
  '  /refs list [--limit=N] [--quarantine]              inspect the library',
  '  /refs edit --id=<id> --payload=<base64url(json)>   correct one entry\'s fields',
  '  /refs enrich [--quarantine]                        refill missing fields from registries',
  '  /refs promote [--ids=<payload>] [--manual --reason=<text>]  reverify and move entries',
  '  /refs remove <id|doi|arxiv>... [--quarantine]      delete specific entries',
  '  /refs remove --all --yes [--quarantine]            empty the table',
  '  /refs export [--format=bibtex|bbt-bibtex|ris|csl-json|zotero-csl|gbt-7714|apa|ieee|citation-macro|citation-macro-word|both] [--citekey=legacy|better-bibtex|unicode]',
  '  /refs export [--ids=id,id] [--choose-dir] [--all]  panel tick-box selection',
  '  /refs export [--format=gbt-7714] [--cite-text="<body>"]  number by citation order',
  '  /refs dir [--set=<base64url(path)>|--clear]         default export folder',
  '  /refs settings [--payload=<base64url(json)>]         registry endpoints/privacy',
  '  /refs audit [--text="<body>"] [--no-uncited] [--json] read-only audit report',
  'export defaults to the references captured by the last `/refs capture --save`;',
  'add --all to export the whole library instead. Without --out, files go to the',
  'folder set by `/refs dir --set=…`, else to refs/exports/ in the workspace.',
  '',
  'Only `verified` references enter the main table; everything else lands in',
  'refs/quarantine.json and is excluded from export unless --include-quarantine.',
].join('\n')

/**
 * Every subcommand `/refs` routes to this module. Exported so the command
 * handler in `index.ts` cannot drift from the parser: a subcommand accepted
 * here but missing from that routing list reaches `runRefsCommand` and is
 * reported as `unknown subcommand`, which is exactly what happened to `dir`.
 */
export const STORE_SUBCOMMANDS = ['save', 'export', 'list', 'remove', 'edit', 'enrich', 'dir', 'settings', 'promote', 'audit'] as const

export type StoreSubcommand = (typeof STORE_SUBCOMMANDS)[number]

export function isStoreSubcommand(value: string): value is StoreSubcommand {
  return (STORE_SUBCOMMANDS as readonly string[]).includes(value)
}

export interface ParsedStoreCommand {
  readonly sub: StoreSubcommand
  /** base64url-encoded JSON; prefer this over `json`, which cannot carry quotes. */
  readonly payload: string
  readonly json: string
  readonly format: ExportFormat | 'both'
  /** All explicit export formats; empty means use the legacy `format` field. */
  readonly formats: readonly ExportFormat[]
  /** Explicit citekey strategy for export; omitted strategies use the format default/settings. */
  readonly citekeyStrategy?: CitekeyStrategy
  readonly out: string
  readonly limit: number
  readonly quarantine: boolean
  readonly includeQuarantine: boolean
  readonly chooseDir: boolean
  /** `dir --choose`: ask the host picker for the default export folder. */
  readonly dirChoose: boolean
  /** `dir --clear`: forget the default export folder. */
  readonly dirClear: boolean
  /** `dir --set=<payload>`: base64url-encoded folder typed or pasted in the panel. */
  readonly dirPath: string
  /** `remove` targets: reference ids, DOIs or arXiv ids. */
  readonly targets: readonly string[]
  /** `export --ids=…`: exactly these references, from either table. */
  readonly ids: readonly string[]
  readonly all: boolean
  readonly yes: boolean
  readonly manual: boolean
  readonly reason: string
  readonly text: string
  readonly hasText: boolean
  /** `export --cite-text=…`: manuscript body used to number the reference list. */
  readonly citationText: string
  readonly noUncited: boolean
  readonly jsonOutput: boolean
  readonly locale: 'zh' | 'en'
}

function tokenize(raw: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | undefined
  for (const char of raw) {
    if (quote) {
      if (char === quote) quote = undefined
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (/\s/u.test(char)) {
      if (current !== '') {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (current !== '') tokens.push(current)
  return tokens
}

/** Decode the panel's base64url id list; reference ids may carry spaces and quotes. */
function decodeIdsPayload(payload: string): string[] | { readonly error: string } {
  try {
    const text = Buffer.from(payload, 'base64url').toString('utf8')
    const parsed: unknown = JSON.parse(text)
    if (!Array.isArray(parsed)) return { error: '--ids expects a JSON array of reference ids' }
    const ids: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string' || item === '') return { error: '--ids expects a JSON array of reference ids' }
      ids.push(item)
    }
    if (ids.length === 0) return { error: '--ids needs at least one reference id' }
    return ids
  } catch {
    return { error: '--ids payload is not valid base64url-encoded JSON' }
  }
}

/**
 * A reason typed by a person contains spaces, so the panel sends it through
 * `encodeFlag` like every other free text. The host still accepts a bare value
 * for the slash command: anything that is not base64url-encoded JSON stays as
 * written.
 */
function decodeTextPayload(value: string): string {
  if (value === '') return ''
  try {
    const text = Buffer.from(value, 'base64url').toString('utf8')
    if (!text.startsWith('"')) return value
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === 'string' ? parsed : value
  } catch {
    return value
  }
}

export function parseStoreCommand(raw: string): ParsedStoreCommand | { readonly error: string } {
  const trimmed = raw.trim()
  const sub = /^([a-z]+)/u.exec(trimmed)?.[1] ?? ''
  if (!isStoreSubcommand(sub)) {
    return { error: `unknown subcommand "${sub === '' ? '(empty)' : sub}"` }
  }
  const rest = trimmed.slice(sub.length).trim()
  const tokens = tokenize(rest)
  const parsed: ParsedStoreCommand = {
    sub,
    payload: '',
    json: '',
    format: 'both',
    formats: [],
    out: '',
    limit: 10,
    quarantine: false,
    includeQuarantine: false,
    chooseDir: false,
    dirChoose: false,
    dirClear: false,
    dirPath: '',
    targets: [],
    ids: [],
    all: false,
    yes: false,
    manual: false,
    reason: '',
    text: '',
    hasText: false,
    citationText: '',
    noUncited: false,
    jsonOutput: false,
    locale: 'zh',
  }
  const out: { -readonly [K in keyof ParsedStoreCommand]: ParsedStoreCommand[K] } = { ...parsed }
  const targets: string[] = []
  let hasExplicitFormat = false

  for (let tokenIndex = 0; tokenIndex < tokens.length; tokenIndex += 1) {
    const token = tokens[tokenIndex] ?? ''
    if (token === '--text') {
      if (sub !== 'audit') return { error: '--text is valid only for audit' }
      const text = tokens[tokenIndex + 1]
      if (text === undefined) return { error: '--text needs a quoted body' }
      out.text = text
      out.hasText = true
      tokenIndex += 1
      continue
    }
    const text = /^--text=(.*)$/u.exec(token)
    if (text) {
      if (sub !== 'audit') return { error: '--text is valid only for audit' }
      out.text = text[1] ?? ''
      out.hasText = true
      continue
    }
    if (token === '--no-uncited') {
      if (sub !== 'audit') return { error: '--no-uncited is valid only for audit' }
      out.noUncited = true
      continue
    }
    if (token === '--json') {
      if (sub !== 'audit') return { error: '--json is valid only for audit' }
      out.jsonOutput = true
      continue
    }
    const locale = /^--locale=(.*)$/u.exec(token)
    if (locale) {
      if (sub !== 'audit') return { error: '--locale is valid only for audit' }
      if (locale[1] !== 'zh' && locale[1] !== 'en') {
        return { error: '--locale must be zh or en' }
      }
      out.locale = locale[1]
      continue
    }
    if (token === '--quarantine') {
      out.quarantine = true
      continue
    }
    if (token === '--include-quarantine') {
      out.includeQuarantine = true
      continue
    }
    if (token === '--choose-dir') {
      out.chooseDir = true
      continue
    }
    if (token === '--choose') {
      out.dirChoose = true
      continue
    }
    if (token === '--clear') {
      out.dirClear = true
      continue
    }
    const dirPath = /^--set=(.*)$/u.exec(token)
    if (dirPath) {
      out.dirPath = dirPath[1] ?? ''
      continue
    }
    if (token === '--all') {
      out.all = true
      continue
    }
    if (token === '--yes') {
      out.yes = true
      continue
    }
    if (token === '--manual') {
      out.manual = true
      continue
    }
    const reason = /^--reason=(.*)$/u.exec(token)
    if (reason) {
      out.reason = reason[1] ?? ''
      continue
    }
    const payload = /^--payload=(.*)$/u.exec(token)
    if (payload) {
      out.payload = payload[1] ?? ''
      continue
    }
    const json = /^--json=(.*)$/u.exec(token)
    if (json) {
      out.json = json[1] ?? ''
      continue
    }
    if (token.startsWith('--citekey=')) {
      if (sub !== 'export') return { error: '--citekey is valid only for export' }
      const strategy = /^--citekey=(legacy|better-bibtex|unicode)$/u.exec(token)?.[1]
      if (strategy === undefined) return { error: '--citekey must be legacy, better-bibtex, or unicode' }
      out.citekeyStrategy = strategy as CitekeyStrategy
      continue
    }
    const format = /^--format=(bibtex|ris|csl-json|zotero-csl|bbt-bibtex|gbt-7714|apa|ieee|citation-macro|citation-macro-word|both)$/u.exec(token)
    if (format) {
      const requestedFormat = format[1] as ExportFormat | 'both'
      if (requestedFormat === 'both') {
        if (hasExplicitFormat) return { error: '--format=both cannot be combined with other --format values' }
        out.format = 'both'
        out.formats = []
      } else {
        if (hasExplicitFormat && out.format === 'both') {
          return { error: '--format=both cannot be combined with other --format values' }
        }
        const formats = [...new Set([...out.formats, requestedFormat])]
        out.formats = formats
        out.format = formats[0] ?? requestedFormat
      }
      hasExplicitFormat = true
      continue
    }
    const citeText = /^--cite-text=(.*)$/u.exec(token)
    if (citeText) {
      if (sub !== 'export') return { error: '--cite-text is valid only for export' }
      out.citationText = decodeTextPayload(citeText[1] ?? '')
      continue
    }
    if (token === '--cite-text') {
      if (sub !== 'export') return { error: '--cite-text is valid only for export' }
      const value = tokens[tokenIndex + 1]
      if (value === undefined) return { error: '--cite-text needs a value' }
      out.citationText = decodeTextPayload(value)
      tokenIndex += 1
      continue
    }
    const outPath = /^--out=(.+)$/u.exec(token)
    if (outPath) {
      out.out = outPath[1] ?? ''
      continue
    }
    const limit = /^--limit=(\d+)$/u.exec(token)
    if (limit) {
      out.limit = Number(limit[1])
      continue
    }
    const editId = /^--id=(.+)$/u.exec(token)
    if (editId) {
      out.targets = [editId[1] ?? '']
      targets.push(editId[1] ?? '')
      continue
    }
    const ids = /^--ids=(.*)$/u.exec(token)
    if (ids) {
      const decoded = decodeIdsPayload(ids[1] ?? '')
      if (!Array.isArray(decoded)) return decoded
      out.ids = decoded
      continue
    }
    if (token.startsWith('--')) return { error: `unknown option "${token}"` }
    if (sub === 'remove') {
      targets.push(token)
      continue
    }
    if (sub === 'save' && out.json === '') {
      out.json = token
      continue
    }
    return { error: `unexpected argument "${token}"` }
  }
  out.targets = targets

  if (sub === 'settings') {
    if (tokens.length === 0) return out
    if (tokens.length !== 1 || !tokens[0]?.startsWith('--payload=') || out.payload === '') {
      return { error: 'settings takes no arguments or one --payload=<base64url(json)>' }
    }
    return out
  }

  if (sub === 'audit') {
    if (out.noUncited && !out.hasText) return { error: '--no-uncited requires --text' }
    if (
      out.payload !== '' || out.json !== '' || out.format !== 'both' || out.formats.length > 0 || out.out !== '' ||
      out.quarantine || out.includeQuarantine || out.chooseDir || out.dirChoose || out.dirClear || out.dirPath !== '' ||
      out.targets.length > 0 || out.ids.length > 0 || out.all || out.yes || out.manual || out.reason !== ''
    ) {
      return { error: 'audit takes only --text, --no-uncited, --json and --locale=zh|en' }
    }
    return out
  }
  if (out.hasText || out.noUncited || out.jsonOutput || out.locale !== 'zh') {
    return { error: '--text, --no-uncited, --json and --locale are valid only for audit' }
  }

  if (sub === 'save' && out.payload === '' && out.json === '') {
    return { error: 'save needs a JSON payload (--payload=<base64url> or --json=<json>)' }
  }
  if (sub === 'export' && out.out !== '' && out.formats.length > 1) {
    return { error: '--out cannot be combined with multiple --format values' }
  }
  if (sub === 'export' && out.format === 'both' && out.out !== '') {
    return { error: '--out needs a single --format; both formats write two files' }
  }
  if (sub === 'export' && out.citationText !== '') {
    const requested = formatsForExport({ format: out.format, formats: out.formats })
    const orderAware = requested.some((format) =>
      format === 'gbt-7714'
      || format === 'apa'
      || format === 'ieee'
      || format === 'citation-macro'
      || format === 'citation-macro-word')
    if (!orderAware) {
      return { error: '--cite-text needs a reference-list or citation-macro format' }
    }
  }
  if (out.chooseDir && sub !== 'export') return { error: '--choose-dir is valid only for export' }
  if (out.chooseDir && out.out !== '') return { error: '--choose-dir cannot be combined with --out' }
  if (out.ids.length > 0 && sub !== 'export' && sub !== 'edit' && sub !== 'promote') {
    return { error: '--ids is valid only for export, edit or promote' }
  }
  if (out.ids.length > 0 && out.all) return { error: '--ids cannot be combined with --all' }
  if ((out.dirChoose || out.dirClear || out.dirPath !== '') && sub !== 'dir') {
    return { error: '--choose, --set and --clear are valid only for dir' }
  }
  if (sub === 'dir') {
    const modes = [out.dirChoose, out.dirClear, out.dirPath !== ''].filter(Boolean).length
    if (modes > 1) return { error: 'dir takes only one of --choose, --set or --clear' }
    if (
      out.all ||
      out.ids.length > 0 ||
      targets.length > 0 ||
      out.payload !== '' ||
      out.json !== '' ||
      out.out !== '' ||
      out.chooseDir ||
      out.quarantine ||
      out.includeQuarantine ||
      out.yes
    ) {
      return { error: 'dir takes only --set, --choose or --clear' }
    }
    return out
  }
  if (sub === 'remove') {
    if (out.all && targets.length > 0) return { error: '--all cannot be combined with explicit ids' }
    if (!out.all && targets.length === 0) return { error: 'remove needs at least one id, DOI or arXiv id (or --all --yes)' }
    if (out.all && !out.yes) return { error: 'remove --all deletes every entry; add --yes to confirm' }
    return out
  }
  if (sub === 'edit') {
    const chosen = targets.length > 0 ? targets : [...out.ids]
    if (chosen.length !== 1) return { error: 'edit needs exactly one reference id (--id=<id> or --ids=<payload>)' }
    if (out.payload === '') return { error: 'edit needs --payload=<base64url(json)> with the fields to change' }
    if (out.all || out.quarantine) return { error: 'edit takes a single reference; no --all or --quarantine' }
    out.targets = chosen
    return out
  }
  if (sub === 'enrich') {
    if (out.all || out.ids.length > 0 || targets.length > 0 || out.payload !== '' || out.out !== '' || out.chooseDir) {
      return { error: 'enrich takes no arguments besides --quarantine' }
    }
    return out
  }
  if (sub === 'promote') {
    if (out.manual !== (out.reason !== '')) {
      return { error: 'promote --manual requires a non-empty --reason=<text>; --reason is valid only with --manual' }
    }
    if (out.all || targets.length > 0 || out.payload !== '' || out.json !== '' || out.out !== '' || out.quarantine || out.includeQuarantine || out.yes) {
      return { error: 'promote takes only --ids, --manual and --reason=<text>' }
    }
    return out
  }
  if (out.manual || out.reason !== '') return { error: '--manual and --reason are valid only for promote' }
  if (out.yes) return { error: '--yes is valid only for remove --all' }
  if (out.all && sub !== 'export') return { error: '--all is valid only for export or remove' }
  if (out.limit < 1 || out.limit > 500) return { error: '--limit must be between 1 and 500' }
  return out
}

export interface DirectoryPickerControllerLike {
  pick(signal: AbortSignal): Promise<string | null>
}

export interface FsTargetLike {
  readonly displayPath: string
}

/** The host's per-call sandbox fence: same permission mode, explicit workspace root. */
export interface SandboxPolicyLike {
  readonly mode: 'read-only' | 'workspace-write' | 'danger-full-access'
  readonly workspaceRoot: string
}

export interface HostFsLike {
  resolve(path: string, opts?: { readonly cwd?: string; readonly signal?: AbortSignal }): Promise<FsTargetLike>
  stat(target: FsTargetLike, signal?: AbortSignal): Promise<{ readonly type: 'file' | 'directory' | 'other' } | undefined>
  processPath(target: FsTargetLike): string
  /** Canonical containment check; both targets must come from this provider. */
  contains?(parent: FsTargetLike, child: FsTargetLike): boolean
  writeText(
    target: FsTargetLike,
    content: string,
    expected: { readonly kind: 'createIfAbsent' },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxPolicyLike,
  ): Promise<unknown>
}

export interface StoreCommandDeps {
  /** Workspace root; every default path stays inside it. */
  readonly workspace: string
  readonly verify?: ((ref: StoredReference) => Promise<VerificationReport>) | undefined
  readonly allowManualConfirm?: boolean | undefined
  /** When true, saves skip registry verification and persist as manual. */
  readonly privateMode?: boolean | undefined
  readonly now?: (() => string) | undefined
  readonly directoryPicker?: DirectoryPickerControllerLike | undefined
  readonly fs?: HostFsLike | undefined
  readonly signal?: AbortSignal | undefined
  /**
   * Registry lookup used by `/refs enrich` to backfill entries that were stored
   * before the bibliographic fields were parsed (or captured from a bare DOI).
   */
  readonly resolveIdentifiers?:
    | ((doi: string, arxivId: string, pmid: string, pmcid: string, reportNumber: string, isbn: string, url: string) => Promise<SourceRecord | undefined>)
    | undefined
}

export interface StoreCommandResult {
  readonly kind: 'success' | 'error'
  readonly text: string
}

export function verificationClaimOf(ref: StoredReference): VerificationClaim {
  return {
    title: ref.title,
    ...(ref.alternateTitles === undefined ? {} : { alternateTitles: ref.alternateTitles }),
    ...(ref.alternateAuthors === undefined ? {} : { alternateAuthors: ref.alternateAuthors }),
    authors: ref.authors.map((author) => author.family ?? author.literal ?? '').filter((name) => name !== ''),
    year: ref.year,
    doi: ref.identifiers.doi,
    arxivId: ref.identifiers.arxiv,
    isbn: ref.identifiers.isbn,
    reportNumber: ref.identifiers.reportNumber,
    pmid: ref.identifiers.pmid,
    pmcid: ref.identifiers.pmcid,
  }
}

function reportReasons(report: VerificationReport): readonly string[] {
  return Array.isArray(report.reasons)
    ? report.reasons.filter((reason): reason is string => typeof reason === 'string')
    : []
}

function verificationOf(ref: StoredReference, report: VerificationReport, now: string): RefVerification {
  const reasons = reportReasons(report)
  const titleScore = report.title?.score
  const firstAuthorPass = report.firstAuthor?.pass
  const sources = Array.isArray(report.sources) ? report.sources : []
  return {
    status: report.status,
    checkedAt: now,
    ...(typeof report.passed === 'number' ? { passed: report.passed } : {}),
    checks: {
      ...(typeof titleScore === 'number' ? { title: titleScore >= 0 ? titleScore : 0 } : {}),
      ...(typeof firstAuthorPass === 'boolean' ? { firstAuthor: firstAuthorPass } : {}),
    },
    sources,
    reasons,
    ...(report.partial ? { note: 'partial: at least one source errored or timed out' } : {}),
  }
}

const REVERIFICATION_REASON_PREFIX = 'refkeeper-latest-verification-reasons:'

async function refreshFailedQuarantineVerifications(
  workspace: string,
  failures: readonly { readonly reference: StoredReference; readonly report: VerificationReport }[],
  now: string,
): Promise<void> {
  if (failures.length === 0) return
  const reportsById = new Map(failures.map(({ reference, report }) => [reference.id, report]))
  await withStoreLock(storePaths(workspace).dir, async () => {
    const quarantine = await loadQuarantine(workspace, { now })
    let changed = false
    const entries = quarantine.entries.map((reference) => {
      const report = reportsById.get(reference.id)
      if (report === undefined) return reference
      changed = true
      const verification = verificationOf(reference, report, now)
      const reasons = reportReasons(report)
      const detail = reasons.length > 0 ? reasons.join('; ') : `status ${report.status}`
      const note =
        verification.note === undefined
          ? `re-verification failed: ${detail}`
          : `${verification.note}; re-verification failed: ${detail}`
      return { ...reference, verification: { ...verification, note } }
    })
    if (changed) await writeQuarantine(workspace, { ...quarantine, entries })
  })
}

async function batchWithLatestVerificationReasons(
  workspace: string,
  failures: readonly { readonly reference: StoredReference; readonly report: VerificationReport }[],
): Promise<string | undefined> {
  if (failures.length === 0) return undefined
  const batch = await readBatch(workspace)
  if (batch === undefined) return undefined
  const reasonsById = new Map(
    failures.map(({ reference, report }) => {
      const reasons = reportReasons(report)
      return [reference.id, reasons.length > 0 ? reasons.join('; ') : `status ${report.status}`]
    }),
  )
  let changed = false
  const entries = batch.entries.map((entry) => {
    if (entry.id === undefined) return entry
    const reason = reasonsById.get(entry.id)
    if (reason === undefined) return entry
    changed = true
    return { ...entry, reason: `${REVERIFICATION_REASON_PREFIX}${reason}` }
  })
  return changed ? encodeBatch({ ...batch, entries }) : undefined
}

function insideWorkspace(workspace: string, target: string): string {
  const root = resolve(workspace)
  const full = resolve(root, target)
  if (full !== root && !full.startsWith(root + sep)) {
    throw new StoreError('invalid-reference', `refusing to write outside the workspace: ${target}`)
  }
  return full
}

function stamp(now: string): string {
  const date = new Date(now)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${String(date.getUTCFullYear())}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}`
}

function buildReference(
  payload: unknown,
  deps: StoreCommandDeps,
  now: string,
): StoredReference {
  const base = coerceReference(payload, now)
  if (!base) {
    throw new StoreError('invalid-reference', 'payload needs at least a non-empty `title`')
  }
  const provenance = {
    ...base.provenance,
    trigger: base.provenance.trigger ?? ('command' as const),
    capturedAt: base.provenance.capturedAt || now,
  }
  return { ...base, id: referenceId(base), provenance, addedAt: base.addedAt || now, updatedAt: now }
}

export interface SaveResult extends StoreCommandResult {
  readonly status?: StoredVerificationStatus
  readonly id?: string
  readonly quarantined?: boolean
  readonly count?: number
  /** Why nothing was written, when the work was already present. */
  readonly reason?: string
  /** The record as written, so callers can mirror its fields (panel snapshots). */
  readonly reference?: StoredReference
}

/** Verify then persist one payload. Shared by `/refs save` and `ref_save`. */
export async function saveFromPayload(
  payload: unknown,
  deps: StoreCommandDeps,
): Promise<SaveResult> {
  const now = deps.now?.() ?? new Date().toISOString()

  let ref: StoredReference
  try {
    ref = buildReference(payload, deps, now)
  } catch (error) {
    return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
  }

  let report: VerificationReport | undefined
  if (deps.verify && deps.privateMode !== true) {
    report = await deps.verify(ref)
  }
  const status = report?.status ?? (deps.allowManualConfirm ? 'manual' : undefined)
  if (status === undefined) {
    return {
      kind: 'error',
      text: 'no verifier available on this host: pass --verify support, or enable manual confirmation (default off).',
    }
  }

  const verification: RefVerification =
    report !== undefined
      ? verificationOf(ref, report, now)
      : {
          status: 'manual',
          checkedAt: now,
          note: deps.privateMode === true
            ? 'stored without registry verification (private mode; not verified)'
            : 'stored without registry verification (manual confirmation)',
        }
  const stored: StoredReference = { ...ref, verification }

  const accepted = verification.status === 'verified' || verification.status === 'manual'
  try {
    if (accepted) {
      const outcome = await saveReference(deps.workspace, stored, { now })
      return {
        kind: 'success',
        status: verification.status,
        id: stored.id,
        quarantined: false,
        reference: stored,
        count: outcome.state.references.length,
        text: [
          `${outcome.replaced ? 'updated' : 'saved'} ${stored.id} → refs/refs.json`,
          `verification: ${verification.status}${verification.passed !== undefined ? ` ${String(verification.passed)}/3` : ''}`,
          ...(deps.privateMode === true ? ['not verified: private mode prevented registry requests.'] : []),
          `library: ${String(outcome.state.references.length)} reference(s)`,
        ].join('\n'),
      }
    }
    const next = await saveQuarantined(deps.workspace, stored, { now })
    if (!next.stored) {
      // The same work is already in the library under another id (often after a
      // manual confirmation). Reporting success keeps the batch from claiming a
      // ⚠ copy that does not exist on disk.
      return {
        kind: 'success',
        status: verification.status,
        id: stored.id,
        quarantined: false,
        reference: stored,
        reason: 'already in the library',
        count: next.state.entries.length,
        text: [
          `already in the library ${stored.id}; nothing added to refs/quarantine.json`,
          `verification: ${verification.status}${verification.passed !== undefined ? ` ${String(verification.passed)}/3` : ''}`,
          ...(deps.privateMode === true ? ['not verified: private mode prevented registry requests.'] : []),
          'This work is in refs/refs.json under an equivalent identity, so no ⚠ copy was created.',
        ].join('\n'),
      }
    }
    return {
      kind: 'success',
      status: verification.status,
      id: stored.id,
      quarantined: true,
      reference: stored,
      count: next.state.entries.length,
      text: [
        `⚠ quarantined ${stored.id} → refs/quarantine.json`,
        `verification: ${verification.status}${verification.passed !== undefined ? ` ${String(verification.passed)}/3` : ''}${verification.reasons && verification.reasons.length > 0 ? ` · ${verification.reasons.join(', ')}` : ''}`,
        KEPT_OUT,
        `quarantine: ${String(next.state.entries.length)} entr${next.state.entries.length === 1 ? 'y' : 'ies'}`,
      ].join('\n'),
    }
  } catch (error) {
    return { kind: 'error', text: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }
}

const KEPT_OUT = 'Kept out of the main table; it is not exported unless you pass --include-quarantine.'

/** Decode the base64url payload written by the composer panel. */
export function decodePayload(encoded: string): string {
  const base64 = encoded.replace(/-/gu, '+').replace(/_/gu, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  return Buffer.from(padded, 'base64').toString('utf8')
}

async function runSave(parsed: ParsedStoreCommand, deps: StoreCommandDeps): Promise<StoreCommandResult> {
  let payload: unknown
  try {
    payload = JSON.parse(parsed.payload === '' ? parsed.json : decodePayload(parsed.payload)) as unknown
  } catch (error) {
    return {
      kind: 'error',
      text: `save payload is not JSON: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  return await saveFromPayload(payload, deps)
}

interface ExportScope {
  /** References the export should contain. */
  readonly refs: readonly StoredReference[]
  /** How many references the library holds, for the "N of M" line. */
  readonly total: number
  readonly quarantined: number
  readonly duplicates: number
  /** Human description of what was selected. */
  readonly label: string
}

/**
 * Default export scope: the references the last capture actually stored.
 *
 * Exporting the whole library by default is what made "capture 3, export 29"
 * look like a bug. `--all` restores the old behaviour, and an absent, stale or
 * empty batch falls back to the library with an explicit label so the output
 * never silently claims to be a capture.
 */
/** Persisted panel settings; kept beside the reference store. */
export interface StoreSettings {
  /** Absolute folder `/refs export` writes into when no `--out` is given. */
  readonly defaultExportDir?: string
  readonly registryBaseUrls?: RegistrySettings['registryBaseUrls']
  readonly mailto?: string
  readonly privateMode?: boolean
  readonly citekeyStrategy?: CitekeyStrategy
}

interface StoreSettingsState {
  readonly settings: StoreSettings
  readonly registry: NormalizedRegistrySettings
}

function settingsPath(workspace: string): string {
  return join(storePaths(workspace).dir, 'settings.json')
}

async function readSettingsState(workspace: string): Promise<StoreSettingsState> {
  let text: string
  try {
    text = await readFile(settingsPath(workspace), 'utf8')
  } catch (error) {
    const missing = typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
    const defaults = normalizeRegistrySettings({})
    return missing
      ? { settings: {}, registry: defaults }
      : { settings: {}, registry: { ...defaults, warnings: ['settings-read-error'] } }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    const defaults = normalizeRegistrySettings({})
    return { settings: {}, registry: { ...defaults, warnings: ['invalid-settings-json'] } }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    const defaults = normalizeRegistrySettings({})
    return { settings: {}, registry: { ...defaults, warnings: ['invalid-settings-shape'] } }
  }
  const record = parsed as Record<string, unknown>
  const normalized = normalizeRegistrySettings(record)
  const dir = record.defaultExportDir
  return {
    settings: {
      ...(typeof dir === 'string' && dir !== '' ? { defaultExportDir: dir } : {}),
      ...(Object.prototype.hasOwnProperty.call(record, 'registryBaseUrls')
        ? { registryBaseUrls: normalized.settings.registryBaseUrls }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(record, 'mailto')
        ? { mailto: normalized.settings.mailto }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(record, 'privateMode')
        ? { privateMode: normalized.settings.privateMode }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(record, 'citekeyStrategy')
        ? { citekeyStrategy: normalized.settings.citekeyStrategy }
        : {}),
    },
    registry: normalized,
  }
}

async function readSettings(workspace: string): Promise<StoreSettings> {
  return (await readSettingsState(workspace)).settings
}

/** Load persisted settings for an MCP/export entrypoint without loading references. */
export async function readStoreSettings(libraryDir: string): Promise<StoreSettings> {
  const state = await readSettingsState(libraryDir)
  return state.settings
}

export async function readRegistrySettings(workspace: string): Promise<NormalizedRegistrySettings> {
  return (await readSettingsState(workspace)).registry
}

function registrySettingsText(snapshot: NormalizedRegistrySettings): string[] {
  return [
    snapshot.settings.privateMode
      ? 'private mode: enabled; registry requests are disabled, and captures are manual/not verified.'
      : 'private mode: disabled; verification may contact the configured registries.',
    `mailto: ${snapshot.settings.mailto || '(not set)'}`,
    `citekey strategy: ${snapshot.settings.citekeyStrategy}`,
    ...REGISTRY_IDS.map((id: RegistryId) =>
      `${id}: ${snapshot.settings.registryBaseUrls[id]} (${snapshot.customRegistryIds.includes(id) ? 'custom' : 'default'})`,
    ),
    ...snapshot.warnings.map((warning) => `warning: ${warning}; invalid values were ignored.`),
  ]
}

async function runRegistrySettingsCommand(payload: string, workspace: string): Promise<StoreCommandResult> {
  const current = await readSettingsState(workspace)
  let input: Record<string, unknown> = {}
  if (payload !== '') {
    try {
      const decoded: unknown = JSON.parse(decodePayload(payload))
      if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
        return { kind: 'error', text: 'settings payload must be a JSON object' }
      }
      input = decoded as Record<string, unknown>
    } catch {
      return { kind: 'error', text: 'settings payload is not valid base64url-encoded JSON' }
    }
  }

  const inputHas = (key: string) => Object.prototype.hasOwnProperty.call(input, key)
  const rawBases = input.registryBaseUrls
  const inputBases = typeof rawBases === 'object' && rawBases !== null && !Array.isArray(rawBases)
    ? rawBases as Record<string, unknown>
    : {}
  const warnings = [...current.registry.warnings]
  if (inputHas('registryBaseUrls') && (typeof rawBases !== 'object' || rawBases === null || Array.isArray(rawBases))) {
    warnings.push('invalid-registry-base-urls')
  }
  const normalized = normalizeRegistrySettings({
    registryBaseUrls: { ...current.registry.settings.registryBaseUrls, ...inputBases },
    mailto: inputHas('mailto') ? input.mailto : current.registry.settings.mailto,
    privateMode: inputHas('privateMode') ? input.privateMode : current.registry.settings.privateMode,
    citekeyStrategy: inputHas('citekeyStrategy') ? input.citekeyStrategy : current.registry.settings.citekeyStrategy,
  })
  const snapshot: NormalizedRegistrySettings = {
    ...normalized,
    warnings: [...new Set([...warnings, ...normalized.warnings])],
  }

  if (payload !== '') {
    await writeSettings(workspace, {
      ...current.settings,
      ...normalized.settings,
    })
  }

  return {
    kind: 'success',
    text: [
      payload === '' ? 'registry settings loaded.' : 'registry settings saved.',
      ...registrySettingsText(snapshot),
      encodeRegistrySettings(snapshot),
    ].join('\n'),
  }
}

function withoutDefaultExportDir(settings: StoreSettings): StoreSettings {
  return {
    ...(settings.registryBaseUrls === undefined ? {} : { registryBaseUrls: settings.registryBaseUrls }),
    ...(settings.mailto === undefined ? {} : { mailto: settings.mailto }),
    ...(settings.privateMode === undefined ? {} : { privateMode: settings.privateMode }),
    ...(settings.citekeyStrategy === undefined ? {} : { citekeyStrategy: settings.citekeyStrategy }),
  }
}

async function writeSettings(workspace: string, settings: StoreSettings): Promise<void> {
  await mkdir(storePaths(workspace).dir, { recursive: true })
  await writeFileAtomic(settingsPath(workspace), `${JSON.stringify(settings, null, 2)}\n`)
}

async function resolveExportScope(
  workspace: string,
  includeQuarantine: boolean,
  all: boolean,
  now: string,
  ids: readonly string[] = [],
): Promise<ExportScope> {
  const main = [...(await loadStore(workspace, { now })).state.references]
  const quarantine = await loadQuarantine(workspace, { now })
  const dedupe = (items: readonly StoredReference[]) => {
    const seen = new Set<string>()
    const kept: StoredReference[] = []
    let duplicates = 0
    for (const ref of items) {
      const key = referenceIdentityKey(ref)
      if (seen.has(key)) { duplicates += 1; continue }
      seen.add(key); kept.push(ref)
    }
    return { refs: kept, duplicates }
  }
  if (ids.length > 0) {
    const wanted = new Set(ids)
    const rawPool = [...main, ...quarantine.entries]
    const selectedKeys = new Set(rawPool.filter((ref) => wanted.has(ref.id)).map(referenceIdentityKey))
    const pool = dedupe(rawPool).refs
    const refs = pool.filter((ref) => selectedKeys.has(referenceIdentityKey(ref)))
    const quarantined = refs.filter((ref) => quarantine.entries.some((entry) => entry.id === ref.id)).length
    return { refs, total: pool.length, quarantined, duplicates: main.length + quarantine.entries.length - pool.length, label: 'your selection' }
  }

  const merged = includeQuarantine ? [...main, ...quarantine.entries] : main
  const { refs: uniqueRefs, duplicates } = dedupe(merged)
  let refs = uniqueRefs
  const quarantined = refs.filter((ref) => quarantine.entries.some((entry) => entry.id === ref.id)).length
  const total = refs.length
  if (all) return { refs, total, quarantined, duplicates, label: 'whole library' }

  const batch: CaptureBatch | undefined = await readBatch(workspace)
  if (batch === undefined) {
    return { refs, total, quarantined, duplicates, label: 'whole library (no capture recorded yet)' }
  }
  const selected = new Set(exportableOf(batch, includeQuarantine))
  const picked = refs.filter((ref) => selected.has(ref.id))
  if (picked.length === 0) {
    return { refs: [], total, quarantined, duplicates, label: 'the last capture stored nothing exportable; use --all to export the library' }
  }
  return { refs: picked, total, quarantined, duplicates, label: 'the last capture' }
}

export interface ExportOptions {
  readonly format: ExportFormat | 'both'
  readonly formats?: readonly ExportFormat[]
  readonly citekeyStrategy?: CitekeyStrategy
  readonly out?: string
  readonly includeQuarantine?: boolean
  /** Exactly these references (panel tick-boxes); overrides the batch scope. */
  readonly ids?: readonly string[]
  /** Export the whole library instead of the last capture batch. */
  readonly all?: boolean
  /** Manuscript body; its identifiers decide the numbering order. */
  readonly citationText?: string
}

function formatsForExport(options: Pick<ExportOptions, 'format' | 'formats'>): ExportFormat[] {
  return options.formats !== undefined && options.formats.length > 0
    ? [...options.formats]
    : options.format === 'both'
      ? ['bibtex', 'ris']
      : [options.format]
}

function citekeyStrategyForExport(
  options: Pick<ExportOptions, 'citekeyStrategy'>,
  format: ExportFormat,
  savedStrategy: CitekeyStrategy | undefined,
): CitekeyStrategy {
  const formatDefault = format === 'citation-macro' || format === 'citation-macro-word' || format === 'zotero-csl'
    ? 'unicode'
    : 'legacy'
  return options.citekeyStrategy ?? savedStrategy ?? formatDefault
}

/**
 * Two exports inside the same minute would otherwise write the same
 * `refs-<stamp>.bib`, and the sandbox refuses to replace a file it was not
 * asked to overwrite. Number the later ones instead of failing.
 */
function freeName(dir: string, stem: string, ext: string, taken: (path: string) => boolean): string {
 for (let n = 1; n <= 99; n += 1) {
    const path = join(dir, n === 1 ? `${stem}.${ext}` : `${stem}-${String(n)}.${ext}`)
    if (!taken(path)) return path
  }
  return join(dir, `${stem}-${String(Date.now())}.${ext}`)
}

/**
 * The sandbox refuses to replace an existing file unless the caller read it
 * first; a same-minute second export trips exactly that error.
 */
function isOverwriteRefusal(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /cannot overwrite existing|already exists|EEXIST/i.test(message)
}

/** Render and write the library. Shared by `/refs export` and `ref_export`. */
export async function exportLibrary(
  options: ExportOptions,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  const parsed = {
    format: options.format,
    out: options.out ?? '',
    includeQuarantine: options.includeQuarantine ?? false,
    citationText: options.citationText ?? '',
  }
  const now = deps.now?.() ?? new Date().toISOString()
  const settings = await readStoreSettings(deps.workspace)
  if (parsed.out === '' && deps.fs !== undefined) {
    if (settings.defaultExportDir !== undefined) {
      // The folder chosen in the panel wins over refs/exports/, so both export
      // buttons always land where the user last pointed them.
      return await exportToChosenDirectory(
        {
          format: options.format,
          formats: options.formats,
          citekeyStrategy: options.citekeyStrategy,
          includeQuarantine: parsed.includeQuarantine,
          all: options.all ?? false,
          ids: options.ids ?? [],
          citationText: parsed.citationText,
        },
        deps,
        settings.defaultExportDir,
      )
    }
  }
  const paths = storePaths(deps.workspace)
  const scope = await resolveExportScope(
    deps.workspace,
    parsed.includeQuarantine,
    options.all ?? false,
    now,
    options.ids ?? [],
  )
  const refs = [...scope.refs]
  const quarantined = scope.quarantined
  if (refs.length === 0) {
    // An empty *scope* is not an empty library: the last capture may have stored
    // nothing that is still here. Say which one it is, because "library is empty"
    // sends the user looking for a bug that is not there.
    if (scope.label.startsWith('the last capture stored nothing exportable')) {
      return {
        kind: 'success',
        text: 'nothing from the last capture is still in the library, so there is nothing to export for it; `/refs export --all` writes the whole library.',
      }
    }
    // Nothing to export is a normal state, not a failure: capture only produces
    // candidates, so an empty library is the expected first-run outcome.
    return {
      kind: 'success',
      text: parsed.includeQuarantine
        ? 'library and quarantine are empty — nothing to export yet.'
        : 'library is empty — nothing to export yet. Capture references (panel 捕获文献, or the model\'s ref_save); ⚠ entries need --include-quarantine.',
    }
  }

  const formats = formatsForExport({ format: parsed.format, formats: options.formats })
  const written: string[] = []
  const stem = `refs-${stamp(now)}`
  for (const format of formats) {
    const target =
      parsed.out !== ''
        ? parsed.out
        : freeName(join('refs', 'exports'), stem, EXPORT_EXTENSIONS[format], (candidate) =>
            existsSync(insideWorkspace(deps.workspace, candidate)),
          )
    const full = insideWorkspace(deps.workspace, target)
    const text = renderExport(format, refs, citekeyStrategyForExport(options, format, settings.citekeyStrategy), {
      citationText: parsed.citationText,
    })
    await writeFileAtomic(full, text)
    written.push(`${full} (${String(Buffer.byteLength(text, 'utf8'))} B)`)
  }
  return {
    kind: 'success',
    text: [
      `exported ${String(refs.length)} of ${String(scope.total)} reference(s) — ${scope.label}${quarantined > 0 ? `, including ${String(quarantined)} quarantined` : ''}`,
      ...(scope.duplicates > 0 ? [`${String(scope.duplicates)} duplicate(s) skipped`] : []),
      ...(scope.label === 'the last capture' ? ['  (the whole library is `/refs export --all`)'] : []),
      ...written.map((line) => `  ${line}`),
    ].join('\n'),
  }
}

async function exportToChosenDirectory(
  options: Pick<ExportOptions, 'format' | 'formats' | 'citekeyStrategy' | 'includeQuarantine' | 'all' | 'ids' | 'citationText'>,
  deps: StoreCommandDeps,
  presetDirectory?: string,
): Promise<StoreCommandResult> {
  const picker = deps.directoryPicker
  const fs = deps.fs
  if (fs === undefined || (presetDirectory === undefined && picker === undefined)) {
    return {
      kind: 'error',
      text: 'Choosing an export directory is unavailable on this host (directory picker or sandboxed filesystem service is missing). No files were written.',
    }
  }

  const signal = deps.signal ?? new AbortController().signal
  const now = deps.now?.() ?? new Date().toISOString()
  const settings = await readStoreSettings(deps.workspace)
  const scope = await resolveExportScope(
    deps.workspace,
    options.includeQuarantine ?? false,
    options.all ?? false,
    now,
    options.ids ?? [],
  )
  const refs = [...scope.refs]
  const quarantined = scope.quarantined
  if (refs.length === 0) {
    if (scope.label.startsWith('the last capture stored nothing exportable')) {
      return {
        kind: 'success',
        text: 'nothing from the last capture is still in the library, so there is nothing to export for it; `/refs export --all` writes the whole library.',
      }
    }
    return {
      kind: 'success',
      text: options.includeQuarantine
        ? 'library and quarantine are empty — nothing to export yet.'
        : 'library is empty — nothing to export yet. Save a reference first; ⚠ entries need --include-quarantine.',
    }
  }

  let selectedPath: string | null
  if (presetDirectory !== undefined) {
    selectedPath = presetDirectory
  } else {
    try {
      selectedPath = await picker!.pick(signal)
    } catch (error) {
      return { kind: 'error', text: `directory picker failed: ${error instanceof Error ? error.message : String(error)}` }
    }
    if (selectedPath === null) return { kind: 'success', text: 'export cancelled; no files were written.' }
  }

  const formats = formatsForExport(options)
  const written: string[] = []
  const failures: string[] = []
  try {
    const directoryTarget = await fs.resolve(selectedPath, { signal })
    const directoryInfo = await fs.stat(directoryTarget, signal)
    if (directoryInfo?.type !== 'directory') {
      return { kind: 'error', text: 'The selected path is not an accessible directory; no files were written.' }
    }
    const canonicalDirectory = fs.processPath(directoryTarget)
    if (fs.contains !== undefined) {
      // A picked folder outside the session workspace cannot be written under
      // workspace-write, so say so before attempting (and failing) per file.
      const workspaceTarget = await fs.resolve(deps.workspace, { signal })
      if (!fs.contains(workspaceTarget, directoryTarget)) {
        return {
          kind: 'error',
          text: [
            'the selected folder is outside this session\'s workspace, so the workspace-write sandbox refuses to write there. No files were written.',
            `  folder: ${canonicalDirectory}`,
            `  workspace: ${deps.workspace}`,
            'Choose a folder inside the workspace (the default target is `refs/exports/` in it), or reopen the session with a wider file policy.',
          ].join('\n'),
        }
      }
    }
    const sandboxPolicy: SandboxPolicyLike = { mode: 'workspace-write', workspaceRoot: deps.workspace }
    const stem = `refs-${stamp(now)}`
    for (const format of formats) {
      const extension = EXPORT_EXTENSIONS[format]
      const content = renderExport(format, refs, citekeyStrategyForExport(options, format, settings.citekeyStrategy), {
        citationText: options.citationText ?? '',
      })
      let written_ = ''
      // Two exports inside the same minute produce the same file name, and the
      // sandbox refuses to replace a file it was not asked to overwrite. Retry
      // with a numbered name instead of surfacing that as an export failure.
      for (let n = 1; n <= 20; n += 1) {
        const candidate = join(
          canonicalDirectory,
          n === 1 ? `${stem}.${extension}` : `${stem}-${String(n)}.${extension}`,
        )
        // A path-resolution failure is reported for this file and must not take
        // the files written before it with it.
        let filePath = candidate
        try {
          const fileTarget = await fs.resolve(candidate, { signal })
          filePath = fs.processPath(fileTarget)
          await fs.writeText(fileTarget, content, { kind: 'createIfAbsent' }, signal, sandboxPolicy)
          written_ = filePath
          break
        } catch (error) {
          if (!isOverwriteRefusal(error) || n === 20) {
            failures.push(`${filePath}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`)
            break
          }
        }
      }
      if (written_ !== '') written.push(written_)
    }
  } catch (error) {
    return {
      kind: 'error',
      text: `export failed: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}. No files were written.`,
    }
  }

  const lines = [
    `exported ${String(written.length)} of ${String(formats.length)} file(s) for ${String(refs.length)} of ${String(scope.total)} reference(s) — ${scope.label}${quarantined > 0 ? `, including ${String(quarantined)} quarantined` : ''}`,
    // Name the destination: an export that quietly lands somewhere unexpected
    // is indistinguishable from an export that never ran.
    `  into ${fs.processPath(await fs.resolve(selectedPath, { signal }))}`,
    ...written.map((path) => `  ${path}`),
    ...failures.map((failure) => `  failed: ${failure}`),
    ...(failures.some((failure) => /denied|sandbox|workspace-write/i.test(failure))
      ? [`  hint: the sandbox only writes inside the session workspace (${deps.workspace}); pick a folder inside it.`]
      : []),
  ]
  return { kind: failures.length === 0 ? 'success' : 'error', text: lines.join('\n') }
}

export interface DirectoryOptions {
  /** Ask the host picker for the folder; the result is remembered. */
  readonly choose?: boolean
  /** Forget the remembered folder. */
  readonly clear?: boolean
  /** Remember this folder; the panel sends a typed or pasted path. */
  readonly path?: string
}

/**
 * Clean a typed or pasted folder path.
 *
 * Finder's "Copy as Pathname" yields quotes, dragging yields a `file://` URL,
 * and terminals hand out `~`; all three are folded to one absolute path.
 */
function normalizeDirInput(raw: string): string {
  let value = raw.trim()
  const quoted =
    (value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))
  if (quoted && value.length >= 2) value = value.slice(1, -1).trim()
  if (value.startsWith('file://')) {
    try {
      value = decodeURIComponent(new URL(value).pathname)
    } catch {
      value = value.slice('file://'.length)
    }
  }
  if (value === '~') value = homedir()
  else if (value.startsWith('~/')) value = join(homedir(), value.slice(2))
  if (value.length > 1) value = value.replace(/[\\/]+$/u, '')
  return value
}

/** Validate one folder and remember it as the export default. */
async function rememberDirectory(
  path: string,
  fs: NonNullable<StoreCommandDeps['fs']>,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  const signal = deps.signal ?? new AbortController().signal
  try {
    const target = await fs.resolve(path, { signal })
    const info = await fs.stat(target, signal)
    if (info?.type !== 'directory') {
      return {
        kind: 'error',
        text: [
          `\`${path}\` is not an accessible directory; nothing changed.`,
          'Paste an absolute folder path that already exists.',
        ].join('\n'),
      }
    }
    const canonical = fs.processPath(target)
    if (fs.contains !== undefined) {
      // Remembering a folder outside the workspace would make every later
      // export fail, so reject it here with the reason.
      const workspaceTarget = await fs.resolve(deps.workspace, { signal })
      if (!fs.contains(workspaceTarget, target)) {
        return {
          kind: 'error',
          text: [
            'that folder is outside this session\'s workspace, so the workspace-write sandbox cannot write there; nothing changed.',
            `  folder: ${canonical}`,
            `  workspace: ${deps.workspace}`,
            'Paste a folder inside the workspace.',
          ].join('\n'),
        }
      }
    }
    await writeSettings(deps.workspace, { ...(await readSettings(deps.workspace)), defaultExportDir: canonical })
    return {
      kind: 'success',
      text: [
        `default export folder: ${canonical}`,
        '`/refs export` writes here from now on; `/refs dir --clear` goes back to `refs/exports/`.',
        encodeDir({ dir: canonical }),
      ].join('\n'),
    }
  } catch (error) {
    return {
      kind: 'error',
      text: `could not use that folder: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}. Nothing changed.`,
    }
  }
}

/** `/refs dir`: read, choose or clear the folder exports default to. */
export async function setDefaultDirectory(
  options: DirectoryOptions,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  if (options.clear === true) {
    await writeSettings(deps.workspace, withoutDefaultExportDir(await readSettings(deps.workspace)))
    return {
      kind: 'success',
      text: [
        'default export folder cleared; exports go to `refs/exports/` in the session workspace.',
        encodeDir({ dir: null }),
      ].join('\n'),
    }
  }

  if (options.choose !== true && options.path === undefined) {
    const current = await readSettings(deps.workspace)
    const dir = current.defaultExportDir ?? null
    return {
      kind: 'success',
      text: [
        dir === null
          ? 'no default export folder; exports go to `refs/exports/` in the session workspace.'
          : `default export folder: ${dir}`,
        encodeDir({ dir }),
      ].join('\n'),
    }
  }

  const fs = deps.fs
  if (fs === undefined) {
    return {
      kind: 'error',
      text: 'Saving a folder needs the sandboxed filesystem service, which this host does not provide. Nothing changed.',
    }
  }

  if (options.path !== undefined) {
    const wanted = normalizeDirInput(options.path)
    if (wanted === '') {
      return { kind: 'error', text: 'The folder path is empty; nothing changed.' }
    }
    return await rememberDirectory(wanted, fs, deps)
  }

  const picker = deps.directoryPicker
  if (picker === undefined) {
    return {
      kind: 'error',
      text: 'Choosing a folder is unavailable on this host (directory picker service is missing). Nothing changed.',
    }
  }

  const signal = deps.signal ?? new AbortController().signal
  let picked: string | null
  try {
    picked = await picker.pick(signal)
  } catch (error) {
    return {
      kind: 'error',
      text: `directory picker failed: ${error instanceof Error ? error.message : String(error)}. Nothing changed.`,
    }
  }
  if (picked === null) return { kind: 'success', text: 'folder choice cancelled; nothing changed.' }
  return await rememberDirectory(picked, fs, deps)

}

export interface ListOptions {
  readonly limit?: number
  readonly quarantine?: boolean
}

/** Counts plus the first N entries; shared by `/refs list` and `ref_list`. */
export async function listLibrary(
  options: ListOptions,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  const parsed = {
    limit: options.limit ?? 10,
    quarantine: options.quarantine ?? false,
  }
  const now = deps.now?.() ?? new Date().toISOString()
  const store = (await loadStore(deps.workspace, { now })).state
  const quarantine = await loadQuarantine(deps.workspace, { now })
  const lines = [
    `refs/refs.json · ${String(store.references.length)} reference(s) · updated ${store.updatedAt}`,
    `refs/quarantine.json · ${String(quarantine.entries.length)} entr${quarantine.entries.length === 1 ? 'y' : 'ies'}`,
  ]
  const source = parsed.quarantine ? quarantine.entries : store.references
  const shown = source.slice(0, parsed.limit)
  if (shown.length > 0) lines.push('')
  for (const ref of shown) {
    const year = ref.year !== undefined ? String(ref.year) : 'n.d.'
    const container = ref.containerTitle ? ` · ${ref.containerTitle}` : ''
    lines.push(`- ${ref.id} | ${ref.type} | ${ref.title} (${year})${container}`)
  }
  if (source.length > shown.length) {
    lines.push(`… ${String(source.length - shown.length)} more (raise --limit to see them)`)
  }
  return { kind: 'success', text: lines.join('\n') }
}

export interface RemoveOptions {
  /** Reference ids, DOIs or arXiv ids; case-insensitive for DOIs. */
  readonly targets?: readonly string[]
  /** Delete every entry in the selected table. */
  readonly all?: boolean
  /** Operate on refs/quarantine.json instead of refs/refs.json. */
  readonly quarantine?: boolean
}

function normalizeTarget(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//u, '')
    .replace(/^doi:/u, '')
}

function matchesTarget(ref: StoredReference, normalized: string): boolean {
  if (ref.id.toLowerCase() === normalized) return true
  const doi = ref.identifiers.doi
  if (doi !== undefined && normalizeTarget(doi) === normalized) return true
  const arxiv = ref.identifiers.arxiv
  if (arxiv !== undefined && normalizeTarget(arxiv) === normalized) return true
  return false
}

/** Delete entries from the main table or the quarantine.
 *
 * Matching is by exact id, DOI or arXiv id — never by title — so a typo cannot
 * silently delete the wrong reference, and unknown targets are reported back
 * instead of being ignored. */
export async function removeReferences(
  options: RemoveOptions,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  const quarantine = options.quarantine === true
  const table = quarantine ? 'refs/quarantine.json' : 'refs/refs.json'
  const targets = (options.targets ?? []).map(normalizeTarget).filter((target) => target !== '')
  if (options.all !== true && targets.length === 0) {
    return { kind: 'error', text: `remove needs at least one id, DOI or arXiv id (or --all --yes)\n${STORE_USAGE}` }
  }

  return withStoreLock(storePaths(deps.workspace).dir, async () => {
    const now = deps.now?.() ?? new Date().toISOString()
    const before = quarantine
      ? (await loadQuarantine(deps.workspace, { now })).entries
      : (await loadStore(deps.workspace, { now })).state.references
    if (before.length === 0) {
      return { kind: 'success', text: `${table} is empty; nothing to remove` }
    }

    const kept =
      options.all === true ? [] : before.filter((ref) => !targets.some((target) => matchesTarget(ref, target)))
    const missing =
      options.all === true
        ? []
        : targets.filter((target) => !before.some((ref) => matchesTarget(ref, target)))
    const removed = before.length - kept.length
    if (removed === 0) {
      return {
        kind: 'error',
        text: `nothing matched in ${table}; nothing was changed   (${before.length} entr${before.length === 1 ? 'y' : 'ies'} kept)\nuse /refs list to copy exact ids`,
      }
    }

    // Removing from the main table must not leave a quarantine copy of the same
    // work behind: it would reappear under --include-quarantine as a "duplicate".
    const removedIdentities = new Set(
      before
        .filter((ref) => options.all === true || targets.some((target) => matchesTarget(ref, target)))
        .map((ref) => referenceIdentityKey(ref)),
    )
    let alsoDropped = 0
    if (quarantine) {
      await writeQuarantine(deps.workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: now, entries: kept })
    } else {
      await writeStore(deps.workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: now, references: kept })
      const stale = await loadQuarantine(deps.workspace, { now })
      const remaining = stale.entries.filter((ref) => !removedIdentities.has(referenceIdentityKey(ref)))
      alsoDropped = stale.entries.length - remaining.length
      if (alsoDropped > 0) {
        await writeQuarantine(deps.workspace, { schemaVersion: SCHEMA_VERSION, updatedAt: now, entries: remaining })
      }
    }

    const lines = [
      `removed ${String(removed)} of ${String(before.length)} entr${before.length === 1 ? 'y' : 'ies'} from ${table}`,
      `remaining: ${String(kept.length)}`,
      ...(missing.length > 0 ? [`unmatched: ${missing.join(', ')}`] : []),
      ...(alsoDropped > 0 ? [`also dropped ${String(alsoDropped)} quarantined duplicate(s) of the same work`] : []),
    ]
    return { kind: 'success', text: lines.join('\n') }
  })
}

export interface EditRequest {
  readonly id: string
  readonly patch: Record<string, unknown>
}

/** Map `"Family, Given"` display strings back onto stored author objects. */
function authorsFromStrings(values: readonly unknown[]): StoredReference['authors'] {
  const authors: { family?: string; given?: string; literal?: string; sequence: number }[] = []
  values.forEach((value, index) => {
    if (typeof value !== 'string') return
    const trimmed = value.trim()
    if (trimmed === '') return
    const [family, ...given] = trimmed.split(',')
    const head = (family ?? '').trim()
    const tail = given.join(',').trim()
    authors.push(tail === '' ? { literal: head, sequence: index } : { family: head, given: tail, sequence: index })
  })
  return authors
}

const EDITABLE_TEXT = [
  'containerTitle',
  'volume',
  'issue',
  'pages',
  'publisher',
  'publisherPlace',
  'language',
  'url',
] as const

/**
 * Correct one entry's metadata in place.
 *
 * Editing is not re-verification: the user is fixing what the registry (or the
 * capture) got wrong, so the record keeps its table and its verification status
 * and the exporters simply write the corrected fields.
 */
/**
 * Apply one patch to one record. Shared by the edit path so a duplicate copy in
 * the other table receives exactly the same correction.
 */
function applyPatch(
  current: StoredReference,
  patch: Record<string, unknown>,
  now: string,
): { next: StoredReference; changed: string[] } {
  const changed: string[] = []
  const next: { -readonly [K in keyof StoredReference]: StoredReference[K] } = { ...current }

  if (typeof patch['title'] === 'string' && patch['title'].trim() !== '') {
    next.title = patch['title'].trim()
    changed.push('title')
  }
  if (typeof patch['type'] === 'string' && patch['type'] !== '') {
    next.type = patch['type'] as StoredReference['type']
    changed.push('type')
  }
  if (typeof patch['year'] === 'number' && Number.isFinite(patch['year'])) {
    next.year = patch['year']
    changed.push('year')
  }
  for (const field of EDITABLE_TEXT) {
    if (typeof patch[field] === 'string') {
      next[field] = patch[field].trim() === '' ? undefined : patch[field].trim()
      changed.push(field)
    }
  }
  if (Array.isArray(patch['authors'])) {
    next.authors = authorsFromStrings(patch['authors'])
    changed.push('authors')
  }
  const identifiers = { ...current.identifiers }
  let identifiersChanged = false
  let doiOrArxivChanged = false
  if (typeof patch['doi'] === 'string') {
    const doi = patch['doi'].trim()
    identifiers.doi = doi === '' ? undefined : doi
    identifiersChanged = true
    doiOrArxivChanged = true
  }
  if (typeof patch['arxivId'] === 'string') {
    const arxiv = patch['arxivId'].trim()
    identifiers.arxiv = arxiv === '' ? undefined : arxiv
    identifiersChanged = true
    doiOrArxivChanged = true
  }
  if (typeof patch['pmid'] === 'string') {
    const pmid = patch['pmid'].replace(/\s+/gu, '')
    identifiers.pmid = pmid === '' ? undefined : pmid
    identifiersChanged = true
    changed.push('pmid')
  }
  if (typeof patch['pmcid'] === 'string') {
    const pmcid = patch['pmcid'].replace(/\s+/gu, '').toUpperCase()
    identifiers.pmcid = pmcid === '' ? undefined : pmcid
    identifiersChanged = true
    changed.push('pmcid')
  }
  if (identifiersChanged) next.identifiers = identifiers
  if (doiOrArxivChanged) changed.push('doi/arxiv')
  next.updatedAt = now
  return { next: { ...next }, changed }
}

/**
 * Correct one entry's metadata in place.
 *
 * Editing is not re-verification: the user is fixing what the registry (or the
 * capture) got wrong, so the record keeps its table and its verification status
 * and the exporters simply write the corrected fields.
 *
 * The same work may still exist in both tables (legacy data, or a capture that
 * failed once and succeeded later). The patch is applied to every copy sharing
 * the pre-edit identity, so fix/edit cannot leave the two tables disagreeing.
 */
export async function editReference(
  request: EditRequest,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  return withStoreLock(storePaths(deps.workspace).dir, async () => {
    const now = deps.now?.() ?? new Date().toISOString()
    const store = await loadStore(deps.workspace, { now })
    const quarantine = await loadQuarantine(deps.workspace, { now })
    const inMain = store.state.references.find((ref) => ref.id === request.id)
    const inQuarantine = quarantine.entries.find((ref) => ref.id === request.id)
    const current = inMain ?? inQuarantine
    if (current === undefined) {
      return { kind: 'error', text: `no reference with id "${request.id}" in either table` }
    }

    // Identity is read before the patch: correcting a DOI changes the key, and the
    // duplicate in the other table still carries the old one.
    const identityBefore = referenceIdentityKey(current)
    const applied = applyPatch(current, request.patch, now)
    if (applied.changed.length === 0) {
      return { kind: 'error', text: 'nothing to change: the payload carried no known field' }
    }
    const edited = applied.next
    let synced = 0

    if (inMain !== undefined) {
      const references = store.state.references.map((ref) => (ref.id === edited.id ? edited : ref))
      await writeStore(deps.workspace, { ...store.state, updatedAt: now, references })
      // Same identity means the same work, even when the two tables happen to hold
      // the same id (that is exactly the duplicate case this is here to fix).
      const dupes = quarantine.entries.filter((ref) => referenceIdentityKey(ref) === identityBefore)
      if (dupes.length > 0) {
        const entries = quarantine.entries.map((ref) =>
          referenceIdentityKey(ref) === identityBefore ? applyPatch(ref, request.patch, now).next : ref,
        )
        await writeQuarantine(deps.workspace, { ...quarantine, updatedAt: now, entries })
        synced = dupes.length
      }
    } else {
      const entries = quarantine.entries.map((ref) => (ref.id === edited.id ? edited : ref))
      await writeQuarantine(deps.workspace, { ...quarantine, updatedAt: now, entries })
      const dupes = store.state.references.filter((ref) => referenceIdentityKey(ref) === identityBefore)
      if (dupes.length > 0) {
        const references = store.state.references.map((ref) =>
          referenceIdentityKey(ref) === identityBefore ? applyPatch(ref, request.patch, now).next : ref,
        )
        await writeStore(deps.workspace, { ...store.state, updatedAt: now, references })
        synced = dupes.length
      }
    }

    return {
      kind: 'success',
      text: [
        `edited ${edited.id} → refs/${inMain === undefined ? 'quarantine.json' : 'refs.json'}`,
        `fields: ${applied.changed.join(', ')}`,
        `title: ${edited.title}`,
        ...(synced > 0
          ? [`also updated ${String(synced)} duplicate copy/copies in ${inMain === undefined ? 'refs/refs.json' : 'refs/quarantine.json'}`]
          : []),
      ].join('\n'),
    }
  })
}

/**
 * Backfill bibliographic fields on entries that were stored before the
 * registries' volume/issue/pages/publisher/language were parsed.
 *
 * Unlike `/refs edit` this never overwrites what is already there and never
 * re-runs verification: it only fills the blanks, so a user's correction wins.
 */
export async function enrichReferences(
  options: { readonly quarantine?: boolean | undefined },
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  const resolve = deps.resolveIdentifiers
  if (resolve === undefined) {
    return {
      kind: 'error',
      text: 'enrich needs the registry resolver, which this host build did not provide',
    }
  }
  const now = deps.now?.() ?? new Date().toISOString()
  // Text that arrived before the parsers stripped Markdown (a quoted citation
  // line keeps its `>` and a journal keeps its `*`). Enrich is the one command
  // the user already runs to repair the library, so the cleanup rides along and
  // runs even for rows without a DOI.
  const cleanOne = (
    ref: StoredReference,
  ): { readonly next: StoredReference; readonly cleaned: readonly string[] } | undefined => {
    const cleaned: string[] = []
    const next: { -readonly [K in keyof StoredReference]: StoredReference[K] } = { ...ref }
    for (const field of ['title', 'containerTitle', 'publisher', 'publisherPlace'] as const) {
      const value = next[field]
      if (typeof value !== 'string') continue
      const clean = stripMarkup(value)
      if (clean === value) continue
      next[field] = clean
      cleaned.push(`${field} (markup)`)
    }
    let authorsChanged = false
    const authors = ref.authors.map((author) => {
      if (author.literal !== undefined && author.literal !== '') {
        const literal = stripMarkup(author.literal)
        if (literal === author.literal) return author
        authorsChanged = true
        return { ...author, literal }
      }
      const family = author.family === undefined ? undefined : stripMarkup(author.family)
      const given = author.given === undefined ? undefined : stripMarkup(author.given)
      if (family === author.family && given === author.given) return author
      authorsChanged = true
      return { ...author, ...(family === undefined ? {} : { family }), ...(given === undefined ? {} : { given }) }
    })
    if (authorsChanged) {
      next.authors = authors
      cleaned.push('authors (markup)')
    }
    if (cleaned.length === 0) return undefined
    next.updatedAt = now
    return { next: { ...next }, cleaned }
  }
  const store = await loadStore(deps.workspace, { now })
  const quarantine = options.quarantine === true
    ? await loadQuarantine(deps.workspace, { now })
    : undefined

  const enrichOne = async (
    ref: StoredReference,
  ): Promise<{ readonly next: StoredReference; readonly filled: readonly string[] } | undefined> => {
    const doi = ref.identifiers.doi ?? ''
    const arxiv = ref.identifiers.arxiv ?? ''
    const reportNumber = ref.identifiers.reportNumber ?? ''
    const isbn = ref.identifiers.isbn ?? ''
    const url = ref.url ?? ''
    if (doi === '' && arxiv === '' && reportNumber === '') return undefined
    let record: SourceRecord | undefined
    try {
      record = await resolve(doi, arxiv, '', '', reportNumber, isbn, url)
    } catch {
      record = undefined
    }
    if (record === undefined) return undefined
    const filled: string[] = []
    const next: { -readonly [K in keyof StoredReference]: StoredReference[K] } = { ...ref }
    const fromRegistry: Partial<Record<(typeof EDITABLE_TEXT)[number], string | undefined>> = {
      containerTitle: record.container,
      volume: record.volume,
      issue: record.issue,
      pages: record.pages,
      publisher: record.publisher,
      language: record.language,
      url: record.url,
    }
    for (const field of EDITABLE_TEXT) {
      if (next[field] !== undefined && next[field] !== '') continue
      const value = fromRegistry[field]
      if (typeof value === 'string' && value.trim() !== '') {
        next[field] = value.trim()
        filled.push(field)
      }
    }
    if ((next.year === undefined || next.year === 0) && typeof record.year === 'number') {
      next.year = record.year
      filled.push('year')
    }
    if (next.authors.length === 0 && Array.isArray(record.authors) && record.authors.length > 0) {
      next.authors = authorsFromStrings(dedupeAuthorNames(record.authors))
      filled.push('authors')
    }
    if (filled.length === 0) return undefined
    next.updatedAt = now
    return { next: { ...next }, filled }
  }

  const mainIds = new Set(store.state.references.map((ref) => ref.id))
  const quarantineIds = new Set(quarantine?.entries.map((ref) => ref.id) ?? [])
  const looked = store.state.references.length + (quarantine?.entries.length ?? 0)
  type EnrichmentCandidate = {
    readonly doi: string
    readonly arxiv: string
    readonly next: StoredReference
    readonly filled: readonly string[]
  }
  const mainCandidates = new Map<string, EnrichmentCandidate>()
  const quarantineCandidates = new Map<string, EnrichmentCandidate>()
  const gatherCandidates = async (
    refs: readonly StoredReference[],
    candidates: Map<string, EnrichmentCandidate>,
  ): Promise<void> => {
    for (const ref of refs) {
      const base = cleanOne(ref)?.next ?? ref
      const outcome = await enrichOne(base)
      if (outcome === undefined) continue
      candidates.set(ref.id, {
        doi: ref.identifiers.doi ?? '',
        arxiv: ref.identifiers.arxiv ?? '',
        next: outcome.next,
        filled: outcome.filled,
      })
    }
  }
  await gatherCandidates(store.state.references, mainCandidates)
  if (quarantine !== undefined) await gatherCandidates(quarantine.entries, quarantineCandidates)

  return withStoreLock(storePaths(deps.workspace).dir, async () => {
    const committedAt = deps.now?.() ?? new Date().toISOString()
    const latestStore = await loadStore(deps.workspace, { now: committedAt })
    const latestQuarantine = options.quarantine === true
      ? await loadQuarantine(deps.workspace, { now: committedAt })
      : undefined
    const report: string[] = []
    const applyCandidates = (
      refs: readonly StoredReference[],
      initialIds: ReadonlySet<string>,
      candidates: ReadonlyMap<string, EnrichmentCandidate>,
      suffix = '',
    ): { readonly references: StoredReference[]; readonly changed: number } => {
      let changed = 0
      const references = refs.map((ref) => {
        // Don't modify rows that were added while registry calls were in flight.
        if (!initialIds.has(ref.id)) return ref
        const cleaned = cleanOne(ref)
        const changedFields = [...(cleaned?.cleaned ?? [])]
        let next = cleaned?.next ?? ref
        const candidate = candidates.get(ref.id)
        if (
          candidate !== undefined &&
          candidate.doi === (ref.identifiers.doi ?? '') &&
          candidate.arxiv === (ref.identifiers.arxiv ?? '')
        ) {
          const filled = new Set(candidate.filled)
          const mutable: { -readonly [K in keyof StoredReference]: StoredReference[K] } = { ...next }
          for (const field of EDITABLE_TEXT) {
            if (!filled.has(field) || (mutable[field] !== undefined && mutable[field] !== '')) continue
            const value = candidate.next[field]
            if (typeof value === 'string' && value.trim() !== '') {
              mutable[field] = value.trim()
              changedFields.push(field)
            }
          }
          if (filled.has('year') && (mutable.year === undefined || mutable.year === 0) && candidate.next.year !== undefined) {
            mutable.year = candidate.next.year
            changedFields.push('year')
          }
          if (filled.has('authors') && mutable.authors.length === 0 && candidate.next.authors.length > 0) {
            mutable.authors = candidate.next.authors
            changedFields.push('authors')
          }
          next = mutable
        }
        if (changedFields.length === 0) return ref
        next = { ...next, updatedAt: committedAt }
        changed += 1
        report.push(`${ref.id} → ${changedFields.join(', ')}${suffix}`)
        return next
      })
      return { references, changed }
    }

    const main = applyCandidates(latestStore.state.references, mainIds, mainCandidates)
    const quarantined = latestQuarantine === undefined
      ? undefined
      : applyCandidates(latestQuarantine.entries, quarantineIds, quarantineCandidates, ' (quarantine)')
    if (main.changed === 0 && (quarantined?.changed ?? 0) === 0) {
      return {
        kind: 'success',
        text: `enriched 0 of ${looked} reference(s): no missing fields, no Markdown to clean, or no registry matched`,
      }
    }

    if (main.changed > 0) {
      await writeStore(deps.workspace, {
        ...latestStore.state,
        updatedAt: committedAt,
        references: main.references,
      })
    }
    if (quarantined !== undefined && quarantined.changed > 0 && latestQuarantine !== undefined) {
      await writeQuarantine(deps.workspace, {
        ...latestQuarantine,
        updatedAt: committedAt,
        entries: quarantined.references,
      })
    }
    const shown = report.slice(0, 10)
    return {
      kind: 'success',
      text: [
        `enriched ${report.length} of ${looked} reference(s)`,
        ...shown.map((line) => `  ${line}`),
        ...(report.length > shown.length ? [`  …and ${report.length - shown.length} more`] : []),
      ].join('\n'),
    }
  })
}

function auditEntryFromReference(reference: StoredReference): AuditEntry {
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

function renderAuditSummary(summary: ReturnType<typeof summarizeAudit>, locale: 'zh' | 'en'): string {
  const lines = [
    citationOrderNotice(locale),
    '',
    locale === 'zh'
      ? `文献共 ${summary.total} 条：${summary.verified} 条核实通过，${summary.warning + summary.quarantined} 条待查，${summary.unverified + summary.manual + summary.unchecked} 条未核验。`
      : `${summary.total} reference${summary.total === 1 ? '' : 's'}: ${summary.verified} verified, ${summary.warning + summary.quarantined} pending review, ${summary.unverified + summary.manual + summary.unchecked} unverified.`,
    locale === 'zh'
      ? `状态计数：warning ${summary.warning}，unverified ${summary.unverified}，quarantined ${summary.quarantined}，manual ${summary.manual}。`
      : `Status counts: warning ${summary.warning}, unverified ${summary.unverified}, quarantined ${summary.quarantined}, manual ${summary.manual}.`,
  ]
  if (summary.total === 0) lines.push('', emptyLibraryNotice(locale))
  if (summary.uncheckedIds.length > 0) {
    lines.push(locale === 'zh'
      ? `状态未知 ID：${summary.uncheckedIds.join('、')}`
      : `Unknown-status IDs: ${summary.uncheckedIds.join(', ')}`)
  }
  return lines.join('\n')
}

async function runAudit(parsed: ParsedStoreCommand, deps: StoreCommandDeps): Promise<StoreCommandResult> {
  const now = deps.now?.() ?? new Date().toISOString()
  const [store, quarantine] = await Promise.all([
    // Reading an audit must not create a migration backup as a side effect.
    loadStore(deps.workspace, { now, backup: async () => {} }),
    loadQuarantine(deps.workspace, { now }),
  ])
  const entries = [...store.state.references, ...quarantine.entries].map(auditEntryFromReference)
  const summary = summarizeAudit(entries)
  const issues: ConsistencyIssue[] = parsed.hasText
    ? checkCitationConsistency(parsed.text, entries, !parsed.noUncited, parsed.locale)
    : []
  const report = parsed.hasText
    ? renderAuditReport(summary, issues, parsed.locale)
    : renderAuditSummary(summary, parsed.locale)
  return {
    kind: 'success',
    text: parsed.jsonOutput ? JSON.stringify({ summary, issues, report }, null, 2) : report,
  }
}

/** Execute one `/refs save|remove|export|list|edit` line. */
export async function runStoreCommand(
  raw: string,
  deps: StoreCommandDeps,
): Promise<StoreCommandResult> {
  const parsed = parseStoreCommand(raw)
  if ('error' in parsed) return { kind: 'error', text: `${parsed.error}\n${STORE_USAGE}` }
  try {
    if (parsed.sub === 'audit') return await runAudit(parsed, deps)
    if (parsed.sub === 'settings') return await runRegistrySettingsCommand(parsed.payload, deps.workspace)
    if (parsed.sub === 'save') return await runSave(parsed, deps)
    if (parsed.sub === 'edit') {
      let patch: Record<string, unknown>
      try {
        const decoded: unknown = JSON.parse(decodePayload(parsed.payload))
        if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
          return { kind: 'error', text: 'edit payload must be a JSON object of the fields to change' }
        }
        patch = decoded as Record<string, unknown>
      } catch {
        return { kind: 'error', text: 'edit payload is not valid base64url-encoded JSON' }
      }
      return await editReference({ id: parsed.targets[0] ?? '', patch }, deps)
    }
    if (parsed.sub === 'enrich') {
      return await enrichReferences({ quarantine: parsed.quarantine }, deps)
    }
    if (parsed.sub === 'promote') {
      const now = deps.now?.() ?? new Date().toISOString()
      const quarantine = await loadQuarantine(deps.workspace, { now })
      // A row already confirmed into the library is the most common reason a
      // panel button looks broken: report that before demanding a verifier.
      if (parsed.ids.length > 0 && quarantine.entries.every((ref) => !parsed.ids.includes(ref.id))) {
        const library = await loadStore(deps.workspace, { now })
        const inLibrary = parsed.ids.filter((id) => library.state.references.some((ref) => ref.id === id))
        if (inLibrary.length > 0) {
          return {
            kind: 'success',
            text: [
              `already in the library: ${inLibrary.join(', ')}`,
              'It is in refs/refs.json, so there is nothing to re-verify. The ⚠ in the list is the status this entry had when it was captured; the next capture records it as saved.',
            ].join('\n'),
          }
        }
      }
      if (!parsed.manual && deps.verify === undefined) {
        return { kind: 'error', text: 'promote requires the live verifier; no entries were changed' }
      }
      // The panel confirms one row at a time, so promote has to accept a scope.
      // Without --ids it still means "every quarantined entry".
      const requested = parsed.ids.length > 0 ? new Set(parsed.ids) : undefined
      const pool =
        requested === undefined
          ? quarantine.entries
          : quarantine.entries.filter((ref) => requested.has(ref.id))
      if (requested !== undefined && pool.length === 0) {
        return { kind: 'error', text: 'none of those ids are in quarantine; no entries were changed' }
      }
      const reason = decodeTextPayload(parsed.reason)
      const candidates: StoredReference[] = []
      const rejected: string[] = []
      const failedVerifications: { readonly reference: StoredReference; readonly report: VerificationReport }[] = []
      for (const ref of pool) {
        if (parsed.manual) {
          // Keep what quarantine said, so a manual promotion can still be
          // audited later: the new note explains who confirmed it and what the
          // automatic check had objected to.
          const previous = (ref.verification.reasons ?? []).join(', ') || 'quarantined without a stated reason'
          const note =
            reason === '' ? `manual promotion; originally: ${previous}` : `${reason}; originally: ${previous}`
          candidates.push({ ...ref, verification: { status: 'manual', checkedAt: now, note } })
          continue
        }
        const report = await deps.verify?.(ref)
        if (report?.status === 'verified') {
          candidates.push({ ...ref, verification: verificationOf(ref, report, now) })
        } else {
          rejected.push(ref.id)
          if (report !== undefined) failedVerifications.push({ reference: ref, report })
        }
      }
      await refreshFailedQuarantineVerifications(deps.workspace, failedVerifications, now)
      const result = await promoteQuarantined(deps.workspace, candidates, { now })
      const scope =
        requested === undefined
          ? `${String(quarantine.entries.length)} quarantined reference(s)`
          : `${String(pool.length)} selected of ${String(quarantine.entries.length)} quarantined`
      const lines = [`promoted ${String(result.promoted.length)} of ${scope}`]
      if (result.replaced > 0) lines.push(`${String(result.replaced)} replaced an existing entry`)
      if (result.skipped > 0) lines.push(`${String(result.skipped)} no longer in quarantine`)
      if (rejected.length > 0) lines.push(`still quarantined (did not verify): ${rejected.join(', ')}`)
      const verificationBatch = await batchWithLatestVerificationReasons(deps.workspace, failedVerifications)
      if (verificationBatch !== undefined) lines.push(verificationBatch)
      return { kind: 'success', text: lines.join('\n') }
    }
    if (parsed.sub === 'dir') {
      let path: string | undefined
      if (parsed.dirPath !== '') {
        // A panel built before the flag-prefix fix sent `--set=--set=<payload>`,
        // which decodes to bytes that are not UTF-8. Strip the doubled prefix so
        // an older client bundle still works against this host.
        const payload = parsed.dirPath.startsWith('--set=')
          ? parsed.dirPath.slice('--set='.length)
          : parsed.dirPath
        try {
          const decoded = Buffer.from(payload, 'base64url').toString('utf8')
          if (decoded.includes('\uFFFD')) {
            return {
              kind: 'error',
              text: 'the folder path did not survive the command line; reload the panel and paste it again. Nothing changed.',
            }
          }
          // The panel encodes JSON, so a plain path arrives quoted.
          path = decoded.startsWith('"') ? (JSON.parse(decoded) as string) : decoded
        } catch {
          return { kind: 'error', text: 'the folder path is not valid base64url text. Nothing changed.' }
        }
      }
      return await setDefaultDirectory(
        {
          choose: parsed.dirChoose,
          clear: parsed.dirClear,
          ...(path === undefined ? {} : { path }),
        },
        deps,
      )
    }
    if (parsed.sub === 'remove') {
      return await removeReferences(
        { targets: parsed.targets, all: parsed.all, quarantine: parsed.quarantine },
        deps,
      )
    }
    if (parsed.sub === 'export') {
      if (parsed.chooseDir) {
        return await exportToChosenDirectory(
          {
            format: parsed.format,
            formats: parsed.formats,
            citekeyStrategy: parsed.citekeyStrategy,
            includeQuarantine: parsed.includeQuarantine,
            all: parsed.all,
            ids: parsed.ids,
            citationText: parsed.citationText,
          },
          deps,
        )
      }
      return await exportLibrary(
        {
          format: parsed.format,
          formats: parsed.formats,
          citekeyStrategy: parsed.citekeyStrategy,
          out: parsed.out,
          includeQuarantine: parsed.includeQuarantine,
          all: parsed.all,
          ids: parsed.ids,
          citationText: parsed.citationText,
        },
        deps,
      )
    }
    return await listLibrary({ limit: parsed.limit, quarantine: parsed.quarantine }, deps)
  } catch (error) {
    return { kind: 'error', text: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }
}
