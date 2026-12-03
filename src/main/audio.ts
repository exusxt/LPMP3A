/**
 * Audio probing and MP3 conversion built on the managed ffmpeg/ffprobe pair.
 * Every call fails with a readable message so the library service can attach
 * useful issues to a song instead of crashing.
 */

import { existsSync, statSync } from 'node:fs'
import { ffmpegPath, ffprobePath, runCapture } from './engine'

export interface AudioProbe {
  ok: boolean
  codec: string
  durationSec: number
  bitrateKbps: number
  sampleRate: number
  channels: number
  title: string
  artist: string
  album: string
  error: string | null
}

function lowerTags(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === 'string' || typeof raw === 'number') {
      out[key.toLowerCase()] = String(raw).trim()
    }
  }
  return out
}

/** Reads stream/format metadata with ffprobe. */
export async function probeAudio(file: string): Promise<AudioProbe> {
  const empty: AudioProbe = {
    ok: false,
    codec: '',
    durationSec: 0,
    bitrateKbps: 0,
    sampleRate: 0,
    channels: 0,
    title: '',
    artist: '',
    album: '',
    error: null
  }
  if (!existsSync(file)) return { ...empty, error: 'File not found' }
  if (!existsSync(ffprobePath())) {
    return { ...empty, error: 'The audio engine is not installed yet' }
  }
  const result = await runCapture(
    ffprobePath(),
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    60_000
  )
  if (result.code !== 0) {
    return { ...empty, error: result.stderr.trim() || 'ffprobe could not read this file' }
  }
  try {
    const data = JSON.parse(result.stdout) as {
      format?: { duration?: string; bit_rate?: string; tags?: Record<string, string> }
      streams?: Array<{
        codec_type?: string
        codec_name?: string
        duration?: string
        bit_rate?: string
        sample_rate?: string
        channels?: number
        tags?: Record<string, string>
      }>
    }
    const stream = data.streams?.find((s) => s.codec_type === 'audio')
    if (!stream) return { ...empty, error: 'No audio stream found' }
    const formatTags = lowerTags(data.format?.tags)
    const streamTags = lowerTags(stream.tags)
    const tags = { ...streamTags, ...formatTags }
    const duration = Number(data.format?.duration ?? stream.duration ?? 0)
    const bitrate = Number(data.format?.bit_rate ?? stream.bit_rate ?? 0)
    return {
      ok: true,
      codec: stream.codec_name ?? '',
      durationSec: Number.isFinite(duration) ? duration : 0,
      bitrateKbps: Number.isFinite(bitrate) ? Math.round(bitrate / 1000) : 0,
      sampleRate: Number(stream.sample_rate ?? 0),
      channels: Number(stream.channels ?? 0),
      title: tags.title ?? tags.track ?? '',
      artist: tags.artist ?? tags.album_artist ?? tags.creator ?? '',
      album: tags.album ?? '',
      error: null
    }
  } catch {
    return { ...empty, error: 'ffprobe returned unreadable metadata' }
  }
}

/** True when the file is already an MP3 (so it can usually be copied as-is). */
export function isMp3Probe(probe: AudioProbe): boolean {
  return probe.ok && probe.codec.toLowerCase() === 'mp3'
}

/**
 * Extracts the first embedded picture to a temporary image path. Returns false
 * when the source has no artwork or ffmpeg cannot decode it.
 */
export async function extractEmbeddedCover(input: string, output: string): Promise<boolean> {
  if (!existsSync(ffmpegPath())) return false
  const result = await runCapture(
    ffmpegPath(),
    [
      '-y',
      '-v',
      'error',
      '-i',
      input,
      '-map',
      '0:v:0',
      '-frames:v',
      '1',
      '-c:v',
      'mjpeg',
      '-q:v',
      '2',
      '-f',
      'image2',
      output
    ],
    90_000
  )
  return result.code === 0 && existsSync(output) && statSync(output).size > 0
}

/** Converts any supported source into an MP3 at the requested bitrate. */
export async function convertToMp3(
  input: string,
  output: string,
  bitrateKbps: number
): Promise<void> {
  if (!existsSync(ffmpegPath())) {
    throw new Error('The audio engine is not installed yet. Open Settings → Audio engine.')
  }
  const result = await runCapture(
    ffmpegPath(),
    [
      '-y',
      '-v',
      'error',
      '-i',
      input,
      '-vn',
      '-map_metadata',
      '0',
      '-c:a',
      'libmp3lame',
      '-b:a',
      `${bitrateKbps}k`,
      '-id3v2_version',
      '3',
      '-write_id3v1',
      '1',
      output
    ],
    30 * 60_000
  )
  if (result.code !== 0 || !existsSync(output)) {
    throw new Error(result.stderr.trim() || 'ffmpeg could not convert this file')
  }
}

/** Re-encodes an MP3 (already MP3) at a lower bitrate to fit the size limit. */
export async function reencodeMp3(input: string, output: string, bitrateKbps: number): Promise<void> {
  await convertToMp3(input, output, bitrateKbps)
}
