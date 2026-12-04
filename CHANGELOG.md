# Changelog

All notable changes to LPMP3A are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- The library no longer stays in a visual "Scanning…" state after a fast scan (for example an empty library). Completed scans now resolve with `scanning: false`, and a stale startup snapshot can no longer overwrite newer library events.
- FTP cancellation now marks the transfer as finished immediately instead of leaving it active until the in-flight command times out.
- Managed engine downloads now abort when no data arrives for 60 seconds, and ffmpeg extraction has a longer timeout on slow disks.

### Changed

- CI and release workflows use Node.js 26 LTS and current `actions/setup-node`, `actions/upload-artifact` releases. An `.nvmrc` and `engines` field document the local Node requirement.

## [0.1.0] — 2026-12-03

First public build of **Leonida Player MP3 Assistant**.

### Added

- Windows Electron app with a Gallery Glass theme system, 14 themes and a first-run wizard.
- Local library import from files, folders and drag-and-drop, with recursive scanning.
- ffmpeg conversion to 320 kbps MP3 and automatic bitrate step-down to stay under the 64 MB Leonida limit.
- Metadata detection from tags, download metadata and `Artist - Title` file names.
- Cover pipeline: manual, embedded, thumbnail, iTunes/Deezer lookup and generated gradient covers, all normalized to baseline JPEG at 2048×2048 or smaller.
- Song editing: title, artist, folder rename, audio replacement, cover replacement and in-app preview.
- Live Leonida compatibility checks for file size, cover format, names, metadata and the 256-song PS5 capacity.
- yt-dlp download queue with link probing, playlist selection, progress, pause, cancel, retry and automatic import.
- Managed yt-dlp and ffmpeg/ffprobe installation into the app-data folder; no Python or PATH setup.
- PS5 FTP integration: connection test, remote root creation, remote scan including loose `Artist - Title.mp3` files, local/remote comparison, upload, download, delete and transfer progress.
- Atomic remote transfers: temporary file names, rename after completion and `info.json` uploaded last.
- Settings for library folder, MP3 bitrate, cover lookup, theme, audio engine, updates and diagnostics.
- Rotating diagnostic log and one-click log folder access.
- electron-updater support for installed builds, with a releases link for portable builds.
- GitHub Actions CI (typecheck, unit tests, production build) and a tagged Windows release workflow producing NSIS and portable artifacts.
- Vitest coverage for name sanitization, collisions, bitrate selection, `info.json` parsing, remote path safety and local/remote comparison.
- MIT license, README, changelog and generated vinyl-themed app icon.

[0.1.0]: https://github.com/exusxt/LPMP3A/releases/tag/v0.1.0
