/**
 * Generates the Windows icon set from `build/icon-source.png` when present,
 * otherwise from the built-in vinyl vector. Run `npm run icons` after changing
 * the mark. The .ico contains every size Windows asks for, 16 px through
 * 256 px, and build/icon.png is used for docs and the app window.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const buildDir = join(root, 'build')
const resourcesDir = join(root, 'resources')
mkdirSync(buildDir, { recursive: true })
mkdirSync(resourcesDir, { recursive: true })

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="52%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#a78bfa"/>
    </linearGradient>
    <linearGradient id="disc" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#111a30"/>
      <stop offset="100%" stop-color="#070b16"/>
    </linearGradient>
    <radialGradient id="shine" cx="30%" cy="22%" r="70%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" rx="224" fill="url(#bg)"/>
  <rect width="1024" height="1024" rx="224" fill="url(#shine)"/>
  <circle cx="512" cy="512" r="338" fill="url(#disc)"/>
  <g fill="none" stroke="#8aa4c8" stroke-opacity="0.28" stroke-width="6">
    <circle cx="512" cy="512" r="300"/>
    <circle cx="512" cy="512" r="252"/>
    <circle cx="512" cy="512" r="204"/>
    <circle cx="512" cy="512" r="156"/>
  </g>
  <circle cx="512" cy="512" r="104" fill="#0b1020" stroke="#38bdf8" stroke-width="10"/>
  <circle cx="512" cy="512" r="30" fill="#38bdf8"/>
  <path d="M694 290v212a92 92 0 1 1-44-78V356l-176 44v192a92 92 0 1 1-44-78V326l264-66v30Z" fill="#f8fafc"/>
  <circle cx="512" cy="512" r="338" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="4"/>
</svg>`

const sizes = [16, 24, 32, 48, 64, 128, 256]
const temporary = []

const customSource = join(buildDir, 'icon-source.png')
const source = existsSync(customSource) ? readFileSync(customSource) : Buffer.from(svg)

writeFileSync(join(buildDir, 'icon.png'), await sharp(source).resize(512, 512).png().toBuffer())
writeFileSync(join(resourcesDir, 'icon.png'), await sharp(source).resize(512, 512).png().toBuffer())

for (const size of sizes) {
  const file = join(buildDir, `icon-${size}.png`)
  await sharp(source).resize(size, size).png().toFile(file)
  temporary.push(file)
}

const ico = await pngToIco(temporary)
writeFileSync(join(buildDir, 'icon.ico'), ico)

for (const file of temporary) rmSync(file, { force: true })

console.log(`Wrote build/icon.ico (${sizes.join(', ')} px), build/icon.png and resources/icon.png`)
