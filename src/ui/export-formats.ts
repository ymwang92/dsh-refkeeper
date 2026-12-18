export interface ExportFormatSelection {
  readonly bibtex: boolean
  readonly ris: boolean
  readonly bbtBibtex: boolean
  readonly cslJson: boolean
  readonly zoteroCsl: boolean
  readonly gbt7714: boolean
  readonly apa: boolean
  readonly ieee: boolean
  readonly citationMacro: boolean
  readonly citationMacroWord: boolean
}

export type ExportFormatOption = keyof ExportFormatSelection

const LIST_STYLES: readonly ExportFormatOption[] = ['gbt7714', 'apa', 'ieee']

/** The citation macros are their own artifact, so they never cancel a format. */
const MACRO_OPTIONS: readonly ExportFormatOption[] = ['citationMacro', 'citationMacroWord']

/** Build the existing host flags while keeping reference-list styles exclusive. */
export function exportFormatFlag(current: ExportFormatSelection): string {
  const parts: string[] = []
  const macros = [
    current.citationMacro ? '--format=citation-macro' : '',
    current.citationMacroWord ? '--format=citation-macro-word' : '',
  ].filter((part) => part !== '')
  parts.push(...macros)

  const structured = [
    current.bibtex ? '--format=bibtex' : '',
    current.ris ? '--format=ris' : '',
  ].filter((part) => part !== '')

  if (current.gbt7714) parts.push('--format=gbt-7714')
  else if (current.apa) parts.push('--format=apa')
  else if (current.ieee) parts.push('--format=ieee')
  else if (current.cslJson) parts.push('--format=csl-json')
  else if (current.zoteroCsl) parts.push('--format=zotero-csl')
  else if (structured.length === 2 && macros.length === 0) {
    // The host rejects `--format=both` next to any other --format value, so
    // the two legacy formats are spelled out whenever a macro rides along.
    parts.push('--format=both')
  } else {
    parts.push(...structured)
  }
  if (current.bbtBibtex) parts.push('--format=bbt-bibtex')
  return parts.join(' ')
}

/** Select one new list style exclusively; legacy BibTeX/RIS combinations remain intact. */
export function toggleExportFormat(
  current: ExportFormatSelection,
  key: ExportFormatOption,
  checked: boolean,
): Partial<ExportFormatSelection> {
  if (MACRO_OPTIONS.includes(key)) {
    return checked ? { [key]: true } : { [key]: false }
  }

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
  return current.bibtex
    || current.ris
    || current.bbtBibtex
    || current.cslJson
    || current.zoteroCsl
    || current.gbt7714
    || current.apa
    || current.ieee
    || current.citationMacro
    || current.citationMacroWord
}

export function hasSelectedReferences(selectedCount: number): boolean {
  return selectedCount > 0
}
