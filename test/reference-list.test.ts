import { describe, expect, it } from 'vitest'
import type { StoredReference } from '../src/store/types.ts'
import { orderReferences, renderReference, renderReferenceList } from '../src/core/reference-list.ts'

function ref(overrides: Partial<StoredReference> = {}): StoredReference {
  return {
    id: 'doi:10.1234/example',
    type: 'journalArticle',
    title: 'A reference title',
    containerTitle: 'Journal of Examples',
    authors: [{ family: 'Example', given: 'A.' }],
    year: 2024,
    volume: '12',
    issue: '3',
    pages: '45–60',
    publisher: 'Example Press',
    publisherPlace: 'London',
    identifiers: { doi: '10.1234/example' },
    provenance: { capturedAt: '2026-01-01T00:00:00.000Z' },
    verification: { status: 'verified' },
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('reference-list rendering', () => {
  it('orders by capture time then normalized title without mutating the input', () => {
    const later = ref({ id: 'later', addedAt: '2026-01-02T00:00:00.000Z', title: 'Zebra' })
    const beta = ref({ id: 'beta', title: 'Beta' })
    const alpha = ref({ id: 'alpha', title: 'Alpha' })
    const input = [later, beta, alpha]

    expect(orderReferences(input)).toEqual([
      { number: 1, ref: alpha },
      { number: 2, ref: beta },
      { number: 3, ref: later },
    ])
    expect(input).toEqual([later, beta, alpha])
  })

  it('renders GB/T 7714 numbering, source type, and first-three author shortening', () => {
    const entry = ref({
      authors: [
        { family: 'A', given: 'One' },
        { family: 'B', given: 'Two' },
        { family: 'C', given: 'Three' },
        { family: 'D', given: 'Four' },
      ],
    })

    expect(renderReference(entry, 'gbt-7714', 7)).toBe(
      '[7] A O, B T, C T, et al. A reference title[J]. Journal of Examples, 2024, 12(3): 45–60. DOI:10.1234/example.',
    )
  })

  it('uses one terminal period for Smith, John in all styles', () => {
    const entry = ref({
      title: 'A Study of Things',
      containerTitle: 'Nature',
      authors: [{ family: 'Smith', given: 'John' }],
    })
    const gbt = renderReference(entry, 'gbt-7714', 3)
    const apa = renderReference(entry, 'apa', 3)
    const ieee = renderReference(entry, 'ieee', 3)

    for (const output of [gbt, apa, ieee]) expect(output).not.toContain('..')
    expect(apa).toContain('Smith, J.')
  })

  it('does not duplicate terminal periods across GB/T author, metadata, and DOI segments', () => {
    const entry = ref({
      type: 'book',
      title: 'A paper',
      containerTitle: undefined,
      authors: [{ literal: 'Wang, Y..' }],
      year: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      publisher: 'Example Press.',
      publisherPlace: 'London',
      identifiers: { doi: '10.1234/example.' },
      url: undefined,
    })
    const output = renderReference(entry, 'gbt-7714', 1)

    expect(output).toBe('[1] Wang, Y. A paper[M]. London: Example Press. DOI:10.1234/example.')
    expect(output).not.toContain('..')
  })

  it('keeps a Chinese family name without appending a given-name fragment', () => {
    const entry = ref({
      title: '中文题名',
      containerTitle: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      authors: [{ family: '张三', given: '三' }],
      publisher: undefined,
      publisherPlace: undefined,
      identifiers: {},
      url: undefined,
    })

    for (const style of ['gbt-7714', 'apa', 'ieee'] as const) {
      const output = renderReference(entry, style, 1)
      expect(output).toContain('张三')
      expect(output).toContain('中文题名')
      expect(output).not.toContain('张三三')
      expect(output).not.toMatch(/[A-Za-z]{2,}/u)
    }
  })

  it('formats GB/T 7714 names with uppercase surnames and dotless initials', () => {
    const entry = ref({
      authors: [
        { family: 'Nippgen', given: 'F.' },
        { family: 'McGlynn', given: 'B. L.' },
        { family: 'Emanuel', given: 'R. E.' },
        { family: 'Vose', given: 'J. M.' },
      ],
    })

    expect(renderReference(entry, 'gbt-7714', 3)).toContain('NIPPGEN F, MCGLYNN B L, EMANUEL R E, et al.')
  })

  it('uses family as the Western surname and spaces initials for every given name', () => {
    const entry = ref({
      authors: [
        { family: 'Li', given: 'Jinqing' },
        { family: 'McGlynn', given: 'Brian Lee' },
      ],
    })

    expect(renderReference(entry, 'gbt-7714', 1)).toContain('LI J, MCGLYNN B L')
  })

  it('preserves and joins separate Chinese family and given names in all styles', () => {
    const entry = ref({
      title: '中文题名',
      containerTitle: undefined,
      authors: [{ family: '张', given: '伟' }],
      year: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      publisher: undefined,
      publisherPlace: undefined,
      identifiers: {},
      url: undefined,
    })
    for (const style of ['gbt-7714', 'apa', 'ieee'] as const) {
      const output = renderReference(entry, style, 1)
      expect(output).toContain('张伟')
      expect(output).not.toMatch(/[A-Za-z]{2,}/u)
    }
  })

  it('suppresses journal and preprint publishers and avoids repeating a container as publisher', () => {
    const journal = ref({ publisher: 'Example Press', publisherPlace: 'London' })
    const journalOutput = renderReference(journal, 'gbt-7714', 1)
    expect(journalOutput).not.toContain('Example Press')
    expect(journalOutput).not.toContain('London')

    const preprint = ref({
      type: 'preprint',
      containerTitle: 'arXiv',
      publisher: 'arXiv',
      publisherPlace: 'Ithaca',
    })
    const preprintOutput = renderReference(preprint, 'gbt-7714', 1)
    expect(preprintOutput).not.toContain('arXiv;')
    expect(preprintOutput).not.toContain('Ithaca')

    const duplicate = ref({
      type: 'conferencePaper',
      containerTitle: 'Proceedings of Example.',
      publisher: ' proceedings of example ',
      publisherPlace: 'London',
    })
    const duplicateOutput = renderReference(duplicate, 'gbt-7714', 1)
    expect(duplicateOutput.match(/Proceedings of Example/gu)).toHaveLength(1)
    expect(duplicateOutput).not.toContain('London:')
  })

  it('normalizes trailing title and metadata periods and DOI punctuation', () => {
    const entry = ref({
      title: 'A reference title...',
      containerTitle: 'Journal of Examples...',
      identifiers: { doi: 'https://doi.org/10.1234/example...' },
    })

    const gbt = renderReference(entry, 'gbt-7714', 1)
    const apa = renderReference(entry, 'apa', 1)
    const ieee = renderReference(entry, 'ieee', 1)
    expect(gbt).toContain('A reference title[J]')
    expect(gbt).toContain('DOI:10.1234/example.')
    expect(apa).toContain('A reference title. Journal of Examples,')
    expect(apa).not.toContain('Journal of Examples...,')
    expect(apa.endsWith('https://doi.org/10.1234/example')).toBe(true)
    expect(ieee).toContain('"A reference title"')
    expect(ieee.endsWith('doi: 10.1234/example.')).toBe(true)
    for (const output of [gbt, apa, ieee]) expect(output).not.toContain('..')
  })

  it('includes a book publisher place before the publisher and year, but omits the colon without a place', () => {
    const book = ref({
      type: 'book',
      title: 'A book',
      containerTitle: undefined,
      authors: [],
      year: 2024,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      publisher: 'Example Press',
      publisherPlace: 'London',
      identifiers: {},
    })

    expect(renderReference(book, 'gbt-7714', 1)).toBe('[1] A book[M]. London: Example Press, 2024.')
    expect(renderReference({ ...book, publisherPlace: undefined }, 'gbt-7714', 1)).toBe(
      '[1] A book[M]. Example Press, 2024.',
    )
  })

  it('uses dotted IEEE initials and a comma before et al. for four authors', () => {
    const entry = ref({
      title: 'A Study of Things',
      authors: [
        { family: 'Nippgen', given: 'F.' },
        { family: 'McGlynn', given: 'B. L.' },
        { family: 'Emanuel', given: 'R. E.' },
        { family: 'Vose', given: 'J. M.' },
      ],
    })
    const output = renderReference(entry, 'ieee', 3)
    const authorList = output.slice(output.indexOf('] ') + 2, output.indexOf(', "'))

    expect(authorList).toBe('F. Nippgen, B. L. McGlynn, R. E. Emanuel, et al.')
    expect(authorList.endsWith('et al.')).toBe(true)
  })

  it('omits absent year and journal details without null, undefined, or empty parentheses', () => {
    const entry = ref({
      year: undefined,
      containerTitle: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      identifiers: {},
      url: undefined,
    })

    for (const style of ['gbt-7714', 'apa', 'ieee'] as const) {
      expect(renderReference(entry, style, 1)).not.toMatch(/\b(?:null|undefined)\b|\(\)/u)
    }
  })

  it('renders APA 7 authors, date, source, and DOI URL', () => {
    expect(renderReference(ref(), 'apa', 1)).toBe(
      'Example, A. (2024). A reference title. Journal of Examples, 12(3), 45–60. https://doi.org/10.1234/example',
    )
  })

  it('places the year after a title when APA has no author', () => {
    expect(renderReference(ref({ authors: [], title: 'Title only' }), 'apa', 1)).toBe(
      'Title only. (2024). Journal of Examples, 12(3), 45–60. https://doi.org/10.1234/example',
    )
  })

  it('keeps five APA authors and shortens 21 authors by the APA 7 rule', () => {
    const fiveAuthors = Array.from({ length: 5 }, (_, index) => ({ family: `Author${index + 1}`, given: 'Given' }))
    const apaFive = renderReference(ref({ authors: fiveAuthors }), 'apa', 1)
    expect(apaFive).toContain('Author1, G., Author2, G., Author3, G., Author4, G., & Author5, G.')

    const twentyOneAuthors = Array.from({ length: 21 }, (_, index) => ({
      family: `Author${index + 1}`,
      given: 'Given',
    }))
    const apaTwentyOne = renderReference(ref({ authors: twentyOneAuthors }), 'apa', 1)
    expect(apaTwentyOne).toContain('Author19, G., …, Author21, G.')
    expect(apaTwentyOne).not.toContain('Author20, G.')
  })

  it('renders IEEE numbering and first-three et al. author shortening', () => {
    const entry = ref({
      authors: [
        { family: 'A', given: 'One' },
        { family: 'B', given: 'Two' },
        { family: 'C', given: 'Three' },
        { family: 'D', given: 'Four' },
      ],
    })
    expect(renderReference(entry, 'ieee', 2)).toBe(
      '[2] O. A, T. B, T. C, et al., "A reference title", Journal of Examples, vol. 12, no. 3, pp. 45–60, London: Example Press, 2024. doi: 10.1234/example.',
    )
  })

  it('preserves Chinese names and emits GB/T source codes by reference type', () => {
    const entry = ref({
      type: 'book',
      title: '中文题名',
      authors: [{ literal: '张伟' }],
      containerTitle: undefined,
      year: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      identifiers: {},
    })
    expect(renderReference(entry, 'gbt-7714', 1)).toBe('[1] 张伟. 中文题名[M]. London: Example Press.')
  })

  it('omits missing metadata and prefers DOI over URL', () => {
    const entry = ref({
      title: 'Title only',
      containerTitle: undefined,
      year: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      publisher: undefined,
      publisherPlace: undefined,
      identifiers: { doi: '10.1234/present' },
      url: 'https://example.test/ignored',
    })
    const gbt = renderReference(entry, 'gbt-7714', 1)
    const apa = renderReference(entry, 'apa', 1)
    const ieee = renderReference(entry, 'ieee', 1)
    for (const output of [gbt, apa, ieee]) {
      expect(output).not.toContain('undefined')
      expect(output).not.toContain('https://example.test/ignored')
      expect(output).toContain('10.1234/present')
    }
    expect(gbt).toBe('[1] EXAMPLE A. Title only[J]. DOI:10.1234/present.')
  })

  it('preserves valid URL punctuation in every style when there is no DOI', () => {
    const url = 'https://example.test/a_b?x=one*two'
    const entry = ref({ identifiers: {}, url })
    for (const style of ['gbt-7714', 'apa', 'ieee'] as const) {
      expect(renderReference(entry, style, 1)).toContain(url)
    }
    expect(renderReference(entry, 'gbt-7714', 1).endsWith(url)).toBe(true)
  })

  it('renders ordered one-line entries with numbering and no trailing blank line', () => {
    const output = renderReferenceList(
      [ref({ id: 'second', title: 'Second', addedAt: '2026-01-02T00:00:00.000Z' }), ref({ id: 'first', title: 'First' })],
      'gbt-7714',
    )
    expect(output.split('\n')).toHaveLength(2)
    expect(output.startsWith('[1]')).toBe(true)
    expect(output).toContain('\n[2]')
    expect(output.endsWith('\n')).toBe(false)
  })
})
