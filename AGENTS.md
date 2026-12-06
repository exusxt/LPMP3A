# LPMP3A — agent notes

Leonida Player MP3 Assistant: macOS (arm64) Electron app that imports/converts
music to the PS5 "Leonida" format and syncs it over FTP. This branch is the
macOS build; Windows lives on `main`, Linux on `linux`.

## Stack

Electron 43 + React 18 + Vite 5 + Tailwind 3, built with electron-vite and
packaged by electron-builder (dmg + zip, arm64, unsigned). Tests use Vitest.

## Commands

```bash
npm run dev          # hot-reload app
npm run typecheck    # tsc for node + web configs
npm test             # vitest
npm run build        # production build into out/
npm run dist:mac     # package arm64 dmg + zip into dist/
npm run release -- x.y.z   # changelog + version bump, commit, tag, push
```

## Layout

- `src/main/` — main process: `library.ts` (scan/convert/edit), `downloads.ts`
  (yt-dlp queue), `engine.ts` (managed binaries), `ftp.ts` (PS5 sync),
  `covers.ts`, `settings.ts`, `logger.ts`.
- `src/preload/` — typed `window.lpmp3a` bridge.
- `src/renderer/src/` — React UI; `theme.ts` holds the 14 themes.
- `src/shared/` — types and pure helpers shared by all processes.
- `tests/` — Vitest specs for shared logic.
- `scripts/` — `changelog.mjs`, `release.mjs`, `make-icons.mjs`.

## Invariants

- Leonida song folder: `song.mp3`, `cover.jpg`, `info.json`.
- Remote root defaults to `/data/leonida/player`; max 256 songs; max 64 MB per
  MP3; forbid `/ \ : * ? < > |` in names.
- Never delete files automatically. Destructive sync needs explicit confirm.
- Default library `~/Music/Leonida Player`; default 320 kbps with step-down
  under 64 MB.
- Managed binaries live under `~/Library/Application Support/LPMP3A/engine/`
  (`yt-dlp`, `ffmpeg/bin/ffmpeg`, `ffprobe`), installed with mode 0755.
- Releases build on `macos-14`; `latest-mac.yml` drives the update check, but
  unsigned builds are pointed at the release page instead of in-place updates.

## Conventions

- Conventional commits: `feat:`/`fix:`/`chore:`/`ci:`/`docs:`/`test:`.
  `changelog.mjs` maps them to Added/Fixed/Infra/Changed.
- Changelog follows Keep a Changelog; released sections are never rewritten.
- Keep changes consistent with surrounding TS style; no new dependencies unless
  asked.

## Token-lean tips

- Keep replies short: state what changed, the verification result, and the next
  action. Do not paste whole files or long logs.
- Do not read `dist/`, `out/`, `node_modules/`, `package-lock.json`, or bundled
  `out/main/index.js`.
- Use `git log --oneline`, `git diff --stat`, and targeted `grep`/range reads.
- Prefer the repo scripts over ad-hoc chains:
  `node scripts/changelog.mjs preview x.y.z`, `npm run release -- x.y.z --dry-run`.
- Batch independent shell checks into one call.
- Release work: load the `lpmp3a-release` skill instead of rediscovering the
  pipeline.
