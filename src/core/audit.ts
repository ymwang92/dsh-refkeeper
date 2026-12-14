import type { StoredVerificationStatus } from '../store/types.ts'

export interface AuditEntry {
  readonly id: string
  readonly title: string
  readonly status: StoredVerificationStatus
  readonly passed?: number
  readonly checks?: {
    readonly title?: number
    readonly yearDelta?: number
    readonly firstAuthor?: boolean
  }
  readonly sources?: readonly string[]
  readonly reasons?: readonly string[]
  readonly note?: string
  readonly checkedAt?: string
}

export interface AuditSummary {
  readonly total: number
  readonly verified: number
  readonly warning: number
  readonly unverified: number
  readonly quarantined: number
  readonly manual: number
  readonly unchecked: number
  readonly uncheckedIds: readonly string[]
  readonly entries: readonly AuditEntry[]
}

export interface ConsistencyIssue {
  readonly kind: 'cited-but-missing' | 'in-library-not-cited' | 'malformed-citation'
  readonly citation?: string
  readonly id?: string
  readonly detail: string
}

export function citationOrderNotice(locale: 'zh' | 'en' = 'zh'): string {
  return locale === 'zh'
    ? '编号按文献表当前顺序，正文里的编号须与这个顺序对应（如包含隔离库，则主库在前、隔离库在后）。'
    : 'Citation numbers follow the current reference-list order; body citations must match (main library first, then quarantine when included).'
}

export function emptyLibraryNotice(locale: 'zh' | 'en' = 'zh'): string {
  return locale === 'zh'
    ? '文献库为空：目前没有已保存或隔离的文献条目；这不代表本次捕获失败。'
    : 'The reference library is empty: there are no saved or quarantined items. This does not mean the latest capture failed.'
}

const STATUSES = new Set<StoredVerificationStatus>([
  'verified',
  'warning',
  'unverified',
  'quarantined',
  'manual',
])

export function summarizeAudit(entries: readonly AuditEntry[]): AuditSummary {
  let verified = 0
  let warning = 0
  let unverified = 0
  let quarantined = 0
  let manual = 0
  let unchecked = 0
  const uncheckedIds: string[] = []

  for (const entry of entries) {
    const status: unknown = (entry as { readonly status?: unknown }).status
    if (!STATUSES.has(status as StoredVerificationStatus)) {
      unchecked += 1
      uncheckedIds.push(entry.id)
      continue
    }
    switch (status) {
      case 'verified': verified += 1; break
      case 'warning': warning += 1; break
      case 'unverified': unverified += 1; break
      case 'quarantined': quarantined += 1; break
      case 'manual': manual += 1; break
    }
  }

  return {
    total: entries.length,
    verified,
    warning,
    unverified,
    quarantined,
    manual,
    unchecked,
    uncheckedIds,
    entries: [...entries],
  }
}

interface CitationRange {
  readonly start: number
  readonly end: number
}

type MarkerResult = { readonly ok: true; readonly ranges: readonly CitationRange[] }
  | { readonly ok: false; readonly detail: string }
  | { readonly ok: 'ignore' }

function parseNumericMarker(body: string, bracketed: boolean): MarkerResult {
  const trimmed = body.trim()
  if (trimmed === '') {
    return bracketed ? { ok: false, detail: '空的引用标记' } : { ok: 'ignore' }
  }
  if (!/\d/u.test(trimmed)) return { ok: 'ignore' }

  const pieces = trimmed.split(',')
  const ranges: CitationRange[] = []
  for (const piece of pieces) {
    const match = piece.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/u)
    if (match === null) {
      return bracketed
        ? { ok: false, detail: `无法解析引用编号“${trimmed}”` }
        : { ok: 'ignore' }
    }
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) {
      return bracketed
        ? { ok: false, detail: `引用编号必须是从 1 开始的递增整数：“${trimmed}”` }
        : { ok: 'ignore' }
    }
    ranges.push({ start, end })
  }
  return { ok: true, ranges }
}

function isNumericParentheticalMarker(body: string): boolean {
  const compact = body.replace(/\s+/gu, '')
  // A bare conventional publication year is prose, not a reference-list index.
  if (/^(?:18|19|20|21)\d{2}$/u.test(compact)) return false
  return /^\d+(?:[-–—]\d+)?(?:,\d+(?:[-–—]\d+)?)*$/u.test(compact)
}

