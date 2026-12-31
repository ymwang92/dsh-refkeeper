import { describe, expect, it, vi } from 'vitest'
import { extractCitations, parseBibtexBlock, parseBibtexBlocks, splitAuthors } from '../src/core/citations.ts'

function first(text: string) {
  const hits = extractCitations(text)
  expect(hits.length).toBeGreaterThan(0)
  return hits[0]
}

describe('GB/T 7714 (Chinese journals)', () => {
  it('parses a journal article', () => {
    const hit = first('张三, 李四. 深度学习在医学影像中的应用综述[J]. 计算机学报, 2024, 47(3): 1-15.')
    expect(hit).toMatchObject({
      style: 'gbt7714',
      type: 'journalArticle',
      title: '深度学习在医学影像中的应用综述',
      year: 2024,
      container: '计算机学报',
      volume: '47',
      issue: '3',
      pages: '1-15',
    })
    expect(hit.authors).toEqual(['张三', '李四'])
  })

  it('accepts a four-character Chinese title', () => {
    const hit = first('王五. 数据结构[M]. 北京: 高等教育出版社, 2020.')
    expect(hit).toMatchObject({ type: 'book', title: '数据结构', year: 2020 })
  })

  it('maps the report and thesis type codes', () => {
    expect(first('某机构. 中国人工智能发展报告[R]. 北京: 中国科学技术出版社, 2023.').type).toBe('report')
    expect(first('赵六. 面向大规模图数据的表示学习研究[D]. 北京: 清华大学, 2022.').type).toBe('thesis')
  })

  it('parses an online thesis with fullwidth Chinese punctuation', () => {
    const hit = first('赵六．面向大规模图数据的表示学习研究【D/OL】。清华大学学位论文，2022。https://doi.org/10.1234/thesis-online')
    expect(hit).toMatchObject({
      type: 'thesis',
      title: '面向大规模图数据的表示学习研究',
      year: 2022,
      container: '清华大学学位论文',
      doi: '10.1234/thesis-online',
    })
  })

  it('parses a conference collection after the GB/T [C]// editor segment', () => {
    const hit = first('张三. 面向学术检索的并行方法[C]// 李四主编. 信息检索技术会议论文集, 2023: 10-18.')
    expect(hit).toMatchObject({
      type: 'conferencePaper',
      title: '面向学术检索的并行方法',
      year: 2023,
      container: '信息检索技术会议论文集',
      pages: '10-18',
    })
  })

  it.each([
    [
      'without an editor segment',
      '张三. 面向学术检索的并行方法[C]//信息检索技术会议论文集. 北京: 高等教育出版社, 2023: 10-18.',
      '信息检索技术会议论文集',
    ],
    [
      'with a Chinese editor and publisher/place tail',
      '张三. 面向学术检索的并行方法[C]//李四, 主编. 信息检索技术会议论文集. 北京: 高等教育出版社, 2023: 10-18.',
      '信息检索技术会议论文集',
    ],
    [
      'with an English eds. segment and publisher/place tail',
      '张三. 面向学术检索的并行方法[C]//Miller, A., eds. Proceedings on Retrieval. New York: Example Press, 2024: 1-6.',
      'Proceedings on Retrieval',
    ],
  ])('keeps the conference collection only for [C]// $0', (_label, text, container) => {
    const hit = first(text)
    expect(hit).toMatchObject({
      type: 'conferencePaper',
      year: text.includes('2024') ? 2024 : 2023,
      container,
    })
  })

  it('parses an online journal citation and normalizes its DOI', () => {
    const hit = first('李明. 检索增强生成方法[J/OL]. 信息检索学报, 2024, 12(3): 1-16. https://doi.org/10.1234/jol.2024.001')
    expect(hit).toMatchObject({
      type: 'journalArticle',
      title: '检索增强生成方法',
      year: 2024,
      container: '信息检索学报',
      volume: '12',
      issue: '3',
      pages: '1-16',
      doi: '10.1234/jol.2024.001',
    })
  })

  it('preserves full surname/given-name pairs and removes et al. / 等 markers', () => {
    expect(splitAuthors('Smith, John; Doe, Jane; Taylor, Mary Ann; 张三; 李四; et al.'))
      .toEqual(['Smith, John', 'Doe, Jane', 'Taylor, Mary Ann', '张三', '李四'])
    expect(splitAuthors('张三, 李四, 王五等')).toEqual(['张三', '李四', '王五'])
    expect(splitAuthors('Smith; J.; Doe')).toEqual(['Smith', 'J.', 'Doe'])
  })
})

