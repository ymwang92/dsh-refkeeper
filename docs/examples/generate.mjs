import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { renderExport } from '../../src/export/index.ts'

const manuscriptFormats = [
  ['gbt-7714', 'gbt-7714.txt'],
  ['apa', 'apa.txt'],
  ['ieee', 'ieee.txt'],
  ['citation-macro', 'citation-macro.tex'],
  ['citation-macro-word', 'citation-macro-word.txt'],
]

const structuralFormats = [
  ['bibtex', 'bibtex.bib'],
  ['ris', 'ris.ris'],
  ['zotero-csl', 'zotero-csl.json'],
]

for (const language of ['en', 'zh']) {
  const directory = new URL(`${language}/`, import.meta.url)
  const references = JSON.parse(await readFile(new URL('references.json', directory), 'utf8'))
  const manuscript = await readFile(new URL('manuscript.md', directory), 'utf8')
  const outputDirectory = new URL('outputs/', directory)
  await mkdir(outputDirectory, { recursive: true })

  for (const [format, filename] of manuscriptFormats) {
    const output = renderExport(format, references, undefined, { citationText: manuscript })
    await writeFile(new URL(filename, outputDirectory), output, 'utf8')
  }

  for (const [format, filename] of structuralFormats) {
    const structural = renderExport(format, references)
    const withCitationText = renderExport(format, references, undefined, { citationText: manuscript })
    if (structural !== withCitationText) {
      throw new Error(`${language}: structural ${format} output changed when citation text was supplied`)
    }
    await writeFile(new URL(filename, outputDirectory), structural, 'utf8')
  }
}
