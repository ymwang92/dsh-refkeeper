import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageVersion = readJson('package.json').version
assert.ok(typeof packageVersion === 'string' && packageVersion.length > 0, 'package.json must define a version')
const expectedVersion = packageVersion
const expectedName = 'refkeeper'
const expectedSource = './plugins/refkeeper'
const expectedDescription = 'Collect, verify and export the references a conversation cited.'
const packageArg = `--package=dsh-refkeeper@${expectedVersion}`

const marketplaces = [
  { label: 'Codex', file: '.agents/plugins/marketplace.json' },
  { label: 'Claude Code', file: '.claude-plugin/marketplace.json' },
  { label: 'WorkBuddy', file: '.codebuddy-plugin/marketplace.json' },
  { label: 'Cursor', file: '.cursor-plugin/marketplace.json', cursor: true },
  { label: 'GitHub Copilot', file: '.github/plugin/marketplace.json' },
  { label: 'VS Code', file: '.github/plugin/marketplace.json' },
]

const marketplaceFiles = new Set(marketplaces.map(({ file }) => file))
assert.equal(marketplaces.length, 6, 'Exactly six platform entries are required')
assert.equal(marketplaceFiles.size, 5, 'Six platforms must share exactly five marketplace files')
assert.equal(marketplaces.filter(({ file }) => file === '.github/plugin/marketplace.json').length, 2, 'GitHub Copilot and VS Code must share the GitHub marketplace file')

function readJson(relativePath) {
  const absolutePath = resolve(root, relativePath)
  assert.ok(existsSync(absolutePath), `Missing ${relativePath}`)
  try {
    return JSON.parse(readFileSync(absolutePath, 'utf8'))
  } catch (error) {
    throw new Error(`${relativePath} is not valid JSON: ${error.message}`)
  }
}

const rootPlugin = readJson('plugins/refkeeper/plugin.json')
assert.equal(rootPlugin.name, expectedName, 'plugin.json name must be refkeeper')
assert.equal(rootPlugin.version, expectedVersion, 'plugin.json version must match package.json')
assert.equal(rootPlugin.description, expectedDescription, 'plugin.json description mismatch')
assert.ok(!Object.hasOwn(rootPlugin, 'mcpServers'), 'Agent Plugins plugin.json must not contain mcpServers')

const mcpConfig = readJson('plugins/refkeeper/mcp.json')
const mcpServer = mcpConfig.mcpServers?.[expectedName]
assert.ok(mcpServer, 'mcp.json must define mcpServers.refkeeper')
assert.equal(mcpServer.type, 'stdio', 'refkeeper must use stdio')
assert.equal(mcpServer.command, 'npx', 'refkeeper command must be npx')
assert.ok(Array.isArray(mcpServer.args), 'mcp.json args must be an array')
const mcpPackageArg = mcpServer.args.find((arg) => typeof arg === 'string' && arg.startsWith('--package=dsh-refkeeper@'))
assert.equal(mcpPackageArg, packageArg, 'mcp.json package version must match package.json')
assert.deepEqual(mcpServer.args, ['-y', packageArg, 'refkeeper-mcp'], 'mcp.json command arguments mismatch')
assert.ok(!mcpServer.command.includes('${CODEBUDDY_PLUGIN_ROOT}'), 'command must not use CODEBUDDY_PLUGIN_ROOT')

const names = new Set()
const sources = new Set()
const versions = new Set()

for (const marketplaceInfo of marketplaces) {
  const marketplace = readJson(marketplaceInfo.file)
  assert.ok(Array.isArray(marketplace.plugins), `${marketplaceInfo.label}: plugins must be an array`)
  assert.equal(marketplace.plugins.length, 1, `${marketplaceInfo.label}: exactly one plugin is required`)

  const entry = marketplace.plugins[0]
  assert.equal(entry.name, expectedName, `${marketplaceInfo.label}: plugin name mismatch`)
  assert.equal(entry.source, expectedSource, `${marketplaceInfo.label}: source must be ${expectedSource}`)
  assert.equal(entry.version, expectedVersion, `${marketplaceInfo.label}: version must be ${expectedVersion}`)
  assert.equal(entry.description, expectedDescription, `${marketplaceInfo.label}: description mismatch`)
  names.add(entry.name)
  sources.add(entry.source)
  versions.add(entry.version)

  const sourceDirectory = resolve(root, entry.source)
  assert.ok(sourceDirectory.startsWith(`${root}${sep}`), `${marketplaceInfo.label}: source escapes the repository root`)
  assert.ok(existsSync(sourceDirectory), `${marketplaceInfo.label}: source directory does not exist`)
  assert.ok(existsSync(resolve(sourceDirectory, 'plugin.json')), `${marketplaceInfo.label}: source lacks plugin.json`)
  assert.ok(existsSync(resolve(sourceDirectory, 'mcp.json')), `${marketplaceInfo.label}: source lacks mcp.json`)

  if (marketplaceInfo.cursor) {
    assert.ok(!Object.hasOwn(marketplace, 'description'), 'Cursor marketplace must not have top-level description')
    assert.equal(marketplace.metadata?.description, 'Marketplace plugins from ymwang92, including the dsh-refkeeper MCP client integration.')
    const allowedKeys = new Set(['name', 'owner', 'metadata', 'plugins'])
    assert.ok(Object.keys(marketplace).every((key) => allowedKeys.has(key)), 'Cursor marketplace has unsupported top-level keys')

    const cursorPlugin = readJson('plugins/refkeeper/.cursor-plugin/plugin.json')
    assert.equal(cursorPlugin.name, expectedName, 'Cursor plugin manifest name mismatch')
    assert.equal(cursorPlugin.version, expectedVersion, 'Cursor plugin manifest version must match package.json')
    const cursorServer = cursorPlugin.mcpServers?.[expectedName]
    assert.ok(cursorServer, 'Cursor plugin manifest must include mcpServers.refkeeper')
    assert.equal(cursorServer.command, 'npx')
    assert.deepEqual(cursorServer.args, ['-y', packageArg, 'refkeeper-mcp'])
  }
}

assert.deepEqual([...names], [expectedName], 'Marketplace plugin name sets must match and contain only refkeeper')
assert.deepEqual([...sources], [expectedSource], 'Marketplace sources must be identical')
assert.deepEqual([...versions], [expectedVersion], 'Marketplace versions must be identical')

console.log(`Validated ${marketplaces.length} platform entries across ${marketplaceFiles.size} marketplace files for ${expectedName}@${expectedVersion}.`)
