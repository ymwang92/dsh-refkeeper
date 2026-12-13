import { describe, expect, it } from 'vitest'
import {
  checkCitationConsistency,
  renderAuditReport,
  summarizeAudit,
  type AuditEntry,
} from '../src/core/audit.ts'

function entry(id: string, status: AuditEntry['status'] = 'verified'): AuditEntry {
  return { id, title: `Reference ${id}`, status, passed: status === 'verified' ? 3 : 1, sources: ['Crossref'] }
}

describe('summarizeAudit', () => {
  it('counts each status, marks unknown statuses unchecked, and preserves input order', () => {
    const entries = [
      entry('a', 'verified'),
      entry('b', 'warning'),
      entry('c', 'unverified'),
      entry('d', 'quarantined'),
      entry('e', 'manual'),
      { ...entry('f'), status: 'unexpected' },
      { ...entry('g'), status: undefined },
    ] as unknown as readonly AuditEntry[]

    expect(summarizeAudit(entries)).toEqual({
      total: 7,
      verified: 1,
      warning: 1,
      unverified: 1,
      quarantined: 1,
      manual: 1,
      unchecked: 2,
      uncheckedIds: ['f', 'g'],
      entries,
    })
  })
})

describe('checkCitationConsistency', () => {
  it('expands 1-based numeric markers and ranges and reports missing numbers', () => {
    const entries = [entry('a'), entry('b'), entry('c')]
    const issues = checkCitationConsistency('Cites [1, 3-5], (2), and [8].', entries, false)

    expect(issues).toEqual([
      expect.objectContaining({ kind: 'cited-but-missing', citation: '4-5' }),
      expect.objectContaining({ kind: 'cited-but-missing', citation: '8' }),
    ])
    expect(issues.map((issue) => issue.detail).join('\n')).toContain('共 3 条')
  })

  it('reports library entries absent from the body unless explicitly disabled', () => {
    const entries = [entry('a'), entry('b')]
    const issues = checkCitationConsistency('[1]', entries)
    expect(issues).toEqual([
      expect.objectContaining({ kind: 'in-library-not-cited', citation: '2', id: 'b' }),
    ])
    expect(checkCitationConsistency('[1]', entries, false)).toEqual([])
  })

  it('reports malformed numeric markers without treating author-year prose as a number marker', () => {
    const issues = checkCitationConsistency('[1,] [、2] [1--2] [] (Smith, 2020)', [], false)
    expect(issues).toHaveLength(4)
    expect(issues.map((issue) => issue.kind)).toEqual(Array(4).fill('malformed-citation'))
    expect(issues.map((issue) => issue.citation)).toEqual(['[1,]', '[、2]', '[1--2]', '[]'])
  })
})

describe('renderAuditReport', () => {
  it('renders empty and all-clear reports without Markdown tables', () => {
    const empty = renderAuditReport(summarizeAudit([]), [])
    expect(empty).toContain('文献共 0 条')
    expect(empty).toContain('未发现正文与文献表的不一致')
    expect(empty).not.toContain('|')

    const allClear = renderAuditReport(summarizeAudit([entry('a')]), [])
    expect(allClear).toContain('1 条核实通过')
    expect(allClear).toContain('Reference a')
  })

  it('renders the English audit summary and all-clear consistency statement', () => {
    const report = renderAuditReport(summarizeAudit([entry('a')]), [], 'en')
    expect(report).toContain('1 reference: 1 verified')
    expect(report).toContain('Citation consistency')
    expect(report).toContain('No inconsistency found between the body and reference list.')
    expect(report).not.toContain('文献共')
  })

  it('renders English consistency issue details without leaking Chinese detail text', () => {
    const entries = [entry('a')]
    const issues = checkCitationConsistency('[3] [1,]', entries, true, 'en')
    const report = renderAuditReport(summarizeAudit(entries), issues, 'en')

    expect(report).toContain('Citation number 3 is not present in the reference list (1 reference).')
    expect(report).toContain('Could not parse numeric citation marker [1,].')
    expect(report).toContain('Reference number 1 (ID a) is in the list but is not cited in the body.')
    expect(issues.map(({ detail }) => detail).join('\n')).not.toMatch(/[\u3400-\u9fff]/u)
    expect(report).not.toMatch(/[\u3400-\u9fff]/u)
  })

  it('groups statuses, caps each group at ten entries, and includes issue markers and IDs', () => {
    const entries = Array.from({ length: 12 }, (_, index) => entry(String(index + 1)))
    entries.push(entry('manual-entry', 'manual'))
    const issue = {
      kind: 'in-library-not-cited' as const,
      citation: '13',
      id: 'manual-entry',
      detail: 'not cited',
    }
    const report = renderAuditReport(summarizeAudit(entries), [issue])
    expect(report).toContain('另有 2 条未显示')
    expect(report).toContain('手动录入（1）')
    expect(report).toContain('编号 13；ID manual-entry')
    expect(report).toContain('not cited')
  })
})
