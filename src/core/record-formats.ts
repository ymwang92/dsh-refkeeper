/**
 * Offline readers for bibliography exports commonly copied from Chinese
 * literature databases. The parser is intentionally conservative: a block is
 * emitted as a record only when it has a plausible title and a year or DOI.
 */

import type { ItemType } from './citations.ts'
import { splitAuthors } from './citations.ts'
import { normalizeDoi } from './identifiers.ts'
import { collapseSpace, hasCjk, stripMarkup } from './text.ts'

export interface BibliographicRecord {
  readonly type: ItemType
  readonly title: string
  readonly authors: readonly string[]
  readonly year: number | undefined
  readonly container: string
  readonly volume: string
  readonly issue: string
  readonly pages: string
  readonly doi: string
  readonly url: string
  readonly alternateTitles?: readonly string[]
  readonly alternateContainers?: readonly string[]
  readonly alternateAuthors?: readonly string[]
}

/** A recognized source block, including invalid blocks that must be masked. */
export interface ParsedRecordBlock {
  readonly start: number
  readonly end: number
  readonly record: BibliographicRecord | undefined
}

type RecordField =
  | 'type'
  | 'title'
  | 'alternateTitle'
  | 'authors'
  | 'alternateAuthors'
  | 'container'
  | 'alternateContainer'
  | 'year'
  | 'yearVolumeIssue'
  | 'volume'
  | 'issue'
  | 'pages'
  | 'startPage'
  | 'endPage'
  | 'doi'
  | 'url'
  | 'publisher'
  | 'place'
  | 'keywords'
  | 'abstract'

const SINGLE_VALUE_FIELDS = new Set<RecordField>([
  'type', 'authors', 'alternateAuthors', 'container', 'alternateContainer',
  'year', 'yearVolumeIssue', 'volume', 'issue', 'pages', 'startPage', 'endPage',
  'doi', 'url', 'publisher', 'place',
])

type RecordKind = 'endnote' | 'refworks' | 'field'

interface Line {
  readonly text: string
  readonly start: number
  readonly end: number
}

interface MutableBlock {
  readonly kind: RecordKind
  readonly start: number
  end: number
  lastField: RecordField | undefined
  readonly fields: Partial<Record<RecordField, string[]>>
}

const ENDNOTE_FIELDS: Readonly<Record<string, RecordField>> = {
  '0': 'type',
  A: 'authors',
  T: 'title',
  J: 'container',
  B: 'container',
  D: 'year',
  '8': 'year',
  V: 'volume',
  N: 'issue',
  P: 'pages',
  R: 'doi',
  U: 'url',
  I: 'publisher',
  C: 'place',
  K: 'keywords',
  X: 'abstract',
}

const REFWORKS_FIELDS: Readonly<Record<string, RecordField>> = {
  RT: 'type',
  A1: 'authors',
  AU: 'authors',
  T1: 'title',
  TI: 'title',
  JF: 'container',
  JO: 'container',
  T2: 'container',
  YR: 'year',
  FD: 'year',
  VO: 'volume',
  IS: 'issue',
  SP: 'startPage',
  OP: 'endPage',
  EP: 'endPage',
  DO: 'doi',
  LK: 'url',
  PB: 'publisher',
  K1: 'keywords',
}

function linesOf(text: string): Line[] {
  const lines: Line[] = []
  let start = 0
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character !== '\n' && character !== '\r') continue
    const end = character === '\r' && text[index + 1] === '\n' ? index + 2 : index + 1
    lines.push({ text: text.slice(start, index), start, end })
    start = end
    if (end === index + 2) index += 1
  }
  if (start < text.length || text.length === 0 || /[\r\n]$/u.test(text)) {
    lines.push({ text: text.slice(start), start, end: text.length })
  }
  return lines.map((line, index) => index === 0
    ? { ...line, text: line.text.replace(/^\uFEFF/u, '') }
    : line)
}

function cleanValue(value: string): string {
  return collapseSpace(stripMarkup(value).replace(/[\u200B-\u200D\uFEFF]/gu, ''))
}

