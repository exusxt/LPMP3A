# LPMP3A

[![VirusTotal: portable scan](https://img.shields.io/badge/VirusTotal-Portable%20scan%20clean-2ea44f?logo=virustotal&logoColor=white)](https://www.virustotal.com/gui/file/04197f329b66e030af7980c39019968999a1ece6005e826ce27901e4fd3618a7?nocache=1)
[![VirusTotal: setup scan](https://img.shields.io/badge/VirusTotal-Setup%20scan%20clean-2ea44f?logo=virustotal&logoColor=white)](https://www.virustotal.com/gui/file/01354782f91539d95a34fb0c8924ad112ba5e16bfeae6e2b208716825045f7cd?nocache=1)

**Leonida Player MP3 Assistant** — prepare, manage and deploy your music library for Leonida Player mod on PlayStation 5.

LPMP3A is a Windows desktop app for people who want their own music on the PS5 without fighting folder names, MP3 limits or FTP clients. Import what you already own, download new tracks, fix covers and metadata, then send a perfectly formatted library over FTP.

> LPMP3A is an unofficial community tool. It is not affiliated with Sony, PlayStation, Rockstar Games or the Leonida Player developers.

<p align="center">
  <img src="docs/readme.webp" alt="LPMP3A — Leonida Player MP3 Assistant" width="820" />
</p>

<p align="center">
  <img src="docs/preview.png" alt="LPMP3A — Leonida Player MP3 Assistant" width="820" />
</p>

## What it does

- **Import local music** — MP3, FLAC, WAV, M4A, AAC, OGG, Opus, WMA, AIFF, ALAC, APE, WV and audio inside MP4/WebM/MKV containers.
- **Convert automatically** — every song becomes a 320 kbps MP3 (configurable), with automatic bitrate step-down so each file stays under the 64 MB Leonida limit.
- **Download from links** — paste any URL supported by yt-dlp. Single tracks and playlists are supported, with a selectable queue, progress, pause, cancel and retry.
- **Always have cover art** — embedded artwork, the source thumbnail, an online match (iTunes, then Deezer) or a generated gradient cover in the app's style.
- **Fix metadata** — edit title and artist, replace the audio file, rename the song folder and preview the MP3 inside the app.
- **Validate before uploading** — live checks for missing files, oversized MP3s, progressive or oversized covers, invalid names and the 256-song PS5 capacity.
- **Sync with the PS5 over FTP** — test the connection, browse the remote library, compare local vs remote, upload/download songs and delete only after explicit confirmation.
- **Stay friendly** — a first-run wizard, plain-language errors, diagnostic logs and a portable build for people who do not want an installer.

## Screens

| Screen | What it is for |
| --- | --- |
| **Home** | Big actions, library health, PS5 connection and capacity, recently added songs. |
| **Library** | Search, filter, grid/list views, song details, covers, preview, batch upload and delete. |
| **Downloads** | Probe a link, choose playlist tracks, follow the queue and retry failures. |
| **PS5** | FTP connection, remote library, local/remote comparison and transfer progress. |
| **Settings** | Themes, library folder, MP3 quality, cover lookup, audio engine, updates and logs. |

## Requirements

- **Windows 10 or 11 (64-bit)**. The build targets x64; on Windows on ARM it runs through the built-in x64 emulation.
- **A PlayStation 5 running Leonida Player** with an FTP server available. The app defaults to port **2121**, which is the usual PS5 FTP port.
- **Internet access** for cover lookup, downloads and the managed audio engine. Local imports and FTP transfers work offline once the engine is installed.
- **No Python or ffmpeg install is required.** LPMP3A downloads ffmpeg/ffprobe and yt-dlp into its own app-data folder.

## Install

1. Download `LPMP3A-Setup-<version>.exe` from [Releases](https://github.com/exusxt/LPMP3A/releases).
2. Run the installer. There is also a portable `LPMP3A-<version>-x64.exe` if you prefer no installation.
3. Because the build is unsigned, Windows SmartScreen may show **“Windows protected your PC”**. Choose **More info → Run anyway**. The installer is built from this repository by GitHub Actions.

## First run

The setup wizard takes about a minute:

1. **Choose a library folder.** The default is `%USERPROFILE%\Music\Leonida Player`. A new folder is created if needed; your source files are never moved or deleted.
2. **Install the audio engine.** ffmpeg + ffprobe are required. yt-dlp is optional and only needed for downloads.
3. **Connect your PS5 (optional).** Enter the PS5 IP address. Port `2121`, an empty username and an empty password work on a standard PS5 FTP server. The wizard tests the connection and can be skipped.

Everything can be changed later in **Settings** or on the **PS5** screen. The wizard can be reopened from **Settings → Diagnostics & setup**.

## Leonida library format

LPMP3A uses the folder layout Leonida Player reads:

```
%USERPROFILE%\Music\Leonida Player\
  Vice Nights\
    song.mp3      required, 64 MB maximum
    cover.jpg     JPEG or PNG, 2048×2048 maximum, baseline JPEG
    info.json     {"title": "Vice Nights", "artist": "Lucia"}
```

On the PS5 the same folders live in `/data/leonida/player` by default.

Loose MP3s named `Artist - Title.mp3` are also recognised by Leonida Player. LPMP3A shows them in the PS5 library and can download them into your prepared library.

### Limits enforced by the app

| Limit | Value |
| --- | --- |
| Songs on the PS5 | 256 maximum; uploads are blocked at the limit with an explanation |
| MP3 file size | 64 MB maximum; conversion steps the bitrate down automatically |
| Cover size | 2048×2048 maximum, JPEG or PNG |
| Progressive JPEG | Rejected; covers are re-saved as baseline JPEG |
| Names | No `/ \ : * ? < > \|` characters in folder or file names |
| Title / artist | Required; a placeholder is used only until you edit the song |

The local library may contain more than 256 songs. Upload selection is limited to the free slots reported on the PS5 screen.

## Importing music

- Use **Add files**, **Add folder**, or drag files, folders or a supported link anywhere onto the window. Dropped links open in the download queue pre-filled.
- Folders are scanned recursively. Every supported audio file is imported once.
- Files are copied into the library, converted when needed and written atomically through a temporary folder.
- Metadata priority: explicit download metadata → embedded tags → `Artist - Title` in the filename.
- Duplicates are detected by title + artist and skipped with a message. Folder name collisions get `(2)`, `(3)`, and so on.
- A song that is already a valid MP3 under the limit is copied as-is; oversized MP3s and other formats are re-encoded.

## Downloads

1. Install yt-dlp and ffmpeg in **Settings → Audio engine** (or accept the prompt on the Downloads screen).
2. Paste a video or playlist URL and press **Check link**.
3. Pick the tracks you want and add them to the queue. **Quick add** downloads a single link without probing first.
4. Downloads run one at a time for reliability. Files go to a temporary staging folder, then through the same import pipeline as local music.

Only download content you own or are allowed to use. The app does not bypass DRM and is not responsible for how you use yt-dlp.

## Covers

Cover priority for every import:

1. A cover you choose manually.
2. Artwork embedded in the source file.
3. The video thumbnail (for downloads).
4. An online match using title + artist — iTunes Search first, Deezer fallback.
5. A deterministic gradient cover generated from the song name.

From a song's detail panel you can **Fetch cover**, **Choose cover** or **Generate cover** at any time. Covers are always written as baseline JPEG, cropped to fit and kept at or below 2048×2048.

## Connecting the PS5

1. Start the FTP server on your PS5. The exact steps depend on your homebrew setup; the standard port is **2121**.
2. On the **PS5** screen enter the PS5 IP address. Leave username and password empty unless your server requires them.
3. Press **Test & connect**. LPMP3A connects, creates `/data/leonida/player` if it does not exist, and loads the remote library.
4. Use **On the PS5** to browse, download or delete remote songs. Use **Compare** to see only-local, only-on-PS5, different and in-sync songs, then upload what you need.

Transfer behaviour:

- One FTP connection, sequential transfers for PS5 reliability.
- Audio is written to a temporary name and renamed only after it is complete.
- `info.json` is uploaded last, so a half-finished song never appears valid.
- Progress is shown for the current song and the whole batch. Transfers can be cancelled.
- Deletions are **never automatic**; you select the songs and confirm the prompt.

The FTP password is encrypted with Electron `safeStorage` when Windows supports it. If encryption is unavailable, the password is stored in the app's settings file as a clearly marked fallback. Passwords never leave the PC.

## Editing songs

Open any song in the library to:

- Edit title and artist (writes `info.json`).
- Rename the song folder to match the title (optional, explicit).
- Fetch, choose or generate a cover.
- Preview the MP3 with seeking support.
- Replace the audio file with another supported format.
- Open the folder in Explorer.
- Upload the updated song to the PS5.
- Delete the song from the local library (after confirmation).

## Troubleshooting

### “The audio engine is not installed”

Open **Settings → Audio engine** and install ffmpeg. If the download fails, check your internet connection, VPN or proxy, then press **Refresh** and try again. Details are written to the log file.

### The PS5 will not connect

- Confirm the PS5 and the PC are on the same network.
- Check the IP address in the PS5 network settings.
- Port `2121` is the default. Some FTP servers use `21`; try that if `2121` is refused.
- Leave username and password empty for anonymous access.
- Make sure no firewall rule blocks the PC from reaching the PS5.
- Use **Test & connect** — it reports timeouts, refused connections and login errors separately.

### Upload fails or the song does not appear

- The PS5 may already have 256 songs. Remove some or deselect songs first.
- Check that the song shows **Ready** in the library; songs with errors are blocked.
- A cover over 2048×2048 or a progressive JPEG is rejected. Use **Choose cover** or **Generate cover** to rewrite it.
- Re-run **Test & connect**, then **Refresh library**.

### A song is marked “too large”

The MP3 must be at most 64 MB. LPMP3A already lowers the bitrate during conversion. If a very long track still does not fit, split it into parts with an audio editor before importing.

### The window is blank or the app does not start

Open `%APPDATA%\LPMP3A\logs\lpmp3a.log` and check the last lines. The log rotates at 2 MB and never contains your FTP password. If the app is completely stuck, close it from Task Manager, rename the `%APPDATA%\LPMP3A` folder to keep a backup, and start again.

### SmartScreen warning

Unsigned Windows apps trigger SmartScreen. Choose **More info → Run anyway** if you trust the release. Code signing is not currently configured.

## Development

### Prerequisites

- Windows 10/11
- Node.js 26 LTS or newer (Node 24+ works)
- npm

### Commands

```bash
npm install          # install dependencies
npm run dev          # run the app with hot reload
npm run typecheck    # typecheck main, preload and renderer
npm test             # run the Vitest unit tests
npm run build        # production build into out/
npm run icons        # regenerate build/icon.ico + PNG assets
npm run dist:win     # build and package NSIS + portable Windows artifacts
npm run release -- patch   # changelog + version bump, commit, tag and push
```

`npm run release` prepends a `CHANGELOG.md` section rendered from the commits since the previous tag (conventional `feat:`, `fix:` and `chore:` prefixes map to Added, Fixed and Infra). Preview it first with:

```bash
node scripts/changelog.mjs preview 0.3.0
```

The release workflow (`.github/workflows/release.yml`) runs on `v*` tags, builds on `windows-latest`, and publishes the NSIS installer and portable executable to GitHub Releases. It expects the repository's `GITHUB_TOKEN` to have release permission (the default workflow token does).

Hyphenated version tags such as `v1.1.0-beta.1` are published as GitHub pre-releases and are not marked as the latest stable release. See [CONTRIBUTING.md](CONTRIBUTING.md) to add a translation.

### Project layout

```
src/
  main/            Electron main process
    index.ts       lifecycle, window, IPC registration
    settings.ts    atomic settings persistence + safeStorage password
    engine.ts      managed yt-dlp / ffmpeg installation
    audio.ts       ffprobe metadata and MP3 conversion
    covers.ts      cover normalization, lookup and generation
    library.ts     import, scan, validate and edit songs
    downloads.ts   yt-dlp queue, staging and import pipeline
    ftp.ts         PS5 FTP scan, atomic upload/download/delete
    media.ts       lp-media:// audio and cover protocol
    updater.ts     electron-updater integration
    logger.ts      rotating diagnostic log
  preload/         typed contextBridge API (window.api)
  renderer/        React + Tailwind UI, themes and screens
  shared/          types, Leonida limits, sanitizers, comparison logic
tests/             Vitest unit tests
build/             generated Windows icons
resources/         runtime icons
scripts/           icon generation and release helpers
```

Security model: the renderer has no Node access, context isolation is enabled, all filesystem deletes are restricted to the configured library folder, FTP paths are constrained to the configured remote root, and the app never runs arbitrary user-supplied shell commands. yt-dlp and ffmpeg are downloaded from their official release URLs into the app-data folder.

### Persistence

| Data | Location |
| --- | --- |
| Settings (including encrypted FTP password) | `%APPDATA%\LPMP3A\settings.json` |
| Library cache | `%APPDATA%\LPMP3A\library-cache.json` |
| Download history | `%APPDATA%\LPMP3A\download-history.json` |
| Audio engine | `%APPDATA%\LPMP3A\engine\` |
| Logs | `%APPDATA%\LPMP3A\logs\lpmp3a.log` |
| Your music | the library folder, by default `%USERPROFILE%\Music\Leonida Player` |

The library folder is the source of truth. Deleting the cache or settings never deletes your music.

## Safety and privacy

- No account, telemetry, analytics or cloud service is used.
- Cover lookup sends only the song title and artist to Apple's iTunes Search API / Deezer. Thumbnails and downloads go directly to the source URL through yt-dlp.
- FTP credentials stay on this PC.
- Destructive actions (deleting a local song, deleting a remote song) always require confirmation.

## Legal

LPMP3A is provided under the MIT license. Leonida Player, PlayStation, PS5 and related marks belong to their respective owners. Download and distribute only music you have the rights to use.

## License

[MIT](LICENSE) © 2026 exusxt
