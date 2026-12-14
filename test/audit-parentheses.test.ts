import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { citationOrderNotice, checkCitationConsistency, renderAuditReport, summarizeAudit } from '../src/core/audit.ts'
import type { AuditEntry } from '../src/core/audit.ts'
import { runStoreCommand } from '../src/host/store-command.ts'

function entry(id: string): AuditEntry {
  return { id, title: `Reference ${id}`, status: 'verified' }
}

const temporaryWorkspaces: string[] = []

afterEach(async () => {
  await Promise.all(temporaryWorkspaces.splice(0).map((workspace) => rm(workspace, { recursive: true, force: true })))
})

describe('parenthetical numeric citations', () => {
  it('accepts single numbers, lists, and numeric ranges', () => {
    const issues = checkCitationConsistency(
      '(12) (1,2) (1-3) (1, 3-5)',
      [entry('a'), entry('b'), entry('c')],
      false,
    )
    expect(issues.filter((issue) => issue.kind === 'cited-but-missing').map((issue) => issue.citation))
      .toEqual(['12', '4-5'])
  })

  it('does not treat a standalone publication year as a citation index', () => {
    const issues = checkCitationConsistency('(2024)', [entry('a')], false)
    expect(issues.filter((issue) => issue.kind === 'cited-but-missing')).toEqual([])
  })

  it('ignores parenthetical author prose', () => {
    const issues = checkCitationConsistency('(Smith et al.)', [entry('a')], false)
    expect(issues).toEqual([])
  })

  it('keeps malformed bracket markers strict', () => {
    const issues = checkCitationConsistency('[1,] [、2] [1--2] []', [], false)
    expect(issues.map((issue) => issue.kind)).toEqual(Array(4).fill('malformed-citation'))
  })

  it('still reports a bracketed citation number absent from the list', () => {
    const issues = checkCitationConsistency('[9]', [entry('a')], false)
    expect(issues.map((issue) => [issue.kind, issue.citation])).toEqual([['cited-but-missing', '9']])
  })
})

describe('citation numbering notices', () => {
  it('puts the localized order notice at the start of core reports', () => {
    const summary = summarizeAudit([])
    expect(renderAuditReport(summary, [], 'zh').split('\n')[0]).toBe(citationOrderNotice('zh'))
    expect(renderAuditReport(summary, [], 'en').split('\n')[0]).toBe(citationOrderNotice('en'))
  })

  it('puts the order notice in the DSH summary-only report', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'refkeeper-audit-order-'))
    temporaryWorkspaces.push(workspace)
    const result = await runStoreCommand('audit --json', { workspace })
    expect(result.kind).toBe('success')
    if (result.kind !== 'success') throw new Error(result.text)

    const payload = JSON.parse(result.text) as { report: string }
    expect(payload.report.split('\n')[0]).toBe(citationOrderNotice('zh'))
  })
})
