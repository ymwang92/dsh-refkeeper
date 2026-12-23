import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { writeFileAtomic } from '../store/atomic.ts'
import { LookupCache, type LookupCacheEntry } from './lookup.ts'

export const MAX_PERSISTENT_LOOKUP_CACHE_ENTRIES = 512
const CACHE_FORMAT_VERSION = 1

interface PersistedEntry {
  readonly url: string
  readonly body: string
  readonly expiresAt: number
}

interface PersistedCache {
  readonly version: 1
  readonly entries: readonly PersistedEntry[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCache(value: unknown): PersistedCache | undefined {
  if (!isRecord(value) || value.version !== CACHE_FORMAT_VERSION || !Array.isArray(value.entries)) {
    return undefined
  }
  return { version: CACHE_FORMAT_VERSION, entries: value.entries as readonly PersistedEntry[] }
}

/** Disk-backed LookupCache whose only contents are validated registry response bodies. */
export class PersistentLookupCache extends LookupCache {
  private readonly filePath: string
  private readonly maxEntries: number
  private loaded = false
  private loading?: Promise<void>
  private writeInFlight?: Promise<boolean>
  private dirty = false
  private revision = 0

  constructor(filePath: string, ttlMs?: number, maxEntries = MAX_PERSISTENT_LOOKUP_CACHE_ENTRIES) {
    super(ttlMs)
    this.filePath = resolve(filePath)
    this.maxEntries = Math.max(1, Math.floor(maxEntries))
  }

  override async initialize(now: number): Promise<void> {
    if (this.loaded) return
    if (this.loading === undefined) {
      this.loading = this.loadFromDisk(now).finally(() => {
        this.loaded = true
      })
    }
    await this.loading
    await this.persist(now)
  }

  override get(url: string, now: number): string | undefined {
    const hadEntry = this.entries.has(url)
    const body = super.get(url, now)
    if (hadEntry && body === undefined) this.markDirty()
    return body
  }

  override set(url: string, body: string, now: number): void {
    super.set(url, body, now)
    this.prune(now)
    this.markDirty()
  }

  override async persist(now: number): Promise<void> {
    this.prune(now)
    if (!this.dirty) return
    if (this.writeInFlight !== undefined) {
      await this.writeInFlight
      if (this.dirty) await this.persist(now)
      return
    }

    const revision = this.revision
    const entries: PersistedEntry[] = [...this.entries].map(([url, entry]) => ({
      url,
      body: entry.body,
      expiresAt: entry.expiresAt,
    }))
    const serialized: PersistedCache = { version: CACHE_FORMAT_VERSION, entries }
    const write = writeFileAtomic(this.filePath, JSON.stringify(serialized))
      .then(() => true)
      .catch(() => false)
    this.writeInFlight = write
    const succeeded = await write
    if (this.writeInFlight === write) this.writeInFlight = undefined
    if (succeeded && this.revision === revision) this.dirty = false
    else this.dirty = true

    // A set can happen while the atomic write is pending. Persist that newer
    // snapshot too rather than clearing its dirty bit with the earlier write.
    if (succeeded && this.dirty) await this.persist(now)
  }

  private async loadFromDisk(now: number): Promise<void> {
    let text: string
    try {
      text = await readFile(this.filePath, 'utf8')
    } catch {
      return
    }

    let parsed: PersistedCache | undefined
    try {
      parsed = parseCache(JSON.parse(text) as unknown)
    } catch {
      parsed = undefined
    }
    if (parsed === undefined) {
      this.dirty = true
      return
    }

    const valid: Array<[string, LookupCacheEntry]> = []
    for (const candidate of parsed.entries) {
      if (
        !isRecord(candidate) ||
        typeof candidate.url !== 'string' ||
        typeof candidate.body !== 'string' ||
        typeof candidate.expiresAt !== 'number' ||
        !Number.isFinite(candidate.expiresAt) ||
        candidate.expiresAt <= now
      ) {
        this.markDirty()
        continue
      }
      valid.push([candidate.url, { body: candidate.body, expiresAt: candidate.expiresAt }])
    }
    valid.sort((left, right) => right[1].expiresAt - left[1].expiresAt)
    if (valid.length > this.maxEntries) this.markDirty()
    for (const [url, entry] of valid.slice(0, this.maxEntries)) this.entries.set(url, entry)
  }

  private prune(now: number): void {
    for (const [url, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.entries.delete(url)
        this.markDirty()
      }
    }
    while (this.entries.size > this.maxEntries) {
      let oldestUrl: string | undefined
      let oldestExpiry = Number.POSITIVE_INFINITY
      for (const [url, entry] of this.entries) {
        if (entry.expiresAt < oldestExpiry) {
          oldestUrl = url
          oldestExpiry = entry.expiresAt
        }
      }
      if (oldestUrl === undefined) break
      this.entries.delete(oldestUrl)
      this.markDirty()
    }
  }

  private markDirty(): void {
    this.dirty = true
    this.revision += 1
  }
}