function endnoteLine(line: string): { readonly tag: string; readonly value: string } | undefined {
  const match = line.match(/^\s*%([0-9A-Za-z])\s*(.*)$/u)
  if (match === null) return undefined
  return { tag: (match[1] ?? '').toUpperCase(), value: match[2] ?? '' }
}

function refworksLine(line: string): { readonly tag: string; readonly value: string } | undefined {
  const match = line.match(/^\s*([A-Za-z][A-Za-z0-9])\s+(.+?)\s*$/u)
  if (match === null) return undefined
  return { tag: (match[1] ?? '').toUpperCase(), value: match[2] ?? '' }
}

function fieldForLabel(rawLabel: string): RecordField | undefined {
  const label = rawLabel.normalize('NFKC').toLowerCase().replace(/[\s_\-./]+/gu, '')
  if (label === '') return undefined

  if (label.includes('titleen') || label.includes('英文题名') || label.includes('英文标题') || label.includes('英文题目')) return 'alternateTitle'
  if (label.includes('authoren') || label.includes('英文作者')) return 'alternateAuthors'
  if (label.includes('英文刊名') || label.includes('英文期刊') || label.includes('sourceen')) return 'alternateContainer'
  if (label.includes('title') || label.includes('题名') || label.includes('标题') || label.includes('题目')) return 'title'
  if (label.includes('author') || label.includes('作者')) return 'authors'
  if (label.includes('yearvolumeissue') || label.includes('年卷期')) return 'yearVolumeIssue'
  if (label.includes('source') || label.includes('journal') || label.includes('刊名') || label.includes('期刊') || label === '来源' || label === '文献来源') return 'container'
  if (label.includes('year') || label === '年' || label === '出版年') return 'year'
  if (label.includes('volume') || label === '卷' || label === '卷号') return 'volume'
  if (label.includes('period') || label.includes('issue') || label === '期' || label === '期号') return 'issue'
  if (label.includes('page') || label === '页' || label === '页码') return 'pages'
  if (label === 'doi' || label.includes('doidoi') || label === 'doi号') return 'doi'
  if (label === 'url' || label.includes('网址') || label.includes('链接')) return 'url'
  if (label.includes('type') || label.includes('文献类型') || label === '类型') return 'type'
  if (label.includes('publisher') || label.includes('出版者') || label.includes('出版社')) return 'publisher'
  if (label.includes('place') || label.includes('出版地') || label.includes('出版地点')) return 'place'
  if (label.includes('keyword') || label.includes('关键词')) return 'keywords'
  if (label.includes('summary') || label.includes('abstract') || label.includes('摘要')) return 'abstract'
  if (label.includes('organ') || label.includes('机构') || label === '单位') return 'publisher'
  return undefined
}

function fieldLine(line: string): { readonly field: RecordField; readonly value: string } | undefined {
  const match = line.match(/^\s*([^:：]{1,80})\s*[:：]\s*(.*?)\s*$/u)
  if (match === null) return undefined
  const field = fieldForLabel(match[1] ?? '')
  if (field === undefined) return undefined
  return { field, value: match[2] ?? '' }
}

function hasLabelSyntax(line: string): boolean {
  return /^\s*[^:：]{1,80}\s*[:：]/u.test(line)
}

function fieldBlockHasTitleAndIdentifier(block: MutableBlock): boolean {
  const hasTitle = all(block.fields.title).length > 0
  const yearVolumeIssue = parseYearVolumeIssue(first(block.fields.yearVolumeIssue) ?? '')
  const hasYear = all(block.fields.year).some((value) => parseYear(value) !== undefined) || yearVolumeIssue.year !== undefined
  return hasTitle && (hasYear || doiValue(block.fields.doi) !== '')
}

function appendField(block: MutableBlock, field: RecordField, rawValue: string, end: number): void {
  const value = cleanValue(rawValue)
  if (value !== '') {
    block.fields[field] = [...(block.fields[field] ?? []), value]
    block.lastField = field
  }
  block.end = end
}

function appendContinuation(block: MutableBlock, rawValue: string, end: number): void {
  if (block.lastField !== undefined) {
    const values = block.fields[block.lastField] ?? []
    const previous = values.at(-1)
    if (previous !== undefined) values[values.length - 1] = cleanValue(`${previous} ${rawValue}`)
  }
  block.end = end
}

