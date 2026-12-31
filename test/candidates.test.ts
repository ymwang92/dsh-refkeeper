import { describe, expect, it } from 'vitest'
import type { Candidate } from '../src/core/candidates.ts'
import { stripMarkup } from '../src/core/text.ts'
import {
  candidateFromModel,
  dedupeKey,
  extractCandidates,
  mergeCandidates,
  rankCandidates,
  sanitizeEvidence,
} from '../src/core/candidates.ts'

function citationCandidate(text: string, seq: number): Candidate {
  const candidates = extractCandidates([{ seq, text }])
  expect(candidates.length).toBeGreaterThan(0)
  return candidates[0] as Candidate
}

describe('dedupeKey', () => {
  it('prefers DOI over everything else', () => {
    expect(
      dedupeKey({ key: '', doi: '10.1/x', arxivId: '2401.01234', isbn: '', reportNumber: '', title: 'T', year: 2024, url: '' }),
    ).toBe('doi:10.1/x')
  })

  it('prioritizes PMID and PMCID after DOI and arXiv', () => {
    const candidate = {
      key: '', doi: '', arxivId: '', pmid: '12345678', pmcid: 'PMC1234567',
      isbn: '', reportNumber: '', title: 'A Title', year: 2024, url: '',
    }
    expect(dedupeKey(candidate)).toBe('pmid:12345678')
    expect(dedupeKey({ ...candidate, pmid: undefined })).toBe('pmcid:PMC1234567')
  })

  it('falls back to normalized title + year', () => {
    const a = dedupeKey({ key: '', doi: '', arxivId: '', isbn: '', reportNumber: '', title: 'Attention Is All You Need', year: 2017, url: '' })
    const b = dedupeKey({ key: '', doi: '', arxivId: '', isbn: '', reportNumber: '', title: 'attention  is all you need', year: 2017, url: '' })
    expect(a).toBe(b)
    expect(a.startsWith('title:')).toBe(true)
  })
})

