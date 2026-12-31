/**
 * Transport layer for the registries (§5.3).
 *
 * Everything here is injectable so the whole verification path can be exercised
 * without a network: `fetcher`, clock, timeouts and cache are options. The
 * defaults are production-shaped (4s per source, 8s per verification round,
 * two retries on 429/5xx, 10-minute read cache).
 *
 * Failure policy is fail-closed: a source that errors or runs out of time is
 * recorded in `errors`/`timedOut`, and the judgement layer can only downgrade
 * the verdict because of it.
 */

import {
  parsePmcSearchUid,
  parsePmcSummaryPmid,
  parsePubMedSummary,
  pmcSummaryUrl,
  pubmedIdUrl,
  parseSourceBody,
} from './clients.ts'
import { judgeCandidate } from './judge.ts'
import { planRegistryTasks, type LookupIdentity, type RegistryTaskDescriptor } from '../core/registry-tasks.ts'
export type { LookupIdentity } from '../core/registry-tasks.ts'
import { aliasValues, type AliasTable } from '../core/aliases.ts'
import type { Candidate } from '../core/candidates.ts'
import type { RegistryBaseUrls } from '../core/registry-settings.ts'
import type { SourceId, SourceRecord, VerificationReport } from './types.ts'

/** Minimal response shape; `fetch` satisfies it. */
export interface HttpResult {
  readonly ok: boolean
  readonly status: number
  readonly body: string
  readonly headers?: { get(name: string): string | null } | undefined
}

export type Fetcher = (url: string, init: { signal?: AbortSignal }) => Promise<HttpResult>

export interface LookupOptions {
  readonly fetcher?: Fetcher | undefined
  readonly aliases?: AliasTable | undefined
  /** Sent to registries that support it as `mailto` or `email`. */
  readonly mailto?: string | undefined
  readonly registryBaseUrls?: Partial<RegistryBaseUrls> | undefined
  /** Return an empty, not-verified result before tasks, cache reads, or fetches. */
  readonly privateMode?: boolean | undefined
  readonly sourceTimeoutMs?: number | undefined
  readonly totalBudgetMs?: number | undefined
  readonly retries?: number | undefined
  readonly retryDelayMs?: number | undefined
  readonly cache?: LookupCache | undefined
  readonly now?: (() => number) | undefined
  readonly sleep?: ((ms: number) => Promise<void>) | undefined
  readonly signal?: AbortSignal | undefined
}

const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

function containsCjk(value: string): boolean {
  return CJK_SCRIPT.test(value)
}

function titleForLookup(title: string, alternateTitles: readonly string[], aliases?: AliasTable): string {
  if (!containsCjk(title)) return title

  const forms: string[] = []
  const seen = new Set<string>()
  const add = (value: string): void => {
    if (value.trim() === '' || seen.has(value)) return
    seen.add(value)
    forms.push(value)
  }
  for (const form of [title, ...alternateTitles]) {
    add(form)
    if (aliases !== undefined) {
      for (const alias of aliasValues(aliases, 'titles', form)) add(alias)
    }
  }
  return forms.find((form) => !containsCjk(form)) ?? title
}

export interface LookupResult {
  readonly records: readonly SourceRecord[]
  readonly errors: readonly SourceId[]
  readonly timedOut: boolean
  /** Sources that answered, whether or not they found anything. */
  readonly answered: readonly SourceId[]
}

export const DEFAULT_SOURCE_TIMEOUT_MS = 4_000
export const DEFAULT_TOTAL_BUDGET_MS = 8_000
export const DEFAULT_CACHE_TTL_MS = 10 * 60_000

export interface LookupCacheEntry {
  readonly body: string
  readonly expiresAt: number
}

/** Tiny TTL cache keyed by URL; only successful responses are stored. */
export class LookupCache {
  protected readonly entries = new Map<string, LookupCacheEntry>()
  protected readonly ttlMs: number

  // Plain assignment rather than a parameter property: Node's strip-only
  // TypeScript loader (used by the smoke script) rejects parameter properties.
  constructor(ttlMs: number = DEFAULT_CACHE_TTL_MS) {
    this.ttlMs = ttlMs
  }

  get(url: string, now: number): string | undefined {
    const entry = this.entries.get(url)
    if (entry === undefined) return undefined
    if (entry.expiresAt <= now) {
      this.entries.delete(url)
      return undefined
    }
    return entry.body
  }

  set(url: string, body: string, now: number): void {
    this.entries.set(url, { body, expiresAt: now + this.ttlMs })
  }

