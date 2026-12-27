import path from 'node:path'

const repoRoot = process.cwd()
const flatId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const fail = (file, message) => {
  throw new Error(`[question-bank] ${path.relative(repoRoot, file)}: ${message}`)
}

function assertObject(value, label, file) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(file, `${label} must be an object`)
}

function assertKeys(value, required, allowed, label, file) {
  assertObject(value, label, file)
  const missing = [...required].filter((key) => !Object.hasOwn(value, key))
  const unknown = Object.keys(value).filter((key) => !allowed.has(key))
  if (missing.length) fail(file, `${label} is missing required fields: ${missing.join(', ')}`)
  if (unknown.length) fail(file, `${label} contains unknown fields: ${unknown.join(', ')}`)
}

function requiredString(value, field, file) {
  if (typeof value !== 'string' || !value.trim()) fail(file, `${field} must be a non-empty string`)
  return value.trim()
}

function stringArray(value, field, file, { allowEmpty = false, allowedValues } = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    fail(file, `${field} must be ${allowEmpty ? 'an' : 'a non-empty'} array`)
  }
  if (value.some((item) => typeof item !== 'string' || !item.trim())) fail(file, `${field} must contain non-empty strings`)
  const normalized = value.map((item) => item.trim())
  if (new Set(normalized).size !== normalized.length) fail(file, `${field} must not contain duplicates`)
  if (allowedValues) {
    const invalid = normalized.filter((item) => !allowedValues.has(item))
    if (invalid.length) fail(file, `${field} contains unsupported values: ${invalid.join(', ')}`)
  }
  return normalized
}

export { fail, assertObject, assertKeys, requiredString, stringArray, flatId }
