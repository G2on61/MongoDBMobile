import type { DocumentPage, JsonObject, JsonValue, QueryInput } from '../types.ts'

export const DEFAULT_QUERY: QueryInput = {
  filter: '{}',
  sort: '{}',
  limit: 25,
  skip: 0,
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isQueryInput(value: unknown): value is QueryInput {
  if (!isJsonObject(value)) {
    return false
  }

  return (
    typeof value.filter === 'string' &&
    typeof value.sort === 'string' &&
    typeof value.limit === 'number' &&
    Number.isFinite(value.limit) &&
    typeof value.skip === 'number' &&
    Number.isFinite(value.skip)
  )
}

export function parseJsonObject(input: unknown, label: string): JsonObject {
  if (typeof input !== 'string') {
    throw new Error(`${label} doit être une chaîne JSON`)
  }

  const trimmed = input.trim()
  if (!trimmed) {
    return {}
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new Error(`${label} : JSON invalide`)
  }

  if (!isJsonObject(parsed)) {
    throw new Error(`${label} doit être un objet JSON`)
  }

  return parsed
}

export function normalizeQuery(input: QueryInput): QueryInput {
  const source: QueryInput = input ?? DEFAULT_QUERY
  const limit = Number.isFinite(source.limit) ? Math.trunc(source.limit) : 25
  const skip = Number.isFinite(source.skip) ? Math.trunc(source.skip) : 0
  const filter = typeof source.filter === 'string' ? source.filter.trim() : ''
  const sort = typeof source.sort === 'string' ? source.sort.trim() : ''

  return {
    filter: filter || '{}',
    sort: sort || '{}',
    limit: Math.min(Math.max(limit, 1), 100),
    skip: Math.max(skip, 0),
  }
}

function getPath(document: JsonObject, path: string): JsonValue | undefined {
  let current: JsonValue | undefined = document

  for (const key of path.split('.')) {
    if (!isJsonObject(current)) {
      return undefined
    }
    current = current[key]
  }

  return current
}

function jsonEquals(left: JsonValue | undefined, right: JsonValue | undefined): boolean {
  if (left === right) {
    return true
  }
  if (left === undefined || right === undefined) {
    return false
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => jsonEquals(item, right[index]))
    )
  }
  if (isJsonObject(left) || isJsonObject(right)) {
    if (!isJsonObject(left) || !isJsonObject(right)) {
      return false
    }
    const leftKeys = Object.keys(left)
    return (
      leftKeys.length === Object.keys(right).length &&
      leftKeys.every((key) => Object.hasOwn(right, key) && jsonEquals(left[key], right[key]))
    )
  }
  return false
}

function isOperatorCondition(condition: JsonObject): boolean {
  return Object.keys(condition).some((key) => key.startsWith('$'))
}

function matchesIn(value: JsonValue | undefined, expected: JsonValue[]): boolean {
  if (expected.some((item) => jsonEquals(value, item))) {
    return true
  }
  return Array.isArray(value) && value.some((item) => expected.some((candidate) => jsonEquals(item, candidate)))
}

function matchesCondition(value: JsonValue | undefined, condition: JsonValue): boolean {
  if (!isJsonObject(condition) || !isOperatorCondition(condition)) {
    return jsonEquals(value, condition)
  }

  return Object.entries(condition).every(([operator, expected]) => {
    switch (operator) {
      case '$eq':
        return jsonEquals(value, expected)
      case '$ne':
        return !jsonEquals(value, expected)
      case '$gt':
        return typeof value === 'number' && typeof expected === 'number' && value > expected
      case '$gte':
        return typeof value === 'number' && typeof expected === 'number' && value >= expected
      case '$lt':
        return typeof value === 'number' && typeof expected === 'number' && value < expected
      case '$lte':
        return typeof value === 'number' && typeof expected === 'number' && value <= expected
      case '$in':
        return Array.isArray(expected) && matchesIn(value, expected)
      case '$nin':
        return Array.isArray(expected) && !matchesIn(value, expected)
      case '$exists':
        if (typeof expected !== 'boolean') {
          throw new Error('$exists attend un booléen')
        }
        return (value !== undefined) === expected
      case '$contains':
        return Array.isArray(value) && value.some((item) => jsonEquals(item, expected))
      case '$regex': {
        if (typeof expected !== 'string' || typeof value !== 'string') {
          return false
        }
        try {
          return new RegExp(expected, 'i').test(value)
        } catch {
          throw new Error(`Regex invalide : ${expected}`)
        }
      }
      default:
        throw new Error(`Opérateur non pris en charge : ${operator}`)
    }
  })
}

export function matchesDocument(document: JsonObject, filter: JsonObject): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === '$or' && Array.isArray(condition)) {
      return condition.some((item) => isJsonObject(item) && matchesDocument(document, item))
    }
    if (key === '$and' && Array.isArray(condition)) {
      return condition.every((item) => isJsonObject(item) && matchesDocument(document, item))
    }
    return matchesCondition(getPath(document, key), condition)
  })
}

function compareValues(left: JsonValue | undefined, right: JsonValue | undefined): number {
  if (left === undefined && right === undefined) {
    return 0
  }
  if (left === undefined) {
    return 1
  }
  if (right === undefined) {
    return -1
  }
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right
  }
  return String(left).localeCompare(String(right))
}

export function sortDocuments(documents: JsonObject[], sort: JsonObject): JsonObject[] {
  const entries = Object.entries(sort)

  for (const [, direction] of entries) {
    if (direction !== 1 && direction !== -1) {
      throw new Error('Le tri accepte uniquement les valeurs 1 (ascendant) ou -1 (descendant)')
    }
  }

  if (entries.length === 0) {
    return documents
  }

  return [...documents].sort((left, right) => {
    for (const [path, direction] of entries) {
      const result = compareValues(getPath(left, path), getPath(right, path))
      if (result !== 0) {
        return direction === 1 ? result : -result
      }
    }
    return 0
  })
}

export function applyQuery(documents: JsonObject[], input: QueryInput): DocumentPage {
  const query = normalizeQuery(input)
  const filter = parseJsonObject(query.filter, 'Filtre')
  const sort = parseJsonObject(query.sort, 'Tri')

  const filtered = documents.filter((document) => matchesDocument(document, filter))
  const sorted = sortDocuments(filtered, sort)

  return {
    documents: sorted.slice(query.skip, query.skip + query.limit),
    total: filtered.length,
    skip: query.skip,
    limit: query.limit,
  }
}

export function prettyJson(value: JsonValue): string {
  return JSON.stringify(value, null, 2)
}