export function checkCitationConsistency(
  text: string,
  entries: readonly AuditEntry[],
  includeUncited = true,
  locale: 'zh' | 'en' = 'zh',
): ConsistencyIssue[] {
  const citedIndexes = new Set<number>()
  const missing = new Map<string, string>()
  const issues: ConsistencyIssue[] = []
  const markerPattern = /\[([^\]]*)\]|\(([^)]*)\)/gu

  for (const match of text.matchAll(markerPattern)) {
    const isBracket = match[1] !== undefined
    const body = match[1] ?? match[2] ?? ''
    if (!isBracket && !isNumericParentheticalMarker(body)) continue
    const citation = match[0]
    const parsed = parseNumericMarker(body, isBracket)
    if (parsed.ok === 'ignore') continue
    if (!parsed.ok) {
      if (!isBracket) continue
      issues.push({
        kind: 'malformed-citation',
        citation,
        detail: locale === 'zh' ? parsed.detail : `Could not parse numeric citation marker ${citation}.`,
      })
      continue
    }

    for (const range of parsed.ranges) {
      const lastExisting = Math.min(range.end, entries.length)
      for (let number = range.start; number <= lastExisting; number += 1) citedIndexes.add(number - 1)

      if (range.end > entries.length) {
        const firstMissing = Math.max(range.start, entries.length + 1)
        const missingCitation = firstMissing === range.end
          ? String(firstMissing)
          : `${firstMissing}-${range.end}`
        missing.set(missingCitation, citation)
      }
    }

  }

  for (const [number, marker] of missing) {
    issues.push({
      kind: 'cited-but-missing',
      citation: number,
      detail: locale === 'zh'
        ? `${marker} 引用了文献表中不存在的编号 ${number}（共 ${entries.length} 条）`
        : `Citation number ${number} is not present in the reference list (${entries.length} ${entries.length === 1 ? 'reference' : 'references'}).`,
    })
  }

  if (includeUncited) {
    entries.forEach((entry, index) => {
      if (citedIndexes.has(index)) return
      const number = String(index + 1)
      issues.push({
        kind: 'in-library-not-cited',
        citation: number,
        id: entry.id,
        detail: locale === 'zh'
          ? `文献表第 ${number} 条未在正文中引用：${entry.title || entry.id}`
          : `Reference number ${number} (ID ${entry.id}) is in the list but is not cited in the body.`,
      })
    })
  }

  return issues
}

const STATUS_LABELS_ZH: Readonly<Record<StoredVerificationStatus, string>> = {
  verified: '已核实',
  warning: '需复核',
  unverified: '未核验',
  quarantined: '隔离',
  manual: '手动录入',
}

const STATUS_LABELS_EN: Readonly<Record<StoredVerificationStatus, string>> = {
  verified: 'Verified',
  warning: 'Needs review',
  unverified: 'Unverified',
  quarantined: 'Quarantined',
  manual: 'Manual',
}

const STATUS_ORDER: readonly StoredVerificationStatus[] = [
  'verified',
  'warning',
  'unverified',
  'quarantined',
  'manual',
]

function countForStatus(summary: AuditSummary, status: StoredVerificationStatus): number {
  return summary[status]
}

function displayEntry(
  entry: AuditEntry,
  index: number,
  locale: 'zh' | 'en',
): string[] {
  const labels = locale === 'zh' ? STATUS_LABELS_ZH : STATUS_LABELS_EN
  const status = STATUSES.has(entry.status) ? labels[entry.status] : locale === 'zh' ? '状态未知' : 'Unknown status'
  const passed = entry.passed === undefined
    ? locale === 'zh' ? '未提供' : 'not provided'
    : `${entry.passed}/3 ${locale === 'zh' ? '通过' : 'passed'}`
  const lines = [`  ${index + 1}. ${entry.title || entry.id} — ${status}, ${passed}`]
  if (entry.sources !== undefined && entry.sources.length > 0) {
    lines.push(locale === 'zh' ? `     来源：${entry.sources.join('、')}` : `     Sources: ${entry.sources.join(', ')}`)
  }
  if (entry.reasons !== undefined && entry.reasons.length > 0) {
    lines.push(locale === 'zh' ? `     原因：${entry.reasons.join('；')}` : `     Reasons: ${entry.reasons.join('; ')}`)
  }
  if (entry.note !== undefined && entry.note.trim() !== '') {
    lines.push(locale === 'zh' ? `     备注：${entry.note}` : `     Note: ${entry.note}`)
  }
  return lines
}

