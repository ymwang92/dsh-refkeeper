import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'

import { renderExport } from '../src/export/index.ts'
import { makeCiteKey } from '../src/export/citekey.ts'
import { coerceReference } from '../src/store/io.ts'
import type { StoredReference } from '../src/store/types.ts'

const mcpEntry = fileURLToPath(new URL('../lib/mcp.js', import.meta.url))
const NOW = '2026-12-15T18:00:00.000Z'
const listFormats = ['gbt-7714', 'apa', 'ieee'] as const

type RpcMessage = {
  readonly id?: number | string
  readonly result?: unknown
  readonly error?: { readonly message?: string }
}

function reference(
  doi = '10.1234/reference-list-mcp',
  title = 'A reference-list MCP fixture',
): StoredReference {
  const value = coerceReference(
    {
      id: `doi:${doi}`,
      type: 'journalArticle',
      title,
      authors: [{ family: 'Example', given: 'Ada' }],
      year: 2024,
      containerTitle: 'Journal of Tests',
      volume: '12',
      issue: '3',
      pages: '45-52',
      identifiers: { doi },
      provenance: { capturedAt: NOW },
      verification: { status: 'manual' },
      addedAt: NOW,
      updatedAt: NOW,
    },
    NOW,
  )
  if (!value) throw new Error('reference-list MCP fixture did not coerce')
  return value
}

