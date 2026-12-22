import { describe, expect, it } from 'vitest'
import { orderReferencesByCitationText, renderOrderedReferenceList } from '../src/core/reference-list.ts'
import { makeCiteKey } from '../src/export/citekey.ts'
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

  it.each(['legacy', 'better-bibtex', 'unicode'] as const)(
    'matches generated citekeys exactly under the %s strategy (case-sensitive)',
    (strategy) => {
      const first = reference({ id: 'first', title: 'Alpha Topic', authors: [{ family: 'Smith', given: 'Ada' }] })
      const second = reference({ id: 'second', title: 'Beta Topic', authors: [{ family: 'Jones', given: 'Bea' }] })
      const key = makeCiteKey(second, new Set([makeCiteKey(first, new Set(), strategy)]), strategy)

      expect(orderReferencesByCitationText([first, second], `\\cite{${key}}`, strategy).map(({ ref }) => ref.id))
        .toEqual(['second', 'first'])
      expect(orderReferencesByCitationText([first, second], `\\cite{${key.toUpperCase()}}`, strategy).map(({ ref }) => ref.id))
        .toEqual(['first', 'second'])
    },
  )

  it('uses generated collision suffixes and preserves capture-order key ownership', () => {
    const first = reference({ id: 'first', title: 'Shared topic', authors: [{ family: 'Smith' }] })
    const second = reference({ id: 'second', title: 'Shared topic', authors: [{ family: 'Smith' }], addedAt: '2026-01-02T00:00:00.000Z' })
    const taken = new Set<string>()
    const firstKey = makeCiteKey(first, taken, 'unicode')
    taken.add(firstKey)
    const secondKey = makeCiteKey(second, taken, 'unicode')

    expect(secondKey).toBe(`${firstKey}a`)
    expect(orderReferencesByCitationText([first, second], `\\cite{${secondKey}}`, 'unicode').map(({ ref }) => ref.id))
      .toEqual(['second', 'first'])
  })

  it('keeps keys inside a command and commands across the body in first-appearance order', () => {
    const alpha = reference({ id: 'alpha', title: 'Alpha Topic', authors: [{ family: 'Alpha' }] })
    const beta = reference({ id: 'beta', title: 'Beta Topic', authors: [{ family: 'Beta' }] })
    const gamma = reference({ id: 'gamma', title: 'Gamma Topic', authors: [{ family: 'Gamma' }], addedAt: '2026-01-02T00:00:00.000Z' })
    const keys = new Map([alpha, beta, gamma].map((ref) => [ref.id, makeCiteKey(ref, new Set(), 'unicode')]))

    expect(orderReferencesByCitationText([alpha, beta, gamma], `\\cite{${keys.get('beta')}, ${keys.get('alpha')}} then \\citet[see][p. 2]{${keys.get('gamma')}}`, 'unicode')
      .map(({ ref }) => ref.id)).toEqual(['beta', 'alpha', 'gamma'])
  })

  it('mixes citekeys and identifiers by occurrence and ignores nocite star', () => {
    const alpha = reference({ id: 'alpha', title: 'Alpha Topic', authors: [{ family: 'Alpha' }], identifiers: { doi: '10.1234/alpha' } })
    const beta = reference({ id: 'beta', title: 'Beta Topic', authors: [{ family: 'Beta' }] })
    const gamma = reference({ id: 'gamma', title: 'Gamma Topic', authors: [{ family: 'Gamma' }], addedAt: '2026-01-02T00:00:00.000Z' })
    const gammaKey = makeCiteKey(gamma, new Set(), 'unicode')

    expect(orderReferencesByCitationText([alpha, beta, gamma], `\\cite{${gammaKey}}; 10.1234/alpha; \\nocite{*}; \\citep{unknown}`, 'unicode')
      .map(({ ref }) => ref.id)).toEqual(['gamma', 'alpha', 'beta'])
  })

  it('ignores ambiguous keys shared across strategies and parses starred citation commands', () => {
    const first = reference({ id: 'first', title: 'Alpha Topic', authors: [{ family: 'Smith' }] })
    const second = reference({ id: 'second', title: 'Beta Topic', authors: [{ family: 'Jones' }] })
    const firstUnicode = makeCiteKey(first, new Set(), 'unicode')
    const secondUnicode = makeCiteKey(second, new Set(), 'unicode')
    const collision = reference({ id: 'third', title: 'Different title', authors: [{ family: 'Different' }], bibtexKey: firstUnicode })

    expect(orderReferencesByCitationText([first, second, collision], `\\cite*{${firstUnicode}}`, 'unicode')
      .map(({ ref }) => ref.id)).toEqual(['first', 'second', 'third'])
    expect(orderReferencesByCitationText([first, second, collision], `\\citeauthor{${secondUnicode}}`, 'unicode')
      .map(({ ref }) => ref.id)).toEqual(['second', 'first', 'third'])
    expect(orderReferencesByCitationText([collision, first], `\\cite{${firstUnicode}}`, 'unicode').map(({ ref }) => ref.id))
      .toEqual(['first', 'third'])
  })

  it('ignores nocite star without changing the original capture order', () => {
    const first = reference({ id: 'first', title: 'First', addedAt: '2026-01-02T00:00:00.000Z' })
    const second = reference({ id: 'second', title: 'Second' })
    expect(orderReferencesByCitationText([first, second], '\\nocite{*}').map(({ ref }) => ref.id)).toEqual(['second', 'first'])
  })
})
