import { describe, expect, it } from 'vitest'
import { listAtRoot } from '../src/main/ftp-path'

describe('listAtRoot', () => {
  it('changes to the configured remote root before listing', async () => {
    const calls: string[] = []
    const entries = await listAtRoot(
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
})
