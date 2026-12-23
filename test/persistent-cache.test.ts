import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CACHE_TTL_MS, lookupRecords } from '../src/verify/lookup.ts'
import type { Fetcher } from '../src/verify/lookup.ts'
import { MAX_PERSISTENT_LOOKUP_CACHE_ENTRIES, PersistentLookupCache } from '../src/verify/persistent-cache.ts'

describe('PersistentLookupCache', () => {
  let workspace = ''

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-persistent-cache-'))
  })

  afterEach(async () => {
    if (workspace !== '') await rm(workspace, { recursive: true, force: true })
    workspace = ''
  })

  it('uses the ten-minute default TTL and survives a process restart', async () => {
    expect(DEFAULT_CACHE_TTL_MS).toBe(600_000)
    const file = join(workspace, 'refs', 'cache', 'registry-lookups.json')
    const firstProcess = new PersistentLookupCache(file)
    firstProcess.set('https://registry.example/one', 'validated-body', 1_000)
    await firstProcess.persist(1_000)

    const restartedProcess = new PersistentLookupCache(file)
    await restartedProcess.initialize(2_000)
    expect(restartedProcess.get('https://registry.example/one', 2_000)).toBe('validated-body')
    expect(restartedProcess.get('https://registry.example/one', 601_000)).toBeUndefined()
  })

  it('rewrites corrupt files and drops malformed entries', async () => {
    const file = join(workspace, 'refs', 'cache', 'registry-lookups.json')
    await mkdir(join(workspace, 'refs', 'cache'), { recursive: true })
    await writeFile(file, '{not-json', 'utf8')
    const cache = new PersistentLookupCache(file)
    await cache.initialize(1_000)
    expect(cache.size).toBe(0)
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ version: 1, entries: [] })

    await writeFile(file, JSON.stringify({
      version: 1,
      entries: [{ url: 'https://registry.example/bad', body: 'x', expiresAt: 'not-a-number' }],
    }), 'utf8')
    const recovered = new PersistentLookupCache(file)
    await recovered.initialize(1_000)
    expect(recovered.get('https://registry.example/bad', 1_000)).toBeUndefined()
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ version: 1, entries: [] })
  })

  it('caps persisted entries by keeping the latest-expiring records', async () => {
    const file = join(workspace, 'refs', 'cache', 'registry-lookups.json')
    const cache = new PersistentLookupCache(file, 600_000, 2)
    cache.set('https://registry.example/old', 'old', 0)
    cache.set('https://registry.example/middle', 'middle', 1_000)
    cache.set('https://registry.example/new', 'new', 2_000)
    await cache.persist(2_000)

    const restarted = new PersistentLookupCache(file, 600_000, 2)
    await restarted.initialize(2_000)
    expect(restarted.size).toBe(2)
    expect(restarted.get('https://registry.example/old', 2_000)).toBeUndefined()
    expect(restarted.get('https://registry.example/middle', 2_000)).toBe('middle')
    expect(restarted.get('https://registry.example/new', 2_000)).toBe('new')
    expect(MAX_PERSISTENT_LOOKUP_CACHE_ENTRIES).toBe(512)
  })

  it('does not lose a cache mutation made during an atomic write', async () => {
    const file = join(workspace, 'refs', 'cache', 'registry-lookups.json')
    const cache = new PersistentLookupCache(file)
    cache.set('https://registry.example/first', 'first', 1_000)
    const pendingWrite = cache.persist(1_000)
    cache.set('https://registry.example/second', 'second', 1_000)
    await pendingWrite

    const restarted = new PersistentLookupCache(file)
    await restarted.initialize(1_000)
    expect(restarted.get('https://registry.example/first', 1_000)).toBe('first')
    expect(restarted.get('https://registry.example/second', 1_000)).toBe('second')
  })

  it('does not read or write disk in private mode', async () => {
    const file = join(workspace, 'refs', 'cache', 'registry-lookups.json')
    let calls = 0
    const fetcher: Fetcher = async () => {
      calls += 1
      throw new Error('private mode must not fetch')
    }
    await lookupRecords({ doi: '10.1234/private' }, {
      cache: new PersistentLookupCache(file),
      fetcher,
      privateMode: true,
    })
    expect(calls).toBe(0)
    await expect(readFile(file, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
