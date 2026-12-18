import { describe, expect, it } from 'vitest'
import { orderReferencesByCitationText, renderOrderedReferenceList } from '../src/core/reference-list.ts'
import type { StoredReference } from '../src/store/types.ts'

function reference(overrides: Partial<StoredReference> = {}): StoredReference {
  const id = overrides.id ?? 'doi:10.1234/default'
  return {
    id,
    type: 'journalArticle',
    title: 'A reference title',
    containerTitle: 'Journal of Examples',
    authors: [{ family: 'Example', given: 'A.' }],
    year: 2024,
    identifiers: { doi: '10.1234/default' },
    provenance: { capturedAt: '2026-01-01T00:00:00.000Z' },
    verification: { status: 'verified' },
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('citation-text reference ordering', () => {
  it('orders by first textual identifier occurrence and maps aliases to stable IDs', () => {
    const doi = reference({ id: 'stored-doi', title: 'DOI reference', identifiers: { doi: '10.1234/alpha' } })
    const pmid = reference({ id: 'stored-pmid', title: 'PMID reference', identifiers: { pmid: '25882522' } })
    const arxiv = reference({ id: 'stored-arxiv', title: 'arXiv reference', identifiers: { arxiv: '1706.03762' } })
    const pmcid = reference({ id: 'stored-pmcid', title: 'PMCID reference', identifiers: { pmcid: 'PMC1234567' } })
    const uncited = reference({ id: 'stored-uncited', title: 'Uncited', addedAt: '2026-01-02T00:00:00.000Z' })
    const input = [uncited, doi, arxiv, pmid, pmcid]

    const ordered = orderReferencesByCitationText(
      input,
      'PMCID: pmc1234567; PMID: 25882522; arXiv:1706.03762; https://doi.org/10.1234/alpha',
    )

    expect(ordered.map(({ ref: item }) => item.id)).toEqual([
      'stored-pmcid', 'stored-pmid', 'stored-arxiv', 'stored-doi', 'stored-uncited',
    ])
    expect(ordered.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5])
  })

  it('ignores unknown identifiers and repeated mentions, then appends uncited records in capture order', () => {
    const first = reference({ id: 'first', title: 'First', identifiers: { doi: '10.1234/alpha' } })
    const second = reference({ id: 'second', title: 'Second', identifiers: { doi: '10.1234/beta' }, addedAt: '2026-01-02T00:00:00.000Z' })
    const third = reference({ id: 'third', title: 'Third', identifiers: { doi: '10.1234/gamma' }, addedAt: '2026-01-03T00:00:00.000Z' })

    const ordered = orderReferencesByCitationText(
      [first, second, third],
      '10.1234/BETA, 10.9999/unknown, then 10.1234/beta again',
    )

    expect(ordered.map(({ ref: item }) => item.id)).toEqual(['second', 'first', 'third'])
  })

  it('renders a supplied order without reverting to capture order', () => {
    const first = reference({ id: 'first', title: 'First', identifiers: { doi: '10.1234/alpha' } })
    const second = reference({ id: 'second', title: 'Second', identifiers: { doi: '10.1234/beta' }, addedAt: '2026-01-02T00:00:00.000Z' })
    const ordered = orderReferencesByCitationText([first, second], '10.1234/beta; 10.1234/alpha')

    const rendered = renderOrderedReferenceList(ordered, 'ieee')
    expect(rendered.match(/^\[\d+\]/gmu)).toEqual(['[1]', '[2]'])
    expect(rendered.indexOf('"Second"')).toBeLessThan(rendered.indexOf('"First"'))
  })
})
