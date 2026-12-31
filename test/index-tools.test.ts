import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { refCaptureTool, refVerifyTool } from '../src/index.ts'

const runContext = undefined as unknown as Parameters<typeof refVerifyTool.execute>[1]

function response(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function pubmedSummary(id: string): unknown {
  return {
    header: { type: 'esummary', version: '0.3' },
    result: {
      uids: [id],
      [id]: {
        uid: id,
        pubdate: '2020',
        title: 'Example record',
        authors: [{ name: 'Example AB' }],
        source: 'Example Journal',
        articleids: [{ idtype: 'pubmed', value: id }],
      },
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('model-facing tools', () => {
  it('routes a PMID-only claim through PubMed', async () => {
    const id = '98765431'
    const urls: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return response(pubmedSummary(id))
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await refVerifyTool.execute({ pmid: id }, runContext)
    const report = JSON.parse(result.reportJson) as { records: Array<{ source: string }> }

    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain(`db=pubmed&id=${id}`)
    expect(report.records[0]?.source, result.reportJson).toBe('pubmed')
  })

  it('routes a PMCID-only claim through PMC search and the PMID crosswalk', async () => {
    const pmcUid = '7840891'
    const pmid = '98765432'
    const urls: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      urls.push(url)
      if (url.includes('esearch.fcgi?db=pmc')) {
        return response({ esearchresult: { idlist: [pmcUid] } })
      }
      if (url.includes('esummary.fcgi?db=pmc')) {
        return response({
          result: { [pmcUid]: { articleids: [{ idtype: 'pmid', value: pmid }] } },
        })
      }
      return response(pubmedSummary(pmid))
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await refVerifyTool.execute({ pmcid: `PMC${pmcUid}` }, runContext)
    const report = JSON.parse(result.reportJson) as { records: Array<{ source: string }> }

    expect(urls).toHaveLength(3)
    expect(urls[0]).toContain(`db=pmc&term=PMC${pmcUid}%5Bpmc%5D`)
    expect(urls[1]).toContain(`db=pmc&id=${pmcUid}`)
    expect(urls[2]).toContain(`db=pubmed&id=${pmid}`)
    expect(report.records[0]?.source, result.reportJson).toBe('pubmed')
  })

  it('does not query a claim without an identity', async () => {
    const fetchMock = vi.fn(async () => response({}))
    vi.stubGlobal('fetch', fetchMock)

    const result = await refVerifyTool.execute({}, runContext)
    const report = JSON.parse(result.reportJson) as { note: string }

    expect(result.reasonsJson).toBe('["no-identity"]')
    expect(result.note).toContain('Nothing was queried')
    expect(report.note).toContain('PMID')
    expect(report.note).toContain('PMCID')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('loads workspace aliases for title lookup and ignores an unmatched claim', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'refkeeper-index-alias-'))
    try {
      const refsDir = join(workspace, 'refs')
      await mkdir(refsDir, { recursive: true })
      await writeFile(join(refsDir, 'aliases.json'), JSON.stringify({
        version: 1,
        titles: { '中文标题': 'Alias Research Title' },
        authors: { '张三': 'Zhang, San' },
        containers: {},
      }), 'utf8')

      const requested: string[] = []
      const crossrefItem = {
        DOI: '10.1234/alias-hit',
        title: ['Alias Research Title'],
        author: [{ family: 'Zhang', given: 'San' }],
        issued: { 'date-parts': [[2024]] },
        'container-title': ['Alias Journal'],
        type: 'journal-article',
        URL: 'https://doi.org/10.1234/alias-hit',
      }
      const openalexItem = {
        id: 'https://openalex.org/W123456789',
        title: 'Alias Research Title',
        authorships: [{ author: { display_name: 'Zhang, San' } }],
        publication_year: 2024,
        primary_location: { source: { display_name: 'Alias Journal' } },
        doi: 'https://doi.org/10.1234/alias-hit',
        type: 'article',
      }
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input))
        requested.push(String(url))
        if (url.hostname === 'api.crossref.org') {
          const title = url.searchParams.get('query.bibliographic')
          return response({ message: { items: title === 'Alias Research Title' ? [crossrefItem] : [] } })
        }
        if (url.hostname === 'api.openalex.org') {
          const title = url.searchParams.get('search')
          return response({ results: title === 'Alias Research Title' ? [openalexItem] : [] })
        }
        if (url.hostname === 'export.arxiv.org') {
          return new Response('<feed xmlns="http://www.w3.org/2005/Atom"></feed>', {
            status: 200,
            headers: { 'content-type': 'application/atom+xml' },
          })
        }
        return new Response('{}', { status: 404 })
      })
      vi.stubGlobal('fetch', fetchMock)

      const context = {
        agent: { session: { header: { cwd: workspace } } },
      } as unknown as Parameters<typeof refVerifyTool.execute>[1]
      const hit = await refVerifyTool.execute({
        title: '中文标题',
        alternateTitles: ['Known Alternate Title'],
        authors: ['张三'],
        alternateAuthors: ['Zhang, San'],
        year: 2024,
      }, context)
      const hitReport = JSON.parse(hit.reportJson) as { report: { status: string; passed: number } }
      expect(hitReport.report).toMatchObject({ status: 'verified', passed: 3 })
      expect(requested.some((value) => {
        const url = new URL(value)
        return url.searchParams.get('query.bibliographic') === 'Alias Research Title'
          || url.searchParams.get('search') === 'Alias Research Title'
      })).toBe(true)

      const miss = await refVerifyTool.execute({ title: '未映射标题', authors: ['未映射作者'], year: 2024 }, context)
      const missReport = JSON.parse(miss.reportJson) as { report: { status: string }; records: unknown[] }
      expect(missReport.report.status).not.toBe('verified')
      expect(missReport.records).toHaveLength(0)
      expect(requested.some((value) => new URL(value).searchParams.get('query.bibliographic') === '未映射标题')).toBe(true)
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('includes both capture truncation states in rendered output', () => {
    for (const truncated of [true, false]) {
      const rendered = refCaptureTool.output.render({}, {
        accepted: true,
        scope: 'all',
        readMode: 'full',
        turns: 4,
        messages: 12,
        chars: 500,
        truncated,
        candidatesJson: '[]',
        note: 'Capture complete.',
      })

      const first = rendered[0]
      if (first?.type !== 'text') throw new Error('Expected text output.')
      expect(first.text).toContain(`truncated: ${String(truncated)}`)
    }
  })
})