describe('extractCandidates', () => {
  it('merges the same DOI seen in two turns into one candidate with both seqs', () => {
    const candidates = extractCandidates([
      { seq: 3, text: 'See https://doi.org/10.1038/s41586-024-00001-x' },
      { seq: 9, text: 'As reported in 10.1038/S41586-024-00001-X earlier.' },
    ])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.evidence).toEqual([3, 9])
    expect(candidates[0]?.doi).toBe('10.1038/s41586-024-00001-x')
  })

  it('attaches both labeled PubMed identifiers from the citation line', () => {
    const candidate = citationCandidate(
      'Smith, J. (2020). A study of PubMed identifiers. Journal of Testing, 1(2), 3-4. PMID: 12345678 PMCID: PMC1234567',
      6,
    )
    expect(candidate.pmid).toBe('12345678')
    expect(candidate.pmcid).toBe('PMC1234567')
    expect(candidate.key).toBe('pmid:12345678')
  })

  it('skips a bare weak URL but keeps a strong publisher URL', () => {
    expect(extractCandidates([{ seq: 1, text: 'https://example.org/whatever' }])).toEqual([])
    const kept = extractCandidates([{ seq: 1, text: 'https://www.nature.com/articles/abc' }])
    expect(kept).toHaveLength(1)
    expect(kept[0]?.type).toBe('webpage')
  })

  it('extracts identifiers from URL-only user and assistant messages', () => {
    const cases: readonly { readonly url: string; readonly field: 'doi' | 'arxivId'; readonly value: string }[] = [
      { url: 'https://arxiv.org/abs/2401.01234', field: 'arxivId', value: '2401.01234' },
      { url: 'https://arxiv.org/pdf/2401.01234v2', field: 'arxivId', value: '2401.01234' },
      { url: 'https://arxiv.org/format/2401.01234v2', field: 'arxivId', value: '2401.01234' },
      { url: 'https://arxiv.org/format/math.GT/0309136v2', field: 'arxivId', value: 'math.GT/0309136' },
      { url: 'https://export.arxiv.org/format/2401.01234', field: 'arxivId', value: '2401.01234' },
      { url: 'https://doi.org/10.1000/doi-host', field: 'doi', value: '10.1000/doi-host' },
      { url: 'https://dx.doi.org/10.1000/dx-host', field: 'doi', value: '10.1000/dx-host' },
      { url: 'https://www.biorxiv.org/content/10.1101/2024.01.02.573001', field: 'doi', value: '10.1101/2024.01.02.573001' },
      { url: 'https://www.medrxiv.org/content/10.1101/2024.01.02.573002', field: 'doi', value: '10.1101/2024.01.02.573002' },
    ]

    for (const role of ['user', 'assistant'] as const) {
      for (const [index, sample] of cases.entries()) {
        const candidates = extractCandidates([{ seq: index + 1, role, text: sample.url }])
        expect(candidates).toHaveLength(1)
        expect(candidates[0]?.[sample.field]).toBe(sample.value)
        expect(candidates[0]?.title).toBe('')
      }
    }
  })

  it('does not invent DOI or arXiv identifiers from publisher or forum URLs', () => {
    for (const url of [
      'https://www.nature.com/articles/s41586-024-00001-x',
      'https://openreview.net/forum?id=abc123',
      'https://www.sciencedirect.com/science/article/pii/S0000000000000000',
    ]) {
      const candidates = extractCandidates([{ seq: 1, text: url }])
      expect(candidates.every((candidate) => candidate.doi === '' && candidate.arxivId === '')).toBe(true)
    }
  })

  it('attaches an identifier that sits on the same line as a citation string', () => {
    const candidate = citationCandidate(
      'Zhang, S. (2024). A study of retrieval augmentation. Journal of Testing, 2(1), 3-9. doi:10.1000/jt.2024.1',
      5,
    )
    expect(candidate.doi).toBe('10.1000/jt.2024.1')
    expect(candidate.origins).toContain('citation')
    expect(candidate.title).toBe('A study of retrieval augmentation')
  })

  it('unescapes a LaTeX-escaped underscore in a copied journal title', () => {
    const candidate = citationCandidate(
      'Nippgen, Fabian, et al. "Watershed memory at the C\\_oweeta Hydrologic Laboratory: The effect of past precipitation and storage on hydrologic response." Water Resources Research 52.3 (2016): 1673-1695.',
      7,
    )
    expect(candidate.title).toContain('C_oweeta')
    expect(candidate.title).not.toContain('C_ oweeta')
  })

  it('unwraps paired lowercase scp tags while preserving other tags and ordinary spaces', () => {
    expect(stripMarkup('<scp>C</scp>oweeta')).toBe('Coweeta')
    expect(stripMarkup('<scp>C</scp>oweeta <i>Hydrologic</i> <sub>Lab</sub> <sup>1</sup>'))
      .toBe('Coweeta <i>Hydrologic</i> <sub>Lab</sub> <sup>1</sup>')
    expect(stripMarkup('<SCP>C</SCP>oweeta')).toBe('<SCP>C</SCP>oweeta')
    expect(stripMarkup('C oweeta Hydrologic L aboratory')).toBe('C oweeta Hydrologic L aboratory')
  })

  it('strips Crossref small-caps tags from extracted journal titles', () => {
    const candidate = citationCandidate(
      'Nippgen, Fabian, et al. "Watershed memory at the <scp>C</scp>oweeta Hydrologic L<scp>ab</scp>oratory: The effect of past precipitation and storage on hydrologic response." Water Resources Research 52.3 (2016): 1673-1695.',
      8,
    )
    expect(candidate.title).toBe(
      'Watershed memory at the Coweeta Hydrologic Laboratory: The effect of past precipitation and storage on hydrologic response',
    )
    expect(candidate.title).not.toContain('<scp>')
    expect(candidate.title).not.toContain('</scp>')
  })
})

