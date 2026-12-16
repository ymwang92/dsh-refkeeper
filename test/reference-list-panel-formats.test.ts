import { describe, expect, it } from 'vitest'
import { exportFormatFlag, hasExportFormat, hasSelectedReferences, toggleExportFormat } from '../src/ui/export-formats.ts'
import type { ExportFormatSelection } from '../src/ui/export-formats.ts'

const initial: ExportFormatSelection = {
  bibtex: true,
  ris: true,
  bbtBibtex: false,
  cslJson: false,
  zoteroCsl: false,
  gbt7714: false,
  apa: false,
  ieee: false,
}

describe('reference-list panel format selection', () => {
  it.each([
    ['gbt7714', '--format=gbt-7714'],
    ['apa', '--format=apa'],
    ['ieee', '--format=ieee'],
  ] as const)('selects %s exclusively and emits %s', (key, flag) => {
    const next = { ...initial, ...toggleExportFormat(initial, key, true) }
    expect(next).toMatchObject({
      bibtex: false,
      ris: false,
      bbtBibtex: false,
      cslJson: false,
      zoteroCsl: false,
      gbt7714: key === 'gbt7714',
      apa: key === 'apa',
      ieee: key === 'ieee',
    })
    expect(exportFormatFlag(next)).toBe(flag)
    expect(hasExportFormat(next)).toBe(true)
  })

  it('preserves legacy BibTeX+RIS combinations when a list style is not active', () => {
    const next = { ...initial, ...toggleExportFormat(initial, 'ris', true) }
    expect(next).toMatchObject({ bibtex: true, ris: true, apa: false })
    expect(exportFormatFlag(next)).toBe('--format=both')
  })

  it('turns off a list style when a legacy format is selected', () => {
    const selectedList = { ...initial, ...toggleExportFormat(initial, 'apa', true) }
    const next = { ...selectedList, ...toggleExportFormat(selectedList, 'ris', true) }
    expect(next).toMatchObject({ bibtex: false, ris: true, apa: false })
    expect(exportFormatFlag(next)).toBe('--format=ris')
  })

  it('keeps CSL-JSON exclusive with all reference-list and legacy formats', () => {
    const selectedList = { ...initial, ...toggleExportFormat(initial, 'ieee', true) }
    const next = { ...selectedList, ...toggleExportFormat(selectedList, 'cslJson', true) }
    expect(next).toMatchObject({ cslJson: true, zoteroCsl: false, ieee: false, bibtex: false, ris: false, bbtBibtex: false })
    expect(exportFormatFlag(next)).toBe('--format=csl-json')
  })

  it('keeps Zotero CSL exclusive and emits its command flag', () => {
    const selectedList = { ...initial, ...toggleExportFormat(initial, 'apa', true) }
    const next = { ...selectedList, ...toggleExportFormat(selectedList, 'zoteroCsl', true) }
    expect(next).toMatchObject({ zoteroCsl: true, cslJson: false, apa: false, ieee: false, gbt7714: false, bibtex: false, ris: false, bbtBibtex: false })
    expect(exportFormatFlag(next)).toBe('--format=zotero-csl')
    expect(hasExportFormat(next)).toBe(true)
  })

  it('only enables selected export when at least one reference is selected', () => {
    expect(hasSelectedReferences(0)).toBe(false)
    expect(hasSelectedReferences(1)).toBe(true)
  })
})