describe('MCP reference-list export integration', () => {
  it('accepts each reference-list format through the public ref_export tool', async () => {
    const libraryDir = await mkdtemp(join(tmpdir(), 'refkeeper-reference-list-mcp-'))
    const child = spawn(process.execPath, [mcpEntry, '--library', libraryDir], {
      cwd: libraryDir,
      env: { ...process.env, REFKEEPER_PRIVATE_MODE: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const lines = createInterface({ input: child.stdout })
    let stderr = ''
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })

    const request = (id: number, method: string, params: unknown): Promise<RpcMessage> =>
      new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          lines.off('line', onLine)
          reject(new Error(`Timed out waiting for ${method}. stderr=${stderr}`))
        }, 15_000)
        const onLine = (line: string) => {
          let message: RpcMessage
          try {
            message = JSON.parse(line) as RpcMessage
          } catch {
            return
          }
          if (message.id !== id) return
          clearTimeout(timeout)
          lines.off('line', onLine)
          resolve(message)
        }
        lines.on('line', onLine)
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
      })

    try {
      const initialized = await request(1, 'initialize', {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'refkeeper-reference-list-test', version: '1.0.0' },
      })
      expect(initialized.error).toBeUndefined()
      expect(initialized.result).toBeDefined()
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)

      const stored = reference()
      for (const [index, format] of listFormats.entries()) {
        const called = await request(index + 2, 'tools/call', {
          name: 'ref_export',
          arguments: { format, references: [stored] },
        })
        expect(called.error).toBeUndefined()
        const callResult = called.result as {
          readonly isError?: boolean
          readonly content?: readonly { readonly text?: string }[]
        }
        expect(callResult.isError).not.toBe(true)
        const text = callResult.content?.[0]?.text
        expect(text).toBeTypeOf('string')
        if (typeof text !== 'string') throw new Error('MCP reference-list export returned no text')
        expect(JSON.parse(text)).toEqual({
          format,
          count: 1,
          output: renderExport(format, [stored]),
        })
      }

      const alpha = reference('10.1234/alpha', 'Alpha reference')
      const beta = { ...reference('10.1234/beta', 'Beta reference'), bibtexKey: 'example2024Beta' }
      const citationText = '10.1234/beta first, then 10.1234/alpha'
      const ordered = await request(5, 'tools/call', {
        name: 'ref_export',
        arguments: { format: 'gbt-7714', references: [alpha, beta], citationText },
      })
      expect(ordered.error).toBeUndefined()
      const orderedResult = ordered.result as {
        readonly isError?: boolean
        readonly content?: readonly { readonly text?: string }[]
      }
      expect(orderedResult.isError).not.toBe(true)
      const orderedText = orderedResult.content?.[0]?.text
      expect(orderedText).toBeTypeOf('string')
      if (typeof orderedText !== 'string') throw new Error('MCP ordered export returned no text')
      const orderedPayload = JSON.parse(orderedText) as { readonly output: string }
      expect(JSON.parse(orderedText)).toEqual({
        format: 'gbt-7714',
        count: 2,
        output: renderExport('gbt-7714', [alpha, beta], undefined, { citationText }),
      })
      expect(orderedPayload.output.indexOf('Beta reference'))
        .toBeLessThan(orderedPayload.output.indexOf('Alpha reference'))

      const citekeyText = '\\cite{example2024Beta}'
      const citekeyOrdered = await request(6, 'tools/call', {
        name: 'ref_export',
        arguments: { format: 'apa', references: [alpha, beta], citationText: citekeyText },
      })
      expect(citekeyOrdered.error).toBeUndefined()
      const citekeyResult = citekeyOrdered.result as {
        readonly isError?: boolean
        readonly content?: readonly { readonly text?: string }[]
      }
      expect(citekeyResult.isError).not.toBe(true)
      const citekeyTextOutput = citekeyResult.content?.[0]?.text
      expect(citekeyTextOutput).toBeTypeOf('string')
      if (typeof citekeyTextOutput !== 'string') throw new Error('MCP citekey export returned no text')
      const citekeyPayload = JSON.parse(citekeyTextOutput) as { readonly output: string }
      expect(citekeyPayload.output.indexOf('Beta reference'))
        .toBeLessThan(citekeyPayload.output.indexOf('Alpha reference'))

      const generatedAlpha = { ...reference('10.1234/generated-alpha', 'Alpha reference'), bibtexKey: undefined }
      const generatedBeta = { ...reference('10.1234/generated-beta', 'Beta reference'), bibtexKey: undefined }
      for (const [index, keyStrategy] of (['unicode', 'better-bibtex'] as const).entries()) {
        const key = makeCiteKey(generatedBeta, new Set(), keyStrategy)
        const generatedCall = await request(7 + index, 'tools/call', {
          name: 'ref_export',
          arguments: {
            format: 'apa',
            references: [generatedAlpha, generatedBeta],
            citationText: `\\cite{${key}}`,
          },
        })
        expect(generatedCall.error).toBeUndefined()
        const generatedResult = generatedCall.result as {
          readonly isError?: boolean
          readonly content?: readonly { readonly text?: string }[]
        }
        expect(generatedResult.isError).not.toBe(true)
        const generatedText = generatedResult.content?.[0]?.text
        expect(generatedText).toBeTypeOf('string')
        if (typeof generatedText !== 'string') throw new Error('MCP generated-key export returned no text')
        const generatedPayload = JSON.parse(generatedText) as { readonly output: string }
        expect(generatedPayload.output.indexOf('Beta reference'))
          .toBeLessThan(generatedPayload.output.indexOf('Alpha reference'))
      }

      const macroCitationText = `\\cite{${makeCiteKey(generatedBeta, new Set(), 'unicode')}}`
      const macroCall = await request(9, 'tools/call', {
        name: 'ref_export',
        arguments: {
          format: 'citation-macro',
          references: [generatedAlpha, generatedBeta],
          citationText: macroCitationText,
        },
      })
      expect(macroCall.error).toBeUndefined()
      const macroResult = macroCall.result as {
        readonly isError?: boolean
        readonly content?: readonly { readonly text?: string }[]
      }
      expect(macroResult.isError).not.toBe(true)
      const macroText = macroResult.content?.[0]?.text
      expect(macroText).toBeTypeOf('string')
      if (typeof macroText !== 'string') throw new Error('MCP default macro export returned no text')
      expect(JSON.parse(macroText)).toEqual({
        format: 'citation-macro',
        count: 2,
        output: renderExport('citation-macro', [generatedAlpha, generatedBeta], undefined, { citationText: macroCitationText }),
      })

      const authorYearAlpha = {
        ...reference('10.1234/author-year-alpha', 'Alpha reference'),
        authors: [{ family: 'Alpha', given: 'Ada' }],
        year: 2020,
        bibtexKey: undefined,
      }
      const authorYearBeta = {
        ...reference('10.1234/author-year-beta', 'Beta reference'),
        authors: [{ family: 'Beta', given: 'Bea' }, { family: 'Ng', given: 'C.' }, { family: 'Li', given: 'D.' }],
        year: 2024,
        bibtexKey: undefined,
      }
      const authorYearReferences = [authorYearAlpha, authorYearBeta]
      const authorYearCitationText = 'See (Beta et al., 2024), then (Alpha, 2020).'
      const authorYearCall = await request(10, 'tools/call', {
        name: 'ref_export',
        arguments: { format: 'apa', references: authorYearReferences, citationText: authorYearCitationText },
      })
      expect(authorYearCall.error).toBeUndefined()
      const authorYearResult = authorYearCall.result as {
        readonly isError?: boolean
        readonly content?: readonly { readonly text?: string }[]
      }
      expect(authorYearResult.isError).not.toBe(true)
      const authorYearText = authorYearResult.content?.[0]?.text
      expect(authorYearText).toBeTypeOf('string')
      if (typeof authorYearText !== 'string') throw new Error('MCP author-year export returned no text')
      const authorYearPayload = JSON.parse(authorYearText) as { readonly output: string }
      expect(authorYearPayload).toEqual({
        format: 'apa',
        count: 2,
        output: renderExport('apa', authorYearReferences, undefined, { citationText: authorYearCitationText }),
      })
      expect(authorYearPayload.output.indexOf('Beta reference'))
        .toBeLessThan(authorYearPayload.output.indexOf('Alpha reference'))

      expect(existsSync(join(libraryDir, 'refs', 'refs.json'))).toBe(false)
    } finally {
      child.kill('SIGTERM')
      lines.close()
      await rm(libraryDir, { recursive: true, force: true })
    }
  }, 30_000)
})
