import { describe, expect, it } from 'vitest'
import type { JsonObject } from '../types.ts'
import { applyQuery, normalizeQuery, parseJsonObject, sortDocuments } from './query.ts'

const documents: JsonObject[] = [
  { _id: 'a', name: 'Amina', score: 92, city: 'Dakar', tags: ['vip'] },
  { _id: 'b', name: 'Lucas', score: 41, city: 'Lyon', tags: [] },
  { _id: 'c', name: 'Sofia', score: 78, city: 'Casablanca', tags: ['vip', 'beta'] },
]

const nestedDocuments: JsonObject[] = [
  { _id: 'n1', profile: { city: 'Dakar', vip: true }, tags: [{ v: 'x' }], score: 10 },
  { _id: 'n2', profile: { city: 'Lyon', vip: false }, tags: [], score: 20 },
]

const baseQuery = { filter: '{}', sort: '{}', limit: 25, skip: 0 }

describe('parseJsonObject', () => {
  it('accepte un objet JSON', () => {
    expect(parseJsonObject('{"score": 10}', 'Filtre')).toEqual({ score: 10 })
  })

  it('considère une entrée vide comme un filtre vide', () => {
    expect(parseJsonObject('  ', 'Tri')).toEqual({})
  })

  it('rejette un tableau et un JSON invalide', () => {
    expect(() => parseJsonObject('[1,2]', 'Filtre')).toThrow('objet JSON')
    expect(() => parseJsonObject('{oops', 'Filtre')).toThrow('JSON invalide')
  })

  it('rejette une entrée qui n’est pas une chaîne', () => {
    expect(() => parseJsonObject(null, 'Filtre')).toThrow('chaîne JSON')
    expect(() => parseJsonObject({ score: 10 }, 'Tri')).toThrow('chaîne JSON')
    expect(() => parseJsonObject(42, 'Filtre')).toThrow('chaîne JSON')
  })
})

describe('applyQuery', () => {
  it('filtre avec les comparateurs', () => {
    const result = applyQuery(documents, {
      ...baseQuery,
      filter: '{"score":{"$gte":70}}',
    })
    expect(result.total).toBe(2)
    expect(result.documents.map((doc) => doc._id)).toEqual(['a', 'c'])
  })

  it('gère $in, $contains et $or', () => {
    expect(
      applyQuery(documents, {
        ...baseQuery,
        filter: '{"$or":[{"city":{"$in":["Lyon"]}},{"tags":{"$contains":"vip"}}]}',
      }).total,
    ).toBe(3)
  })

  it('trie et pagine', () => {
    const result = applyQuery(documents, {
      ...baseQuery,
      filter: '{}',
      sort: '{"score":-1}',
      limit: 2,
      skip: 1,
    })
    expect(result.documents.map((doc) => doc._id)).toEqual(['c', 'b'])
    expect(result.total).toBe(3)
  })

  it('rejette un tri invalide', () => {
    expect(() => sortDocuments(documents, { score: 1 as never })).not.toThrow()
    expect(() =>
      applyQuery(documents, { ...baseQuery, sort: '{"score":"desc"}' }),
    ).toThrow('1 (ascendant)')
  })
})

describe('opérateurs avancés', () => {
  it('gère $ne et $lt', () => {
    const result = applyQuery(documents, {
      ...baseQuery,
      filter: '{"city":{"$ne":"Lyon"},"score":{"$lt":80}}',
    })
    expect(result.documents.map((doc) => doc._id)).toEqual(['c'])
  })

  it('gère $nin et $exists', () => {
    expect(
      applyQuery(documents, { ...baseQuery, filter: '{"tags":{"$nin":["vip"]}}' }).total,
    ).toBe(1)
    expect(
      applyQuery(documents, { ...baseQuery, filter: '{"city":{"$exists":true}}' }).total,
    ).toBe(3)
  })

  it('gère $regex et $and', () => {
    const result = applyQuery(documents, {
      ...baseQuery,
      filter: '{"$and":[{"name":{"$regex":"^A"}},{"score":{"$gt":80}}]}',
    })
    expect(result.documents.map((doc) => doc._id)).toEqual(['a'])
  })

  it('rejette un opérateur inconnu', () => {
    expect(() =>
      applyQuery(documents, { ...baseQuery, filter: '{"score":{"$unknown":1}}' }),
    ).toThrow('Opérateur non pris en charge')
  })

  it('exige un booléen pour $exists', () => {
    expect(() =>
      applyQuery(documents, { ...baseQuery, filter: '{"city":{"$exists":"false"}}' }),
    ).toThrow('$exists attend un booléen')
  })
})