describe('mergeCandidates', () => {
  it('lets model-supplied fields beat regex guesses, including the year', () => {
    const fromRegex = citationCandidate(
      'Zhang, S. (2020). Attention is not all you need. Nature, 1(1), 1-2. doi:10.1038/abc',
      1,
    )
    const fromModel = candidateFromModel({
      title: 'Attention Is All You Need',
      doi: '10.1038/ABC',
      year: 2017,
      authors: ['Vaswani, A.'],
    })
    expect(fromModel.key).toBe(fromRegex.key)

    const merged = mergeCandidates(fromRegex, fromModel)
    expect(merged.title).toBe('Attention Is All You Need')
    expect(merged.year).toBe(2017)
    expect(merged.authors).toEqual(['Vaswani, A.'])
    expect(merged.origins).toEqual(expect.arrayContaining(['citation', 'model']))
    expect(merged.needsModelEnrichment).toBe(false)
  })

  it('rekeys a title candidate when a PMID is added', () => {
    const fromCitation = citationCandidate(
      'Smith, J. (2020). A study of rekeying. Journal of Testing, 1(2), 3-4.',
      1,
    )
    const fromModel = candidateFromModel({
      title: 'A study of rekeying',
      year: 2020,
      authors: ['Smith, J.'],
      pmid: '12345678',
    })
    expect(fromCitation.key).toMatch(/^title:/u)
    expect(mergeCandidates(fromCitation, fromModel).key).toBe('pmid:12345678')
  })

  it('keeps the existing value when only the incoming field is empty', () => {
    const a = candidateFromModel({ title: 'A Study', doi: '10.1/x', year: 2020, authors: ['A'] })
    const b = candidateFromModel({ title: 'A Study', doi: '10.1/x', year: 2020, authors: [] })
    const merged = mergeCandidates(a, b)
    expect(merged.authors).toEqual(['A'])
  })

  it('retains link identifiers when rekeying to a book identifier', () => {
    const current = candidateFromModel({ title: 'A Linked Book', type: 'book' })
    const incoming = candidateFromModel({
      title: 'A Linked Book',
      type: 'book',
      lccn: '2024-00123',
      oclc: '123456789',
      openlibraryId: 'ol654321m',
    })

    const merged = mergeCandidates(current, incoming)
    expect(merged.key).toBe('lccn:2024-00123')
    expect(merged.lccn).toBe('2024-00123')
    expect(merged.oclc).toBe('123456789')
    expect(merged.openlibraryId).toBe('OL654321M')
  })
})

describe('report candidate confidence', () => {
  it('keeps high-confidence reports and filters bare standards', () => {
    const reports = extractCandidates([{
      seq: 1,
      text: 'PB123456; NUREG-1234; WHO/AB/1234; DOE/BR-123456; NASA/TM-2020-12345; NTRS 123456; NACA 1234; AD-A123456; EPA-600-R-123',
    }])
    expect(reports.map((candidate) => candidate.reportNumber).sort()).toEqual([
      'AD-A123456', 'DOE/BR-123456', 'EPA-600-R-123', 'NACA1234',
      'NASA/TM-2020-12345', 'NTRS123456', 'NUREG-1234', 'PB123456', 'WHO/AB/1234',
    ])
    expect(reports.every((candidate) => candidate.confidence === 0.8)).toBe(true)

    const rfcCandidates = extractCandidates([{
      seq: 2,
      text: 'RFC-9110; RFC-822; RFC-2616',
    }])
    expect(rfcCandidates
      .map(({ reportNumber, confidence }) => ({ reportNumber, confidence }))
      .sort((left, right) => (left.reportNumber ?? '').localeCompare(right.reportNumber ?? '')),
    ).toEqual([
      { reportNumber: 'RFC-2616', confidence: 0.8 },
      { reportNumber: 'RFC-822', confidence: 0.8 },
      { reportNumber: 'RFC-9110', confidence: 0.8 },
    ])

    const standards = [
      'RFC 1918', 'RFC 2616', 'RFC 5322', 'RFC 2119', 'ISO 9001', 'ISO 8601', 'GB/T 12345',
    ]
    for (const text of standards) {
      expect(extractCandidates([{ seq: 3, text }])).toEqual([])
    }
  })
})

describe('rankCandidates', () => {
  it('orders by confidence, then article type, then title', () => {
    const low = candidateFromModel({ title: 'B study', doi: '10.1/b', year: 2020, authors: ['B'] })
    const high = candidateFromModel({ title: 'A study', year: 2021, authors: ['A'] })
    const ranked = rankCandidates([low, { ...high, confidence: 0.99 }])
    expect(ranked[0]?.title).toBe('A study')
  })
})