  /** Persistent caches hydrate once before a lookup; memory caches do nothing. */
  async initialize(_now: number): Promise<void> {}

  /** Persistent caches flush successful parsed responses; memory caches do nothing. */
  async persist(_now: number): Promise<void> {}

  get size(): number {
    return this.entries.size
  }
}

const defaultFetcher: Fetcher = async (url, init) => {
  const response = await fetch(url, init.signal === undefined ? {} : { signal: init.signal })
  return { ok: response.ok, status: response.status, body: await response.text(), headers: response.headers }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const NCBI_EUTILS_PREFIX = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
const NCBI_MIN_REQUEST_INTERVAL_MS = Math.ceil(1_000 / 3)
let lastNcbiRequestAt = 0
let ncbiRequestQueue: Promise<void> = Promise.resolve()

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
}

/** Serialize all E-utilities requests in this process to at most 3 per second. */
async function waitForNcbiRequest(signal?: AbortSignal): Promise<void> {
  const previous = ncbiRequestQueue
  let release: () => void = () => {}
  ncbiRequestQueue = new Promise<void>((resolve) => {
    release = resolve
  })
  await previous
  try {
    throwIfAborted(signal)
    const waitMs = Math.max(0, lastNcbiRequestAt + NCBI_MIN_REQUEST_INTERVAL_MS - Date.now())
    if (waitMs > 0) await sleepMs(waitMs)
    throwIfAborted(signal)
    lastNcbiRequestAt = Date.now()
  } finally {
    release()
  }
}

class AttemptTimeout extends Error {
  constructor() {
    super('attempt timed out')
  }
}

/** A 4xx that retrying cannot fix (400, 403, 404). */
class PermanentHttpError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`HTTP ${String(status)}`)
    this.status = status
  }
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AttemptTimeout()), ms)
    // Never keep the host process alive for a timer that is about to be cleared.
    if (typeof timer === 'object' && timer !== null && 'unref' in timer) timer.unref()
  })
  try {
    return await Promise.race([work, timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/**
 * Fetch with a per-attempt timeout that actually cancels the request.
 *
 * Racing a promise against a timer only stops *waiting*; the socket and the
 * response body keep going. For a 4s budget over three registries that is three
 * orphaned requests per verification, so the timer aborts the controller.
 */
async function fetchWithTimeout(
  fetcher: Fetcher,
  url: string,
  ms: number,
  outer: AbortSignal | undefined,
): Promise<HttpResult> {
  if (outer?.aborted === true) throw outer.reason ?? new DOMException('The operation was aborted', 'AbortError')

  const controller = new AbortController()
  let didTimeout = false
  let onAbort: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      didTimeout = true
      reject(new AttemptTimeout())
      controller.abort()
    }, ms)
    if (typeof timer === 'object' && timer !== null && 'unref' in timer) timer.unref()
  })
  const callerAbort =
    outer === undefined
      ? undefined
      : new Promise<never>((_, reject) => {
          onAbort = () => {
            controller.abort(outer.reason)
            reject(outer.reason ?? new DOMException('The operation was aborted', 'AbortError'))
          }
          outer.addEventListener('abort', onAbort, { once: true })
        })

  try {
    const work = fetcher(url, { signal: controller.signal }).catch((error: unknown) => {
      if (didTimeout) throw new AttemptTimeout()
      throw error
    })
    return await Promise.race(callerAbort === undefined ? [work, timeout] : [work, timeout, callerAbort])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    if (outer !== undefined && onAbort !== undefined) outer.removeEventListener('abort', onAbort)
  }
}

interface FetchTextOptions {
  readonly fetcher: Fetcher
  readonly cache?: LookupCache | undefined
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
  readonly retries: number
  readonly retryDelayMs: number
  readonly timeoutMs: number
  readonly signal?: AbortSignal | undefined
}

const MAX_RETRY_DELAY_MS = 4_000

function retryAfterDelayMs(result: HttpResult, now: number): number | undefined {
  const value = result.headers?.get('retry-after')?.trim()
  if (value === undefined || value === '') return undefined

  if (/^\d+$/u.test(value)) {
    const delayMs = Number(value) * 1_000
    return Number.isFinite(delayMs) ? delayMs : undefined
  }

  const retryAt = Date.parse(value)
  return Number.isFinite(retryAt) ? Math.max(0, retryAt - now) : undefined
}

