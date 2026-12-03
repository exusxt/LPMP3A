/**
 * Cover artwork: normalization to a PS5-friendly baseline JPEG, online lookup
 * (iTunes first, Deezer fallback) and deterministic generated covers so every
 * song has artwork even when the source has none.
 */

import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import sharp from 'sharp'
import { MAX_COVER_DIMENSION } from '../shared/limits'
import { log } from './logger'

export interface CoverSize {
  width: number
  height: number
}

/** Reads image dimensions without decoding the whole image. */
export async function coverDimensions(file: string): Promise<CoverSize | null> {
  try {
    const meta = await sharp(file, { failOn: 'none' }).metadata()
    if (!meta.width || !meta.height) return null
    return { width: meta.width, height: meta.height }
  } catch {
    return null
  }
}

/**
 * Writes a baseline (non-progressive) JPEG no larger than 2048x2048. Transparent
 * images are flattened onto a dark background so the wheel never shows a hole.
 */
export async function normalizeCover(
  input: string | Buffer,
  output: string
): Promise<CoverSize | null> {
  try {
    mkdirSync(dirname(output), { recursive: true })
    const info = await sharp(input, { failOn: 'none' })
      .rotate()
      .resize({
        width: MAX_COVER_DIMENSION,
        height: MAX_COVER_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true
      })
      .flatten({ background: { r: 11, g: 16, b: 32 } })
      .jpeg({ quality: 90, progressive: false, chromaSubsampling: '4:4:4' })
      .toFile(output)
    return { width: info.width, height: info.height }
  } catch (error) {
    log.error('Cover normalization failed', error)
    return null
  }
}

function hashText(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return Math.abs(hash)
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length > maxChars && current) {
      lines.push(current)
      current = word
      if (lines.length === maxLines) break
    } else {
      current = candidate
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  if (!lines.length) lines.push(text.slice(0, maxChars) || 'Untitled')
  return lines
}

function coverSvg(title: string, artist: string, hue: number): string {
  const hue2 = (hue + 62) % 360
  const hue3 = (hue + 310) % 360
  const titleLines = wrapText(title || 'Untitled', 14, 2)
  const titleStart = 660 - (titleLines.length - 1) * 62
  const titleSpans = titleLines
    .map(
      (line, index) =>
        `<text x="86" y="${titleStart + index * 116}" font-family="Segoe UI, Arial, sans-serif" font-size="92" font-weight="700" fill="#ffffff" letter-spacing="-1">${escapeXml(line)}</text>`
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue}, 72%, 42%)"/>
      <stop offset="55%" stop-color="hsl(${hue2}, 68%, 28%)"/>
      <stop offset="100%" stop-color="hsl(${hue3}, 64%, 16%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="76%" cy="20%" r="70%">
      <stop offset="0%" stop-color="hsl(${hue2}, 90%, 70%)" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="hsl(${hue2}, 90%, 70%)" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#glow)"/>
  <g opacity="0.22" fill="none" stroke="#ffffff" stroke-width="2">
    <circle cx="820" cy="286" r="196"/>
    <circle cx="820" cy="286" r="150"/>
    <circle cx="820" cy="286" r="104"/>
    <circle cx="820" cy="286" r="58"/>
    <circle cx="820" cy="286" r="12" fill="#ffffff" stroke="none"/>
  </g>
  <g opacity="0.16" fill="#ffffff">
    <circle cx="132" cy="180" r="52"/>
    <circle cx="244" cy="120" r="22"/>
    <circle cx="940" cy="790" r="70"/>
  </g>
  <rect x="86" y="86" width="124" height="10" rx="5" fill="#ffffff" opacity="0.85"/>
  ${titleSpans}
  <text x="88" y="${titleStart + titleLines.length * 116 + 18}" font-family="Segoe UI, Arial, sans-serif" font-size="42" font-weight="500" fill="#ffffff" opacity="0.78">${escapeXml(artist || 'Unknown Artist')}</text>
  <text x="88" y="930" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="600" fill="#ffffff" opacity="0.55" letter-spacing="6">LEONIDA PLAYER</text>