describe('APA (English journals)', () => {
  it('parses author, year, title, journal, volume/issue', () => {
    const hit = first(
      'Zhang, S., & Li, W. (2024). Attention is not all you need. Nature Machine Intelligence, 6(3), 45-67.',
    )
    expect(hit).toMatchObject({
      style: 'apa',
      title: 'Attention is not all you need',
      year: 2024,
      container: 'Nature Machine Intelligence',
      volume: '6',
      issue: '3',
    })
    // Two authors, not four: initials stay attached to their surname.
    expect(hit.authors).toEqual(['Zhang, S.', 'Li, W.'])
  })
})

describe('IEEE (English journals)', () => {
  it('parses a numbered entry with vol/no/pp', () => {
    const hit = first(
      '[1] A. Vaswani, "Attention is all you need," NeurIPS, vol. 30, no. 2, pp. 5998-6008, 2017.',
    )
    expect(hit).toMatchObject({
      style: 'ieee',
      title: 'Attention is all you need',
      year: 2017,
      container: 'NeurIPS',
      volume: '30',
      issue: '2',
      pages: '5998-6008',
    })
  })
})

describe('Vancouver (numbered biomedical references)', () => {
  it('parses a numbered journal citation with issue and page range exactly', () => {
    const input = '1. Smith J, Doe A. Title of the work. Journal Name. 2020;12(3):45-67.'
    expect(first(input)).toEqual({
      style: 'vancouver',
      type: 'journalArticle',
      title: 'Title of the work',
      authors: ['Smith, J', 'Doe, A'],
      year: 2020,
      container: 'Journal Name',
      volume: '12',
      issue: '3',
      pages: '45-67',
      doi: '',
      raw: input,
      confidence: 0.5,
    })
  })

  it('normalizes an optional DOI', () => {
    const input = '2. Smith J, Doe A. Title of the work. Journal Name. 2020;12(3):45-67. doi:10.1000/abc'
    expect(first(input)).toEqual({
      style: 'vancouver',
      type: 'journalArticle',
      title: 'Title of the work',
      authors: ['Smith, J', 'Doe, A'],
      year: 2020,
      container: 'Journal Name',
      volume: '12',
      issue: '3',
      pages: '45-67',
      doi: '10.1000/abc',
      raw: input,
      confidence: 0.5,
    })
  })

  it('parses a volume without an issue', () => {
    const input = '3. Smith J. Title of the work. Journal Name. 2020;12:45-67.'
    expect(first(input)).toEqual({
      style: 'vancouver',
      type: 'journalArticle',
      title: 'Title of the work',
      authors: ['Smith, J'],
      year: 2020,
      container: 'Journal Name',
      volume: '12',
      issue: '',
      pages: '45-67',
      doi: '',
      raw: input,
      confidence: 0.5,
    })
  })

  it('accepts a three-letter month before the volume', () => {
    const input = '4. Smith J, Doe A, Brown B. Title of the work. Journal Name. 2020 Mar;12(3):45-67.'
    expect(first(input)).toEqual({
      style: 'vancouver',
      type: 'journalArticle',
      title: 'Title of the work',
      authors: ['Smith, J', 'Doe, A', 'Brown, B'],
      year: 2020,
      container: 'Journal Name',
      volume: '12',
      issue: '3',
      pages: '45-67',
      doi: '',
      raw: input,
      confidence: 0.5,
    })
  })

  it.each(['e12345', 'e1-e12'])('parses electronic pages %s exactly', (pages) => {
    const input = `5. Jones A. Title of the work. Medical Journal. 2020;8(1):${pages}.`
    expect(first(input)).toEqual({
      style: 'vancouver',
      type: 'journalArticle',
      title: 'Title of the work',
      authors: ['Jones, A'],
      year: 2020,
      container: 'Medical Journal',
      volume: '8',
      issue: '1',
      pages,
      doi: '',
      raw: input,
      confidence: 0.5,
    })
  })

  it('converts trailing uppercase initials but preserves surnames without them', () => {
    const input = '6. Smith JA, Doe A, B C, Van Der Berg. Title of the work. Journal Name. 2020;12(3):45-67.'
    expect(first(input)?.authors).toEqual(['Smith, JA', 'Doe, A', 'B, C', 'Van Der Berg'])
    expect(first('7. Van Der Berg SM. Title of the work. Journal Name. 2020;12(3):45-67.')?.authors)
      .toEqual(['Van Der Berg, SM'])
  })

  it('keeps at least ten authors and caps the result at fifty', () => {
    const manyAuthors = Array.from({ length: 12 }, (_, index) => `Researcher${index} ABC`)
    const manyInput = `8. ${manyAuthors.join(', ')}. Title of the work. Journal Name. 2020;12(3):45-67.`
    expect(first(manyInput)?.authors).toEqual(manyAuthors.map((author) => author.replace(' ABC', ', ABC')))

    const cappedAuthors = Array.from({ length: 51 }, (_, index) => `A${index} B`)
    const cappedInput = `9. ${cappedAuthors.join(', ')}. Title of the work. Journal Name. 2020;12(3):45-67.`
    expect(first(cappedInput)?.authors).toEqual(cappedAuthors.slice(0, 50).map((author) => author.replace(' B', ', B')))
  })

  it('rejects numbered prose without a year and leaves repeated APA lines as APA', () => {
    expect(extractCitations('1. Open the file and click Save.\n2. First step. Second step.')).toEqual([])

    const apa = 'Smith, J. (2020). An APA reference. J, 12, 45.'
    const hits = extractCitations(`${apa}\n${apa}`)
    expect(hits).toHaveLength(1)
    expect(hits[0]).toEqual({
      style: 'apa',
      type: 'journalArticle',
      title: 'An APA reference',
      authors: ['Smith, J.'],
      year: 2020,
      container: 'J',
      volume: '',
      issue: '',
      pages: '',
      doi: '',
      raw: apa,
      confidence: 0.5,
    })
  })
})