function fallbackRetryDelayMs(attempt: number, initialDelayMs: number): number {
  // At the default 250ms this yields 250ms, 1s, 2s, then 4s capped.
  const multiplier = attempt === 0 ? 1 : 2 ** (attempt + 1)
  return Math.min(initialDelayMs * multiplier, MAX_RETRY_DELAY_MS)
}

interface InFlightFetch {
  readonly controller: AbortController
  readonly promise: Promise<string>
  waiters: number
  settled: boolean
}

interface FetcherFlights {
  readonly withoutCache: Map<string, InFlightFetch>
  readonly byCache: WeakMap<LookupCache, Map<string, InFlightFetch>>
}

const inFlightByFetcher = new WeakMap<Fetcher, FetcherFlights>()

function flightsFor(options: FetchTextOptions): Map<string, InFlightFetch> {
  let flights = inFlightByFetcher.get(options.fetcher)
  if (flights === undefined) {
    flights = { withoutCache: new Map(), byCache: new WeakMap() }
    inFlightByFetcher.set(options.fetcher, flights)
  }
  if (options.cache === undefined) return flights.withoutCache
  let scoped = flights.byCache.get(options.cache)
  if (scoped === undefined) {
    scoped = new Map()
    flights.byCache.set(options.cache, scoped)
  }
  return scoped
}

function flightKey(url: string, options: FetchTextOptions): string {
  return `${url}\n${String(options.timeoutMs)}\n${String(options.retries)}\n${String(options.retryDelayMs)}`
}

function releaseFlight(request: InFlightFetch): void {
  request.waiters = Math.max(0, request.waiters - 1)
  if (request.waiters === 0 && !request.settled) {
    request.controller.abort(new DOMException('The operation was aborted', 'AbortError'))
  }
}

function waitForFlight(request: InFlightFetch, signal: AbortSignal | undefined): Promise<string> {
  request.waiters += 1
  return new Promise<string>((resolve, reject) => {
    let finished = false
    const finish = (settle: (value: never) => void, value: unknown): void => {
      if (finished) return
      finished = true
      signal?.removeEventListener('abort', onAbort)
      releaseFlight(request)
      settle(value as never)
    }
    const onAbort = (): void => {
      finish(reject, signal?.reason ?? new DOMException('The operation was aborted', 'AbortError'))
    }
    if (signal?.aborted === true) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    request.promise.then(
      (value) => finish(resolve, value),
      (error: unknown) => finish(reject, error),
    )
  })
}

/** GET one URL with cache, shared in-flight work, per-attempt timeout and retry. */
async function fetchText(url: string, options: FetchTextOptions): Promise<string> {
  if (options.signal?.aborted === true) {
    throw options.signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
  }
  const cached = options.cache?.get(url, options.now())
  if (cached !== undefined) return cached

  const flights = flightsFor(options)
  const key = flightKey(url, options)
  let request = flights.get(key)
  if (request === undefined) {
    const controller = new AbortController()
    const pending = fetchTextUncached(url, { ...options, cache: undefined, signal: controller.signal })
    request = { controller, promise: pending, waiters: 0, settled: false }
    const created = request
    flights.set(key, created)
    const remove = (): void => {
      created.settled = true
      if (flights.get(key) === created) flights.delete(key)
    }
    void pending.then(remove, remove)
  }
  return waitForFlight(request, options.signal)
}

