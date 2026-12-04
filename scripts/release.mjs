/**
 * Cuts a release locally: renders the changelog section from commits since the
 * previous tag (unless one is already present), bumps package.json, commits,
 * tags and pushes. GitHub Actions then builds and publishes the Windows app.
 *
 * Usage: npm run release -- patch|minor|major|x.y.z
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { commitsInRange, gitRun, lastTag, localDate, renderSection } from './changelog.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageFile = join(root, 'package.json')
const changelogFile = join(root, 'CHANGELOG.md')
const CHANGELOG_HEADER = [
  '# Changelog',
  '',
  'All notable changes to LPMP3A.',
  '',
  'The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),',
  'and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).',
  ''
].join('\n')

const bump = process.argv[2]
if (!bump || !/^(patch|minor|major|\d+\.\d+\.\d+)$/.test(bump)) {
  console.error('Usage: npm run release -- patch|minor|major|x.y.z [--dry-run]')
  process.exit(1)
}
const dryRun = process.argv.includes('--dry-run')

if (!existsSync(changelogFile)) {
  console.error('CHANGELOG.md is missing.')
  process.exit(1)
}

const status = gitRun(['status', '--porcelain'], root)
if (status) {
  console.error('Working tree is not clean. Commit or stash your changes first.')
  process.exit(1)
}

const pkg = JSON.parse(readFileSync(packageFile, 'utf8'))
const current = String(pkg.version)
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current)
if (!match) throw new Error(`cannot parse current version "${current}"`)

let nextVersion = current
if (bump === 'patch') nextVersion = `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
else if (bump === 'minor') nextVersion = `${match[1]}.${Number(match[2]) + 1}.0`
else if (bump === 'major') nextVersion = `${Number(match[1]) + 1}.0.0`
else nextVersion = bump

const nextTag = `v${nextVersion}`
if (gitRun(['tag', '--list', nextTag], root)) {
  console.error(`Tag ${nextTag} already exists.`)
  process.exit(1)
}

const previousTag = lastTag(root)
const commits = commitsInRange(previousTag, 'HEAD', root)
const section = renderSection({
  version: nextTag,
  date: localDate(),
  fromTag: previousTag,
  toTag: nextTag,
  commits
})

console.log(`Releasing ${nextTag}...\n`)
console.log(section)
console.log('')

if (dryRun) {
  console.log(`Dry run: would write ${nextTag} to CHANGELOG.md, package.json and package-lock.json.`)
  process.exit(0)
}

let changelog = readFileSync(changelogFile, 'utf8')
if (!changelog.startsWith('# Changelog')) changelog = CHANGELOG_HEADER + changelog
if (changelog.includes(`## [${nextTag}]`)) {
  console.log(`CHANGELOG.md already contains ${nextTag}; keeping the existing section.`)
} else {
  const headerEnd = changelog.indexOf('\n## ')
  if (headerEnd === -1) {
    changelog = changelog.replace(/\n+$/, '') + '\n\n' + section + '\n'
  } else {
    const header = changelog.slice(0, headerEnd + 1)
    const rest = changelog.slice(headerEnd + 1)
    changelog = header + section + '\n\n' + rest
  }
  writeFileSync(changelogFile, changelog, 'utf8')
  console.log('Updated CHANGELOG.md')
}

pkg.version = nextVersion
writeFileSync(packageFile, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
const lockFile = join(root, 'package-lock.json')
if (existsSync(lockFile)) {
  const lock = JSON.parse(readFileSync(lockFile, 'utf8'))
  lock.version = nextVersion
  if (lock.packages?.['']) lock.packages[''].version = nextVersion
  writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`, 'utf8')
}

gitRun(['add', 'CHANGELOG.md', 'package.json', 'package-lock.json'], root)
gitRun(['commit', '-m', `Release ${nextTag}`], root)
gitRun(['tag', nextTag], root)
console.log(`Committed and tagged ${nextTag}`)

gitRun(['push', 'origin', 'main'], root)
gitRun(['push', 'origin', nextTag], root)
console.log('Pushed to origin')
console.log(`Done: the ${nextTag} tag triggers the release workflow.`)
