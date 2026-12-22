import { collapseSpace, hasCjk, stripMarkup } from './text.ts'
import { extractIdentifiers, normalizeArxiv, normalizeDoi, normalizeIsbn } from './identifiers.ts'
import type { IdentifierKind } from './identifiers.ts'
import type { RefAuthor, RefType, StoredReference } from '../store/types.ts'
import { makeCiteKey, type CitekeyStrategy } from '../export/citekey.ts'
import { authorYearCitationOccurrences } from './author-year-citations.ts'

export interface NumberedReference {
  readonly number: number
  readonly ref: StoredReference
}

export type ReferenceStyle = 'gbt-7714' | 'apa' | 'ieee'

/** GB/T 7714-2015 source codes; preprints and web pages use online codes. */
const GB_T_TYPE: Record<RefType, string> = {
  journalArticle: 'J',
  conferencePaper: 'C',
  preprint: 'J/OL',
  report: 'R',
  thesis: 'D',
  book: 'M',
  webpage: 'EB/OL',
}

function clean(value: string | undefined): string {
  return value === undefined ? '' : collapseSpace(stripMarkup(value)).trim()
}

function cleanUnescaped(value: string | undefined): string {
  return value === undefined ? '' : collapseSpace(value).trim()
}

function withoutFinalPeriod(value: string): string {
  return value.trimEnd().replace(/\.+$/u, '')
}

function cleanField(value: string | undefined): string {
  return withoutFinalPeriod(clean(value))
}

