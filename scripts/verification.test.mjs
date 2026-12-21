import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

// Exercise the actual entry points in a disposable repo. Stand-ins record the expensive
// steps, including the contents Maven would package, without touching the owner's data.
function fixture(t) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'chess-tweek-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const file = name => path.join(cwd, name)
  const write = (name, body) => writeFileSync(file(name), body, { mode: 0o755 })
  const env = {
    PATH: file('bin') + ':' + process.env.PATH, JAVA_HOME: cwd, HOME: cwd, TMPDIR: file('tmp'),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
  }
  function exec(...args) {
    const result = spawnSync(args[0], args.slice(1), { cwd, env, encoding: 'utf8', timeout: 20000 })
    assert.ifError(result.error)
    return result
  }
  function ok(...args) {
    const result = exec(...args)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  const commit = () => {
    ok('git', 'add', '-A')
    ok('git', '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Fixture')
  }
  for (const dir of ['scripts', 'bin', 'src/main', 'docs/design', 'tmp']) mkdirSync(file(dir), { recursive: true })
  for (const script of ['start.sh', 'build.mjs', 'run.mjs', 'verify.mjs', 'check-docs.mjs']) {
    copyFileSync(path.join(import.meta.dirname, script), file('scripts/' + script))
  }
  write('scripts/verification.test.mjs', '// This fixture must not run itself recursively.\n')
  write('.gitignore', 'target/\ntmp/\n')
  write('AGENTS.md', '# Test\n')
  write('README.md', 'original\n')
  write('src/main/Board.java', 'original\n')
  write('bin/java', '#!/bin/sh\ncat "$2"\n')
  write('bin/pnpm', [
    '#!/bin/sh', 'echo "$*" >> .git/steps', 'echo "routine progress"',
    'echo "$ eslint --max-warnings 0 ."',
    'echo "✔ handles warnings (2.5ms)"',
    'if [ "$1" = frontend:e2e ] && [ -n "$NO_COLOR" ]; then exit 8; fi',
    'if [ "$1" = frontend:lint ] && [ -n "$FAIL" ]; then echo "lint failed" >&2; exit 7; fi',
  ].join('\n'))
  write('bin/osv-scanner', '#!/bin/sh\necho "osv-scanner $*" >> .git/steps\n')
  write('mvnw', [
    '#!/bin/sh', 'echo "$*" >> .git/steps', 'mkdir -p target',
    'cp src/main/Board.java target/chess-tweek-0.1.0-SNAPSHOT.jar',
    'if [ -n "$WARN" ]; then echo "[WARNING] check engine" >&2; fi',
    'if [ -n "$DIRTY" ]; then echo changed >> README.md; fi',
    'if [ -n "$FAIL" ]; then echo "backend failed"; exit 9; fi',
    'exit 0',
  ].join('\n'))
  ok('git', 'init', '-q', '-b', 'feature/check')
  commit()
  ok('git', 'update-ref', 'refs/remotes/origin/HEAD', 'HEAD')
  return { env, file, write, exec, ok, commit, steps: () => readFileSync(file('.git/steps'), 'utf8') }
}

const verify = [process.execPath, 'scripts/verify.mjs']

test('prose skips the build, mixed changes run the suite, whitespace is checked through commit', t => {
  const f = fixture(t)
  f.write('README.md', '[broken](missing.md)\n')
  assert.match(f.exec(...verify).stderr, /does not exist/)
  f.write('README.md', 'edited\n')
  assert.equal(f.ok(...verify), 'Documentation passed.')
  assert.notEqual(f.exec(...verify, '--full').status, 0)
  f.write('frontend.tsx', 'edit\n')
  f.write('src/main/Board.java', 'edited\n')
  assert.equal(f.ok(...verify), 'Full verification passed.')
  for (const step of ['install --frozen-lockfile', 'frontend:build', 'frontend:test', 'frontend:lint',
    'playwright install chromium', 'frontend:e2e', 'clean verify',
    'osv-scanner scan source --verbosity error --lockfile=pom.xml --lockfile=pnpm-lock.yaml',
  ]) assert.ok(f.steps().includes(step))
  f.write(path.join('docs/design', 'file.md'), 'trailing spaces  \n')
  assert.match(f.exec(...verify).stderr, /untracked failed/)
  f.ok('git', 'add', path.join('docs/design', 'file.md'))
  assert.match(f.exec(...verify).stderr, /staged failed/)
  f.commit()
  assert.match(f.exec(...verify, '--full').stderr, /committed failed/)
})

test('full checks retain warnings, reject a dirty finish and preserve both failures privately', t => {
  const f = fixture(t)
  f.env.NO_COLOR = '1'
  f.env.WARN = '1'
  const result = f.exec(...verify, '--full')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout.trim(), 'Full verification passed.')
  assert.equal(result.stderr.trim(), '[backend] [WARNING] check engine')
  assert.match(f.ok(...verify, '--verbose'), /routine progress/)
  f.env.FAIL = '1'
  const failed = f.exec(...verify)
  assert.equal(failed.status, 9)
  assert.match(failed.stderr, /lint failed/)
  assert.match(failed.stderr, /backend failed/)
  const dir = failed.stderr.match(/Full logs: (.+)/)[1]
  assert.equal(statSync(dir).mode & 0o077, 0)
  assert.ok(readdirSync(dir).some(name => readFileSync(path.join(dir, name), 'utf8').includes('routine progress')))
  delete f.env.FAIL
  f.env.DIRTY = '1'
  assert.match(f.exec(...verify, '--full').stderr, /clean checkout/)
})

test('launch packages without tests, reuses docs-only builds and rebuilds restored sources', t => {
  const f = fixture(t)
  const start = () => f.ok('sh', 'scripts/start.sh').split('\n').at(-1)
  assert.equal(start(), 'original')
  assert.match(f.steps(), /clean package -DskipTests/)
  assert.doesNotMatch(f.steps(), /verify|frontend:test|frontend:e2e/)
  f.write('README.md', 'edited\n')
  f.commit()
  assert.equal(start(), 'original')
  f.write('src/main/Board.java', 'dirty\n')
  assert.equal(start(), 'dirty')
  assert.equal(start(), 'dirty')
  f.write('src/main/Board.java', 'original\n')
  assert.equal(start(), 'original')
  assert.equal(f.steps().match(/clean package/g).length, 3)
  f.write('src/main/Board.java', 'fail build\n')
  f.env.FAIL = '1'
  const failed = f.exec('sh', 'scripts/start.sh')
  assert.equal(failed.status, 9)
  assert.doesNotMatch(failed.stdout, /Starting Chess Tweek/)
})

test('CI runs full checks on main, unknown bases, executable Markdown and source renamed to prose', t => {
  const f = fixture(t)
  f.env.GITHUB_ACTIONS = 'true'
  f.env.GITHUB_EVENT_NAME = 'pull_request'
  const scope = () => f.ok(...verify, '--scope')
  assert.equal(scope(), 'full')
  f.write('README.md', 'edited\n')
  f.commit()
  assert.equal(scope(), 'docs')
  f.env.GITHUB_EVENT_NAME = 'push'
  assert.equal(scope(), 'full')
  f.env.GITHUB_EVENT_NAME = 'pull_request'
  f.write('src/main/SOURCE.md', 'packaged\n')
  f.commit()
  assert.equal(scope(), 'full')
  f.write('AGENTS.md', 'changed\n')
  f.commit()
  assert.equal(scope(), 'full')
  f.ok('git', 'mv', 'src/main/Board.java', path.join('docs/design', 'board.md'))
  f.commit()
  assert.equal(scope(), 'full')
})
