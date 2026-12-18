import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { type NumberedReference } from '../src/core/reference-list.ts'
import { renderCitationMacros } from '../src/export/citation-macros.ts'
import { renderExport } from '../src/export/index.ts'
import { coerceReference } from '../src/store/io.ts'
import type { StoredReference } from '../src/store/types.ts'

const now = '2026-01-01T00:00:00.000Z'

function ref(id: string, title: string, family: string, year = 2024): StoredReference {
  return {
    id,
    type: 'journalArticle',
    title,
    containerTitle: 'Journal of Examples',
    authors: [{ family }],
    year,
    identifiers: {},
    provenance: { capturedAt: now },
    verification: { status: 'verified' },
    addedAt: now,
    updatedAt: now,
  }
}

function numbered(...refs: StoredReference[]): NumberedReference[] {
  return refs.map((reference, index) => ({ number: index + 1, ref: reference }))
}

function baselineExportReference(): StoredReference {
  const reference = coerceReference({
    id: 'baseline-1',
    title: 'A Study of 逻辑 Systems',
    type: 'journalArticle',
    authors: [{ family: 'O’Neil', given: 'Jane' }],
    year: 2024,
    containerTitle: 'Journal & Review',
    volume: '12',
    issue: '3',
    pages: '5–10',
    publisher: 'Pub & Co',
    publisherPlace: 'New York',
    identifiers: { doi: '10.1000/example', url: 'https://example.test/abc' },
  }, now)
  if (!reference) throw new Error('Unable to create byte-baseline reference')
  return reference
}

describe('citation macro Unicode defaults', () => {
  it('defaults English keys to Unicode casing', () => {
    const english = numbered(ref('english', 'A Study of Things', 'Smith'))
    expect(renderCitationMacros(english, 'latex')).toBe('\\cite{Smith2024study}')
  })

  it('keeps Chinese keys and disambiguates collisions for LaTeX and Word', () => {
    const chinese = numbered(
      ref('chinese-1', '中文标题', '张三'),
      ref('chinese-2', '中文标题', '张三'),
    )
    expect(renderCitationMacros(chinese, 'latex')).toBe('\\cite{张三2024中文标题}\n\\cite{张三2024中文标题a}')
    expect(renderCitationMacros(chinese, 'word')).toBe('{ \\cite{张三2024中文标题} }\n{ \\cite{张三2024中文标题a} }')
    expect(renderCitationMacros(chinese, 'latex')).not.toContain('anon2024')
  })
})

describe('existing export byte compatibility', () => {
  // This batch may change only the GB/T, APA, and IEEE text renderers. The five
  // structural exports below must remain byte-identical to their baseline.
  const fingerprints = [
    { format: 'bibtex', bytes: 367, sha256: '476aa462ce9366cf2f8b4fc03c4d1408de22e1a08b0da0f69e8e13ab12411630' },
    { format: 'ris', bytes: 257, sha256: '5a2eb0d901cba8d7e0f264285ded58e23cd26abd1908154e658226f9bcde9ae0' },
    { format: 'csl-json', bytes: 513, sha256: 'c030b31e289deab8936faacbf66febacea6704205b1a4e06e83771d17c443e82' },
    { format: 'zotero-csl', bytes: 524, sha256: 'efdedb855324dc50d36d9a8e6a3493810b08380df8a868f67e78905f5d4f7148' },
    { format: 'bbt-bibtex', bytes: 368, sha256: '6882df80813c3be5476c71ca8292c6ab8d41d9d52d9786189b034c23231e9df0' },
    { format: 'gbt-7714', bytes: 105, sha256: 'a1ebb6cf91b5ea7411254efc6434bcec5c8a9d744e261cc931faca2a014c84a9' },
    { format: 'apa', bytes: 112, sha256: 'b76e51a0a96f2a298b39dcfd335704899c7e5945c4efcc05beb7bb1c0fcda4c9' },
    { format: 'ieee', bytes: 139, sha256: '87f07c8ed27f6e4bbc825cc24984f48a9db88db589985b6ba9c5bbef02841f19' },
  ] as const

  it.each(fingerprints)('keeps $format output byte-identical to the pre-change baseline', ({ format, bytes, sha256 }) => {
    const output = renderExport(format, [baselineExportReference()])
    expect(Buffer.byteLength(output, 'utf8')).toBe(bytes)
    expect(createHash('sha256').update(output, 'utf8').digest('hex')).toBe(sha256)
  })
})
