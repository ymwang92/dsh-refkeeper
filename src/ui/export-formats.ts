export interface ExportFormatSelection {
  readonly bibtex: boolean
  readonly ris: boolean
  readonly bbtBibtex: boolean
  readonly cslJson: boolean
  readonly zoteroCsl: boolean
  readonly gbt7714: boolean
  readonly apa: boolean
  readonly ieee: boolean
}

export type ExportFormatOption = keyof ExportFormatSelection

const LIST_STYLES: readonly ExportFormatOption[] = ['gbt7714', 'apa', 'ieee']

/** Build the existing host flags while keeping reference-list styles exclusive. */
export function exportFormatFlag(current: ExportFormatSelection): string {
  if (current.gbt7714) return '--format=gbt-7714'
  if (current.apa) return '--format=apa'
  if (current.ieee) return '--format=ieee'
  if (current.cslJson) return '--format=csl-json'
  if (current.zoteroCsl) return '--format=zotero-csl'

  const formats: string[] = []
  if (current.bibtex && current.ris) formats.push('--format=both')
  else {
    if (current.bibtex) formats.push('--format=bibtex')
    if (current.ris) formats.push('--format=ris')
  }
  if (current.bbtBibtex) formats.push('--format=bbt-bibtex')
  return formats.join(' ')
}

/** Select one new list style exclusively; legacy BibTeX/RIS combinations remain intact. */
export function toggleExportFormat(
  current: ExportFormatSelection,
  key: ExportFormatOption,
  checked: boolean,
): Partial<ExportFormatSelection> {
  if (key === 'cslJson') {
    return checked
      ? { cslJson: true, zoteroCsl: false, bibtex: false, ris: false, bbtBibtex: false, gbt7714: false, apa: false, ieee: false }
      : { cslJson: false }
  }

  if (key === 'zoteroCsl') {
    return checked
      ? { zoteroCsl: true, cslJson: false, bibtex: false, ris: false, bbtBibtex: false, gbt7714: false, apa: false, ieee: false }
      : { zoteroCsl: false }
  }

  if (LIST_STYLES.includes(key)) {
    if (!checked) return { [key]: false }
    return {
      gbt7714: key === 'gbt7714',
      apa: key === 'apa',
      ieee: key === 'ieee',
      bibtex: false,
      ris: false,
      bbtBibtex: false,
      cslJson: false,
      zoteroCsl: false,
    }
  }

  return checked
    ? { [key]: true, cslJson: false, zoteroCsl: false, gbt7714: false, apa: false, ieee: false }
    : { [key]: false }
}

export function hasExportFormat(current: ExportFormatSelection): boolean {
  return current.bibtex || current.ris || current.bbtBibtex || current.cslJson || current.zoteroCsl || current.gbt7714 || current.apa || current.ieee
}

export function hasSelectedReferences(selectedCount: number): boolean {
  return selectedCount > 0
}
