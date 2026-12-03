/**
 * Tiny rotating diagnostic log. Every line is timestamped and appended to
 * `%APPDATA%/LPMP3A/logs/lpmp3a.log`; the file rotates at 2 MB.
 */

import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_LOG_BYTES = 2 * 1024 * 1024

let logFile: string | null = null
let logDir: string | null = null

function ensurePaths(): { file: string; dir: string } {
  if (!logDir || !logFile) {
    logDir = join(app.getPath('userData'), 'logs')
    logFile = join(logDir, 'lpmp3a.log')
    mkdirSync(logDir, { recursive: true })
  }
  return { file: logFile, dir: logDir }
}

function write(level: 'INFO' | 'WARN' | 'ERROR', message: string): void {
  const line = `${new Date().toISOString()} [${level}] ${message}\n`
  try {
    const { file } = ensurePaths()
    if (existsSync(file) && statSync(file).size > MAX_LOG_BYTES) {
      renameSync(file, `${file}.old`)
    }
    appendFileSync(file, line, 'utf8')
  } catch {
    // Logging must never crash the app.
  }
  if (level === 'ERROR') console.error(line.trim())
  else if (level === 'WARN') console.warn(line.trim())
  else console.log(line.trim())
}

export const log = {
  info: (message: string) => write('INFO', message),
  warn: (message: string) => write('WARN', message),
  error: (message: string, error?: unknown) => {
    const detail =
      error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : error ? String(error) : ''
    write('ERROR', detail ? `${message}: ${detail}` : message)
  },
  dir: (): string => ensurePaths().dir,
  file: (): string => ensurePaths().file
}