/** A trailing period would be read as part of the path, so it never survives. */
function cleanUrl(value: string | undefined): string {
  return withoutFinalPeriod(cleanUnescaped(value))
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

/** Add one-based numbers after the capture-order sort; never mutates the input. */
export function orderReferences(refs: readonly StoredReference[]): NumberedReference[] {
  return refs
    .map((ref, index) => ({ ref, index }))
    .sort((left, right) => {
      const byAddedAt = compare(left.ref.addedAt, right.ref.addedAt)
      if (byAddedAt !== 0) return byAddedAt
      const leftTitle = clean(left.ref.title).normalize('NFKC').toLowerCase()
      const rightTitle = clean(right.ref.title).normalize('NFKC').toLowerCase()
      const byTitle = compare(leftTitle, rightTitle)
      return byTitle !== 0 ? byTitle : left.index - right.index
    })
    .map(({ ref }, index) => ({ number: index + 1, ref }))
}

/** Put cited stable IDs first, then append all other records in capture order. */
export function orderReferencesByCitations(
  refs: readonly StoredReference[],
  citedOrder: readonly string[],
): NumberedReference[] {
  const byId = new Map<string, StoredReference>()
  for (const ref of refs) {
    if (!byId.has(ref.id)) byId.set(ref.id, ref)
  }

  const seen = new Set<string>()
  const ordered: StoredReference[] = []
  for (const id of citedOrder) {
    if (seen.has(id)) continue
    const ref = byId.get(id)
    if (ref === undefined) continue
    seen.add(id)
    ordered.push(ref)
  }
  for (const { ref } of orderReferences(refs)) {
    if (seen.has(ref.id)) continue
    seen.add(ref.id)
    ordered.push(ref)
  }
  return ordered.map((ref, index) => ({ number: index + 1, ref }))
}

function canonicalIdentifier(kind: IdentifierKind, value: string): string {
  switch (kind) {
    case 'doi': return normalizeDoi(value)
    case 'arxiv': return normalizeArxiv(value)
    case 'pmid': return value.trim()
    case 'pmcid': return value.trim().toUpperCase()
    case 'isbn': return normalizeIsbn(value)
    case 'lccn': return value.replace(/\s+/gu, '').toLowerCase()
    case 'oclc': return value.trim()
    case 'openlibrary': return value.trim().toUpperCase()
    case 'report': return value.replace(/\s+/gu, '').toUpperCase()
    case 'url': {
      try {
        const url = new URL(value)
        url.hash = ''
        return url.toString()
      } catch {
        return value.trim()
      }
    }
  }
}

function identifiersFor(ref: StoredReference): readonly (readonly [IdentifierKind, string | undefined])[] {
  return [
    ['doi', ref.identifiers.doi],
    ['arxiv', ref.identifiers.arxiv],
    ['pmid', ref.identifiers.pmid],
    ['pmcid', ref.identifiers.pmcid],
    ['isbn', ref.identifiers.isbn],
    ['lccn', ref.identifiers.lccn],
    ['oclc', ref.identifiers.oclc],
    ['openlibrary', ref.identifiers.openlibraryId],
    ['report', ref.identifiers.reportNumber],
    ['url', ref.url],
  ]
}

/**
 * Order records by the first identifier mention in citation text. Unmatched
 * records retain the standard capture-order fallback; IDs, not array indexes,
 * bridge extracted aliases to persisted references.
 */
export function orderReferencesByCitationText(
  refs: readonly StoredReference[],
  citationText: string,
  _citekeyStrategy?: CitekeyStrategy,
): NumberedReference[] {
  const byIdentifier = new Map<string, string>()
  for (const ref of refs) {
    for (const [kind, raw] of identifiersFor(ref)) {
      if (raw === undefined || raw.trim() === '') continue
      const key = `${kind}:${canonicalIdentifier(kind, raw)}`
      if (!byIdentifier.has(key)) byIdentifier.set(key, ref.id)
    }
  }

  const occurrences: { id: string; offset: number; order: number }[] = []
  let parseOrder = 0
  for (const hit of extractIdentifiers(citationText)) {
    const offset = citationText.indexOf(hit.raw)
    if (offset < 0) continue
    const id = byIdentifier.get(`${hit.kind}:${canonicalIdentifier(hit.kind, hit.value)}`)
    if (id !== undefined) occurrences.push({ id, offset, order: parseOrder })
    parseOrder += 1
  }

  // Citation text has no export-strategy metadata. Match keys from every
  // supported strategy so the body remains orderable regardless of output mode.
  const strategies: readonly CitekeyStrategy[] = ['legacy', 'better-bibtex', 'unicode']
  const idsByKey = new Map<string, Set<string>>()
  for (const strategy of strategies) {
    const taken = new Set<string>()
    for (const { ref } of orderReferences(refs)) {
      const key = makeCiteKey(ref, taken, strategy)
      taken.add(key)
      const ids = idsByKey.get(key) ?? new Set<string>()
      ids.add(ref.id)
      idsByKey.set(key, ids)
    }
  }

  const citeCommand = /\\(cite|citep|citet|citealp|citeauthor|citeyear|nocite)\*?(?:\s*\[[^\]]*\]){0,2}\s*\{([^{}]*)\}/gu
  for (const match of citationText.matchAll(citeCommand)) {
    const commandOffset = match.index
    const command = match[1]
    const body = match[2]
    if (commandOffset === undefined || command === undefined || body === undefined) continue
    let withinGroupOffset = match[0].lastIndexOf('{') + 1
    for (const rawKey of body.split(',')) {
      const key = rawKey.trim()
      const offset = commandOffset + withinGroupOffset + rawKey.search(/\S/u)
      withinGroupOffset += rawKey.length + 1
      if (key === '' || (command === 'nocite' && key === '*')) continue
      const ids = idsByKey.get(key)
      if (ids?.size === 1) occurrences.push({ id: [...ids][0]!, offset, order: parseOrder++ })
    }
  }

  for (const occurrence of authorYearCitationOccurrences(refs, citationText)) {
    occurrences.push({ ...occurrence, order: parseOrder++ })
  }

  const citedIds = occurrences
    .sort((left, right) => left.offset - right.offset || left.order - right.order)
    .map(({ id }) => id)

  return orderReferencesByCitations(refs, citedIds)
}

function initials(given: string, dotted = true): string {
  const value = clean(given)
  if (value === '' || hasCjk(value)) return value

  return value
    .split(/\s+/u)
    .map((part) => {
      const pieces = part.split('-')
      return pieces
        .map((piece) => {
          const first = piece.match(/[\p{L}\p{N}]/u)?.[0]
          if (first === undefined) return piece
          return `${first.toLocaleUpperCase()}${dotted ? '.' : ''}`
        })
        .join('-')
    })
    .join(' ')
}

/**
 * GB/T 7714 uppercases family names and uses dotless initials; APA and IEEE
 * preserve family-name casing and use dotted initials. Chinese names stay literal.
 */