describe('rejection rules', () => {
  it('drops a citation string with no plausible year', () => {
    expect(extractCitations('[1] A. Author, "A title that is long enough," Journal, vol. 1, pp. 1-2.')).toEqual([])
  })

  it('drops prose that merely contains brackets', () => {
    expect(extractCitations('The paper [J] says something interesting about retrieval augmented generation.')).toEqual([])
  })

  it('drops over-long lines that are prose, not references', () => {
    const prose = `张三. ${'很长的段落文字。'.repeat(80)}[J]. 2024.`
    expect(extractCitations(prose)).toEqual([])
  })

  it('parses several references from one block, one per line', () => {
    const hits = extractCitations(
      [
        '张三, 李四. 深度学习在医学影像中的应用综述[J]. 计算机学报, 2024, 47(3): 1-15.',
        'Zhang, S. (2023). A second paper about retrieval. Journal of Testing, 2(1), 3-9.',
      ].join('\n'),
    )
    expect(hits).toHaveLength(2)
  })
})

describe('DOI punctuation', () => {
  it('drops the sentence full stop after a DOI in an APA line', () => {
    const hit = first(
      'Zhang, S., & Li, W. (2024). Attention is not all you need. Nature Machine Intelligence, 6(3), 45-67. doi:10.1000/abc.',
    )
    expect(hit.doi).toBe('10.1000/abc')
  })

  it('drops the full stop after a doi.org link in an IEEE line', () => {
    const hit = first(
      '[1] A. Author, "Deep learning for X," Journal, vol. 12, no. 3, pp. 45-67, 2024. https://doi.org/10.1000/xyz.',
    )
    expect(hit.doi).toBe('10.1000/xyz')
  })
})


