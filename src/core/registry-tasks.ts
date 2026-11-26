import { isValidIsbn10, isValidIsbn13 } from './identifiers.ts'
import type { RegistryId } from './registry-settings.ts'
import {
  arxivIdUrl,
  arxivSearchUrl,
  crossrefDoiUrl,
  crossrefSearchUrl,
  dataciteDoiUrl,
  dataciteQueryUrl,
  openalexDoiUrl,
  openalexSearchUrl,
  openlibraryIsbnUrl,
  pmcSearchUrl,
  pubmedIdUrl,
  type ContactOptions,
} from './registry-urls.ts'

/** Identity fields accepted by the host-independent registry route planner. */
export interface LookupIdentity {
  readonly doi?: string | undefined
  readonly arxivId?: string | undefined
  readonly pmid?: string | undefined
  readonly pmcid?: string | undefined
  readonly reportNumber?: string | undefined
  readonly isbn?: string | undefined
  readonly url?: string | undefined
  readonly title?: string | undefined
}

export type RegistryTaskBasis = 'doi' | 'search' | 'id'

/** Pure URL work descriptor. It contains no fetch, cache, or transport callback. */
export interface RegistryTaskDescriptor {
  readonly source: RegistryId
  readonly url: string
  readonly basis: RegistryTaskBasis
  readonly pmcid?: string | undefined
}

/**
 * Plan registry work for one identity. This is deliberately pure: network,
 * timeout, retry, cache and response parsing behavior belongs to verify.
 */
export function planRegistryTasks(
  identity: LookupIdentity,
  options: ContactOptions = {},
): readonly RegistryTaskDescriptor[] {
  const pmid = identity.pmid?.trim()
  const pmcid = identity.pmcid?.trim()
  const doi = identity.doi?.trim()
  const arxivId = identity.arxivId?.trim()
  const reportNumber = identity.reportNumber?.trim()
  const isbn = identity.isbn?.replace(/[-\s]/gu, '')
  const title = identity.title?.trim()
  const hasPubMedId = pmid !== undefined && pmid !== ''
  const hasPmcId = pmcid !== undefined && pmcid !== ''

  if (doi !== undefined && doi !== '') {
    return [
      { source: 'crossref', url: crossrefDoiUrl(doi, options), basis: 'doi' },
      { source: 'datacite', url: dataciteDoiUrl(doi, options), basis: 'doi' },
      { source: 'openalex', url: openalexDoiUrl(doi, options), basis: 'doi' },
    ]
  }
  if (arxivId !== undefined && arxivId !== '') {
    return [{ source: 'arxiv', url: arxivIdUrl(arxivId, options), basis: 'id' }]
  }
  if (hasPubMedId) {
    return [{ source: 'pubmed', url: pubmedIdUrl(pmid, options), basis: 'id' }]
  }
  if (hasPmcId) {
    return [{ source: 'pubmed', url: pmcSearchUrl(pmcid, options), basis: 'id', pmcid }]
  }
  if (isbn !== undefined && (isValidIsbn10(isbn) || isValidIsbn13(isbn))) {
    return [{ source: 'openlibrary', url: openlibraryIsbnUrl(isbn, options), basis: 'id' }]
  }
  if (reportNumber !== undefined && reportNumber !== '') {
    return [{ source: 'datacite', url: dataciteQueryUrl(reportNumber, options), basis: 'search' }]
  }
  if (title !== undefined && title !== '') {
    return [
      { source: 'crossref', url: crossrefSearchUrl(title, 5, options), basis: 'search' },
      { source: 'openalex', url: openalexSearchUrl(title, 5, options), basis: 'search' },
      { source: 'arxiv', url: arxivSearchUrl(title, 5, options), basis: 'search' },
    ]
  }
  return []
}