function authorName(author: RefAuthor, style: ReferenceStyle): string {
  const literal = clean(author.literal)
  // `literal` denotes an organization or an indivisible name; do not guess a
  // Western family/given split. Structured personal names use family as surname.
  if (literal !== '') return literal

  const family = clean(author.family)
  const given = clean(author.given)
  if (family === '' && given === '') return ''

  if (hasCjk(`${family}${given}`)) {
    // Structured CJK family/given fields can overlap or be split. Keep the full
    // name without duplicating an overlapping fragment, regardless of style.
    if (family === '') return given
    if (given === '' || family.includes(given)) return family
    if (given.includes(family)) return given
    return `${family}${given}`
  }

  if (style === 'gbt-7714') {
    // Structured fields are authoritative: family is the surname and given
    // supplies initials (given="Jinqing", family="Li" → "LI J"). Do not
    // re-split ambiguous multiword family values; literal names stay intact.
    const familyUpper = family.toLocaleUpperCase()
    const givenInitials = initials(given, false)
    return [familyUpper, givenInitials].filter(Boolean).join(' ')
  }

  const givenInitials = initials(given)
  if (style === 'apa') {
    if (family !== '' && givenInitials !== '') return `${family}, ${givenInitials}`
    return family || givenInitials
  }
  if (style === 'ieee') {
    return [givenInitials, family].filter(Boolean).join(' ')
  }
  return family === '' ? givenInitials : givenInitials === '' ? family : `${family}, ${givenInitials}`
}

function apaAuthors(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length > 20) {
    return `${names.slice(0, 19).join(', ')}, …, ${names[names.length - 1]}`
  }
  return `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}`
}

function ieeeAuthors(names: readonly string[]): string {
  if (names.length > 3) return `${names.slice(0, 3).join(', ')}, et al.`
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names[0]}, ${names[1]}, and ${names[2]}`
}

function withFinalPeriod(value: string): string {
  const trimmed = withoutFinalPeriod(value)
  return trimmed === '' ? '' : `${trimmed}.`
}

/**
 * IEEE puts a comma straight after the author list, so the list keeps its own
 * abbreviations ("B. L. McGlynn", "et al.") and only loses redundant trailing
 * periods left by upstream metadata ("Shazeer, N..").
 */
function trimTrailingNamePeriod(value: string): string {
  const trimmed = value.trimEnd()
  if (/\.{2,}$/u.test(trimmed)) return trimmed.replace(/\.{2,}$/u, '.')
  if (/[A-Z]\.$/u.test(trimmed)) return trimmed
  if (/et al\.$/u.test(trimmed)) return trimmed
  return trimmed.replace(/\.$/u, '')
}

function formattedAuthors(ref: StoredReference, style: ReferenceStyle): string {
  const names = ref.authors.map((author) => authorName(author, style)).filter(Boolean)
  if (style === 'apa') return apaAuthors(names)
  if (style === 'ieee') return ieeeAuthors(names)
  if (names.length > 3) {
    // GB/T 7714 shortens to three authors, then adds "等" for Chinese works
    // and "et al" for Western ones. The trailing period is added downstream.
    const chinese = names.some((name) => hasCjk(name)) || hasCjk(clean(ref.title))
    return `${names.slice(0, 3).join(', ')}, ${chinese ? '等' : 'et al'}`
  }
  return names.join(', ')
}

function doi(ref: StoredReference): string {
  return cleanUnescaped(ref.identifiers.doi)
    .replace(/^doi:\s*/iu, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, '')
    .replace(/[.,;:!?]+$/u, '')
}

function doiUrl(value: string): string {
  return `https://doi.org/${value}`
}

function volumeIssue(ref: StoredReference): string {
  const volume = cleanField(ref.volume)
  const issue = cleanField(ref.issue)
  if (volume !== '' && issue !== '') return `${volume}(${issue})`
  return volume || issue
}

function gbtMetadata(ref: StoredReference): string {
  const year = ref.year === undefined ? '' : String(ref.year)
  // Place is optional; joining only present values prevents a dangling colon.
  const publisherName = cleanField(ref.publisher)
  if (ref.type === 'book' || ref.type === 'report' || ref.type === 'thesis') {
    const publisher = [cleanField(ref.publisherPlace), publisherName].filter(Boolean).join(': ')
    return [publisher, year].filter(Boolean).join(', ')
  }

  const container = cleanField(ref.containerTitle)
  const comparable = (value: string) => withoutFinalPeriod(value).normalize('NFKC').toLowerCase()
  const sameAsContainer = publisherName !== '' && container !== '' && comparable(publisherName) === comparable(container)
  const publisher = sameAsContainer ? '' : [cleanField(ref.publisherPlace), publisherName].filter(Boolean).join(': ')

  const parts = [container, year, volumeIssue(ref)].filter(Boolean)
  let result = parts.join(', ')
  const pages = cleanField(ref.pages)
  if (pages !== '') result = result === '' ? pages : `${result}: ${pages}`
  if (ref.type !== 'journalArticle' && ref.type !== 'preprint' && publisher !== '') {
    result = result === '' ? publisher : `${result}; ${publisher}`
  }
  return result
}

