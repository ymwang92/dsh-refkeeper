import { describe, expect, it } from 'vitest'
import { planRegistryTasks } from '../src/core/registry-tasks.ts'

describe('registry route planner', () => {
  it('routes DOI claims to Crossref, DataCite, and OpenAlex first', () => {
    const tasks = planRegistryTasks({ doi: '10.1000/example', title: 'Ignored lower-priority title' })
    expect(tasks.map(({ source, basis }) => [source, basis])).toEqual([
      ['crossref', 'doi'],
      ['datacite', 'doi'],
      ['openalex', 'doi'],
    ])
    expect(tasks[0]?.url).toContain('10.1000%2Fexample')
  })

  it('routes exact identifiers before title search', () => {
    // An arXiv paper also has a DataCite DOI, whose record names the authors
    // in a structured form the arXiv feed lacks.
    expect(planRegistryTasks({ arxivId: '2401.12345v2', title: 'ignored' }).map((task) => task.source)).toEqual(['arxiv', 'datacite'])
    expect(planRegistryTasks({ pmid: '25882522', title: 'ignored' }).map((task) => task.source)).toEqual(['pubmed'])
    const pmc = planRegistryTasks({ pmcid: 'PMC7840891', title: 'ignored' })
    expect(pmc).toMatchObject([{ source: 'pubmed', basis: 'id', pmcid: 'PMC7840891' }])
  })

  it('uses Open Library for valid ISBNs and DataCite for report numbers', () => {
    expect(planRegistryTasks({ isbn: '978-0-13-110362-7' }).map((task) => task.source)).toEqual(['openlibrary'])
    expect(planRegistryTasks({ reportNumber: 'NASA/TM 2024-1234' }).map((task) => task.source)).toEqual(['datacite'])
    expect(planRegistryTasks({ reportNumber: 'NASA/TM 2024-1234' })[0]?.url).toContain('NASA%2FTM%202024-1234')
  })

  it('uses three title-search routes and returns no task for empty identity', () => {
    expect(planRegistryTasks({ title: 'A drought index' }).map((task) => task.source)).toEqual([
      'crossref', 'openalex', 'arxiv',
    ])
    expect(planRegistryTasks({})).toEqual([])
    expect(planRegistryTasks({ title: '  ' })).toEqual([])
  })
})