/** One shared registry request sequence, including its bounded retry policy. */
async function fetchTextUncached(url: string, options: FetchTextOptions): Promise<string> {

  let lastError: unknown
  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    let serverRetryAfterMs: number | undefined
    try {
      if (url.startsWith(NCBI_EUTILS_PREFIX)) await waitForNcbiRequest(options.signal)
      const result = await fetchWithTimeout(options.fetcher, url, options.timeoutMs, options.signal)
      if (result.ok) return result.body
      // 4xx other than 429 will not improve on retry.
      if (result.status !== 429 && result.status < 500) {
        throw new PermanentHttpError(result.status)
      }
      lastError = new Error(`HTTP ${String(result.status)}`)
      serverRetryAfterMs = retryAfterDelayMs(result, options.now())
    } catch (error) {
      lastError = error
      // Timeouts, caller cancellation, and permanent statuses are final:
      // retrying only burns budget or starts work after the caller gave up.
      if (
        options.signal?.aborted ||
        error instanceof AttemptTimeout ||
        error instanceof PermanentHttpError ||
        (error instanceof Error && error.name === 'AbortError')
      ) {
        throw error
      }
    }
    if (attempt < options.retries) {
      await options.sleep(serverRetryAfterMs ?? fallbackRetryDelayMs(attempt, options.retryDelayMs))
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

function dedupe(records: readonly SourceRecord[]): SourceRecord[] {
  const seen = new Set<string>()
  const out: SourceRecord[] = []
  for (const record of records) {
    const key = `${record.source}|${record.id}|${record.doi}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(record)
  }
  return out
}

/**
 * Query the registries for one identity.
 *
 * Sources run concurrently; when the total budget expires the already-settled
 * results are kept and `timedOut` is set, so a slow registry costs precision
 * (⚠ region) rather than blocking the capture.
 */
export async function lookupRecords(identity: LookupIdentity, options: LookupOptions = {}): Promise<LookupResult> {
  if (options.privateMode === true) return { records: [], errors: [], timedOut: false, answered: [] }

  const contact = options.mailto === undefined && options.registryBaseUrls === undefined
    ? undefined
    : { mailto: options.mailto, registryBaseUrls: options.registryBaseUrls }
  const tasks: readonly RegistryTaskDescriptor[] = planRegistryTasks(identity, contact)
  if (tasks.length === 0) return { records: [], errors: [], timedOut: false, answered: [] }

  const fetcher = options.fetcher ?? defaultFetcher
  const cache = options.cache
  const now = options.now ?? Date.now
  if (cache !== undefined && options.signal?.aborted !== true) await cache.initialize(now())
  const sleep = options.sleep ?? sleepMs
  const retries = options.retries ?? 2
  const retryDelayMs = options.retryDelayMs ?? 250
  const sourceTimeoutMs = options.sourceTimeoutMs ?? DEFAULT_SOURCE_TIMEOUT_MS
  const totalBudgetMs = options.totalBudgetMs ?? DEFAULT_TOTAL_BUDGET_MS
  const lookupController = new AbortController()
  const callerSignal = options.signal
  const forwardAbort = (): void => lookupController.abort(callerSignal?.reason)
  if (callerSignal?.aborted === true) forwardAbort()
  else callerSignal?.addEventListener('abort', forwardAbort, { once: true })

  const fetchOptions: FetchTextOptions = {
    fetcher,
    cache,
    now,
    sleep,
    retries,
    retryDelayMs,
    timeoutMs: sourceTimeoutMs,
    signal: lookupController.signal,
  }

  const run = async (task: RegistryTaskDescriptor): Promise<{ source: SourceId; records?: SourceRecord[]; error?: unknown }> => {
    try {
      if (task.pmcid !== undefined) {
        const searchBody = await fetchText(task.url, fetchOptions)
        const uid = parsePmcSearchUid(searchBody)
        // Cache each step only after its response matches that endpoint's contract.
        if (cache !== undefined) {
          cache.set(task.url, searchBody, now())
          await cache.persist(now())
        }
        if (uid === undefined) return { source: task.source, records: [] }

        const pmcUrl = pmcSummaryUrl(uid, contact)
        const pmcBody = await fetchText(pmcUrl, fetchOptions)
        const pmid = parsePmcSummaryPmid(pmcBody, uid)
        if (cache !== undefined) {
          cache.set(pmcUrl, pmcBody, now())
          await cache.persist(now())
        }

        const pubmedUrl = pubmedIdUrl(pmid, contact)
        const pubmedBody = await fetchText(pubmedUrl, fetchOptions)
        const records = parsePubMedSummary(pubmedBody)
        if (cache !== undefined) {
          cache.set(pubmedUrl, pubmedBody, now())
          await cache.persist(now())
        }
        return { source: task.source, records }
      }

      const body = await fetchText(task.url, fetchOptions)
      const records = parseSourceBody(task.source, task.basis, body)
      // A 2xx response is not a cacheable success until its body matches the
      // requested source contract. Otherwise a transient HTML/malformed body
      // would poison retries for the full cache TTL.
      if (cache !== undefined) {
        cache.set(task.url, body, now())
        await cache.persist(now())
      }
      return { source: task.source, records }
    } catch (error) {
      // A 404 means "this registry does not have that work", which is a real
      // answer, not an outage. Counting it as `source-error` marked every
      // successful Crossref hit `partial` just because DataCite had no copy.
      if (error instanceof PermanentHttpError && error.status === 404) {
        return { source: task.source, records: [] }
      }
      return { source: task.source, error }
    }
  }

  try {
    const settled = await settleWithin(tasks.map(run), totalBudgetMs, () => {
      lookupController.abort(new AttemptTimeout())
    })

    const records: SourceRecord[] = []
    const errors: SourceId[] = []
    const answered: SourceId[] = []
    let timedOut = settled.timedOut

    for (const [index, outcome] of settled.values.entries()) {
      const task = tasks[index]
      if (task === undefined) continue
      if (outcome === undefined) {
        // The round budget expired before this source settled.
        timedOut = true
        errors.push(task.source)
        continue
      }
      if (outcome.error !== undefined) {
        if (outcome.error instanceof AttemptTimeout) timedOut = true
        errors.push(outcome.source)
        continue
      }
      answered.push(outcome.source)
      records.push(...(outcome.records ?? []))
    }

    return { records: dedupe(records), errors, timedOut, answered }
  } finally {
    callerSignal?.removeEventListener('abort', forwardAbort)
  }
}

/** Await every promise, but stop waiting after `budgetMs`; unresolved become `undefined`. */
async function settleWithin<T>(
  promises: readonly Promise<T>[],
  budgetMs: number,
  onTimeout: () => void,
): Promise<{ values: (T | undefined)[]; timedOut: boolean }> {
  const values: (T | undefined)[] = promises.map(() => undefined)
  let timedOut = false
  await Promise.all(
    promises.map(async (promise, index) => {
      try {
        values[index] = await withTimeout(promise, budgetMs)
      } catch (error) {
        if (error instanceof AttemptTimeout && !timedOut) {
          timedOut = true
          onTimeout()
        }
        values[index] = undefined
      }
    }),
  )
  return { values, timedOut }
}

export interface VerifyOutcome {
  readonly report: VerificationReport
  readonly records: readonly SourceRecord[]
  readonly lookup: LookupResult
}

/** A claim to check: everything is optional except one identity or a title. */
export interface VerificationClaim {
  readonly title?: string | undefined
  readonly alternateTitles?: readonly string[] | undefined
  readonly authors?: readonly string[] | undefined
  readonly alternateAuthors?: readonly string[] | undefined
  readonly year?: number | undefined
  readonly doi?: string | undefined
  readonly arxivId?: string | undefined
  readonly pmid?: string | undefined
  readonly pmcid?: string | undefined
  readonly reportNumber?: string | undefined
  readonly isbn?: string | undefined
  readonly url?: string | undefined
}

/** Look the candidate up and judge it. The only network entry point in M2. */
export async function verifyCandidate(
  input: VerificationClaim,
  options: LookupOptions = {},
): Promise<VerifyOutcome> {
  const candidate = {
    title: input.title ?? '',
    alternateTitles: input.alternateTitles ?? [],
    authors: input.authors ?? [],
    alternateAuthors: input.alternateAuthors ?? [],
    year: input.year,
    doi: input.doi ?? '',
    arxivId: input.arxivId ?? '',
    pmid: input.pmid ?? '',
    pmcid: input.pmcid ?? '',
    reportNumber: input.reportNumber ?? '',
    isbn: input.isbn ?? '',
    url: input.url ?? '',
  }
  const lookup = await lookupRecords(
    {
      doi: candidate.doi,
      arxivId: candidate.arxivId,
      pmid: candidate.pmid,
      pmcid: candidate.pmcid,
      reportNumber: candidate.reportNumber,
      isbn: candidate.isbn,
      url: candidate.url,
      title: titleForLookup(candidate.title, candidate.alternateTitles, options.aliases),
    },
    options,
  )
  // Identifier-only lookups (a bare DOI/arXiv id) carry no claim to compare
  // against, so the matched record becomes the claim. Without this, a perfectly
  // resolvable DOI would score 0/3 and land in the ⚠ region for the wrong reason.
  const hasExistingIdentifier =
    candidate.doi !== '' || candidate.arxivId !== '' || candidate.pmid !== '' || candidate.pmcid !== ''
  const claim =
    candidate.title.trim() === '' && hasExistingIdentifier && lookup.records.length > 0
      ? {
          ...candidate,
          title: lookup.records[0]?.title ?? '',
          authors: lookup.records[0]?.authors ?? [],
          year: lookup.records[0]?.year,
        }
      : candidate

  const report = judgeCandidate({
    candidate: claim,
    records: lookup.records,
    errors: lookup.errors,
    timedOut: lookup.timedOut,
    answered: lookup.answered,
  }, options.aliases)
  return { report, records: lookup.records, lookup }
}