function renderGbt(ref: StoredReference, number: number): string {
  const authors = formattedAuthors(ref, 'gbt-7714')
  const title = withoutFinalPeriod(clean(ref.title))
  const head = `[${number}] ${authors === '' ? '' : `${withFinalPeriod(authors)} `}${title}[${GB_T_TYPE[ref.type]}].`
  const metadata = gbtMetadata(ref)
  const identifier = doi(ref)
  const url = identifier === '' ? cleanUrl(ref.url) : ''
  const finalLink = identifier === '' ? url : withFinalPeriod(`DOI:${identifier}`)
  return `${head}${metadata === '' ? '' : ` ${withFinalPeriod(metadata)}`}${finalLink === '' ? '' : ` ${finalLink}`}`
}

function apaMetadata(ref: StoredReference): string {
  const parts = [cleanField(ref.containerTitle), volumeIssue(ref), cleanField(ref.pages)].filter(Boolean)
  if (parts.length > 0) return parts.join(', ')
  return cleanField(ref.publisher)
}

function renderApa(ref: StoredReference): string {
  const authors = formattedAuthors(ref, 'apa')
  const year = ref.year === undefined ? '' : `(${ref.year})`
  const title = withoutFinalPeriod(clean(ref.title))
  const metadata = apaMetadata(ref)
  const identifier = doi(ref)
  const url = identifier === '' ? cleanUrl(ref.url) : ''
  const parts: string[] = []
  if (authors !== '') {
    parts.push(withFinalPeriod(authors))
    if (year !== '') parts.push(`${year}.`)
    if (title !== '') parts.push(`${title}.`)
  } else {
    if (title !== '') parts.push(`${title}.`)
    if (year !== '') parts.push(`${year}.`)
  }
  if (metadata !== '') parts.push(withFinalPeriod(metadata))
  const link = identifier === '' ? url : doiUrl(identifier)
  return `${parts.join(' ')}${link === '' ? '' : `${parts.length > 0 ? ' ' : ''}${link}`}`
}

function ieeeMetadata(ref: StoredReference): string[] {
  const parts: string[] = []
  const container = cleanField(ref.containerTitle)
  if (container !== '') parts.push(container)
  if (cleanField(ref.volume) !== '') parts.push(`vol. ${cleanField(ref.volume)}`)
  if (cleanField(ref.issue) !== '') parts.push(`no. ${cleanField(ref.issue)}`)
  if (cleanField(ref.pages) !== '') parts.push(`pp. ${cleanField(ref.pages)}`)
  const publisher = [cleanField(ref.publisherPlace), cleanField(ref.publisher)].filter(Boolean).join(': ')
  if (publisher !== '') parts.push(publisher)
  if (ref.year !== undefined) parts.push(String(ref.year))
  return parts
}

function renderIeee(ref: StoredReference, number: number): string {
  const authors = formattedAuthors(ref, 'ieee')
  const title = withoutFinalPeriod(clean(ref.title))
  const head = `[${number}] ${authors === '' ? '' : `${trimTrailingNamePeriod(authors)}, `}${title === '' ? '' : `"${title}"`}`
  const metadata = ieeeMetadata(ref)
  const identifier = doi(ref)
  const url = identifier === '' ? cleanUrl(ref.url) : ''
  let output = [head, ...metadata].filter(Boolean).join(', ')
  if (output !== '') output = withFinalPeriod(output)
  if (identifier !== '') output += `${output === '' ? '' : ' '}doi: ${identifier}.`
  else if (url !== '') output += `${output === '' ? '' : ' '}URL: ${url}`
  return output
}

/**
 * Render one reference in GB/T 7714-2015, APA 7, or IEEE plain-text form.
 * APA 7 lists up to 20 authors, then the first 19, an ellipsis, and the last;
 * GB/T and IEEE use the requested first-three-author shortening policy.
 */
export function renderReference(ref: StoredReference, style: ReferenceStyle, number: number): string {
  switch (style) {
    case 'gbt-7714':
      return renderGbt(ref, number)
    case 'apa':
      return renderApa(ref)
    case 'ieee':
      return renderIeee(ref, number)
  }
}

/** Render a complete one-entry-per-line reference list, without a final newline. */
export function renderReferenceList(refs: readonly StoredReference[], style: ReferenceStyle): string {
  return renderOrderedReferenceList(orderReferences(refs), style)
}

/** Render a caller-supplied numbering/order, without re-sorting it. */
export function renderOrderedReferenceList(
  ordered: readonly NumberedReference[],
  style: ReferenceStyle,
): string {
  return ordered
    .map(({ number, ref }) => renderReference(ref, style, number))
    .join('\n')
}
