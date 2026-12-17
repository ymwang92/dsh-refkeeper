import { describe, expect, it } from 'vitest'
import { orderReferencesByCitations } from '../src/core/reference-list.ts'
import { renderCitationMacros } from '../src/export/citation-macros.ts'
import type { NumberedReference } from '../src/core/reference-list.ts'
import type { StoredReference } from '../src/store/types.ts'

function ref(id: string, title: string, addedAt: string, family = 'Smith', year = 2024): StoredReference {
  return {
    id,
    type: 'journalArticle',
    title,
    containerTitle: 'Journal of Examples',
    authors: [{ family }],
    year,
    volume: '1',
    issue: '1',
    pages: '1-2',
    publisher: 'Example Press',
    publisherPlace: 'London',
    identifiers: {},
    provenance: { capturedAt: addedAt },
    verification: { status: 'verified' },
    addedAt,
    updatedAt: addedAt,
  }
}

describe('citation ordering', () => {
  it('orders cited stable IDs first, ignores unknown/duplicate IDs, then appends capture order', () => {
    const late = ref('late', 'Zebra', '2026-01-02T00:00:00.000Z')
    const beta = ref('beta', 'Beta', '2026-01-01T00:00:00.000Z')
    const alpha = ref('alpha', 'Alpha', '2026-01-01T00:00:00.000Z')
    const input = [late, beta, alpha]

    expect(orderReferencesByCitations(input, ['beta', 'missing', 'beta', 'alpha'])).toEqual([
      { number: 1, ref: beta },
      { number: 2, ref: alpha },
      { number: 3, ref: late },
    ])
    expect(input).toEqual([late, beta, alpha])
  })
})

describe('citation macros', () => {
  const ordered: NumberedReference[] = [
    { number: 1, ref: ref('first', 'A Study of Things', '2026-01-01T00:00:00.000Z') },
    { number: 2, ref: ref('second', 'Another Study', '2026-01-02T00:00:00.000Z', 'Jones', 2023) },
  ]

  it('renders one independent LaTeX cite macro per item', () => {
    expect(renderCitationMacros(ordered, 'latex', 'legacy')).toBe('\\cite{smith2024study}\n\\cite{jones2023another}')
  })

  it('renders one independent Word cite macro per item', () => {
    expect(renderCitationMacros(ordered, 'word', 'legacy')).toBe('{ \\cite{smith2024study} }\n{ \\cite{jones2023another} }')
  })

  it('uses the selected Unicode key strategy', () => {
    const chinese: NumberedReference[] = [{
      number: 1,
      ref: ref('chinese', '中文标题', '2026-01-01T00:00:00.000Z', '张三'),
    }]
    expect(renderCitationMacros(chinese, 'latex', 'unicode')).toBe('\\cite{张三2024中文标题}')
  })
})
