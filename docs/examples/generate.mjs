import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { renderExport } from '../../src/export/index.ts'

const manuscriptFormats = [
  ['gbt-7714', 'gbt-7714.txt'],
  ['apa', 'apa.txt'],
  ['ieee', 'ieee.txt'],
  ['citation-macro', 'citation-macro.tex'],
  ['citation-macro-word', 'citation-macro-word.txt'],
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

  const structural = renderExport('zotero-csl', references)
  const withCitationText = renderExport('zotero-csl', references, undefined, { citationText: manuscript })
  if (structural !== withCitationText) {
    throw new Error(`${language}: structural Zotero CSL output changed when citation text was supplied`)
  }
  await writeFile(new URL('zotero-csl.json', outputDirectory), structural, 'utf8')
}
