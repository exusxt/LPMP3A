/**
 * Cuts a release locally: bumps package.json, commits the version and pushes a
 * `v*` tag. GitHub Actions then builds and publishes the Windows artifacts.
 *
 * Usage: npm run release -- patch|minor|major|x.y.z
 */

import { execFileSync } from 'node:child_process'

const bump = process.argv[2]
if (!bump || !/^(patch|minor|major|\d+\.\d+\.\d+)$/.test(bump)) {
  console.error('Usage: npm run release -- patch|minor|major|x.y.z')
  process.exit(1)
}

function git(args, options = {}) {
  return execFileSync('git', args, { stdio: 'inherit', ...options })
}

const status = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()
if (status) {
  console.error('Working tree is not clean. Commit or stash your changes first.')
  process.exit(1)
}

execFileSync('npm', ['version', bump, '-m', 'release: v%s'], {
  stdio: 'inherit',
  shell: process.platform === 'win32'
})
git(['push', '--follow-tags'])
console.log('\nPushed the version commit and tag. Watch the Release workflow on GitHub.')
