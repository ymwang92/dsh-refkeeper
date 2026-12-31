import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extractCandidates } from '../../src/core/candidates.ts'
import { loadAliasTable } from '../../src/core/aliases.ts'
import { renderExport } from '../../src/export/index.ts'
import { judgeCandidate } from '../../src/verify/judge.ts'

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

const importDirectory = new URL('zh-import/', import.meta.url)
const input = await readFile(new URL('input.txt', importDirectory), 'utf8')
const candidates = extractCandidates([{ seq: 1, text: input }])
if (candidates.length !== 1) {
  throw new Error(`zh-import: expected one parsed candidate, got ${candidates.length}`)
}

const record = JSON.parse(await readFile(new URL('record.json', importDirectory), 'utf8'))
const aliases = await loadAliasTable(fileURLToPath(importDirectory))
const candidate = candidates[0]
if (candidate === undefined) throw new Error('zh-import: parsed candidate is missing')

const withoutAliases = judgeCandidate({ candidate, records: [record] })
const withAliases = judgeCandidate({ candidate, records: [record] }, aliases)
if (withAliases.status !== 'verified' || withAliases.passed !== 3) {
  throw new Error(`zh-import: expected alias-backed verified/3, got ${withAliases.status}/${withAliases.passed}`)
}
if (withoutAliases.status === 'verified' || withoutAliases.passed === 3) {
  throw new Error('zh-import: expected the local record to miss without aliases')
}

const outputDirectory = new URL('outputs/', importDirectory)
await mkdir(outputDirectory, { recursive: true })
const candidateFields = (value) => ({
  title: value.title,
  authors: value.authors,
  year: value.year,
  container: value.container,
  ...(value.doi === undefined ? {} : { doi: value.doi }),
  ...(value.alternateTitles === undefined ? {} : { alternateTitles: value.alternateTitles }),
  ...(value.alternateAuthors === undefined ? {} : { alternateAuthors: value.alternateAuthors }),
  ...(value.alternateContainers === undefined ? {} : { alternateContainers: value.alternateContainers }),
})
const reportSummary = (report) => ({
  status: report.status,
  passed: report.passed,
  checks: {
    title: report.title.pass,
    year: report.year.pass,
    firstAuthor: report.firstAuthor.pass,
  },
})
const writeJson = async (filename, value) => {
  await writeFile(new URL(filename, outputDirectory), `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

await writeJson('candidates.json', {
  input: 'input.txt',
  candidates: candidates.map(candidateFields),
})
await writeJson('offline-match.json', {
  note: 'Local synthetic record fixture; judgeCandidate runs without network access.',
  record: {
    source: record.source,
    id: record.id,
    title: record.title,
    authors: record.authors,
    year: record.year,
  },
  withoutAliases: reportSummary(withoutAliases),
  withAliases: reportSummary(withAliases),
})
console.log(
  `zh-import: ${candidates.length} candidate; without aliases ${withoutAliases.status}/${withoutAliases.passed}, with aliases ${withAliases.status}/${withAliases.passed}`,
)