describe('wrapped reference strings', () => {
  it('parses a citation split across two lines', () => {
    const text = `Wells, N., Goddard, S., & Hayes, M. J. (2004). A self-calibrating Palmer Drought Severity Index. Journal of Climate, 17(12),
2335–2351. https://doi.org/10.1175/1520-0442(2004)017<2335:ASPDSI>2.0.CO;2`
    const hits = extractCitations(text)
    expect(hits).toHaveLength(1)
    expect(hits[0]?.title).toBe('A self-calibrating Palmer Drought Severity Index')
    expect(hits[0]?.year).toBe(2004)
  })

  it('keeps the DOI when only the glued line carries it', () => {
    const text = `Wells, N., Goddard, S., & Hayes, M. J. (2004). A self-calibrating Palmer Drought Severity Index. Journal of Climate, 17(12),
2335–2351. https://doi.org/10.1175/1520-0442(2004)017<2335:ASPDSI>2.0.CO;2`
    const hits = extractCitations(text)
    expect(hits[0]?.doi).toBe('10.1175/1520-0442(2004)017<2335:aspdsi>2.0.co;2')
    expect(hits[0]?.pages).toBe('2335–2351')
  })
})

describe('lead-in prose before a citation', () => {
  it('does not keep the sentence that introduces the reference', () => {
    const hit = extractCitations(
      'Please cite: Wells, N., Goddard, S., & Hayes, M. J. (2004). A self-calibrating Palmer Drought Severity Index. Journal of Climate, 17(12), 2335–2351.',
    )[0]
    expect(hit?.authors[0]).toBe('Wells, N.')
  })
})

describe('Markdown decoration around a quoted reference', () => {
  // A model answer renders a reference line as a quotation and italicises the
  // journal, so the blockquote marker and the asterisks reach the parser. They
  // are presentation, not data: `> Daly, C.` is an author named Daly, and
  // `*International Journal of Climatology*` is a journal, not a wildcard.
  const quoted =
    '> Daly, C., Halbleib, M., Smith, J. I. (2008). Physiographically sensitive mapping of temperature. ' +
    '*International Journal of Climatology*, 28(15), 2031-2064. https://doi.org/10.1002/joc.1688'

  it('does not keep the blockquote marker in the first author', () => {
    const hit = first(quoted)
    expect(hit.authors[0]).toBe('Daly, C.')
    expect(hit.authors).not.toContain('> Daly, C.')
  })

  it('does not keep emphasis markers in the journal or the title', () => {
    const hit = first(quoted)
    expect(hit.container).toBe('International Journal of Climatology')
    expect(hit.title).toBe('Physiographically sensitive mapping of temperature')
  })
})