function first(values: readonly string[] | undefined): string | undefined {
  return values?.find((value) => value !== '')
}

function all(values: readonly string[] | undefined): string[] {
  return (values ?? []).filter((value) => value !== '')
}

function plausibleTitle(value: string): boolean {
  return hasCjk(value) ? value.length >= 4 : value.length >= 6
}

function parseYear(value: string): number | undefined {
  const match = value.match(/(?:^|\D)(18\d{2}|19\d{2}|20\d{2}|2100)(?:\D|$)/u)
  if (match === null) return undefined
  const year = Number.parseInt(match[1] ?? '', 10)
  return Number.isInteger(year) && year >= 1800 && year <= 2100 ? year : undefined
}

function parseYearVolumeIssue(value: string): { readonly year: number | undefined; readonly volume: string; readonly issue: string } {
  const match = value.normalize('NFKC').match(/^\s*(18\d{2}|19\d{2}|20\d{2}|2100)\s*(?:,\s*(\d{1,5}))?\s*(?:\(\s*(\d{1,4})\s*\))?\s*$/u)
  if (match === null) return { year: parseYear(value), volume: '', issue: '' }
  return { year: parseYear(match[1] ?? ''), volume: match[2] ?? '', issue: match[3] ?? '' }
}

function itemType(raw: string | undefined): ItemType {
  const value = (raw ?? '').normalize('NFKC').toLowerCase()
  if (/(?:thesis|dissertation|学位论文|硕士|博士|\[d\])/u.test(value)) return 'thesis'
  if (/(?:conference|proceedings|会议论文|会议录|会议|\[c\])/u.test(value)) return 'conferencePaper'
  if (/(?:book|monograph|图书|专著|\[m\])/u.test(value)) return 'book'
  if (/(?:report|技术报告|研究报告|\[r\])/u.test(value)) return 'report'
  if (/(?:preprint|预印本)/u.test(value)) return 'preprint'
  if (/(?:web\s*page|webpage|website|网页|网络资源|\[eb\/ol\])/u.test(value)) return 'webpage'
  return 'journalArticle'
}

function normalizedPages(values: Partial<Record<RecordField, string[]>>): string {
  const direct = first(values.pages)
  const start = first(values.startPage)
  const end = first(values.endPage)
  const raw = direct ?? (start === undefined ? '' : end === undefined ? start : `${start}-${end}`)
  return raw.normalize('NFKC').replace(/\s*[-–—~]+\s*/gu, '-').replace(/\s+/gu, '')
}

