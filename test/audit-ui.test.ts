import { describe, expect, it } from 'vitest'
import { latestAuditCommandResult } from '../src/ui/audit-command.ts'

const auditRun = {
  index: 5,
  commandId: 'audit-1',
  name: 'refs',
  args: 'audit --json',
}

describe('latestAuditCommandResult', () => {
  it('decodes the report from the matching command result', () => {
    expect(latestAuditCommandResult(
      [auditRun],
      [{ index: 6, commandId: 'audit-1', kind: 'success', text: '{"report":"文献共 1 条"}' }],
      5,
    )).toEqual({ kind: 'success', report: '文献共 1 条' })
  })

  it('accepts the explicitly selected Chinese or English report locale', () => {
    for (const locale of ['zh', 'en']) {
      expect(latestAuditCommandResult(
        [{ ...auditRun, args: `audit --json --locale=${locale}` }],
        [{ index: 6, commandId: 'audit-1', kind: 'success', text: '{"report":"localized"}' }],
        5,
      )).toEqual({ kind: 'success', report: 'localized' })
    }
    expect(latestAuditCommandResult(
      [{ ...auditRun, args: 'audit --json --locale=fr' }],
      [{ index: 6, commandId: 'audit-1', kind: 'success', text: '{"report":"wrong"}' }],
      5,
    )).toBeUndefined()
  })

  it('does not pair with a different command id or non-audit args', () => {
    expect(latestAuditCommandResult(
      [{ ...auditRun, args: 'capture --scope=all' }],
      [{ index: 6, commandId: 'audit-1', kind: 'success', text: '{"report":"wrong"}' }],
      5,
    )).toBeUndefined()
    expect(latestAuditCommandResult(
      [auditRun],
      [{ index: 6, commandId: 'other', kind: 'success', text: '{"report":"wrong"}' }],
      5,
    )).toBeUndefined()
  })

  it('ignores runs and results before the request baseline', () => {
    expect(latestAuditCommandResult(
      [{ ...auditRun, index: 4 }],
      [{ index: 5, commandId: 'audit-1', kind: 'success', text: '{"report":"old"}' }],
      5,
    )).toBeUndefined()
  })

  it('uses the newest result and surfaces errors or malformed success text', () => {
    const runs = [auditRun, { ...auditRun, index: 7, commandId: 'audit-2' }]
    const done = [
      { index: 6, commandId: 'audit-1', kind: 'success' as const, text: '{"report":"old"}' },
      { index: 8, commandId: 'audit-2', kind: 'error' as const, text: 'Command failed' },
    ]
    expect(latestAuditCommandResult(runs, done, 5)).toEqual({ kind: 'error', report: 'Command failed' })
    expect(latestAuditCommandResult(
      [auditRun],
      [{ index: 6, commandId: 'audit-1', kind: 'success', text: 'not json' }],
      5,
    )).toEqual({ kind: 'success', report: 'not json' })
  })
})
