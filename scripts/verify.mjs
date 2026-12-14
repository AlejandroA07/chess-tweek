#!/usr/bin/env node

import { existsSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const javaHome =
  process.env.JAVA_HOME ??
  '/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home'

function fail(message) {
  console.error(`\n[verify] ${message}`)
  process.exit(1)
}

function environment(extraEnv) {
  return { ...process.env, CI: 'true', ...extraEnv }
}

function run(label, command, args, extraEnv = {}) {
  console.log(`\n[verify] ${label}`)
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env: environment(extraEnv),
    stdio: 'inherit',
  })

  if (result.error) fail(`${label} could not start: ${result.error.message}`)
  if (result.status !== 0) fail(`${label} exited with ${result.status}`)
}

// Runs a command in the background and keeps its output, so it can be printed as one block
// once it ends instead of interleaving with the steps that run at the same time.
function runCaptured(label, command, args, extraEnv = {}) {
  console.log(`\n[verify] ${label} (started; its output follows when it ends)`)
  return new Promise((resolve) => {
    const chunks = []
    const child = spawn(command, args, {
      cwd: projectRoot,
      env: environment(extraEnv),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.stderr.on('data', (chunk) => chunks.push(chunk))
    child.on('error', (error) => resolve({ label, output: Buffer.concat(chunks), problem: `could not start: ${error.message}` }))
    child.on('close', (status, signal) => {
      const problem = status === 0 ? null : `exited with ${status ?? signal}`
      resolve({ label, output: Buffer.concat(chunks), problem })
    })
  })
}

// Runs steps one after another in the foreground; reports the first that fails, or null.
// Asynchronous, so the backend's captured output keeps draining while these run.
async function runSequence(steps) {
  for (const [label, command, args] of steps) {
    console.log(`\n[verify] ${label}`)
    const problem = await new Promise((resolve) => {
      const child = spawn(command, args, { cwd: projectRoot, env: environment(), stdio: 'inherit' })
      child.on('error', (error) => resolve(`could not start: ${error.message}`))
      child.on('close', (status, signal) => resolve(status === 0 ? null : `exited with ${status ?? signal}`))
    })
    if (problem) return `${label} ${problem}`
  }
  return null
}

const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10)
if (nodeMajor !== 24) fail(`Node 24 is required; found ${process.versions.node}`)
if (!existsSync(path.join(javaHome, 'bin', 'java'))) {
  fail(`Java 25 was not found at ${javaHome}`)
}

run('locked frontend install', 'pnpm', ['install', '--frozen-lockfile'])
run('course puzzle selector tests', 'node', ['--test', 'scripts/select-course-puzzles.test.mjs'])
// The backend package includes frontend/dist, so the build comes before the backend starts.
run('frontend production build', 'pnpm', ['frontend:build'])

// The backend needs only the build, so it runs while the frontend checks run.
const backend = runCaptured('backend tests and package', './mvnw', ['clean', 'verify'], {
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, 'bin')}:${process.env.PATH ?? ''}`,
})
const frontendProblem = await runSequence([
  ['frontend tests', 'pnpm', ['frontend:test']],
  ['frontend lint', 'pnpm', ['frontend:lint']],
  ['browser for browser tests', 'pnpm', ['--dir', 'frontend', 'exec', 'playwright', 'install', 'chromium']],
  ['frontend browser tests', 'pnpm', ['frontend:e2e']],
])
if (frontendProblem) console.log(`\n[verify] ${frontendProblem}; waiting for the backend to finish`)

const backendResult = await backend
console.log(`\n[verify] backend tests and package output:`)
process.stdout.write(backendResult.output)

const problems = [frontendProblem, backendResult.problem && `${backendResult.label} ${backendResult.problem}`].filter(Boolean)
if (problems.length > 0) fail(problems.join('\n[verify] '))

run('Git whitespace check', 'git', ['diff', '--check'])

console.log('\n[verify] PASS')
