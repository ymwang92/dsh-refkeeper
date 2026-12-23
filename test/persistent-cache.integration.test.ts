import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lookupRecords } from '../src/verify/lookup.ts'
import type { Fetcher } from '../src/verify/lookup.ts'
import { PersistentLookupCache } from '../src/verify/persistent-cache.ts'

describe('persistent lookup cache with a real registry', () => {
  let workspace = ''

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'refkeeper-real-cache-'))
  })

  afterEach(async () => {
    if (workspace !== '') await rm(workspace, { recursive: true, force: true })
    workspace = ''
  })

  it('reuses a real Crossref response after a cache restart', async () => {
    const file = join(workspace, 'refs', 'cache', 'registry-lookups.json')
    const identifier = { doi: '10.1002/joc.1688' }
    const firstProcess = new PersistentLookupCache(file)
    const first = await lookupRecords(identifier, { cache: firstProcess })
    expect(first.records.some((record) => record.source === 'crossref')).toBe(true)

    let crossrefCallsAfterRestart = 0
    const noCrossrefNetwork: Fetcher = async (url) => {
      if (url.startsWith('https://api.crossref.org/works/')) crossrefCallsAfterRestart += 1
      return { ok: false, status: 404, body: '' }
    }
    const restartedProcess = new PersistentLookupCache(file)
    const second = await lookupRecords(identifier, {
      cache: restartedProcess,
      fetcher: noCrossrefNetwork,
      retries: 0,
    })

    expect(crossrefCallsAfterRestart).toBe(0)
    expect(second.records.some((record) => record.source === 'crossref')).toBe(true)
  }, 20_000)
})
