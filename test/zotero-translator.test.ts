import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const translatorUrl = new URL('../zotero/Refkeeper.js', import.meta.url)
const translator = readFileSync(translatorUrl, 'utf8')
const testCasesMarker = '/* BEGIN TEST CASES */'

describe('Zotero translator test cases', () => {
  it('ends with a JSON-parseable array of search tests', () => {
    const markerIndex = translator.lastIndexOf(testCasesMarker)
    expect(markerIndex).toBeGreaterThanOrEqual(0)

    const serializedTests = translator.slice(markerIndex + testCasesMarker.length).trim()
    const testCases: unknown = JSON.parse(serializedTests)

    expect(Array.isArray(testCases)).toBe(true)
    expect(testCases).toHaveLength(1)
    expect(testCases[0]).toMatchObject({
      type: 'search',
      url: 'http://127.0.0.1:3001/zotero/search?doi=10.1126%2Fscience.1259855',
      items: [
        {
          itemType: 'journalArticle',
          title: 'Trajectories of the Earth System in the Anthropocene',
        },
      ],
    })
  })
})