describe('égalité JSON profonde', () => {
  it('compare les objets imbriqués sans tenir compte de l’ordre des clés', () => {
    const first = applyQuery(nestedDocuments, {
      ...baseQuery,
      filter: '{"profile":{"city":"Dakar","vip":true}}',
    })
    const reordered = applyQuery(nestedDocuments, {
      ...baseQuery,
      filter: '{"profile":{"vip":true,"city":"Dakar"}}',
    })
    expect(first.documents.map((doc) => doc._id)).toEqual(['n1'])
    expect(reordered.documents.map((doc) => doc._id)).toEqual(['n1'])
  })

  it('compare les tableaux exactement', () => {
    expect(
      applyQuery(nestedDocuments, { ...baseQuery, filter: '{"tags":[{"v":"x"}]}' }).documents.map(
        (doc) => doc._id,
      ),
    ).toEqual(['n1'])
    expect(
      applyQuery(nestedDocuments, {
        ...baseQuery,
        filter: '{"tags":[{"v":"x"},{"v":"y"}]}',
      }).total,
    ).toBe(0)
  })

  it('applique l’égalité profonde aux opérateurs', () => {
    expect(
      applyQuery(nestedDocuments, {
        ...baseQuery,
        filter: '{"profile":{"$eq":{"city":"Dakar","vip":true}}}',
      }).total,
    ).toBe(1)
    expect(
      applyQuery(nestedDocuments, {
        ...baseQuery,
        filter: '{"profile":{"$ne":{"city":"Dakar","vip":true}}}',
      }).total,
    ).toBe(1)
    expect(
      applyQuery(nestedDocuments, {
        ...baseQuery,
        filter: '{"profile":{"$in":[{"city":"Dakar","vip":true}]}}',
      }).total,
    ).toBe(1)
    expect(
      applyQuery(nestedDocuments, {
        ...baseQuery,
        filter: '{"tags":{"$contains":{"v":"x"}}}',
      }).total,
    ).toBe(1)
  })

  it('conserve le comportement de $in et $nin sur les tableaux', () => {
    expect(applyQuery(documents, { ...baseQuery, filter: '{"tags":{"$in":["vip"]}}' }).total).toBe(2)
    expect(applyQuery(documents, { ...baseQuery, filter: '{"tags":{"$nin":["vip"]}}' }).total).toBe(1)
  })
})

describe('normalizeQuery', () => {
  it('borne la limite et le décalage', () => {
    expect(normalizeQuery({ ...baseQuery, limit: 500, skip: -4 })).toMatchObject({
      limit: 100,
      skip: 0,
    })
  })

  it('remplace les champs invalides par des valeurs sûres', () => {
    const query = normalizeQuery({
      filter: null as never,
      sort: 12 as never,
      limit: Number.NaN,
      skip: Number.POSITIVE_INFINITY,
    })

    expect(query).toEqual({ filter: '{}', sort: '{}', limit: 25, skip: 0 })
  })
})

describe('applyQuery avec une entrée corrompue', () => {
  it('retourne un résultat sûr au lieu de lever une TypeError', () => {
    const result = applyQuery(documents, {
      filter: undefined as never,
      sort: null as never,
      limit: Number.NaN,
      skip: Number.POSITIVE_INFINITY,
    })

    expect(result).toMatchObject({ total: 3, limit: 25, skip: 0 })
  })
})
