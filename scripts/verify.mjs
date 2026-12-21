#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { lstatSync } from 'node:fs'
import path from 'node:path'
import { build } from './build.mjs'
import { report, root } from './run.mjs'

const flags = process.argv.slice(2)
const ci = process.env.GITHUB_ACTIONS === 'true'
const git = (...args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
const names = (...args) => new TextDecoder('utf-8', { fatal: true }).decode(git(...args)).split('\0').filter(Boolean)
const diff = (...refs) => names('diff', '--no-renames', '--name-only', '-z', ...refs, '--')
const ordinary = file => lstatSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()

function docsOnly(files) {
  return files.length > 0 && files.every(file =>
    /^(README\.md|GLOSSARY\.md|docs\/(adr|agents|design|research|specs)\/[^\r\n]+\.md)$/.test(file)
    && ordinary(file) !== false)
}

function cleanCommit() {
  if (git('status', '--porcelain', '-z', '--untracked-files=normal', '--ignore-submodules=none').length) {
    throw new Error('--full requires a clean checkout of the final commit.')
  }
  return git('rev-parse', '--verify', 'HEAD').toString().trim()
}

function committedRange() {
  try {
    return [git('merge-base', 'HEAD', 'origin/HEAD').toString().trim(), 'HEAD']
  } catch {
    // Without a known base, compare the whole tree to Git's empty tree.
    return [git('hash-object', '-t', 'tree', '/dev/null').toString().trim(), 'HEAD']
  }
}

async function frontend(run) {
  await run('frontend-tests', 'pnpm', ['frontend:test'])
  await run('lint', 'pnpm', ['frontend:lint'])
  await run('chromium', 'pnpm', ['--dir', 'frontend', 'exec', 'playwright', 'install', 'chromium'])
  // Playwright sets FORCE_COLOR for workers. Do not pass a conflicting color preference.
  await run('browser-tests', 'pnpm', ['frontend:e2e'], { env: { NO_COLOR: undefined } })
}

async function verify(run) {
  if (flags.some(flag => !['--full', '--verbose'].includes(flag))) throw new Error('Expected --full or --verbose.')
  if (process.versions.node.split('.')[0] !== '24') throw new Error('Node 24 is required.')
  const head = flags.includes('--full') ? cleanCommit() : null
  const added = names('ls-files', '--others', '--exclude-standard', '-z')
  const files = [...added, ...diff('--cached'), ...diff()]
  await run('whitespace', 'git', ['diff', '--check'])
  await run('staged', 'git', ['diff', '--cached', '--check'])
  for (const file of added.filter(ordinary)) {
    // --no-index returns 1 for a clean difference and 3 for a whitespace error.
    await run('untracked', 'git', ['diff', '--no-index', '--check', '--', '/dev/null', file], { accept: 1 })
  }
  if (!ci && !files.length) await run('committed', 'git', ['diff', '--check', '--no-renames', ...committedRange(), '--'])
  await run('docs', process.execPath, ['scripts/check-docs.mjs'])
  if (!head && !ci && docsOnly(files) && !names('ls-files', '-u', '-z').length) return 'Documentation passed.'

  await run('verification-tests', process.execPath, ['--test', 'scripts/verification.test.mjs'])
  // Known vulnerabilities in the backend's resolved Maven dependencies (test scope excluded) or any
  // locked pnpm package, at any severity, fail the gate. The pom is our own, so the scanner's
  // advice to trust it before resolving is left out of the log with --verbosity error.
  await run('vulnerabilities', 'osv-scanner', [
    'scan', 'source', '--verbosity', 'error', '--lockfile=pom.xml', '--lockfile=pnpm-lock.yaml',
  ])
  await build(run, frontend)
  await run('final-whitespace', 'git', ['diff', '--check'])
  if (head && head !== cleanCommit()) throw new Error('The commit changed during verification.')
  return 'Full verification passed.'
}

// A PR checkout is the merged result. Compare both sides of renames to its first parent.
if (flags.length === 1 && flags[0] === '--scope') {
  let docs = false
  try {
    docs = ci && process.env.GITHUB_EVENT_NAME === 'pull_request' && docsOnly(diff('HEAD^1', 'HEAD'))
  } catch {
    // Missing history or unreadable paths must never skip the full suite.
  }
  console.log(docs ? 'docs' : 'full')
} else {
  await report(verify, flags.includes('--verbose'))
}