describe('candidateFromModel', () => {
  it('flags incomplete model input for enrichment', () => {
    expect(candidateFromModel({ title: 'Only a title' }).needsModelEnrichment).toBe(true)
    expect(
      candidateFromModel({ title: 'Complete record', year: 2024, authors: ['A. Author'], doi: '10.1/y' }).needsModelEnrichment,
    ).toBe(false)
  })

  it('normalizes identifiers and trims fields', () => {
    const candidate = candidateFromModel({
      title: '  Spaced   title  ',
      arxivId: '2401.01234v2',
      authors: ['  Zhang, S.  '],
      year: 2024,
    })
    expect(candidate.title).toBe('Spaced title')
    expect(candidate.arxivId).toBe('2401.01234')
    expect(candidate.authors).toEqual(['Zhang, S.'])
  })
})

describe('identity requirement', () => {
  it('never mints a key from a blank title', () => {
    const key = dedupeKey({ key: '', doi: '', arxivId: '', isbn: '', reportNumber: '', title: '   ', year: 2024, url: '' })
    expect(key).toBe('')
  })

  it('drops a citation-shaped line that produced no usable identity', () => {
    const candidates = extractCandidates([{ seq: 3, text: '(2024). Something. Journal, 1(2), 3-4.' }])
    expect(candidates).toEqual([])
  })

  it('reindexes a title candidate when a later same-title citation adds PMID', () => {
    const candidates = extractCandidates([
      { seq: 1, text: 'Smith, J. (2020). A study of rekeying. Journal of Testing, 1(2), 3-4.' },
      { seq: 2, text: 'PMID: 12345678' },
      { seq: 3, text: 'Smith, J. (2020). A study of rekeying. Journal of Testing, 1(2), 3-4. PMID: 12345678' },
    ])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.key).toBe('pmid:12345678')
    expect(candidates[0]?.evidence).toEqual([1, 2, 3])
  })

  it('keeps a citation with a real title', () => {
    const candidates = extractCandidates([
      { seq: 4, text: 'Zhang, S., & Li, W. (2024). Attention is not all you need. Nature Machine Intelligence, 6(3), 45-67.' },
    ])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.key.startsWith('title:')).toBe(true)
  })

  it('keeps a prose DOI visible after a complete field record', () => {
    const candidates = extractCandidates([{
      seq: 4,
      text: [
        'Title-题名：A Field Record That Must Remain Separate',
        'Author-作者：王, 明',
        'Year-年：2024',
        'The following prose contains DOI 10.1234/prose-after-field-record.',
      ].join('\n'),
    }])
    expect(candidates).toHaveLength(2)
    expect(candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'A Field Record That Must Remain Separate', year: 2024 }),
      expect.objectContaining({ doi: '10.1234/prose-after-field-record' }),
    ]))
  })

  it('keeps colon-bearing DOI prose visible after a complete field record', () => {
    const candidates = extractCandidates([{
      seq: 4,
      text: [
        'Title-题名：A Field Record That Must Remain Separate',
        'Author-作者：王, 明',
        'Year-年：2024',
        '请核验另一篇文献 DOI: 10.1234/colon-after-field-record',
      ].join('\n'),
    }])
    expect(candidates).toHaveLength(2)
    expect(candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'A Field Record That Must Remain Separate', year: 2024 }),
      expect.objectContaining({ doi: '10.1234/colon-after-field-record', origins: ['identifier'] }),
    ]))
  })

  it('keeps a weak URL visible after a recognized field record without accepting bare weak URLs', () => {
    const candidates = extractCandidates([{
      seq: 4,
      text: [
        'Title-题名：A Field Record That Must Remain Separate',
        'Author-作者：王, 明',
        'Year-年：2024',
        '请核验另一篇文献 https://example.org/other-prose',
      ].join('\n'),
    }])
    expect(candidates).toHaveLength(2)
    expect(candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'A Field Record That Must Remain Separate', year: 2024 }),
      expect.objectContaining({ url: 'https://example.org/other-prose', origins: ['identifier'] }),
    ]))
    expect(extractCandidates([{ seq: 4, text: 'https://example.org/other-prose' }])).toEqual([])
  })

  it('carries a GB/T online journal URL and DOI onto the citation candidate', () => {
    const candidates = extractCandidates([{
      seq: 4,
      text: '李明. 检索增强生成方法[J/OL]. 信息检索学报, 2024, 12(3): 1-16. doi:10.1234/jol.2024.001 https://journal.example.org/article/1',
    }])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      title: '检索增强生成方法',
      type: 'journalArticle',
      year: 2024,
      doi: '10.1234/jol.2024.001',
      url: 'https://journal.example.org/article/1',
    })
  })

  it('uses a BibTeX eprint as the candidate arXiv ID', () => {
    const candidate = citationCandidate(
      '@article{vaswani2017, title={Attention Is All You Need}, author={Vaswani, Ashish}, year={2017}, eprint={1706.03762}}',
      5,
    )
    expect(candidate).toMatchObject({
      title: 'Attention Is All You Need',
      authors: ['Vaswani, Ashish'],
      year: 2017,
      arxivId: '1706.03762',
    })
  })

  it('attaches LCCN, OCLC and Open Library IDs from links on an APA citation line', () => {
    const candidates = extractCandidates([{
      seq: 5,
      text: 'Miller, A. (2024). A study of linked books. Example Press. https://lccn.loc.gov/2024-00123 https://www.worldcat.org/title/123456789 https://openlibrary.org/books/OL123M',
    }])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      type: 'book',
      lccn: '2024-00123',
      oclc: '123456789',
      openlibraryId: 'OL123M',
    })
  })
})

