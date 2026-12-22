import type { StoredReference } from '../store/types.ts'

type AuthorYearOccurrence = { id: string; offset: number }

function normalizeAuthor(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/,?\s*et\s*\.?\s*al\s*\.?/giu, ' et al')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[.,\s]+$/u, '')
}

function firstAuthor(ref: StoredReference): string | undefined {
  const author = ref.authors[0]
  const family = author?.family?.trim()
  const literal = author?.literal?.trim()
  const name = family || literal
  return name === '' ? undefined : name
}

function authorNames(ref: StoredReference): string[] {
  return ref.authors.map((author) => {
    const family = author.family?.trim()
    const literal = author.literal?.trim()
    return family || literal || ''
  }).filter(Boolean)
}

function authorForms(ref: StoredReference): string[] {
  const names = authorNames(ref)
  const first = firstAuthor(ref)
  if (first === undefined) return []
  if (ref.authors.length === 1) return [first]
  if (ref.authors.length === 2) {
    const second = names[1]
    return second === undefined ? [] : [`${first} & ${second}`, `${first} and ${second}`]
  }
  return [`${first} et al.`, `${first} et al`]
}

function yearNumber(value: string): number | undefined {
  const match = /^(\d{4})[a-z]?$/iu.exec(value.trim())
  return match?.[1] === undefined ? undefined : Number(match[1])
}

function identity(name: string, year: number): string {
  return `${normalizeAuthor(name)}\u0000${year}`
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

function flexibleAuthorPattern(value: string): string {
  const normalized = value.normalize('NFKC')
  const tokens = normalized.split(/\s+/u).filter(Boolean)
  return tokens.map((token) => {
    if (/^et$/iu.test(token)) return 'et'
    if (/^al\.?$/iu.test(token)) return 'al\\.?'
    return escapeRegex(token)
  }).join('\\s+')
}

function originalOffset(text: string, normalizedOffset: number): number {
  let low = 0
  let high = text.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (text.slice(0, middle).normalize('NFKC').length < normalizedOffset) low = middle + 1
    else high = middle
  }
  return low
}

/** Match parenthetical and narrative author-year citations against structured authors. */
export function authorYearCitationOccurrences(
  refs: readonly StoredReference[],
  citationText: string,
): AuthorYearOccurrence[] {
  if (citationText === '') return []

  const idsByFirstYear = new Map<string, Set<string>>()
  for (const ref of refs) {
    const first = firstAuthor(ref)
    if (first === undefined || ref.year === undefined || !Number.isFinite(ref.year)) continue
    const key = identity(first, ref.year)
    const ids = idsByFirstYear.get(key) ?? new Set<string>()
    ids.add(ref.id)
    idsByFirstYear.set(key, ids)
  }

  const validForms = new Map<string, { id: string; first: string; year: number }>()
  for (const ref of refs) {
    const first = firstAuthor(ref)
    if (first === undefined || ref.year === undefined || !Number.isFinite(ref.year)) continue
    if (idsByFirstYear.get(identity(first, ref.year))?.size !== 1) continue
    for (const form of authorForms(ref)) {
      validForms.set(identity(form, ref.year), { id: ref.id, first, year: ref.year })
    }
  }

  const occurrences: AuthorYearOccurrence[] = []
  const normalizedText = citationText.normalize('NFKC')
  const parenthetical = /\(([^()]*)\)/gu
  for (const match of citationText.matchAll(parenthetical)) {
    const full = match[0]
    const content = match[1]
    const open = match.index
    if (full === undefined || content === undefined || open === undefined) continue
    let segmentOffset = 0
    for (const segment of content.split(';')) {
      const leading = segment.search(/\S/u)
      const trimmed = segment.trim()
      const authorYear = /^(.+?)\s*,\s*(\d{4}[a-z]?)$/iu.exec(trimmed)
      const author = authorYear?.[1]
      const yearText = authorYear?.[2]
      const year = yearText === undefined ? undefined : yearNumber(yearText)
      if (author !== undefined && year !== undefined) {
        const found = validForms.get(identity(author, year))
        if (found !== undefined && leading >= 0) occurrences.push({ id: found.id, offset: open + 1 + segmentOffset + leading })
      }
      segmentOffset += segment.length + 1
    }
  }

  for (const [formKey, found] of validForms) {
    const separator = formKey.lastIndexOf('\u0000')
    const form = formKey.slice(0, separator)
    const pattern = flexibleAuthorPattern(form)
    const narrative = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}\\s*\\(\\s*${found.year}[a-z]?\\s*\\)`, 'giu')
    for (const match of normalizedText.matchAll(narrative)) {
      if (match.index === undefined) continue
      occurrences.push({ id: found.id, offset: originalOffset(citationText, match.index) })
    }
  }

  return occurrences
}
