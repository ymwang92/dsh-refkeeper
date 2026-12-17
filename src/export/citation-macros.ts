import { makeCiteKey, type CitekeyStrategy } from './citekey.ts'
import type { NumberedReference } from '../core/reference-list.ts'

export type CitationMacroStyle = 'latex' | 'word'

/** Render one independent citation macro per ordered reference. */
export function renderCitationMacros(
  ordered: readonly NumberedReference[],
  style: CitationMacroStyle,
  citekeyStrategy: CitekeyStrategy = 'unicode',
): string {
  const taken = new Set<string>()
  return ordered.map(({ ref }) => {
    const key = makeCiteKey(ref, taken, citekeyStrategy)
    taken.add(key)
    return style === 'latex' ? `\\cite{${key}}` : `{ \\cite{${key}} }`
  }).join('\n')
}
