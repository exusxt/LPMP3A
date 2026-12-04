import { describe, expect, it } from 'vitest'
import { listAtPath } from '../src/main/ftp-path'

describe('listAtPath', () => {
  it('changes to the requested directory before listing', async () => {
    const calls: string[] = []
    const entries = await listAtPath(
      {
        cd: async (path) => {
          calls.push(`cd ${path}`)
        },
        list: async () => {
          calls.push('list')
          return []
        }
      },
      '/data/leonida/player'
    )

    expect(calls).toEqual(['cd /data/leonida/player', 'list'])
    expect(entries).toEqual([])
  })

  it('uses the same working-directory listing for nested song folders', async () => {
    const calls: string[] = []
    await listAtPath(
      {
        cd: async (path) => {
          calls.push(`cd ${path}`)
        },
        list: async () => {
          calls.push('list')
          return []
        }
      },
      '/data/leonida/player/Artist - Song'
    )

    expect(calls).toEqual(['cd /data/leonida/player/Artist - Song', 'list'])
  })
})
