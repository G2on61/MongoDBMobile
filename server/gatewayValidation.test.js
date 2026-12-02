import { describe, expect, it } from 'vitest'
import {
  GatewayError,
  errorResponse,
  parseJsonBody,
  validateQueryPayload,
} from './gatewayValidation.js'

describe('errorResponse', () => {
  it('conserve le statut et le message des erreurs client', () => {
    expect(errorResponse(new GatewayError('Filtre invalide', 400))).toEqual({
      status: 400,
      payload: { error: 'Filtre invalide' },
    })
    expect(errorResponse(new GatewayError('Requête trop volumineuse', 413))).toEqual({
      status: 413,
      payload: { error: 'Requête trop volumineuse' },
    })
  })

  it('masque les erreurs inattendues', () => {
    expect(errorResponse(new Error('Mongo timeout'))).toEqual({
      status: 500,
      payload: { error: 'Erreur interne du gateway' },
    })
    expect(errorResponse('boom')).toEqual({
      status: 500,
      payload: { error: 'Erreur interne du gateway' },
    })
  })
})

describe('parseJsonBody', () => {
  it('analyse un corps JSON valide', () => {
    expect(parseJsonBody('{"database":"db","collection":"users"}')).toEqual({
      database: 'db',
      collection: 'users',
    })
  })

  it('transforme un JSON invalide en erreur client', () => {
    expect(() => parseJsonBody('{oops')).toThrow('Corps JSON invalide')
  })
})

describe('validateQueryPayload', () => {
  const payload = { filter: '{}', sort: '{}', limit: 25, skip: 0 }

  it('retourne une requête normalisée et les objets parsés', () => {
    expect(validateQueryPayload(payload)).toEqual({
      query: payload,
      filter: {},
      sort: {},
    })
  })

  it('classe les erreurs de validation comme erreurs client', () => {
    expect(() => validateQueryPayload({ ...payload, filter: '{' })).toThrow('JSON invalide')
    expect(() =>
      validateQueryPayload({ ...payload, filter: '{"score":{"$unknown":1}}' }),
    ).toThrow('Opérateur non pris en charge')
    expect(() =>
      validateQueryPayload({ ...payload, filter: '{"city":{"$exists":"false"}}' }),
    ).toThrow('$exists attend un booléen')
    expect(() => validateQueryPayload({ ...payload, filter: '{"name":{"$regex":"["}}' })).toThrow(
      'Regex invalide',
    )
    expect(() =>
      validateQueryPayload({
        ...payload,
        filter: JSON.stringify({ name: { $regex: 'a'.repeat(201) } }),
      }),
    ).toThrow('Regex trop longue')
    expect(() => validateQueryPayload({ ...payload, sort: '{"score":"desc"}' })).toThrow(
      '1 (ascendant)',
    )
    expect(() => validateQueryPayload({ ...payload, filter: '{"$where":"true"}' })).toThrow(
      'Opérateur interdit',
    )
  })
})