describe('tool output is opt-in', () => {
  const toolOutput = {
    seq: 9,
    role: 'tool' as const,
    text: 'found 10.1000/abc and arXiv:2401.01234; PMID: 12345678 and PMCID: PMC1234567; see also Zhang, S. (2024). A Title. Journal, 1(2), 3-4. and https://example.com/x and https://www.nature.com/articles/abc and https://openlibrary.org/books/OL123M?ref=tool#edition https://www.worldcat.org/title/123456789?view=full https://lccn.loc.gov/2024-00123?source=tool',
  }

  it('excludes tool output by default', () => {
    expect(extractCandidates([toolOutput])).toEqual([])
  })

  it('opts in to tool DOI, arXiv, PubMed IDs and strong URL candidates, but not citations or weak URLs', () => {
    const candidates = extractCandidates([toolOutput], { includeTools: true })
    expect(candidates.map((candidate) => candidate.doi)).toContain('10.1000/abc')
    expect(candidates.map((candidate) => candidate.arxivId)).toContain('2401.01234')
    expect(candidates.map((candidate) => candidate.pmid)).toContain('12345678')
    expect(candidates.map((candidate) => candidate.pmcid)).toContain('PMC1234567')
    expect(candidates.some((candidate) => candidate.type === 'book' && candidate.openlibraryId === 'OL123M')).toBe(true)
    expect(candidates.some((candidate) => candidate.type === 'book' && candidate.oclc === '123456789')).toBe(true)
    expect(candidates.some((candidate) => candidate.type === 'book' && candidate.lccn === '2024-00123')).toBe(true)
    expect(candidates.map((candidate) => candidate.url)).not.toContain('https://openlibrary.org/books/OL123M?ref=tool#edition')
    expect(candidates.map((candidate) => candidate.url)).not.toContain('https://www.worldcat.org/title/123456789?view=full')
    expect(candidates.map((candidate) => candidate.url)).not.toContain('https://lccn.loc.gov/2024-00123?source=tool')
    expect(candidates.map((candidate) => candidate.url)).toContain('https://www.nature.com/articles/abc')
    expect(candidates.map((candidate) => candidate.url)).not.toContain('https://example.com/x')
    expect(candidates.map((candidate) => candidate.title)).not.toContain('A Title')
  })

  it('keeps user and assistant extraction unchanged', () => {
    const sources = [
      { seq: 10, role: 'user' as const, text: 'Zhang, S. (2024). A Title. Journal, 1(2), 3-4.' },
      { seq: 11, role: 'assistant' as const, text: 'Li, W. (2023). Another Study. Science, 1(2), 3-4.' },
    ]
    for (const options of [undefined, { includeTools: true }]) {
      const candidates = options === undefined ? extractCandidates(sources) : extractCandidates(sources, options)
      expect(candidates.map((candidate) => candidate.title)).toEqual(['A Title', 'Another Study'])
    }
  })
})

describe('sanitizeEvidence', () => {
  it('drops negative, fractional and out-of-window seqs, then dedupes and sorts', () => {
    expect(sanitizeEvidence([8, -1, 2.5, 99, 8, 3], new Set([3, 8]))).toEqual([3, 8])
  })

  it('keeps every non-negative integer when there is no window to check', () => {
    expect(sanitizeEvidence([8, -1, 4], undefined)).toEqual([4, 8])
  })
})
