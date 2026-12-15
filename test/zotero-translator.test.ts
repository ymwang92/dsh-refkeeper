import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { zoteroItem } from '../src/mcp/http.js'
import type { SourceRecord } from '../src/verify/types.js'

const translatorUrl = new URL('../zotero/Refkeeper.js', import.meta.url)
const translator = readFileSync(translatorUrl, 'utf8')
const testCasesMarker = '/** BEGIN TEST CASES **/'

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
  it('ends with a search fixture matching the API item shape', () => {
      const markerIndex = translator.lastIndexOf(testCasesMarker)
      expect(markerIndex).toBeGreaterThanOrEqual(0)

      const afterMarker = translator.slice(markerIndex + testCasesMarker.length)
      const arrayStart = afterMarker.indexOf('[')
      const arrayEnd = afterMarker.lastIndexOf(']')
      expect(arrayStart).toBeGreaterThanOrEqual(0)
      expect(arrayEnd).toBeGreaterThan(arrayStart)
      const arrayText = afterMarker.slice(arrayStart, arrayEnd + 1)
      // Zotero's translator fixtures are JavaScript object literals, not JSON:
      // their lint rules drop the quotes around property names, so JSON.parse
      // cannot read them. Evaluate the literal instead.
      const testCases = new Function(`return ${arrayText}`)() as Array<{
        type: string
        url: string
        items: Record<string, unknown>[]
      }>

    expect(testCases).toHaveLength(1)
    expect(testCases[0]).toMatchObject({
      type: 'search',
      input: { DOI: '10.1126/science.1259855' },
      url: 'http://127.0.0.1:3001/zotero/search?doi=10.1126%2Fscience.1259855',
      items: [],
    })
    // Zotero's CI runs this search translator without a local Refkeeper
    // service, so the fixture expects no items. The shape of a real item is
    // asserted through zoteroItem below instead.
    expect(zoteroItem(fixtureSourceRecord)).toMatchObject({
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
    })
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
