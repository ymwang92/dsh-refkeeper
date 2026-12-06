import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startMcpHttpServer } from '../src/mcp/http.ts'
import type { HttpResult, LookupOptions, VerifyOutcome } from '../src/verify/lookup.ts'

const servers: Array<{ close: () => Promise<void>; libraryDir: string }> = []

function respond(status: number, body: string): HttpResult {
  return { ok: status >= 200 && status < 300, status, body }
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await server.close()
    rmSync(server.libraryDir, { recursive: true, force: true })
  }
})

async function start(fetcher?: LookupOptions['fetcher'], verifier?: (typeof import('../src/verify/lookup.ts'))['verifyCandidate']) {
  const libraryDir = mkdtempSync(join(tmpdir(), 'dsh-zotero-search-'))
  const server = await startMcpHttpServer({
    host: '127.0.0.1',
    port: 0,
    libraryDir,
    ...(fetcher === undefined ? {} : { lookupOptions: { fetcher } }),
    ...(verifier === undefined ? {} : { verifier }),
  })
  servers.push({ close: server.close, libraryDir })
  return `http://127.0.0.1:${server.port}/zotero/search`
}

const crossrefBody = {
  message: {
    DOI: '10.1000/abc',
    title: ['Attention Is All You Need'],
    author: [{ family: 'Vaswani', given: 'Ashish' }],
    issued: { 'date-parts': [[2017, 6, 12]] },
    'container-title': ['NeurIPS'],
    type: 'journal-article',
    URL: 'https://doi.org/10.1000/abc',
  },
}

