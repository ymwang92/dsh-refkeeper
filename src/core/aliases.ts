import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type AliasKind = 'titles' | 'authors' | 'containers'

export interface AliasTable {
  readonly titles: ReadonlyMap<string, readonly string[]>
  readonly authors: ReadonlyMap<string, readonly string[]>
  readonly containers: ReadonlyMap<string, readonly string[]>
}

const emptyIndex: ReadonlyMap<string, readonly string[]> = new Map()

export const emptyAliasTable: AliasTable = Object.freeze({
  titles: emptyIndex,
  authors: emptyIndex,
  containers: emptyIndex,
})

function normalizedKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isAliasSection(value: unknown): value is Record<string, unknown> {
  return isRecord(value)
}

function optionalAliasSection(raw: Record<string, unknown>, key: AliasKind): Record<string, unknown> | undefined {
  if (!Object.prototype.hasOwnProperty.call(raw, key)) return {}
  return isAliasSection(raw[key]) ? raw[key] : undefined
}

function addAlias(index: Map<string, Map<string, string>>, from: string, to: string): void {
  const fromKey = normalizedKey(from)
  const toKey = normalizedKey(to)
  if (fromKey === '' || toKey === '' || fromKey === toKey) return

  const values = index.get(fromKey) ?? new Map<string, string>()
  values.set(toKey, to)
  index.set(fromKey, values)
}

function buildIndex(raw: Record<string, unknown>): ReadonlyMap<string, readonly string[]> {
  const index = new Map<string, Map<string, string>>()
  for (const [rawKey, rawValue] of Object.entries(raw)) {
    const key = rawKey.trim()
    if (key === '') continue

    const values = typeof rawValue === 'string'
      ? [rawValue]
      : Array.isArray(rawValue)
        ? rawValue.filter((value): value is string => typeof value === 'string')
        : []
    const cleanValues = values.map((value) => value.trim()).filter((value) => value !== '')
    for (const value of cleanValues) {
      addAlias(index, key, value)
      addAlias(index, value, key)
    }
  }

  return new Map([...index].map(([key, values]) => [key, [...values.values()]]))
}

export function aliasValues(table: AliasTable, kind: AliasKind, term: string): string[] {
  const key = normalizedKey(term)
  if (key === '') return []
  return [...(table[kind].get(key) ?? [])]
}

export async function loadAliasTable(dir: string): Promise<AliasTable> {
  let parsed: unknown
  try {
    const source = await readFile(join(dir, 'refs', 'aliases.json'), 'utf8')
    parsed = JSON.parse(source) as unknown
  } catch {
    return emptyAliasTable
  }

  if (!isRecord(parsed) || parsed.version !== 1) return emptyAliasTable

  const titles = optionalAliasSection(parsed, 'titles')
  const authors = optionalAliasSection(parsed, 'authors')
  const containers = optionalAliasSection(parsed, 'containers')
  if (titles === undefined || authors === undefined || containers === undefined) return emptyAliasTable

  return {
    titles: buildIndex(titles),
    authors: buildIndex(authors),
    containers: buildIndex(containers),
  }
}
