import { describe, expect, it } from 'vitest'
import { extractCandidates } from '../src/core/candidates.ts'
import { parseRecordFormats } from '../src/core/record-formats.ts'

describe('parseRecordFormats', () => {
  it('parses consecutive EndNote tagged records and keeps repeated authors', () => {
    const text = [
      '%0 Journal Article',
      '%A Wang, Yiming',
      '%A Li, Chen',
      '%T 中文文献记录解析方法研究',
      '%J 中文信息学报',
      '%D 2024',
      '%V 18',
      '%N 3',
      '%P 12–27',
      '%R 10.1234/Example.DOI',
      '',
      '%0 Book',
      '%A 张三',
      '%T 中文参考书目解析实践',
      '%D 2021',
    ].join('\r\n')

    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?.record).toMatchObject({
      type: 'journalArticle',
      title: '中文文献记录解析方法研究',
      authors: ['Wang, Yiming', 'Li, Chen'],
      year: 2024,
      container: '中文信息学报',
      volume: '18',
      issue: '3',
      pages: '12-27',
      doi: '10.1234/example.doi',
    })
    expect(blocks[1]?.record).toMatchObject({ type: 'book', authors: ['张三'], year: 2021 })
  })

  it('parses RefWorks fields, protects surname-comma-given author names, and joins page ranges', () => {
    const text = [
      'RT Journal Article',
      'A1 Zhang, San',
      'A1 Li, Hong',
      'T1 A Chinese Study of Bibliography Parsing',
      'JF Journal of Data Systems',
      'YR 2020',
      'VO 12',
      'IS 4',
      'SP 101',
      'EP 110',
      'DO 10.5678/REFWORKS',
      'LK https://example.org/paper',
      'RT Conference Paper',
      'A1 Ada Martin',
      'T1 A Second Study of Bibliographic Formats',
      'JF Proceedings of Research Data',
      'YR 2021',
      'SP 11',
      'EP 15',
    ].join('\n')

    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?.record).toMatchObject({
      type: 'journalArticle',
      title: 'A Chinese Study of Bibliography Parsing',
      authors: ['Zhang, San', 'Li, Hong'],
      year: 2020,
      container: 'Journal of Data Systems',
      volume: '12',
      issue: '4',
      pages: '101-110',
      doi: '10.5678/refworks',
      url: 'https://example.org/paper',
    })
    expect(blocks[1]?.record).toMatchObject({
      type: 'conferencePaper',
      title: 'A Second Study of Bibliographic Formats',
      authors: ['Ada Martin'],
      year: 2021,
      container: 'Proceedings of Research Data',
      pages: '11-15',
    })
  })

  it('parses CNKI bilingual aliases without emitting absent optional keys', () => {
    const text = [
      '\uFEFFTitle-题名：中文文献记录解析方法研究',
      'Author-作者：张三，李四',
      'TitleEn-英文题名: A Study of Chinese Bibliographic Records',
      'AuthorEn-英文作者: Zhang, San; Li, Si',
      'Year-年: 2019',
      'Source-刊名: 中文信息学报',
      'Source-英文刊名: Journal of Chinese Information',
      'Volume-卷: 10',
      'Issue-期: 2',
      'Pages-页码: 20—35',
      'DOI-DOI: https://doi.org/10.1234/CNKI.2019',
      '',
      'Title-题名：另一个中文记录样本',
      'Author-作者：王五',
      'Year-年：2020',
      'Page-页码：45-67',
    ].join('\r\n')

    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(2)
    const record = blocks[0]?.record
    expect(record).toMatchObject({
      title: '中文文献记录解析方法研究',
      authors: ['张三', '李四'],
      alternateTitles: ['A Study of Chinese Bibliographic Records'],
      alternateAuthors: ['Zhang, San', 'Li, Si'],
      year: 2019,
      container: '中文信息学报',
      alternateContainers: ['Journal of Chinese Information'],
      volume: '10',
      issue: '2',
      pages: '20-35',
      doi: '10.1234/cnki.2019',
    })
    expect(record).toBeDefined()
    expect(Object.values(record ?? {}).some((value) => value === undefined)).toBe(false)
    expect(blocks[1]?.record).toMatchObject({
      title: '另一个中文记录样本',
      authors: ['王五'],
      year: 2020,
      pages: '45-67',
    })
  })

  it('parses Wanfang Chinese labels, publication details, and item type', () => {
    const text = [
      '题名：面向中文文献的记录格式研究',
      '作者：王明, 陈红',
      '年卷期：2024,47(3)',
      '来源：信息处理学报',
      '页码：1-9',
      '文献类型：会议论文',
      '',
      '题名：另一个万方题录记录样本',
      '作者：张, 三, 李, 四',
      '年卷期：2024(3)',
      'DOI：10.1234/wanfang-second',
    ].join('\n')

    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?.record).toMatchObject({
      type: 'conferencePaper',
      title: '面向中文文献的记录格式研究',
      authors: ['王明', '陈红'],
      year: 2024,
      volume: '47',
      issue: '3',
      container: '信息处理学报',
      pages: '1-9',
    })
    expect(blocks[1]?.record).toMatchObject({
      type: 'journalArticle',
      title: '另一个万方题录记录样本',
      authors: ['张, 三', '李, 四'],
      year: 2024,
      volume: '',
      issue: '3',
      doi: '10.1234/wanfang-second',
    })
  })

  it('requires a plausible title and either a valid year or normalized DOI', () => {
    const text = [
      'Title: Tiny',
      'Year: 2020',
      '',
      'Title: A Long Enough English Title',
      'DOI: not a doi',
      '',
      '题名：中文题名长度足够',
      'DOI：10.9999/no-year',
      '',
      'DOI：10.1000/not-a-record-by-itself',
    ].join('\n')

    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(3)
    expect(blocks.map((block) => block.record)).toEqual([undefined, undefined, expect.objectContaining({ doi: '10.9999/no-year' })])
  })

  it('does not recognize bare DOI text as a structured record', () => {
    expect(parseRecordFormats('A plain sentence with DOI: 10.1234/example')).toEqual([])
  })

  it('integrates records with identifiers and leaves ordinary citation extraction unchanged', () => {
    const candidates = extractCandidates([{
      seq: 12,
      role: 'user',
      text: [
        '%0 Journal Article',
        '%A Zhang, San',
        '%T A Structured Chinese Bibliography Record',
        '%J Journal of Structured Records',
        '%D 2020',
        '%R 10.1234/structured-record',
        '',
        '10.1234/structured-record',
      ].join('\n'),
    }])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      title: 'A Structured Chinese Bibliography Record',
      authors: ['Zhang, San'],
      year: 2020,
      container: 'Journal of Structured Records',
      doi: '10.1234/structured-record',
      origins: expect.arrayContaining(['record', 'identifier']),
    })
    expect(candidates[0]?.origins).not.toContain('citation')

    const cnkiCandidates = extractCandidates([{
      seq: 14,
      role: 'user',
      text: [
        'Title-题名：中文题录接线测试记录',
        'Author-作者：王, 明; 李, 红',
        'Year-年：2022',
        'Source-刊名：中文接线测试期刊',
        'DOI：10.1234/cnki-extract',
        '',
        '10.1234/cnki-extract',
      ].join('\n'),
    }])
    expect(cnkiCandidates).toHaveLength(1)
    expect(cnkiCandidates[0]).toMatchObject({
      title: '中文题录接线测试记录',
      authors: ['王, 明', '李, 红'],
      year: 2022,
      container: '中文接线测试期刊',
      doi: '10.1234/cnki-extract',
      origins: expect.arrayContaining(['record', 'identifier']),
    })

    const ordinary = extractCandidates([{
      seq: 13,
      role: 'user',
      text: 'Zhang, S. (2024). A study of retrieval augmentation. Journal of Testing, 2(1), 3-9. doi:10.1000/jt.2024.1',
    }])
    expect(ordinary).toHaveLength(1)
    expect(ordinary[0]).toMatchObject({
      title: 'A study of retrieval augmentation',
      doi: '10.1000/jt.2024.1',
      origins: ['citation'],
    })
    expect(ordinary[0]).not.toHaveProperty('alternateTitles')
  })

  it('ignores unmapped field labels without dropping mapped fields before or after the title', () => {
    const text = [
      'Title-题名: 一个带未知字段的中文题录记录样例',
      'Author-作者: 王五',
      'Source-刊名: 中文信息学报',
      'Fund-基金: 自然科学基金',
      'Album-专辑: 特刊',
      'Year-年: 2024',
      'Volume-卷: 47',
      'Period-期: 3',
      'Page-页码: 45-67',
      'DOI-DOI: 10.1234/cnki.extra',
    ].join('\n')
    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.record).toMatchObject({
      title: '一个带未知字段的中文题录记录样例',
      authors: ['王五'],
      container: '中文信息学报',
      year: 2024,
      volume: '47',
      issue: '3',
      pages: '45-67',
      doi: '10.1234/cnki.extra',
    })

    const preTitle = parseRecordFormats([
      'Author-作者: 王五',
      'Fund-基金: 自然科学基金',
      '无标签续行也不清空待归并字段',
      'Title-题名: 未知字段前置的中文题录记录样例',
      'Year-年: 2024',
    ].join('\n'))
    expect(preTitle).toHaveLength(1)
    expect(preTitle[0]?.record).toMatchObject({
      title: '未知字段前置的中文题录记录样例',
      authors: ['王五'],
      year: 2024,
    })
  })

  it('leaves colon-bearing prose after a complete field record unmasked', () => {
    const text = [
      'Title-题名: 一个已完成的中文题录记录样例',
      'Author-作者: 王五',
      'Year-年: 2024',
      '请核验另一篇文献 DOI: 10.1234/trailing-prose',
      '请核验另一篇文献 https://example.org/trailing-prose',
    ].join('\n')
    const blocks = parseRecordFormats(text)
    expect(blocks).toHaveLength(1)
    expect(text.slice(blocks[0]?.end)).toContain('请核验另一篇文献 DOI: 10.1234/trailing-prose')
  })

  it('keeps unlabelled continuation lines inside a field record', () => {
    const blocks = parseRecordFormats([
      'Title-题名: 一个带折行摘要的中文文献标题',
      'Author-作者: 王五',
      '摘要: 第一行摘要内容',
      '第二行没有字段标签的续行',
      'Year-年: 2022',
      'Source-刊名: 中文信息学报',
      'DOI: 10.1234/cnki.folded',
    ].join('\n'))
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.record).toMatchObject({
      title: '一个带折行摘要的中文文献标题',
      authors: ['王五'],
      year: 2022,
      container: '中文信息学报',
      doi: '10.1234/cnki.folded',
    })
  })

  it('does not mask identifiers from invalid recognized blocks', () => {
    const candidates = extractCandidates([{
      seq: 21,
      role: 'user',
      text: '%0 Journal Article\n%R 10.1234/inthewild\n',
    }])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      title: '',
      doi: '10.1234/inthewild',
      origins: ['identifier'],
      evidence: [21],
    })
  })

  it('starts a new field record when a completed record repeats a single-value field', () => {
    const blocks = parseRecordFormats([
      'Title-题名: 第一条中文题录记录样例',
      'Author-作者: 张三',
      'Year-年: 2020',
      'Author-作者: 李四',
      'Title-题名: 第二条中文题录记录样例',
      'Year-年: 2021',
    ].join('\n'))
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?.record).toMatchObject({
      title: '第一条中文题录记录样例',
      authors: ['张三'],
      year: 2020,
    })
    expect(blocks[1]?.record).toMatchObject({
      title: '第二条中文题录记录样例',
      authors: ['李四'],
      year: 2021,
    })

    // Multiple author rows before the record has year/DOI remain one record.
    const multiAuthor = parseRecordFormats([
      'Title-题名: 单条记录多作者合并样例',
      'Author-作者: 张三',
      'Author-作者: 李四',
      'Year-年: 2020',
    ].join('\n'))
    expect(multiAuthor).toHaveLength(1)
    expect(multiAuthor[0]?.record).toMatchObject({
      title: '单条记录多作者合并样例',
      authors: ['张三', '李四'],
      year: 2020,
    })
  })

  it('ignores an unknown EndNote tag without dropping the record', () => {
    const blocks = parseRecordFormats([
      '%0 Journal Article',
      '%A Zhang, San',
      '%Z Unmapped EndNote field',
      '%T A Record with an Unknown EndNote Tag',
      '%D 2020',
    ].join('\n'))
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.record).toMatchObject({
      title: 'A Record with an Unknown EndNote Tag',
      authors: ['Zhang, San'],
      year: 2020,
    })
  })

  it('ignores an unknown RefWorks tag without dropping the record', () => {
    const blocks = parseRecordFormats([
      'RT Journal Article',
      'A1 Zhang, San',
      'XX Unmapped RefWorks field',
      'T1 A Record with an Unknown RefWorks Tag',
      'YR 2020',
    ].join('\n'))
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.record).toMatchObject({
      title: 'A Record with an Unknown RefWorks Tag',
      authors: ['Zhang, San'],
      year: 2020,
    })
  })
})
