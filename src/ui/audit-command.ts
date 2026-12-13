export interface AuditCommandRun {
  readonly index: number
  readonly commandId: string
  readonly name: string
  readonly args?: string
}

export interface AuditCommandDone {
  readonly index: number
  readonly commandId: string
  readonly kind: 'success' | 'error'
  readonly text?: string
}

export interface AuditCommandResult {
  readonly kind: 'success' | 'error'
  readonly report: string
}

function reportFromJson(text: string): string | undefined {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || !('report' in value)) return undefined
    return typeof value.report === 'string' ? value.report : undefined
  } catch {
    return undefined
  }
}

/** Find the newest completed `/refs audit --json` command after a request baseline. */
export function latestAuditCommandResult(
  runs: readonly AuditCommandRun[],
  doneEvents: readonly AuditCommandDone[],
  baselineSize: number,
): AuditCommandResult | undefined {
  const runsById = new Map(runs.map((run) => [run.commandId, run]))
  let latest: AuditCommandResult | undefined
  let latestIndex = -1

  for (const done of doneEvents) {
    if (done.index < baselineSize || done.index < latestIndex) continue
    const run = runsById.get(done.commandId)
    if (
      run === undefined || run.index < baselineSize || run.name !== 'refs' ||
      !/^audit --json(?: --locale=(?:zh|en))?$/u.test(run.args?.trim() ?? '')
    ) continue
    const response = done.text ?? ''
    latest = {
      kind: done.kind,
      report: done.kind === 'success' ? reportFromJson(response) ?? response : response,
    }
    latestIndex = done.index
  }
  return latest
}
