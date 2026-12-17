import { collapseSpace, hasCjk, stripMarkup } from './text.ts'
import type { RefAuthor, RefType, StoredReference } from '../store/types.ts'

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

  if (style === 'gbt-7714') {
    if (hasCjk(`${family}${given}`)) {
      // CJK names are ambiguous when family and given overlap. Preserve the full
      // name: concatenate distinct parts, but prefer the part that already
      // contains the other (for example family="张三", given="三").
      if (family === '') return given
      if (given === '' || family.includes(given)) return family
      if (given.includes(family)) return given
      return `${family}${given}`
    }

    // Structured fields are authoritative: family is the surname and given
    // supplies initials (given="Jinqing", family="Li" → "LI J"). Do not
    // re-split ambiguous multiword family values; literal names stay intact.
    const familyUpper = family.toLocaleUpperCase()
    const givenInitials = initials(given, false)
    return [familyUpper, givenInitials].filter(Boolean).join(' ')
  }

  if (hasCjk(`${family}${given}`)) return family || given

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
  const trimmed = value.trimEnd()
  return `${trimmed.replace(/\.+$/u, '')}.`
}

function formattedAuthors(ref: StoredReference, style: ReferenceStyle): string {
  const names = ref.authors.map((author) => authorName(author, style)).filter(Boolean)
  if (style === 'apa') return apaAuthors(names)
  if (style === 'ieee') return ieeeAuthors(names)
  if (names.length > 3) return `${names.slice(0, 3).join(', ')}, 等`
  return names.join(', ')
}

function doi(ref: StoredReference): string {
  return cleanUnescaped(ref.identifiers.doi)
    .replace(/^doi:\s*/iu, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, '')
}

function doiUrl(value: string): string {
  return `https://doi.org/${value}`
}

function volumeIssue(ref: StoredReference): string {
  const volume = clean(ref.volume)
  const issue = clean(ref.issue)
  if (volume !== '' && issue !== '') return `${volume}(${issue})`
  return volume || issue
}

function gbtMetadata(ref: StoredReference): string {
  const year = ref.year === undefined ? '' : String(ref.year)
  // Place is optional; joining only present values prevents a dangling colon.
  const publisher = [clean(ref.publisherPlace), clean(ref.publisher)].filter(Boolean).join(': ')
  if (ref.type === 'book' || ref.type === 'report' || ref.type === 'thesis') {
    return [publisher, year].filter(Boolean).join(', ')
  }

  const parts = [clean(ref.containerTitle), year, volumeIssue(ref)].filter(Boolean)
  let result = parts.join(', ')
  const pages = clean(ref.pages)
  if (pages !== '') result = result === '' ? pages : `${result}: ${pages}`
  if (publisher !== '') result = result === '' ? publisher : `${result}; ${publisher}`
  return result
}

function renderGbt(ref: StoredReference, number: number): string {
  const authors = formattedAuthors(ref, 'gbt-7714')
  const title = clean(ref.title)
  const head = `[${number}] ${authors === '' ? '' : `${withFinalPeriod(authors)} `}${title}[${GB_T_TYPE[ref.type]}].`
  const metadata = gbtMetadata(ref)
  const identifier = doi(ref)
  const url = identifier === '' ? cleanUnescaped(ref.url) : ''
  return `${head}${metadata === '' ? '' : ` ${withFinalPeriod(metadata)}`}${identifier === '' && url === '' ? '' : ` ${withFinalPeriod(identifier === '' ? url : `DOI: ${identifier}`)}`}`
}

function apaMetadata(ref: StoredReference): string {
  const parts = [clean(ref.containerTitle), volumeIssue(ref), clean(ref.pages)].filter(Boolean)
  if (parts.length > 0) return parts.join(', ')
  return clean(ref.publisher)
}

function renderApa(ref: StoredReference): string {
  const authors = formattedAuthors(ref, 'apa')
  const year = ref.year === undefined ? '' : `(${ref.year})`
  const title = clean(ref.title)
  const metadata = apaMetadata(ref)
  const identifier = doi(ref)
  const url = identifier === '' ? cleanUnescaped(ref.url) : ''
  const parts: string[] = []
  if (authors !== '') {
    parts.push(withFinalPeriod(authors))
    if (year !== '') parts.push(`${year}.`)
    if (title !== '') parts.push(`${title}.`)
  } else {
    if (title !== '') parts.push(`${title}.`)
    if (year !== '') parts.push(`${year}.`)
  }
  if (metadata !== '') parts.push(`${metadata}.`)
  const link = identifier === '' ? url : doiUrl(identifier)
  return `${parts.join(' ')}${link === '' ? '' : `${parts.length > 0 ? ' ' : ''}${link}`}`
}

function ieeeMetadata(ref: StoredReference): string[] {
  const parts: string[] = []
  const container = clean(ref.containerTitle)
  if (container !== '') parts.push(container)
  if (clean(ref.volume) !== '') parts.push(`vol. ${clean(ref.volume)}`)
  if (clean(ref.issue) !== '') parts.push(`no. ${clean(ref.issue)}`)
  if (clean(ref.pages) !== '') parts.push(`pp. ${clean(ref.pages)}`)
  const publisher = [clean(ref.publisherPlace), clean(ref.publisher)].filter(Boolean).join(': ')
  if (publisher !== '') parts.push(publisher)
  if (ref.year !== undefined) parts.push(String(ref.year))
  return parts
}

function renderIeee(ref: StoredReference, number: number): string {
  const authors = formattedAuthors(ref, 'ieee')
  const title = clean(ref.title)
  const head = `[${number}] ${authors === '' ? '' : `${authors}, `}${title === '' ? '' : `"${title}"`}`
  const metadata = ieeeMetadata(ref)
  const identifier = doi(ref)
  const url = identifier === '' ? cleanUnescaped(ref.url) : ''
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
  return orderReferences(refs)
    .map(({ number, ref }) => renderReference(ref, style, number))
    .join('\n')
}
