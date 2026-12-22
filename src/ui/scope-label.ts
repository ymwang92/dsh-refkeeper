import type { Strings } from './strings.ts'

type ScopeLabelStrings = Pick<Strings, 'scopeTurn' | 'scopeLastN' | 'scopeAll'>

const LAST_N_SCOPE = /^last (\d+) turn\(s\)$/

/** Translate the host's persisted capture-scope labels for the panel only. */
export function captureScopeLabel(scope: string, strings: ScopeLabelStrings): string {
  if (scope === 'current turn') return strings.scopeTurn
  if (scope === 'whole conversation') return strings.scopeAll

  const match = LAST_N_SCOPE.exec(scope)
  if (match === null) return scope
  const turns = Number(match[1])
  if (!Number.isSafeInteger(turns) || turns < 1 || turns > 500) return scope

  const label = strings.scopeLastN.replace('N', String(turns))
  return turns === 1 ? label.replace('turns', 'turn') : label
}