function looksLikeCjkSurnameGiven(left: string, right: string): boolean {
  const leftLength = [...left].length
  const rightLength = [...right].length
  return hasCjk(left) && leftLength > 0 && leftLength <= 2 &&
    ((hasCjk(right) && rightLength === 1) ||
      (!hasCjk(right) && /^[\p{L}][\p{L}.'’-]*$/u.test(right)))
}

function normalizeAuthorList(raw: string): string[] {
  const cleaned = cleanValue(raw).replace(/\s+(?:&|and)\s+/giu, ';')
  const explicit = cleaned.split(/[;；、]/u).map((part) => part.trim()).filter((part) => part !== '')
  const result: string[] = []
  for (const part of explicit) {
    if (hasCjk(part)) {
      const commaParts = part.split(/[，,]/u).map((name) => cleanValue(name)).filter((name) => name !== '')
      if (commaParts.length === 2 && looksLikeCjkSurnameGiven(commaParts[0] ?? '', commaParts[1] ?? '')) {
        result.push(`${commaParts[0]}, ${commaParts[1]}`)
        continue
      }
      if (commaParts.length > 2 && commaParts.length % 2 === 0) {
        const pairs = Array.from({ length: commaParts.length / 2 }, (_, index) => ({
          left: commaParts[index * 2] ?? '',
          right: commaParts[index * 2 + 1] ?? '',
        }))
        if (pairs.every(({ left, right }) => looksLikeCjkSurnameGiven(left, right))) {
          result.push(...pairs.map(({ left, right }) => `${left}, ${right}`))
          continue
        }
      }
      result.push(...commaParts)
      continue
    }
    const commaParts = part.split(/\s*,\s*/u).map((name) => name.trim()).filter((name) => name !== '')
    const simpleLatinName = (name: string): boolean => /^[\p{L}][\p{L}.'’-]*$/u.test(name)
    if (commaParts.length === 2 && commaParts.every(simpleLatinName)) {
      result.push(`${commaParts[0]}, ${commaParts[1]}`)
      continue
    }
    if (commaParts.length >= 4 && commaParts.length % 2 === 0 && commaParts.every(simpleLatinName)) {
      for (let index = 0; index < commaParts.length; index += 2) {
        result.push(`${commaParts[index]}, ${commaParts[index + 1]}`)
      }
      continue
    }
    result.push(...splitAuthors(part))
  }
  return [...new Set(result.map(cleanValue).filter((author) => author !== '' && author.length < 80))].slice(0, 50)
}

function taggedAuthors(values: readonly string[] | undefined): string[] {
  const authors: string[] = []
  for (const value of values ?? []) {
    if (/[;；、，]/u.test(value)) authors.push(...normalizeAuthorList(value))
    else {
      const author = cleanValue(value)
      if (author !== '' && author.length < 80) authors.push(author)
    }
  }
  return [...new Set(authors)].slice(0, 50)
}

function doiValue(values: readonly string[] | undefined): string {
  for (const value of values ?? []) {
    const match = value.match(/10\.\d{4,9}\/[^\s<>"'“”]+/iu)
    if (match !== null) return normalizeDoi(match[0])
  }
  return ''
}

function urlValue(values: readonly string[] | undefined): string {
  for (const value of values ?? []) {
    const match = value.match(/https?:\/\/[^\s<>"'“”]+/iu)
    if (match !== null) return match[0].replace(/[),.;，。；）】]+$/u, '')
  }
  return ''
}

function recordFrom(block: MutableBlock): BibliographicRecord | undefined {
  const primaryTitleValues = all(block.fields.title)
  const alternateTitleValues = all(block.fields.alternateTitle)
  const title = first(primaryTitleValues) ?? first(alternateTitleValues) ?? ''
  const alternateTitles = [...new Set([
    ...primaryTitleValues.slice(1),
    ...alternateTitleValues.filter((value) => value !== title),
  ])]
  const primaryAuthors = block.kind === 'field'
    ? normalizeAuthorList(all(block.fields.authors).join(';'))
    : taggedAuthors(block.fields.authors)
  const alternateAuthors = normalizeAuthorList(all(block.fields.alternateAuthors).join(';'))
  const authors = primaryAuthors.length > 0 ? primaryAuthors : alternateAuthors.slice(0, 50)
  const keptAlternateAuthors = primaryAuthors.length > 0 ? alternateAuthors : []

  const primaryContainerValues = all(block.fields.container)
  const alternateContainerValues = all(block.fields.alternateContainer)
  const container = first(primaryContainerValues) ?? first(alternateContainerValues) ?? ''
  const alternateContainers = [...new Set([
    ...primaryContainerValues.slice(1),
    ...alternateContainerValues.filter((value) => value !== container),
  ])]

  const yearVolumeIssue = parseYearVolumeIssue(first(block.fields.yearVolumeIssue) ?? '')
  const year = (all(block.fields.year).map(parseYear).find((value) => value !== undefined)) ?? yearVolumeIssue.year
  const doi = doiValue(block.fields.doi)
  if (!plausibleTitle(title) || (year === undefined && doi === '')) return undefined

  const record: BibliographicRecord = {
    type: itemType(first(block.fields.type)),
    title,
    authors,
    year,
    container,
    volume: first(block.fields.volume) ?? yearVolumeIssue.volume,
    issue: first(block.fields.issue) ?? yearVolumeIssue.issue,
    pages: normalizedPages(block.fields),
    doi,
    url: urlValue(block.fields.url),
    ...(alternateTitles.length === 0 ? {} : { alternateTitles }),
    ...(alternateContainers.length === 0 ? {} : { alternateContainers }),
    ...(keptAlternateAuthors.length === 0 ? {} : { alternateAuthors: keptAlternateAuthors }),
  }
  return record
}

function newBlock(kind: RecordKind, start: number, end: number): MutableBlock {
  return { kind, start, end, lastField: undefined, fields: {} }
}

/** Parse valid records and report every recognized block span for de-duplication. */
export function parseRecordFormats(text: string): ParsedRecordBlock[] {
  const blocks: ParsedRecordBlock[] = []
  let current: MutableBlock | undefined
  let pendingFields: Array<{ readonly field: RecordField; readonly value: string; readonly start: number; readonly end: number }> = []
  const flush = (): void => {
    if (current === undefined) return
    blocks.push({ start: current.start, end: current.end, record: recordFrom(current) })
    current = undefined
  }

  for (const line of linesOf(text)) {
    const raw = line.text
    if (raw.trim() === '') {
      flush()
      pendingFields = []
      continue
    }

    const taggedEndnote = endnoteLine(raw)
    if (taggedEndnote?.tag === '0') {
      flush()
      pendingFields = []
      current = newBlock('endnote', line.start, line.end)
      appendField(current, ENDNOTE_FIELDS['0'] ?? 'type', taggedEndnote.value, line.end)
      continue
    }
    if (current?.kind === 'endnote' && taggedEndnote !== undefined) {
      const field = ENDNOTE_FIELDS[taggedEndnote.tag]
      if (field !== undefined) appendField(current, field, taggedEndnote.value, line.end)
      else current.end = line.end
      continue
    }

    const taggedRefworks = refworksLine(raw)
    if (taggedRefworks?.tag === 'RT') {
      flush()
      pendingFields = []
      current = newBlock('refworks', line.start, line.end)
      appendField(current, 'type', taggedRefworks.value, line.end)
      continue
    }
    if (current?.kind === 'refworks' && taggedRefworks !== undefined) {
      const field = REFWORKS_FIELDS[taggedRefworks.tag]
      if (field !== undefined && field !== 'type') appendField(current, field, taggedRefworks.value, line.end)
      else current.end = line.end
      continue
    }

    const parsedField = fieldLine(raw)
    if (parsedField !== undefined) {
      if (
        current?.kind === 'field' &&
        SINGLE_VALUE_FIELDS.has(parsedField.field) &&
        all(current.fields[parsedField.field]).length > 0 &&
        fieldBlockHasTitleAndIdentifier(current)
      ) {
        // Once a field record is complete, a repeated scalar field starts the
        // next record. Repeated authors before year/DOI remain in one record.
        flush()
        pendingFields = [{ ...parsedField, start: line.start, end: line.end }]
        continue
      }
      if (current?.kind === 'field' && parsedField.field === 'title' && all(current.fields.title).length > 0) flush()
      if (current !== undefined && current.kind !== 'field') flush()
      if (current === undefined && (parsedField.field === 'title' || parsedField.field === 'alternateTitle')) {
        current = newBlock('field', pendingFields[0]?.start ?? line.start, line.end)
        for (const pending of pendingFields) appendField(current, pending.field, pending.value, pending.end)
        pendingFields = []
      }
      if (current?.kind === 'field') appendField(current, parsedField.field, parsedField.value, line.end)
      else pendingFields.push({ ...parsedField, start: line.start, end: line.end })
      continue
    }

    if (current?.kind === 'field') {
      if (fieldBlockHasTitleAndIdentifier(current)) {
        if (!hasLabelSyntax(raw)) {
          // A completed field record ends before ordinary prose; otherwise prose
          // identifiers after it would be hidden by the record's de-dup span.
          flush()
          pendingFields = []
        }
        // Unknown label-like prose after a complete record is outside its span.
        // A later mapped field still extends the contiguous span in fieldLine.
        continue
      }
      // Unknown labels and folded lines belong to an incomplete field block;
      // keeping the span intact prevents later mapped fields from being lost.
      current.end = line.end
      continue
    }
    if (current === undefined && pendingFields.length > 0) {
      // Pending pre-title fields remain associated until a blank or title line.
      continue
    }
    if (current === undefined && hasLabelSyntax(raw)) {
      // Keep pre-title mapped fields buffered across unknown labels.
      continue
    }

    if (current?.kind === 'endnote' || current?.kind === 'refworks') {
      appendContinuation(current, raw, line.end)
    } else {
      flush()
      pendingFields = []
    }
  }
  flush()
  return blocks
}
