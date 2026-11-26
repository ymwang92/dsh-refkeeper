import { DEFAULT_REGISTRY_BASE_URLS, type RegistryId, type RegistryBaseUrls } from './registry-settings.ts'

/** Optional contact and endpoint overrides for public registry URL construction. */
export interface ContactOptions {
  readonly mailto?: string | undefined
  readonly registryBaseUrls?: Partial<RegistryBaseUrls> | undefined
}

function registryBase(options: ContactOptions | undefined, id: RegistryId): string {
  const candidate = options?.registryBaseUrls?.[id]
  if (typeof candidate === 'string') {
    try {
      const parsed = new URL(candidate)
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname !== '' && parsed.username === '' && parsed.password === '' && parsed.search === '' && parsed.hash === '') {
        return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`
      }
    } catch {
      // Invalid direct options fall back to the compiled-in endpoint. Persisted settings
      // are validated at their boundary and produce a visible warning there.
    }
  }
  return DEFAULT_REGISTRY_BASE_URLS[id]
}

function registryEndpoint(options: ContactOptions | undefined, id: RegistryId, path: string): string {
  return `${registryBase(options, id).replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

function withMailto(url: string, options: ContactOptions | undefined): string {
  const mailto = options?.mailto?.trim()
  if (mailto === undefined || mailto === '') return url
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}mailto=${encodeURIComponent(mailto)}`
}

function withPubMedEmail(url: string, options: ContactOptions | undefined): string {
  const mailto = options?.mailto?.trim()
  if (mailto === undefined || mailto === '') return url
  return `${url}&email=${encodeURIComponent(mailto)}`
}

/* ------------------------------------------------------------------ Crossref */

export function crossrefDoiUrl(doi: string, options?: ContactOptions): string {
  return withMailto(registryEndpoint(options, 'crossref', `works/${encodeURIComponent(doi)}`), options)
}

export function crossrefSearchUrl(query: string, rows = 5, options?: ContactOptions): string {
  return withMailto(
    `${registryEndpoint(options, 'crossref', 'works')}?query.bibliographic=${encodeURIComponent(query)}&rows=${String(rows)}&select=DOI,title,author,issued,container-title,type,URL,volume,issue,page,publisher,language`,
    options,
  )
}

export function dataciteQueryUrl(query: string, options?: ContactOptions): string {
  return withMailto(
    `${registryEndpoint(options, 'datacite', 'dois')}?query=${encodeURIComponent(query)}&page[size]=5`,
    options,
  )
}

/* ------------------------------------------------------------------ OpenAlex */

export function openalexDoiUrl(doi: string, options?: ContactOptions): string {
  return withMailto(registryEndpoint(options, 'openalex', `works/doi:${encodeURIComponent(doi)}`), options)
}

export function openalexSearchUrl(query: string, perPage = 5, options?: ContactOptions): string {
  return withMailto(
    `${registryEndpoint(options, 'openalex', 'works')}?search=${encodeURIComponent(query)}&per-page=${String(perPage)}`,
    options,
  )
}

/* --------------------------------------------------------------------- arXiv */

export function arxivSearchUrl(query: string, maxResults = 5, options?: ContactOptions): string {
  // Callers may pass a bare string or an arXiv field query (`ti:`, `au:`);
  // prefixing `all:` twice would return nothing.
  const scoped = /^[a-z]+:/u.test(query) ? query : `all:${query}`
  return `${registryEndpoint(options, 'arxiv', 'api/query')}?search_query=${encodeURIComponent(scoped)}&max_results=${String(maxResults)}`
}

/** Exact arXiv lookup, using the documented id_list form rather than fuzzy search. */
export function arxivIdUrl(arxivId: string, options?: ContactOptions): string {
  const bare = arxivId.replace(/^arxiv:/iu, '').replace(/v\d+$/u, '')
  return `${registryEndpoint(options, 'arxiv', 'api/query')}?id_list=${encodeURIComponent(bare)}&max_results=1`
}

/* ------------------------------------------------------------------ DataCite */

export function dataciteDoiUrl(doi: string, options?: ContactOptions): string {
  return registryEndpoint(options, 'datacite', `dois/${encodeURIComponent(doi)}`)
}

/* ------------------------------------------------------------------- PubMed */

export function pubmedIdUrl(pmid: string, options?: ContactOptions): string {
  return withPubMedEmail(`${registryEndpoint(options, 'pubmed', 'entrez/eutils/esummary.fcgi')}?db=pubmed&id=${encodeURIComponent(pmid)}&retmode=json&tool=dsh-refkeeper`, options)
}

export function pmcSearchUrl(pmcid: string, options?: ContactOptions): string {
  return withPubMedEmail(`${registryEndpoint(options, 'pubmed', 'entrez/eutils/esearch.fcgi')}?db=pmc&term=${encodeURIComponent(`${pmcid.toUpperCase()}[pmc]`)}&retmode=json&tool=dsh-refkeeper`, options)
}

export function pmcSummaryUrl(uid: string, options?: ContactOptions): string {
  return withPubMedEmail(`${registryEndpoint(options, 'pubmed', 'entrez/eutils/esummary.fcgi')}?db=pmc&id=${encodeURIComponent(uid)}&retmode=json&tool=dsh-refkeeper`, options)
}

/* --------------------------------------------------------------- OpenLibrary */

export function openlibraryIsbnUrl(isbn: string, options?: ContactOptions): string {
  return withMailto(
    `${registryEndpoint(options, 'openlibrary', 'api/books')}?bibkeys=${encodeURIComponent(`ISBN:${isbn}`)}&format=json&jscmd=data`,
    options,
  )
}
