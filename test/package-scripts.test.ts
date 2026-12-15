import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

describe('package scripts', () => {
  it('builds before running tests so a stale bundle cannot fail npm test', () => {
    const packageJson = JSON.parse(
      readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
    ) as { scripts: Record<string, string | undefined> }
    expect(packageJson.scripts.test).toMatch(/npm run build\s*&&\s*vitest run/)
  })
})
