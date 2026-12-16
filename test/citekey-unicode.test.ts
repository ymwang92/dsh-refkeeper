import { describe, expect, it } from 'vitest'
import { makeCiteKey } from '../src/export/citekey.ts'
import { coerceReference } from '../src/store/io.ts'
import type { StoredReference } from '../src/store/types.ts'

const NOW = '2026-12-16T00:00:00.000Z'

function ref(overrides: Record<string, unknown> = {}): StoredReference {
  const built = coerceReference({
    title: 'A Study of Things',
    type: 'journalArticle',
    authors: [{ family: 'Smith', given: 'Jane' }],
    year: 2024,
    ...overrides,
  }, NOW)
  if (!built) throw new Error('fixture did not coerce')
  return built
}

describe('Unicode citekey strategy', () => {
  it('keeps Unicode letters and numbers while removing punctuation and spaces', () => {
    expect(makeCiteKey(ref({
      title: 'The étude — in 逻辑!',
      authors: [{ family: "O'NEIL", given: 'A.' }],
    }), new Set<string>(), 'unicode')).toBe('Oneil2024étude')
  })

  it('leaves Chinese characters unchanged', () => {
    expect(makeCiteKey(ref({
      title: '中文标题',
      authors: [{ family: '张三', given: '丰' }],
    }), new Set<string>(), 'unicode')).toBe('张三2024中文标题')
  })

  it('uses lowercase collision suffixes for Unicode keys', () => {
    const reference = ref({ title: 'The Study' })
    const base = 'Smith2024study'
    expect(makeCiteKey(reference, new Set([base]), 'unicode')).toBe(`${base}a`)
  })

  it('keeps collision suffixes alphanumeric beyond the 26th duplicate', () => {
    const reference = ref({ title: 'The Study' })
    const base = 'Smith2024study'
    const taken = new Set([base, ...Array.from('abcdefghijklmnopqrstuvwxyz', (letter) => `${base}${letter}`)])
    expect(makeCiteKey(reference, taken, 'unicode')).toBe(`${base}aa`)
  })
})