describe('BibTeX citations', () => {
  it.each([
    ['article', 'journalArticle'],
    ['inproceedings', 'conferencePaper'],
    ['conference', 'conferencePaper'],
    ['book', 'book'],
    ['inbook', 'book'],
    ['incollection', 'book'],
    ['techreport', 'report'],
    ['report', 'report'],
    ['unpublished', 'report'],
    ['phdthesis', 'thesis'],
    ['mastersthesis', 'thesis'],
    ['misc', 'webpage'],
    ['manual', 'webpage'],
  ] as const)('maps @%s to %s', (entryType, expectedType) => {
    const hit = parseBibtexBlock(`@${entryType}{key, title={A test title}, year={2024}}`)
    expect(hit?.type).toBe(expectedType)
    expect(hit?.style).toBe('bibtex')
  })

  it.each([
    ['modern ID', '1706.03762', '1706.03762'],
    ['versioned modern ID', '1706.03762v5', '1706.03762'],
    ['arXiv-prefixed modern ID', 'arXiv:1706.03762', '1706.03762'],
    ['legacy category ID', 'math.GT/0309136', 'math.GT/0309136'],
    ['prefixed versioned legacy ID', 'arXiv:math.GT/0309136v2', 'math.GT/0309136'],
  ] as const)('extracts a valid BibTeX eprint (%s)', (_label, eprint, arxivId) => {
    const hit = parseBibtexBlock(`@article{arxiv, title={A test title}, year={2024}, eprint={${eprint}}}`)
    expect(hit?.arxivId).toBe(arxivId)
  })

  it.each(['abc', '12345'] as const)('ignores invalid eprint %s and preserves citation fields', (eprint) => {
    const hit = parseBibtexBlock(
      `@article{invalid, author={Ashish Vaswani}, title={Attention Is All You Need}, year={2017}, eprint={${eprint}}}`,
    )
    expect(hit).toMatchObject({ title: 'Attention Is All You Need', authors: ['Vaswani, Ashish'], year: 2017 })
    expect(hit?.arxivId).toBeUndefined()
  })

  it('maps article fields exactly, including nested braces and normalized authors', () => {
    const record = `@article{smith2024,
  author = {John Smith and Jane Q. Doe and {Research and Development Group}},
  title = {A {nested} title for testing},
  year = {2024-06},
  journal = {Journal of Tests},
  volume = {12},
  number = {3},
  pages = {101--115},
  doi = {https://doi.org/10.1000/AbC}
}`

    expect(parseBibtexBlock(record)).toEqual({
      style: 'bibtex',
      type: 'journalArticle',
      title: 'A nested title for testing',
      authors: ['Smith, John', 'Doe, Jane Q.', 'Research and Development Group'],
      year: 2024,
      container: 'Journal of Tests',
      volume: '12',
      issue: '3',
      pages: '101--115',
      doi: '10.1000/abc',
      raw: record,
      confidence: 0.9,
    })
  })

  it('does not strip explicit suffixes from BibTeX authors', () => {
    const hit = parseBibtexBlock('@book{suffix, title={A book}, author={George C. Clark, Jr.}, year={2024}}')
    expect(hit?.authors).toEqual(['George C. Clark, Jr.'])
  })

  it('preserves every author when the list exceeds ten names', () => {
    const authors = Array.from({ length: 12 }, (_, index) => `Given${index} Family${index}`)
    const record = `@article{many, title={A title with many authors}, author={${authors.join(' and ')}}, year={2024}}`
    const hit = parseBibtexBlock(record)

    expect(hit?.authors).toEqual(authors.map((author, index) => `Family${index}, Given${index}`))
  })

  it('expands @string and month macros, including concatenated values', () => {
    const text = `@string{journalname = {Journal of Tests}}
@string{titleprefix = "Macro "}
@string{titlesuffix = {Title}}
@article{macro,
  author = {Ada Lovelace},
  title = titleprefix # titlesuffix,
  journal = journalname,
  month = jan,
  year = {2024/06}
}`
    const hits = parseBibtexBlocks(text)

    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({
      style: 'bibtex',
      title: 'Macro Title',
      authors: ['Lovelace, Ada'],
      year: 2024,
      container: 'Journal of Tests',
    })
  })

  it('scans multiple nested, quoted and parenthesized records while skipping comments and strings', () => {
    const text = `@comment{ignore this fake record @article{fake, title={Not a hit}, year=2000}}
@string{venue = {Proceedings of Tests}}
@inproceedings{nested,
  title = {A {nested} title},
  booktitle = venue,
  year = {2024}
}
@misc(quoted, title = "A quoted {nested} title with (parentheses)", year = {2024/05})`
    const hits = parseBibtexBlocks(text)

    expect(hits).toHaveLength(2)
    expect(hits[0]).toMatchObject({ type: 'conferencePaper', title: 'A nested title', container: 'Proceedings of Tests' })
    expect(hits[1]).toMatchObject({ type: 'webpage', title: 'A quoted nested title with (parentheses)', year: 2024 })
    expect(hits[0]?.raw).toContain('@inproceedings{nested,')
    expect(hits[1]?.raw).toContain('@misc(quoted,')
  })

  it('returns no hit for comments, strings, preambles and records without a title', () => {
    expect(parseBibtexBlocks('@comment{comment only}\n@string{j = {Journal}}\n@preamble{"ignored"}')).toEqual([])
    expect(parseBibtexBlock('@article{missing, author={Ada Lovelace}, year={2024}}')).toBeUndefined()
  })

  it('reports unknown and cyclic macros instead of silently dropping fields', () => {
    expect(() =>
      parseBibtexBlock('@article{unknown, title=missingtitle, year={2024}}'),
    ).toThrow('Unexpandable BibTeX macro "missingtitle" in field "title"')
    expect(() =>
      parseBibtexBlock('@article{cycle, title=first, year={2024}}', new Map([['first', 'second'], ['second', 'first']])),
    ).toThrow('Cyclic BibTeX macro "first" in field "title"')
  })

  it('extracts BibTeX before legacy prose parsing and preserves the trimmed raw block', () => {
    const record = '  @article{extract, title={BibTeX before prose}, year={2024}, doi={10.1000/test}}  '
    const hits = extractCitations(
      `${record}\nZhang, S. (2023). A legacy paper about retrieval. Journal of Testing, 2(1), 3-9.`,
    )

    expect(hits.map((hit) => hit.style)).toEqual(['bibtex', 'apa'])
    expect(hits[0]?.raw).toBe(record.trim())
    expect(hits[0]?.doi).toBe('10.1000/test')
  })

  it('reports a failed record macro and continues parsing later records', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const hits = parseBibtexBlocks(
      '@article{bad, title=missingtitle, year={2024}}\n@article{good, title={A good title}, year={2024}}',
    )

    expect(hits).toHaveLength(1)
    expect(hits[0]?.title).toBe('A good title')
    expect(warning).toHaveBeenCalledWith(
      '[refkeeper] BibTeX parse failed:',
      'Unexpandable BibTeX macro "missingtitle" in field "title"',
    )
    warning.mockRestore()
  })
})

