import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { javaHome, report, root } from './run.mjs'

const jar = path.join(root, 'target/chess-tweek-0.1.0-SNAPSHOT.jar')
const marker = path.join(root, 'target/.chess-tweek-build')
const inputs = [
  'frontend', 'src/main', 'src/test', 'pom.xml', 'mvnw', '.mvn', '.java-version', '.node-version',
  'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'scripts/build.mjs', 'scripts/run.mjs',
]

// Include uncommitted contents and filenames. A commit ID alone can describe several builds.
function fingerprint() {
  const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard', '--', ...inputs], { cwd: root })
  const hash = createHash('sha256').update(process.version).update(javaHome)
  for (const name of new TextDecoder('utf-8', { fatal: true }).decode(files).split('\0').filter(Boolean).sort()) {
    const file = path.join(root, name)
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat) continue // A tracked file deleted from the working tree.
    if (!stat.isFile() || realpathSync(file) !== file || /(^|\/)\.env(?:\.|$)|\.(pem|key|p12|pfx)$/i.test(name)) {
      throw new Error('Unsafe build input. Check local files before packaging.')
    }
    hash.update(JSON.stringify([name, stat.size, stat.mode])).update(readFileSync(file))
  }
  return hash.digest('hex')
}

export async function build(run, checks) {
  if (!existsSync(path.join(javaHome, 'bin/java'))) throw new Error('Java 25 is required at ' + javaHome)
  const before = fingerprint()
  const regular = file => lstatSync(file, { throwIfNoEntry: false })?.isFile()
  if (!checks && regular(jar) && regular(marker) && readFileSync(marker, 'utf8') === before) return

  rmSync(marker, { force: true })
  await run('install', 'pnpm', ['install', '--frozen-lockfile'])
  await run('frontend-build', 'pnpm', ['frontend:build'])
  // Maven packages frontend/dist. Only the launcher may skip running tests.
  const backend = run('backend', './mvnw', checks ? ['clean', 'verify'] : ['clean', 'package', '-DskipTests'], {
    env: { JAVA_HOME: javaHome, PATH: path.join(javaHome, 'bin') + ':' + process.env.PATH },
  })
  const results = await Promise.allSettled([backend, checks?.(run)])
  const errors = results.filter(result => result.status === 'rejected').map(result => result.reason)
  if (errors.length) throw new AggregateError(errors)
  if (!regular(jar) || fingerprint() !== before) {
    throw new Error('Missing package or changed build inputs. Rebuild before launching.')
  }
  writeFileSync(marker, before, { flag: 'wx' })
  return 'Build passed.'
}

if (realpathSync(process.argv[1]) === import.meta.filename) {
  await report(async run => {
    if (process.versions.node.split('.')[0] !== '24') throw new Error('Node 24 is required.')
    return build(run)
  })
}
