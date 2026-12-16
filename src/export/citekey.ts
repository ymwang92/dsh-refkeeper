import type { StoredReference } from '../store/types.ts'

export type CitekeyStrategy = 'legacy' | 'better-bibtex' | 'unicode'

const LEGACY_STOPWORDS = ['the', 'and', 'for', 'with', 'from']
const BBT_STOPWORDS = new Set(['the', 'and', 'for', 'with', 'from', 'a', 'an'])
const UNICODE_STOPWORDS = new Set(['the', 'and', 'for', 'with', 'from', 'a', 'an'])

function asciiKeyPart(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '')
}

function bbtTitlePart(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^A-Za-z0-9]/gu, '')
}

function legacyBase(ref: StoredReference): string {
  const first = ref.authors[0]
  const family = first ? (first.family ?? first.literal ?? '') : ''
  const surname = asciiKeyPart(family) || 'anon'
  const year = ref.year !== undefined ? String(ref.year) : 'nd'
  const word = ref.title
    .split(/\s+/u)
    .map((part) => asciiKeyPart(part))
    .find((part) => part.length > 2 && !LEGACY_STOPWORDS.includes(part))
  return `${surname}${year}${word ?? ''}`
}

function betterBibtexBase(ref: StoredReference): string {
  const first = ref.authors[0]
  const family = first ? (first.family?.trim() || first.literal || '') : ''
  const surname = asciiKeyPart(family) || 'anon'
  const year = ref.year !== undefined ? String(ref.year) : 'nd'
  const titleParts = ref.title
    .split(/\s+/u)
    .map((part) => bbtTitlePart(part))
    .filter((part) => part.length > 2 && !BBT_STOPWORDS.has(part.toLowerCase()))
    .slice(0, 3)
    .map((part) => part.slice(0, 3))
  return `${surname}${titleParts.join('')}${year}`
}

function unicodeKeyPart(text: string): string {
  return Array.from(text.normalize('NFC'))
    .filter((character) => /[\p{L}\p{N}]/u.test(character))
    .join('')
}

function unicodeCase(text: string): string {
  let sawCasedLetter = false
  return Array.from(text).map((character) => {
    if (!/\p{Cased_Letter}/u.test(character)) return character
    if (!sawCasedLetter) {
      sawCasedLetter = true
      return character.toLocaleUpperCase('en-US')
    }
    return character.toLocaleLowerCase('en-US')
  }).join('')
}

function unicodeBase(ref: StoredReference): string {
  const first = ref.authors[0]
  const family = first ? (first.family?.trim() || first.literal || '') : ''
  const surname = unicodeKeyPart(family) || 'anon'
  const year = ref.year !== undefined ? String(ref.year) : 'nd'
  const word = ref.title
    .split(/\s+/u)
    .map((part) => unicodeKeyPart(part))
    .find((part) => Array.from(part).length > 2 && !UNICODE_STOPWORDS.has(part.toLocaleLowerCase('en-US')))
  return unicodeCase(`${surname}${year}${word ?? ''}`)
}

function unicodeCollisionSuffix(index: number): string {
  let current = index
  let suffix = ''
  while (current > 0) {
    current -= 1
    suffix = `${String.fromCharCode(97 + (current % 26))}${suffix}`
    current = Math.floor(current / 26)
  }
  return suffix
}

/**
 * Generate a stable citekey. The legacy branch intentionally reproduces the
 * original byte-for-byte formula; Better BibTeX and Unicode are explicit opt-in strategies.
 */
export function makeCiteKey(
  ref: StoredReference,
  taken: Set<string>,
  strategy: CitekeyStrategy = 'legacy',
): string {
  if (ref.bibtexKey && !taken.has(ref.bibtexKey)) return ref.bibtexKey
  const base = strategy === 'better-bibtex'
    ? betterBibtexBase(ref)
    : strategy === 'unicode'
      ? unicodeBase(ref)
      : legacyBase(ref)
  let key = base
  let suffix = 0
  while (taken.has(key)) {
    suffix += 1
    key = `${base}${strategy === 'unicode' ? unicodeCollisionSuffix(suffix) : String.fromCharCode(96 + suffix)}`
  }
  return key
}
