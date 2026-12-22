import { describe, expect, it } from 'vitest'

import { renderExport } from '../src/export/index.ts'
import { parseStoreCommand } from '../src/host/store-command.ts'
import { exportFormatFlag } from '../src/ui/export-formats.ts'
import type { ExportFormatSelection } from '../src/ui/export-formats.ts'
import type { StoredReference } from '../src/store/types.ts'

const NOW = '2026-12-18T10:00:00.000Z'

function reference(overrides: Partial<StoredReference> = {}): StoredReference {
  const id = overrides.id ?? 'doi:10.1234/default'
  return {
    id,
    type: 'journalArticle',
    title: 'A reference title',
    containerTitle: 'Journal of Examples',
    authors: [{ family: 'Example', given: 'A.' }],
    year: 2024,
    volume: '12',
    issue: '3',
    pages: '45-60',
    identifiers: { doi: '10.1234/default' },
    provenance: { capturedAt: NOW },
    verification: { status: 'verified' },
    addedAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

describe('reference-list punctuation', () => {
  it('uses "et al" for Western works and "等" for Chinese works in GB/T', () => {
    const western = reference({
      authors: [
        { family: 'A', given: 'One' },
        { family: 'B', given: 'Two' },
        { family: 'C', given: 'Three' },
        { family: 'D', given: 'Four' },
      ],
    })
    const chinese = reference({
      title: '中文题名',
      authors: [
        { family: '甲', given: '一' },
        { family: '乙', given: '二' },
        { family: '丙', given: '三' },
        { family: '丁', given: '四' },
      ],
    })

    expect(renderExport('gbt-7714', [western])).toContain('A O, B T, C T, et al.')
    expect(renderExport('gbt-7714', [chinese])).toContain('甲一, 乙二, 丙三, 等.')
  })

  it('keeps one terminal period in the IEEE author list', () => {
    const literal = reference({ authors: [{ literal: 'Vaswani, A., Shazeer, N..' }] })
    const structured = reference({ authors: [{ family: 'McGlynn', given: 'Brian Lee' }] })

    expect(renderExport('ieee', [literal])).toContain('Vaswani, A., Shazeer, N., "A reference title"')
    expect(renderExport('ieee', [literal])).not.toContain('N..')
    expect(renderExport('ieee', [structured])).toContain('B. L. McGlynn, "A reference title"')
    expect(renderExport('ieee', [structured])).not.toContain('McGlynn.,')
  })

  it('drops a trailing period from the IEEE publisher inside the metadata', () => {
    const entry = reference({
      type: 'book',
      containerTitle: undefined,
      volume: undefined,
      issue: undefined,
      pages: undefined,
      publisher: 'Example Press.',
      publisherPlace: 'London.',
    })

    expect(renderExport('ieee', [entry])).toContain('London: Example Press, 2024.')
  })

  it('never ends a URL with a period', () => {
    const entry = reference({ identifiers: {}, url: 'https://example.test/article.' })

    expect(renderExport('gbt-7714', [entry])).toContain('https://example.test/article')
    expect(renderExport('apa', [entry])).toContain('https://example.test/article')
    expect(renderExport('ieee', [entry])).toContain('URL: https://example.test/article')
    expect(renderExport('gbt-7714', [entry])).not.toContain('article.')
  })
})

describe('citation macro export', () => {
  it('renders LaTeX and Word macros with the Unicode citekey default', () => {
    const entry = reference({ id: 'x', title: '中文标题', authors: [{ family: '张三' }] })

    expect(renderExport('citation-macro', [entry])).toBe('\\cite{张三2024中文标题}')
    expect(renderExport('citation-macro-word', [entry])).toBe('{ \\cite{张三2024中文标题} }')
  })

  it('honours an explicit legacy citekey strategy', () => {
    const entry = reference({ id: 'x', title: '中文标题', authors: [{ family: '张三' }] })

    // The legacy strategy has no ASCII form for a Chinese surname, so it
    // falls back to the anonymous author key.
    expect(renderExport('citation-macro', [entry], 'legacy')).toBe('\\cite{anon2024}')
  })
})

describe('citation-order numbering', () => {
  const first = reference({ id: 'doi:10.1234/alpha', title: 'Alpha', identifiers: { doi: '10.1234/alpha' } })
  const second = reference({
    id: 'doi:10.1234/beta',
    title: 'Beta',
    identifiers: { doi: '10.1234/beta' },
    addedAt: '2026-12-18T11:00:00.000Z',
  })

  it('numbers the reference list by the order identifiers first appear', () => {
    const output = renderExport('gbt-7714', [first, second], undefined, {
      citationText: 'See 10.1234/beta first, then 10.1234/alpha.',
    })

    expect(output.indexOf('Beta')).toBeLessThan(output.indexOf('Alpha'))
    expect(output.split('\n')[0]).toContain('[1]')
  })

  it('matches a legacy citekey in the default reference-list renderer', () => {
    const output = renderExport('gbt-7714', [second, first], undefined, {
      citationText: '\\cite{alpha2024alpha}',
    })

    expect(output).toBe(renderExport('gbt-7714', [first, second]))
  })

  it('keeps the macro order and the list order on the same numbering', () => {
    const text = '10.1234/beta then 10.1234/alpha'
    const list = renderExport('gbt-7714', [first, second], undefined, { citationText: text })
    const macros = renderExport('citation-macro', [first, second], undefined, { citationText: text })

    expect(list.indexOf('Beta')).toBeLessThan(list.indexOf('Alpha'))
    expect(macros.split('\n')).toHaveLength(2)
    expect(macros.split('\n')[0]).toContain('beta')
  })

  it('keeps capture-order collision suffix ownership when macro lines are reordered', () => {
    const first = reference({ id: 'first', title: 'Shared topic', authors: [{ family: 'Smith' }] })
    const second = reference({ id: 'second', title: 'Shared topic', authors: [{ family: 'Smith' }], addedAt: '2026-12-19T11:00:00.000Z' })
    const output = renderExport('citation-macro', [first, second], 'unicode', { citationText: '\\cite{Smith2024shareda}' })

    expect(output.split('\n')).toEqual(['\\cite{Smith2024shareda}', '\\cite{Smith2024shared}'])
  })

  it('leaves all order-aware output byte-identical without citation commands', () => {
    const formats = ['gbt-7714', 'apa', 'ieee', 'citation-macro', 'citation-macro-word'] as const
    for (const format of formats) {
      expect(renderExport(format, [first, second], undefined, { citationText: 'ordinary prose only' }))
        .toBe(renderExport(format, [first, second]))
    }
  })

  it('falls back to capture order when no body text is given', () => {
    const output = renderExport('gbt-7714', [first, second])

    expect(output.indexOf('Alpha')).toBeLessThan(output.indexOf('Beta'))
  })

  it('leaves the structural exports byte-identical whatever the body text says', () => {
    const formats = ['bibtex', 'bbt-bibtex', 'ris', 'csl-json', 'zotero-csl'] as const

    for (const format of formats) {
      expect(renderExport(format, [first, second], undefined, { citationText: '10.1234/beta then 10.1234/alpha' }))
        .toBe(renderExport(format, [first, second]))
    }
  })
})

describe('citation text plumbing', () => {
  it('parses --cite-text for export and refuses it elsewhere', () => {
    const parsed = parseStoreCommand('export --format=gbt-7714 --cite-text="10.1234/beta"')
    expect('error' in parsed ? parsed.error : parsed.citationText).toBe('10.1234/beta')

    const other = parseStoreCommand('audit --cite-text="x"')
    expect('error' in other).toBe(true)
  })

  it('refuses --cite-text when no order-aware format is requested', () => {
    const parsed = parseStoreCommand('export --format=bibtex --cite-text="10.1234/beta"')
    expect('error' in parsed).toBe(true)
  })

  it('spells out the legacy formats when a macro rides along', () => {
    const flag = exportFormatFlag({
      bibtex: true,
      ris: true,
      bbtBibTex: false,
      cslJson: false,
      zoteroCsl: false,
      gbt7714: false,
      apa: false,
      ieee: false,
      citationMacro: true,
      citationMacroWord: false,
    })

    // The host rejects `--format=both` next to another --format value.
    expect(flag).not.toContain('--format=both')
    expect(flag).toContain('--format=citation-macro')
    expect(flag).toContain('--format=bibtex')
    expect(flag).toContain('--format=ris')
    expect('error' in parseStoreCommand(`export ${flag}`)).toBe(false)
  })

  it('keeps --format=both when no macro is selected', () => {
    const flag = exportFormatFlag({
      bibtex: true,
      ris: true,
      bbtBibTex: false,
      cslJson: false,
      zoteroCsl: false,
      gbt7714: false,
      apa: false,
      ieee: false,
      citationMacro: false,
      citationMacroWord: false,
    })

    expect(flag).toBe('--format=both')
  })

  it('produces a command the host accepts for every format combination', () => {
    const flags: readonly ExportFormatSelection[] = [
      { bibtex: true, ris: true, bbtBibTex: true, cslJson: false, zoteroCsl: false, gbt7714: false, apa: false, ieee: false, citationMacro: true, citationMacroWord: true },
      { bibtex: false, ris: false, bbtBibTex: false, cslJson: false, zoteroCsl: false, gbt7714: true, apa: false, ieee: false, citationMacro: true, citationMacroWord: false },
      { bibtex: true, ris: false, bbtBibTex: true, cslJson: false, zoteroCsl: false, gbt7714: false, apa: false, ieee: false, citationMacro: false, citationMacroWord: true },
      { bibtex: false, ris: false, bbtBibTex: false, cslJson: true, zoteroCsl: false, gbt7714: false, apa: false, ieee: false, citationMacro: true, citationMacroWord: false },
    ]

    for (const selection of flags) {
      const parsed = parseStoreCommand(`export ${exportFormatFlag(selection)}`)
      expect('error' in parsed).toBe(false)
    }
  })
})