</svg>`
}

/** Creates a deterministic gradient cover from the song name. */
export async function generateCover(
  title: string,
  artist: string,
  output: string
): Promise<boolean> {
  const hue = hashText(`${title}|${artist}`) % 360
  const svg = coverSvg(title, artist, hue)
  try {
    mkdirSync(dirname(output), { recursive: true })
    await sharp(Buffer.from(svg))
      .resize(1024, 1024)
      .flatten({ background: { r: 11, g: 16, b: 32 } })
      .jpeg({ quality: 90, progressive: false })
      .toFile(output)
    return true
  } catch (error) {
    log.warn(`SVG cover rendering failed, using a plain gradient: ${String(error)}`)
  }
  try {
    const hue2 = (hue + 62) % 360
    const svg2 = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${hue},72%,42%)"/><stop offset="100%" stop-color="hsl(${hue2},68%,20%)"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/><circle cx="512" cy="512" r="210" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="14"/><circle cx="512" cy="512" r="64" fill="#ffffff" fill-opacity="0.55"/></svg>`
    await sharp(Buffer.from(svg2)).jpeg({ quality: 90, progressive: false }).toFile(output)
    return true
  } catch (error) {
    log.error('Generated cover failed', error)
    return false
  }
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'LPMP3A', Accept: 'application/json' },
      signal: AbortSignal.timeout(9000)
    })
    if (!response.ok) return null
    return (await response.json()) as unknown
  } catch {
    return null
  }
}

async function fetchImage(url: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'LPMP3A' },
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) return null
    const buffer = Buffer.from(await response.arrayBuffer())
    return buffer.byteLength > 1000 ? buffer : null
  } catch {
    return null
  }
}

function scoreResult(candidate: string, wanted: string): number {
  const a = candidate.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const b = wanted.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!a || !b) return 0
  if (a === b) return 3
  if (a.includes(b) || b.includes(a)) return 2
  return 1
}

/** Looks up artwork online. Returns a normalized JPEG buffer or null. */
export async function lookupCover(
  title: string,
  artist: string
): Promise<{ buffer: Buffer; source: string } | null> {
  const query = [artist, title].filter(Boolean).join(' ')
  if (!query.trim()) return null

  const itunes = (await fetchJson(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=8`
  )) as { results?: Array<{ trackName?: string; artistName?: string; artworkUrl100?: string }> } | null
  if (itunes?.results?.length) {
    const best = [...itunes.results]
      .map((item) => ({
        item,
        score: scoreResult(item.trackName ?? '', title) + scoreResult(item.artistName ?? '', artist)
      }))
      .sort((a, b) => b.score - a.score)[0]?.item
    const art = best?.artworkUrl100?.replace(/100x100bb\.(jpg|png)/, '1500x1500bb.$1')
    if (art) {
      const image = await fetchImage(art)
      if (image) return { buffer: image, source: 'iTunes' }
    }
  }

  const deezer = (await fetchJson(
    `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8`
  )) as {
    data?: Array<{ title?: string; artist?: { name?: string }; album?: { cover_xl?: string } }>
  } | null
  if (deezer?.data?.length) {
    const best = [...deezer.data]
      .map((item) => ({
        item,
        score: scoreResult(item.title ?? '', title) + scoreResult(item.artist?.name ?? '', artist)
      }))
      .sort((a, b) => b.score - a.score)[0]?.item
    if (best?.album?.cover_xl) {
      const image = await fetchImage(best.album.cover_xl)
      if (image) return { buffer: image, source: 'Deezer' }
    }
  }

  return null
}

/** Downloads and normalizes a thumbnail-style URL. */
export async function coverFromUrl(url: string, output: string): Promise<boolean> {
  const image = await fetchImage(url)
  if (!image) return false
  const size = await normalizeCover(image, output)
  return Boolean(size)
}
