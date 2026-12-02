import { describe, expect, it, vi } from 'vitest'
import { createClientCache } from './clientCache.js'

const connection = { id: 'prod', name: 'Production', uri: 'mongodb://example' }

describe('createClientCache', () => {
  it('réutilise un client connecté', async () => {
    const client = { close: vi.fn() }
    const connect = vi.fn(async () => client)
    const cache = createClientCache(connect)

    await expect(cache.get(connection)).resolves.toBe(client)
    await expect(cache.get(connection)).resolves.toBe(client)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('réessaie après une connexion échouée', async () => {
    const client = { close: vi.fn() }
    const connect = vi
      .fn()
      .mockRejectedValueOnce(new Error('mongo down'))
      .mockResolvedValueOnce(client)
    const cache = createClientCache(connect)

    await expect(cache.get(connection)).rejects.toThrow('mongo down')
    await Promise.resolve()
    await expect(cache.get(connection)).resolves.toBe(client)
    expect(connect).toHaveBeenCalledTimes(2)
  })
})
