function normalizePart(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ')
}

function familyGivenKey(author: string): string | undefined {
  const value = author.trim()
  if (value === '') return undefined

  const comma = value.indexOf(',')
  let family: string
  let given: string
  if (comma >= 0) {
    family = value.slice(0, comma)
    given = value.slice(comma + 1)
  } else {
    const parts = value.split(/\s+/u)
    family = parts.pop() ?? ''
    given = parts.join(' ')
  }

  const normalizedFamily = normalizePart(family)
  const normalizedGiven = normalizePart(given)
  if (normalizedFamily === '') return undefined
  return `${normalizedFamily}\u0000${normalizedGiven}`
}

/** Keep the first spelling and citation order while collapsing equivalent author names. */
export function dedupeAuthorNames(authors: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  for (const author of authors) {
    const key = familyGivenKey(author)
    if (key !== undefined) {
      if (seen.has(key)) continue
      seen.add(key)
    }
    result.push(author)
  }

  return result
}
