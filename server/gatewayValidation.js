import { normalizeQuery, parseJsonObject } from '../src/lib/query.ts'

export class GatewayError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'GatewayError'
    this.status = status
  }
}

export function errorResponse(cause) {
  if (cause instanceof GatewayError) {
    return { status: cause.status, payload: { error: cause.message } }
  }

  return { status: 500, payload: { error: 'Erreur interne du gateway' } }
}

export function parseJsonBody(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    throw new GatewayError('Corps JSON invalide')
  }
}

const MAX_REGEX_LENGTH = 200
const FORBIDDEN_OPERATORS = new Set(['$where', '$function', '$accumulator'])
const SUPPORTED_OPERATORS = new Set([
  '$eq',
  '$ne',
  '$gt',
  '$gte',
  '$lt',
  '$lte',
  '$in',
  '$nin',
  '$exists',
  '$contains',
  '$regex',
  '$or',
  '$and',
])

function assertReadOnly(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertReadOnly(item)
    }
    return
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_OPERATORS.has(key)) {
        throw new GatewayError(`Opérateur interdit : ${key}`)
      }
      assertReadOnly(child)
    }
  }
}

function assertSupportedOperators(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertSupportedOperators(item)
    }
    return
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key.startsWith('$') && !SUPPORTED_OPERATORS.has(key)) {
        throw new GatewayError(`Opérateur non pris en charge : ${key}`)
      }
      assertSupportedOperators(child)
    }
  }
}

function assertValidRegexes(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertValidRegexes(item)
    }
    return
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === '$regex' && typeof child === 'string') {
        if (child.length > MAX_REGEX_LENGTH) {
          throw new GatewayError(
            `Regex trop longue (maximum ${MAX_REGEX_LENGTH} caractères)`,
          )
        }
        try {
          new RegExp(child, 'i')
        } catch {
          throw new GatewayError(`Regex invalide : ${child}`)
        }
      }
      assertValidRegexes(child)
    }
  }
}

function assertValidExists(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertValidExists(item)
    }
    return
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === '$exists' && typeof child !== 'boolean') {
        throw new GatewayError('$exists attend un booléen')
      }
      assertValidExists(child)
    }
  }
}

function assertValidSort(sort) {
  for (const direction of Object.values(sort)) {
    if (direction !== 1 && direction !== -1) {
      throw new GatewayError('Le tri accepte uniquement les valeurs 1 (ascendant) ou -1 (descendant)')
    }
  }
}

export function validateQueryPayload(payload) {
  try {
    const query = normalizeQuery(payload)
    const filter = parseJsonObject(query.filter, 'Filtre')
    const sort = parseJsonObject(query.sort, 'Tri')
    assertReadOnly({ filter, sort })
    assertSupportedOperators(filter)
    assertValidExists(filter)
    assertValidRegexes(filter)
    assertValidSort(sort)
    return { query, filter, sort }
  } catch (cause) {
    if (cause instanceof GatewayError) {
      throw cause
    }
    throw new GatewayError(cause instanceof Error ? cause.message : 'Requête invalide')
  }
}
