/**
 * Custom `lp-media://` protocol for local audio previews and cover images. It
 * supports HTTP range requests so the <audio> element can seek without loading
 * the entire file, and it never exposes arbitrary filesystem paths.
 */

import { app, protocol } from 'electron'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { Readable } from 'node:stream'
import type { LibraryService } from './library'

export const MEDIA_SCHEME = 'lp-media'

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png'
}

/** Must run before app ready. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true
      }
    }
  ])
}

function resolveCover(dir: string): string | null {
  for (const name of ['cover.jpg', 'cover.jpeg', 'cover.png']) {
    const path = join(dir, name)
    if (existsSync(path)) return path
  }
  return null
}

export function registerMediaProtocol(library: LibraryService): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      const kind = url.hostname
      const id = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      if (kind === 'remote-cover') {
        if (!/^[a-f0-9]{64}\.(jpg|png)$/i.test(id)) {
          return new Response('Not found', { status: 404 })
        }
        const file = join(app.getPath('userData'), 'remote-covers', id)
        if (!existsSync(file)) return new Response('Not found', { status: 404 })
        const info = statSync(file)
        const type = MIME[extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream'
        const stream = createReadStream(file)
        return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
          status: 200,
          headers: {
            'Content-Type': type,
            'Content-Length': String(info.size)
          }
        })
      }
      const dir = library.songDir(id)
      if (!dir) return new Response('Not found', { status: 404 })
      const file = kind === 'cover' ? resolveCover(dir) : join(dir, 'song.mp3')
      if (!file || !existsSync(file)) return new Response('Not found', { status: 404 })
      const info = statSync(file)
      const type = MIME[extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream'
      const range = request.headers.get('range')
      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Type': type,
            'Content-Length': String(info.size),
            'Accept-Ranges': 'bytes'
          }
        })
      }
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
        if (!match || (match[1] === '' && match[2] === '')) {
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': `bytes */${info.size}` }
          })
        }
        let start = match[1] === '' ? null : Number(match[1])
        let end = match[2] === '' ? null : Number(match[2])
        if (start === null) {
          start = Math.max(0, info.size - (end ?? 0))
          end = info.size - 1
        } else if (end === null) {
          end = info.size - 1
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= info.size) {
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': `bytes */${info.size}` }
          })
        }
        const finish = Math.min(end, info.size - 1)
        const stream = createReadStream(file, { start, end: finish })
        return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
          status: 206,
          headers: {
            'Content-Type': type,
            'Content-Length': String(finish - start + 1),
            'Content-Range': `bytes ${start}-${finish}/${info.size}`,
            'Accept-Ranges': 'bytes'
          }
        })
      }
      const stream = createReadStream(file)
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 200,
        headers: {
          'Content-Type': type,
          'Content-Length': String(info.size),
          'Accept-Ranges': 'bytes'
        }
      })
    } catch {
      return new Response('Bad request', { status: 400 })
    }
  })
}
