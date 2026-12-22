import { describe, expect, it } from 'vitest'
import { EN, ZH } from '../src/ui/strings'
import { captureScopeLabel } from '../src/ui/scope-label'

describe('capture panel strings', () => {
  it('uses clear capture and export labels in both languages', () => {
    expect(ZH.capture).toBe('捕获文献')
    expect(ZH.defaultDirLabel).toBe('导出到')
    expect(EN.capture).toBe('Capture references')
    expect(EN.defaultDirLabel).toBe('Export to')
    expect(EN.formatZoteroCsl).toBeTruthy()
    expect(ZH.formatZoteroCsl).toBeTruthy()

    for (const strings of [EN, ZH]) {
      const values = Object.values(strings).join('\n')
      expect(values).not.toContain('捕获并保存')
      expect(values).not.toContain('Capture & save')
      expect(strings.storedNotice).toContain('{n}')
    }

    expect(ZH.storedNotice).toBe('{n} 条已存入工作区的 refs/refs.json')
    expect(EN.storedNotice).toBe('{n} saved to refs/refs.json in this workspace')
  })

  it('explains citation-order inputs and limits in both languages', () => {
    expect(EN.citationOrderHint).toContain('identifiers')
    expect(EN.citationOrderHint).toContain('LaTeX citekeys')
    expect(EN.citationOrderHint).toContain('author-year citations')
    expect(EN.citationOrderHint).toContain('[1]')
    expect(EN.citationOrderHint).toContain('structured exports ignore')

    expect(ZH.citationOrderHint).toContain('标识符')
    expect(ZH.citationOrderHint).toContain('LaTeX citekey')
    expect(ZH.citationOrderHint).toContain('作者-年份引用')
    expect(ZH.citationOrderHint).toContain('[1]')
    expect(ZH.citationOrderHint).toContain('结构化导出会忽略')
  })

  it('translates persisted capture scopes only at the panel label boundary', () => {
    expect(captureScopeLabel('current turn', EN)).toBe('This turn')
    expect(captureScopeLabel('last 3 turn(s)', EN)).toBe('Last 3 turns')
    expect(captureScopeLabel('last 1 turn(s)', EN)).toBe('Last 1 turn')
    expect(captureScopeLabel('whole conversation', EN)).toBe('Whole conversation')

    expect(captureScopeLabel('current turn', ZH)).toBe('本轮')
    expect(captureScopeLabel('last 3 turn(s)', ZH)).toBe('前 3 轮')
    expect(captureScopeLabel('whole conversation', ZH)).toBe('全部对话')
    expect(captureScopeLabel('last capture', ZH)).toBe('last capture')
    expect(captureScopeLabel('Last 3 turns', ZH)).toBe('Last 3 turns')
    expect(captureScopeLabel('last 501 turn(s)', EN)).toBe('last 501 turn(s)')
  })
})
