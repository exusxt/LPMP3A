---
name: LPMP3A Release
description: Cut, verify, or repair an LPMP3A release, changelog, version tag, GitHub Actions run, or release notes.
---

# LPMP3A Release

Use this skill for versioning, changelog, tags, GitHub Actions releases, or release notes in this repository.

## Ground rules

- Windows-only Electron app; repo is `exusxt/LPMP3A`.
- Conventional commits drive the changelog:
  `feat:` → Added, `fix:` → Fixed, `chore:`/`ci:`/`docs:`/`test:` → Infra,
  `refactor:`/`perf:` → Changed.
- Keep `CHANGELOG.md` in Keep a Changelog form, with `v`-prefixed headings and a
  compare link between releases. Never rename or reorder released sections.
- Do not force-push `main`. Force-moving a tag is allowed only to repair a
  release that failed before it published anything.
- Never print tokens, passwords or credential output.

## Files

- `CHANGELOG.md` — released sections, newest first.
- `scripts/changelog.mjs` — renders sections from git, `all` and `preview x.y.z`.
- `scripts/release.mjs` — prepends the section, bumps `package.json` and
  `package-lock.json`, commits, tags and pushes. Supports `--dry-run`.
- `.github/workflows/release.yml` — tag build, notes from `CHANGELOG.md`,
  NSIS + portable x64 publish via electron-builder.
- `electron-builder.yml` — packaging config and GitHub publish provider.

## Standard release

1. `git status` is clean and `git pull` is up to date.
2. `npm run typecheck && npm test && npm run build`.
3. Preview: `node scripts/release.mjs x.y.z --dry-run`.
4. Release: `npm run release -- x.y.z`.
5. Watch the tag's Release workflow and confirm success.
6. Verify the release:
   `https://api.github.com/repos/exusxt/LPMP3A/releases/tags/vX.Y.Z`
   must have a non-empty `body` and the `.exe` assets.
7. Smoke-test the packaged app when possible: launch
   `dist/win-unpacked/LPMP3A.exe`, then check
   `%APPDATA%\LPMP3A\logs\lpmp3a.log` for "started" and
   "Library scan finished".

## Changelog rules

- One short bullet per user-visible change; group by Added / Changed / Fixed /
  Infra.
- Describe the effect, not the implementation detail.
- Add `[Compare vPREV...vNEXT](https://github.com/exusxt/LPMP3A/compare/vPREV...vNEXT)`
  after every release that has a previous tag.
- If a release section was hand-written, `release.mjs` keeps it instead of
  regenerating over it.
- Future sections can be generated; preview first, then let the release script
  write them.

## Release workflow pitfalls

- The tag version must be unquoted in PowerShell:
  `$version = $env:GITHUB_REF_NAME -replace '^v', ''`
- The repository uses SHA-256 git objects. Keep the custom checkout step
  (`git init --object-format=sha256`); do not replace it with `actions/checkout`.
- Release notes are extracted from `CHANGELOG.md` with `awk` and published with
  `gh release create ... || gh release edit ...` before electron-builder runs.
- If a tag build fails before publishing, fix the workflow on `main`, push,
  then force-move that tag once and re-run. Do not bump the version just to
  recover.
- If a release exists with an empty body, re-running the tag workflow runs
  `gh release edit` and fills it in.
- To edit a release through the REST API, use
  `PATCH /repos/exusxt/LPMP3A/releases/{id}`. The tag endpoint
  (`/releases/tags/vX.Y.Z`) is GET-only and answers PATCH with 404; read the
  numeric `id` from the GET first.
- Local GitHub auth: `gh` is not installed, but a token is stored in Git
  Credential Manager. Fetch it without a prompt, and never print it:

  ```powershell
  $env:GCM_INTERACTIVE='never'; $env:GIT_TERMINAL_PROMPT='0'
  $cred = "protocol=https`nhost=github.com`nusername=exusxt`n`n" | git credential fill
  ```

  The `username=exusxt` line is required; without it the helper returns nothing.
  For pushes, add `-c credential.username=exusxt` and keep
  `GCM_INTERACTIVE=never`, or Git Credential Manager may open a GUI prompt and
  hang the command.
- If the API route is unavailable, edit the release in the browser:
  Releases → select the tag → Edit release → paste the `CHANGELOG.md` section.
- Use `actions/setup-node@v7` and `actions/upload-artifact@v7`; Node 26 LTS is
  the current CI runtime.

## Token-lean workflow

- Read `scripts/changelog.mjs` output instead of reconstructing git history by
  hand: `node scripts/changelog.mjs preview x.y.z`.
- Use `git log --oneline`, `git diff --stat`, and targeted `grep`/range reads;
  avoid loading large bundles or `package-lock.json`.
- Batch independent checks in one shell/`execute` call.
- Verify releases with `https://api.github.com/repos/exusxt/LPMP3A/releases/tags/vX.Y.Z`;
  check `body` and asset names instead of loading the HTML release page.
- Prefer the repo scripts (`changelog`, `release --dry-run`, `dist:win`) over
  ad-hoc command chains.
- Keep commit subjects conventional so the generated changelog stays useful.
