#!/usr/bin/env node

// Keeps the documentation small and its links alive (AGENTS.md, "Documentation rules"):
// - AGENTS.md stays short, since every agent session loads it;
// - documents live only in the agreed folders, and ADRs are numbered;
// - every relative Markdown link and every doc path cited in the repository resolves, with its
//   exact letter case (checked against Git's file list, since macOS ignores case but GitHub does not).
// Untracked, non-ignored files count too, so a new document is checked before it is committed.
// Flyway migrations are skipped: they are never edited, so their old citations stay as written.
// This script is the authority on the allowed folders; AGENTS.md describes them.

import { existsSync, readFileSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const agentsLineLimit = 80
const docFolders = ['adr', 'agents', 'design', 'research', 'specs']
const adrName = /^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/
const textExtensions = new Set([
  '.css', '.html', '.java', '.js', '.json', '.md', '.mjs', '.properties', '.sh', '.sql', '.toml',
  '.ts', '.tsx', '.xml', '.yaml', '.yml',
])
const skippedPrefixes = ['src/main/resources/db/migration/']
const citedDocPath = /(?<![\w/-])(?:\.\/)?(?:docs\/[\w./-]+\.(?:md|png|jpe?g)|GLOSSARY\.md|AGENTS\.md)/g
const markdownLink = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g

function repositoryFiles() {
  const result = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: projectRoot,
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`git ls-files failed: ${result.stderr}`)
  return [...new Set(result.stdout.split('\0').filter(Boolean))]
    .filter((file) => existsSync(path.join(projectRoot, file)))
}

function withoutCodeFences(text) {
  return text.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/[^\n]/g, ' '))
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length
}

const problems = []
const files = repositoryFiles()
// Every existing path and every folder above one, spelled as Git spells it.
const knownPaths = new Set(files.flatMap((file) => file.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'))))

function exists(relativePath) {
  const normalized = path.posix.normalize(relativePath).replace(/\/$/, '')
  return normalized === '.' || knownPaths.has(normalized)
}

const agentsLines = readFileSync(path.join(projectRoot, 'AGENTS.md'), 'utf8').trimEnd().split('\n').length
if (agentsLines > agentsLineLimit) {
  problems.push(`AGENTS.md has ${agentsLines} lines; keep it to ${agentsLineLimit} and move detail behind a pointer`)
}

for (const file of files.filter((name) => name.startsWith('docs/'))) {
  const [, folder, ...rest] = file.split('/')
  if (rest.length === 0 || !docFolders.includes(folder)) {
    problems.push(`${file}: documents belong in docs/${docFolders.join(', docs/')}`)
  } else if (folder === 'adr' && !adrName.test(rest.join('/'))) {
    problems.push(`${file}: an ADR is named NNNN-short-slug.md`)
  }
}

for (const file of files) {
  if (!textExtensions.has(path.extname(file)) || skippedPrefixes.some((prefix) => file.startsWith(prefix))) continue
  const absolute = path.join(projectRoot, file)
  if (statSync(absolute).size > 2_000_000) continue
  const text = readFileSync(absolute, 'utf8')

  for (const match of text.matchAll(citedDocPath)) {
    if (!exists(match[0])) {
      problems.push(`${file}:${lineOf(text, match.index)}: cites ${match[0]}, which does not exist`)
    }
  }

  if (path.extname(file) !== '.md') continue
  const prose = withoutCodeFences(text)
  for (const match of prose.matchAll(markdownLink)) {
    const target = match[1].split('#')[0]
    if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue
    let decoded
    try {
      decoded = decodeURIComponent(target)
    } catch {
      problems.push(`${file}:${lineOf(prose, match.index)}: links to ${match[1]}, which is not a valid address`)
      continue
    }
    const resolved = path.posix.join(path.posix.dirname(file), decoded)
    if (resolved.startsWith('../') || !exists(resolved)) {
      problems.push(`${file}:${lineOf(prose, match.index)}: links to ${match[1]}, which does not exist`)
    }
  }
}

if (problems.length > 0) {
  console.error(`[check-docs] ${problems.length} problem(s):\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log(`[check-docs] PASS (${files.length} files checked)`)
