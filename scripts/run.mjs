// Shared by the launcher and verification. Each process writes to its own private file,
// so a long Maven run never fills a pipe or interleaves with the frontend diagnostics.
import { spawn } from 'node:child_process'
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

export const root = path.resolve(import.meta.dirname, '..')
export const javaHome = process.env.JAVA_HOME ?? '/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home'

export async function report(task, verbose = false) {
  const logs = mkdtempSync(path.join(tmpdir(), 'chess-tweek-'))
  const warnings = new Set()
  let count = 0

  async function run(label, command, args, options = {}) {
    const file = path.join(logs, String(++count).padStart(2, '0') + '-' + label + '.log')
    const fd = openSync(file, 'wx', 0o600)
    let status
    try {
      status = await new Promise((resolve, reject) => {
        const child = spawn(command, args, {
          cwd: root, stdio: ['ignore', fd, fd],
          env: { ...process.env, CI: 'true', ...options.env },
        })
        child.once('error', reject)
        child.once('close', (code, signal) => resolve(code ?? signal))
      })
    } finally {
      closeSync(fd)
    }
    const output = readFileSync(file, 'utf8')
    if (verbose) process.stdout.write('\n[' + label + ']\n' + output)
    const lines = stripVTControlCharacters(output).split(/[\r\n]+/).filter(Boolean)
    if (status !== 0 && status !== options.accept) {
      const excerpt = lines.slice(-12).join('\n').slice(-4000)
      const error = new Error(label + ' failed (' + status + ')' + (verbose ? '' : '\n' + excerpt))
      error.exitCode = typeof status === 'number' ? status : 1
      throw error
    }
    for (const line of lines) {
      // Passing test titles and CLI options such as --max-warnings are not diagnostics.
      if (/^\s*(?:✔ .* \([\d.]+ms\)\s*$|# Subtest: |ok \d+ - )/.test(line)) continue
      const text = line.replace(/--[\w-]*warnings?\b/g, '').replace(/\b0 warnings?\b|\bwarnings?:\s*0\b/gi, '')
      if (/^\s*\(!\)|\bwarn(?:ings?)?\b|\b[1-9]\d* (?:tests? )?skipped\b|\bskipped:\s*[1-9]/i.test(text)) {
        warnings.add('[' + label + '] ' + line.trim())
      }
    }
  }

  try {
    const result = await task(run)
    rmSync(logs, { recursive: true })
    if (!verbose) for (const warning of warnings) console.warn(warning)
    if (result) console.log(result)
  } catch (error) {
    if (!verbose) for (const warning of warnings) console.warn(warning)
    for (const problem of error.errors ?? [error]) console.error(problem.message)
    console.error('Full logs: ' + logs)
    process.exitCode = error.exitCode || error.errors?.[0]?.exitCode || 1
  }
}
