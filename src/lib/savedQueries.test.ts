import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SavedQuery } from '../types.ts'
import { loadSavedQueries } from './savedQueries.ts'

const store = new Map<string, string>()

const saved: SavedQuery = {
  id: 's1',
  name: 'Pros',
  connectionId: 'demo',
  database: 'shop',
  collection: 'users',
  query: { filter: '{"plan":"pro"}', sort: '{}', limit: 25, skip: 0 },
  createdAt: Date.parse('2026-04-01T00:00:00.000Z'),
}

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
  })
})

describe('loadSavedQueries', () => {
  it('retourne une liste vide sans requêtes enregistrées', () => {
    expect(loadSavedQueries()).toEqual([])
  })

  it('conserve les requêtes valides', () => {
    store.set('mongodbmobile.saved-queries.v1', JSON.stringify([saved]))
    expect(loadSavedQueries()).toEqual([saved])
  })

  it('ignore les requêtes dont le filtre n’est pas une chaîne', () => {
    store.set(
      'mongodbmobile.saved-queries.v1',
      JSON.stringify([{ ...saved, query: { ...saved.query, filter: null } }]),
    )
    expect(loadSavedQueries()).toEqual([])
  })

  it('ignore les charges utiles qui ne sont pas des listes', () => {
    store.set('mongodbmobile.saved-queries.v1', '{"id":"s1"}')
    expect(loadSavedQueries()).toEqual([])
  })
})