describe('Zotero HTTP search route', () => {
  it('returns DOI metadata only after all verification checks pass', async () => {
    const fetcher = vi.fn(async () => respond(200, JSON.stringify(crossrefBody)))
    const url = await start(fetcher)
    const response = await fetch(`${url}?doi=10.1000%2Fabc`, { headers: { connection: 'close' } })
    expect(fetcher).toHaveBeenCalled()
    expect(response.status).toBe(200)
    const body = await response.json() as { items: Array<Record<string, unknown>> }
    expect(body.items).toHaveLength(1)
    expect(body.items[0]).toMatchObject({
      itemType: 'journalArticle',
      title: 'Attention Is All You Need',
      DOI: '10.1000/abc',
      date: '2017',
      creators: [{ creatorType: 'author', name: 'Vaswani, Ashish' }],
    })
  })

  it('normalizes registry titles and deduplicates authors without changing order', async () => {
    const body = {
      message: {
        ...crossrefBody.message,
        title: ['Watershed <scp>C</scp>oweeta Laboratory: \u005c& research'],
        author: [
          { family: 'Clark', given: 'George C.' },
          { family: 'Clark', given: 'George C.' },
          { family: 'Cain', given: 'J. Bibb' },
        ],
      },
    }
    const fetcher = vi.fn(async () => respond(200, JSON.stringify(body)))
    const url = await start(fetcher)
    const response = await fetch(`${url}?doi=10.1000%2Fabc`, { headers: { connection: 'close' } })
    expect(response.status).toBe(200)
    const result = await response.json() as { items: Array<Record<string, unknown>> }
    expect(result.items).toHaveLength(1)
    expect(result.items[0]?.title).toBe('Watershed Coweeta Laboratory: & research')
    expect(result.items[0]?.title).not.toContain('<scp>')
    expect(result.items[0]?.title).not.toMatch(/\\[&_#$%{}]/u)
    expect(result.items[0]?.creators).toEqual([
      { creatorType: 'author', name: 'Clark, George C.' },
      { creatorType: 'author', name: 'Cain, J. Bibb' },
    ])
  })

  it('omits publicationTitle when it duplicates publisher after normalization', async () => {
    const body = {
      message: {
        ...crossrefBody.message,
        publisher: '  NEURIPS  ',
        'container-title': ['NeurIPS'],
      },
    }
    const fetcher = vi.fn(async () => respond(200, JSON.stringify(body)))
    const url = await start(fetcher)
    const response = await fetch(`${url}?doi=10.1000%2Fabc`, { headers: { connection: 'close' } })
    const result = await response.json() as { items: Array<Record<string, unknown>> }
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).not.toHaveProperty('publicationTitle')
    expect(result.items[0]?.publisher).toBe('NEURIPS')
  })

  it('keeps publicationTitle when it differs from publisher', async () => {
    const body = {
      message: {
        ...crossrefBody.message,
        publisher: 'Example Press',
        'container-title': ['NeurIPS'],
      },
    }
    const fetcher = vi.fn(async () => respond(200, JSON.stringify(body)))
    const url = await start(fetcher)
    const response = await fetch(`${url}?doi=10.1000%2Fabc`, { headers: { connection: 'close' } })
    const result = await response.json() as { items: Array<Record<string, unknown>> }
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toHaveProperty('publicationTitle', 'NeurIPS')
    expect(result.items[0]).toHaveProperty('publisher', 'Example Press')
  })

  it('returns ISBN matches as Zotero book metadata', async () => {
    const openLibrary = {
      'ISBN:9780306406157': {
        title: 'The Example Book',
        authors: [{ name: 'Ada Lovelace' }],
        publish_date: '1843',
        identifiers: { openlibrary: ['OL123M'] },
        url: 'https://openlibrary.org/books/OL123M/example-book',
      },
    }
    const fetcher = vi.fn(async () => respond(200, JSON.stringify(openLibrary)))
    const url = await start(fetcher)
    const response = await fetch(`${url}?isbn=9780306406157`, { headers: { connection: 'close' } })
    expect(fetcher).toHaveBeenCalled()
    expect(response.status).toBe(200)
    const body = await response.json() as { items: Array<Record<string, unknown>> }
    expect(body.items).toHaveLength(1)
    expect(body.items[0]).toMatchObject({
      itemType: 'book',
      title: 'The Example Book',
      date: '1843',
      creators: [{ creatorType: 'author', name: 'Lovelace, Ada' }],
    })
  })

  it('returns an empty item list when neither identifier is supplied without fetching', async () => {
    const fetcher = vi.fn(async () => respond(200, '{}'))
    const url = await start(fetcher)
    const response = await fetch(url, { headers: { connection: 'close' } })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ items: [] })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('omits a candidate when verification reports a mismatch', async () => {
    const verifier = async (): Promise<VerifyOutcome> => ({
      report: {
        status: 'unverified',
        title: { pass: false, ours: 'Attention Is All You Need', theirs: 'Different Title', score: 0 },
        year: { pass: true, ours: '2017', theirs: '2017', score: 1 },
        firstAuthor: { pass: true, ours: 'Vaswani', theirs: 'Vaswani', score: 1 },
        passed: 2,
        sources: ['crossref'],
        matchedSource: 'crossref',
        partial: false,
        reasons: ['title-mismatch'],
      },
      records: [],
      lookup: {} as VerifyOutcome['lookup'],
    })
    const fetcher = vi.fn(async () => respond(200, JSON.stringify(crossrefBody)))
    const verifierSpy = vi.fn(verifier)
    const url = await start(fetcher, verifierSpy)
    const response = await fetch(`${url}?doi=10.1000%2Fabc`, { headers: { connection: 'close' } })
    expect(fetcher).toHaveBeenCalled()
    expect(verifierSpy).toHaveBeenCalled()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ items: [] })
  })

  it('rejects simultaneous DOI and ISBN parameters', async () => {
    const url = await start()
    const response = await fetch(`${url}?doi=10.1000%2Fabc&isbn=9780306406157`, { headers: { connection: 'close' } })
    expect(response.status).toBe(400)
  })

  it('allows only GET requests to the Zotero search endpoint', async () => {
    const url = await start()
    const response = await fetch(url, { method: 'POST', body: '{}', headers: { connection: 'close' } })
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET')
  })
})