describe('quoted-title journal citations', () => {
  it('parses surname/given names with et al. and volume.issue before year', () => {
    const hit = first('Nippgen, Fabian, et al. "Watershed memory at the Coweeta Hydrologic Laboratory: The effect of past precipitation and storage on hydrologic response." Water Resources Research 52.3 (2016): 1673–1695.')

    expect(hit).toMatchObject({
      style: 'journal',
      type: 'journalArticle',
      title: 'Watershed memory at the Coweeta Hydrologic Laboratory: The effect of past precipitation and storage on hydrologic response',
      authors: ['Nippgen, Fabian'],
      year: 2016,
      container: 'Water Resources Research',
      volume: '52',
      issue: '3',
      pages: '1673–1695',
    })
  })

  it('parses MLA-like year-before-volume citations and preserves initials', () => {
    const hit = first('Smith, Jane A. "A substantial article title." Journal of Hydrology, 2019, 52(3): 101-120.')

    expect(hit).toMatchObject({
      style: 'journal',
      authors: ['Smith, Jane A.'],
      year: 2019,
      container: 'Journal of Hydrology',
      volume: '52',
      issue: '3',
      pages: '101-120',
    })
  })

  it('parses a single surname author without et al.', () => {
    const hit = first('Einstein. "A carefully considered journal article." Annalen der Physik 17(10) (1905): 891–921.')

    expect(hit).toMatchObject({
      style: 'journal',
      authors: ['Einstein'],
      year: 1905,
      container: 'Annalen der Physik',
      volume: '17',
      issue: '10',
      pages: '891–921',
    })
  })

  it('parses MLA vol./no./pp. labels', () => {
    const hit = first('Nippgen, Fabian, et al. "Watershed Memory at the Coweeta Hydrologic Laboratory." Water Resources Research, vol. 52, no. 3, 2016, pp. 1673-1695.')

    expect(hit).toMatchObject({
      style: 'journal',
      type: 'journalArticle',
      title: 'Watershed Memory at the Coweeta Hydrologic Laboratory',
      authors: ['Nippgen, Fabian'],
      year: 2016,
      container: 'Water Resources Research',
      volume: '52',
      issue: '3',
      pages: '1673-1695',
    })
  })
})
