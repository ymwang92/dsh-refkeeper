import { renderBibtex } from './bibtex.ts'
import type { CitekeyStrategy } from './citekey.ts'
import { renderRis } from './ris.ts'
import { renderCslJson, renderZoteroCslJson } from './csl-json.ts'
import { renderCitationMacros } from './citation-macros.ts'
import { usefulAnnotationText } from '../core/annotation-text.ts'
import {
  orderReferences,
  orderReferencesByCitationText,
  renderOrderedReferenceList,
} from '../core/reference-list.ts'
import type { NumberedReference } from '../core/reference-list.ts'
import { stripMarkup } from '../core/text.ts'
import type { StoredReference } from '../store/types.ts'

export { renderBibtex, makeCiteKey, escapeBibtex } from './bibtex.ts'
export { renderRis, renderRisEntry } from './ris.ts'
export { renderCslJson, renderZoteroCslJson } from './csl-json.ts'
export { renderCitationMacros } from './citation-macros.ts'
export type { CitationMacroStyle } from './citation-macros.ts'

export type ExportFormat =
  | 'bibtex'
  | 'bbt-bibtex'
  | 'ris'
  | 'csl-json'
  | 'zotero-csl'
  | 'gbt-7714'
  | 'apa'
  | 'ieee'
  | 'citation-macro'
  | 'citation-macro-word'

export const EXPORT_EXTENSIONS: Record<ExportFormat, string> = {
  bibtex: 'bib',
  'bbt-bibtex': 'bib',
  ris: 'ris',
  'csl-json': 'json',
  'zotero-csl': 'json',
  'gbt-7714': 'txt',
  apa: 'txt',
  ieee: 'txt',
  'citation-macro': 'tex',
  'citation-macro-word': 'txt',
}

/**
 * Strip Markdown decoration that slipped in before the parsers cleaned it.
 *
 * The library outlives the parser: rows written by an earlier version still
 * carry `> Daly, C.` in the author list and `*International Journal of
 * Climatology*` in the journal, and re-capturing every paper to fix a stray
 * character is not a reasonable ask. Cleaning at the render boundary keeps one
 * rule — what leaves the plugin is clean — without rewriting the user's library
 * behind their back. Identifiers and URLs stay untouched: `*` is legal in a
 * quarantine id and `_` is legal in a DOI.
 */
function cleanAnnotation(annotation: StoredReference['annotation']): StoredReference['annotation'] {
  if (annotation === undefined) return undefined
  const kept = {
    summary: usefulAnnotationText(annotation.summary),
    relevance: usefulAnnotationText(annotation.relevance),
    evidence: usefulAnnotationText(annotation.evidence),
    caveats: usefulAnnotationText(annotation.caveats),
  }
  const rows = {
    ...(kept.summary === '' ? {} : { summary: kept.summary }),
    ...(kept.relevance === '' ? {} : { relevance: kept.relevance }),
    ...(kept.evidence === '' ? {} : { evidence: kept.evidence }),
    ...(kept.caveats === '' ? {} : { caveats: kept.caveats }),
  }
  // Nothing survived: exporting an empty `note` field would just be a blank line.
  if (Object.keys(rows).length === 0) return undefined
  // Spread `annotation` first only for provenance: re-adding the old fields
  // would undo the filter, because an omitted key leaves the stale one in place.
  return {
    ...(annotation.source === undefined ? {} : { source: annotation.source }),
    ...(annotation.status === undefined ? {} : { status: annotation.status }),
    ...(annotation.updatedAt === undefined ? {} : { updatedAt: annotation.updatedAt }),
    ...rows,
  }
}

function cleanForExport(ref: StoredReference): StoredReference {
  return {
    ...ref,
    ...(ref.annotation === undefined ? {} : { annotation: cleanAnnotation(ref.annotation) }),
    title: stripMarkup(ref.title),
    ...(ref.containerTitle === undefined ? {} : { containerTitle: stripMarkup(ref.containerTitle) }),
    ...(ref.publisher === undefined ? {} : { publisher: stripMarkup(ref.publisher) }),
    ...(ref.publisherPlace === undefined ? {} : { publisherPlace: stripMarkup(ref.publisherPlace) }),
    authors: ref.authors.map((author) =>
      author.literal !== undefined && author.literal !== ''
        ? { ...author, literal: stripMarkup(author.literal) }
        : {
            ...author,
            ...(author.family === undefined ? {} : { family: stripMarkup(author.family) }),
            ...(author.given === undefined ? {} : { given: stripMarkup(author.given) }),
          },
    ),
  }
}

export interface RenderExportOptions {
  /**
   * Body text of the manuscript. When it carries identifiers (DOI, PMID,
   * arXiv, …) or supported LaTeX citekeys, the reference list and citation
   * macros follow first appearance instead of capture order.
   */
  readonly citationText?: string
}

/**
 * Order the records for the manuscript-facing formats.
 *
 * The structural exports deliberately ignore the body text: their byte output
 * must stay stable for the same library, whatever the manuscript looks like.
 */
function orderForExport(
  refs: readonly StoredReference[],
  citationText: string | undefined,
  citekeyStrategy: CitekeyStrategy,
): NumberedReference[] {
  const text = citationText?.trim() ?? ''
  return text === ''
    ? orderReferences(refs)
    : orderReferencesByCitationText(refs, text, citekeyStrategy)
}

export function renderExport(
  format: ExportFormat,
  refs: readonly StoredReference[],
  citekeyStrategy?: CitekeyStrategy,
  options?: RenderExportOptions,
): string {
  const clean = refs.map(cleanForExport)
  if ((format === 'bibtex' || format === 'bbt-bibtex') && citekeyStrategy === 'unicode') {
    throw new Error('Unicode citekeys are only supported by CSL-JSON and Zotero CSL exports.')
  }
  if (format === 'bibtex') return renderBibtex(clean, citekeyStrategy ?? 'legacy')
  if (format === 'bbt-bibtex') return renderBibtex(clean, 'better-bibtex')
  if (format === 'ris') return renderRis(clean)
  if (format === 'csl-json') return renderCslJson(clean)
  if (format === 'zotero-csl') return renderZoteroCslJson(clean, citekeyStrategy ?? 'unicode')

  const strategy = citekeyStrategy ?? 'unicode'
  const ordered = orderForExport(clean, options?.citationText, strategy)
  if (format === 'citation-macro') {
    if ((options?.citationText?.trim() ?? '') === '') return renderCitationMacros(ordered, 'latex', strategy)
    const capture = orderReferences(clean)
    const lines = renderCitationMacros(capture, 'latex', strategy).split('\n')
    const lineById = new Map(capture.map(({ ref }, index) => [ref.id, lines[index] ?? '']))
    return ordered.map(({ ref }) => lineById.get(ref.id) ?? '').join('\n')
  }
  if (format === 'citation-macro-word') {
    if ((options?.citationText?.trim() ?? '') === '') return renderCitationMacros(ordered, 'word', strategy)
    const capture = orderReferences(clean)
    const lines = renderCitationMacros(capture, 'word', strategy).split('\n')
    const lineById = new Map(capture.map(({ ref }, index) => [ref.id, lines[index] ?? '']))
    return ordered.map(({ ref }) => lineById.get(ref.id) ?? '').join('\n')
  }
  return renderOrderedReferenceList(ordered, format)
}