function issueDetail(issue: ConsistencyIssue, summary: AuditSummary, locale: 'zh' | 'en'): string {
  if (locale === 'zh') return issue.detail

  switch (issue.kind) {
    case 'cited-but-missing':
      return `Citation number ${issue.citation ?? 'unknown'} is not present in the reference list (${summary.total} ${summary.total === 1 ? 'reference' : 'references'}).`
    case 'in-library-not-cited':
      return `Reference number ${issue.citation ?? 'unknown'} (ID ${issue.id ?? 'unknown'}) is in the list but is not cited in the body.`
    case 'malformed-citation':
      return `Could not parse numeric citation marker ${issue.citation ?? '(unknown)'}.`
  }
}

export function renderAuditReport(
  summary: AuditSummary,
  issues: readonly ConsistencyIssue[],
  locale: 'zh' | 'en' = 'zh',
): string {
  const pending = summary.warning + summary.quarantined
  const unchecked = summary.unverified + summary.manual + summary.unchecked
  const labels = locale === 'zh' ? STATUS_LABELS_ZH : STATUS_LABELS_EN
  const lines = [
    citationOrderNotice(locale),
    '',
    locale === 'zh'
      ? `文献共 ${summary.total} 条：${summary.verified} 条核实通过，${pending} 条待查，${unchecked} 条未核验。`
      : `${summary.total} reference${summary.total === 1 ? '' : 's'}: ${summary.verified} verified, ${pending} pending review, ${unchecked} unverified.`,
  ]
  if (summary.total === 0) lines.push('', emptyLibraryNotice(locale))

  for (const status of STATUS_ORDER) {
    const count = countForStatus(summary, status)
    if (count === 0) continue
    lines.push('', locale === 'zh' ? `${labels[status]}（${count}）` : `${labels[status]} (${count})`)
    let shown = 0
    summary.entries.forEach((entry, index) => {
      if (entry.status !== status || shown >= 10) return
      lines.push(...displayEntry(entry, index, locale))
      shown += 1
    })
    if (count > shown) {
      lines.push(locale === 'zh' ? `  ……另有 ${count - shown} 条未显示` : `  … ${count - shown} more not shown`)
    }
  }

  if (summary.unchecked > 0) {
    lines.push('', locale === 'zh' ? `状态未知（${summary.unchecked}）` : `Unknown status (${summary.unchecked})`)
    summary.uncheckedIds.slice(0, 10).forEach((id, index) => lines.push(`  ${index + 1}. ${id}`))
    if (summary.unchecked > 10) {
      lines.push(locale === 'zh'
        ? `  ……另有 ${summary.unchecked - 10} 条未显示`
        : `  … ${summary.unchecked - 10} more not shown`)
    }
  }

  lines.push('', locale === 'zh' ? '正文与文献表一致性' : 'Citation consistency')
  if (issues.length === 0) {
    lines.push(locale === 'zh'
      ? '  未发现正文与文献表的不一致。'
      : '  No inconsistency found between the body and reference list.')
  } else {
    for (const issue of issues) {
      const label = locale === 'zh'
        ? issue.kind === 'cited-but-missing'
          ? '引用编号缺失'
          : issue.kind === 'in-library-not-cited' ? '文献表条目未引用' : '引用格式错误'
        : issue.kind === 'cited-but-missing'
          ? 'Cited number missing'
          : issue.kind === 'in-library-not-cited' ? 'Reference not cited' : 'Malformed citation'
      const reference = [
        issue.citation === undefined ? '' : `${locale === 'zh' ? '编号' : 'Number'} ${issue.citation}`,
        issue.id === undefined ? '' : `ID ${issue.id}`,
      ].filter(Boolean).join(locale === 'zh' ? '；' : '; ')
      const detail = issueDetail(issue, summary, locale)
      lines.push(locale === 'zh'
        ? `  - ${label}${reference === '' ? '' : `（${reference}）`}：${detail}`
        : `  - ${label}${reference === '' ? '' : ` (${reference})`}: ${detail}`)
    }
  }

  return lines.join('\n')
}
