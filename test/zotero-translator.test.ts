import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { zoteroItem } from '../src/mcp/http.js'
import type { SourceRecord } from '../src/verify/types.js'

const translatorUrl = new URL('../zotero/Refkeeper.js', import.meta.url)
const translator = readFileSync(translatorUrl, 'utf8')
const testCasesMarker = '/* BEGIN TEST CASES */'

const fixtureSourceRecord: SourceRecord = {
  source: 'crossref',
  id: '10.1126/science.1259855',
  title: 'Trajectories of the Earth System in the Anthropocene',
  authors: ['Will Steffen'],
  year: 2015,
  container: 'Science',
  doi: '10.1126/science.1259855',
  type: 'journal-article',
  url: 'https://doi.org/10.1126/science.1259855',
  volume: '347',
  issue: '6223',
  pages: '1259855',
  publisher: 'American Association for the Advancement of Science',
}

describe('Zotero translator test cases', () => {
  it('ends with a JSON-parseable search fixture matching the API item shape', () => {
    const markerIndex = translator.lastIndexOf(testCasesMarker)
    expect(markerIndex).toBeGreaterThanOrEqual(0)

    const serializedTests = translator.slice(markerIndex + testCasesMarker.length).trim()
    const testCases: Array<{ type: string; url: string; items: Record<string, unknown>[] }> = JSON.parse(serializedTests)

    expect(testCases).toHaveLength(1)
    expect(testCases[0]).toMatchObject({
      type: 'search',
      url: 'http://127.0.0.1:3001/zotero/search?doi=10.1126%2Fscience.1259855',
      items: [
        {
          itemType: 'journalArticle',
          title: 'Trajectories of the Earth System in the Anthropocene',
          creators: [{ creatorType: 'author', name: 'Steffen, Will' }],
          date: '2015',
          volume: '347',
          issue: '6223',
          pages: '1259855',
          publisher: 'American Association for the Advancement of Science',
          DOI: '10.1126/science.1259855',
          url: 'https://doi.org/10.1126/science.1259855',
          publicationTitle: 'Science',
        },
      ],
    })
    expect(testCases[0]!.items[0]).toEqual(zoteroItem(fixtureSourceRecord))
  })

  it('normalizes and deduplicates creators without repeating a container as publicationTitle', () => {
    const record: SourceRecord = {
      ...fixtureSourceRecord,
      authors: ['Will Steffen', 'Will Steffen', 'Schellnhuber, H.J.'],
      publisher: 'Science',
    }

    expect(zoteroItem(record)).toEqual({
      itemType: 'journalArticle',
      title: 'Trajectories of the Earth System in the Anthropocene',
      creators: [
        { creatorType: 'author', name: 'Steffen, Will' },
        { creatorType: 'author', name: 'Schellnhuber, H.J.' },
      ],
      date: '2015',
      DOI: '10.1126/science.1259855',
      url: 'https://doi.org/10.1126/science.1259855',
      volume: '347',
      issue: '6223',
      pages: '1259855',
      publisher: 'Science',
    })
  })
})
