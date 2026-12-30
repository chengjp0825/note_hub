import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
import { assertKeys, assertObject, fail, flatId, requiredString, stringArray } from './question-bank-validation.mjs'

const taxonomyKeys = new Set([
  'version', 'topics', 'tags', 'hardware_modules', 'design_stages', 'interview_roles', 'depths', 'clusters'
])
const tagKeys = new Set(['slug', 'label'])
const topicKeys = new Set(['tags'])
const depthValues = new Set(['L1', 'L2', 'L3'])

export function loadTaxonomy(repoRoot) {
  const file = path.join(repoRoot, 'content/question-bank-taxonomy.yaml')
  const lock = path.join(repoRoot, 'content/question-bank-taxonomy.sha256')
  // 在 YAML 判重前统一键类型，避免 1 和 "1" 转成对象后互相覆盖。
  const taxonomy = parse(fs.readFileSync(file, 'utf8'), { stringKeys: true })
  const validated = validateTaxonomy(taxonomy, file)

  // 统计展示依赖词表顺序。保留解析后的顺序，忽略 YAML 注释和排版。
  const fingerprint = createHash('sha256').update(JSON.stringify(taxonomy)).digest('hex')
  if (fs.readFileSync(lock, 'utf8').trim() !== fingerprint) {
    fail(file, `review taxonomy changes before updating ${path.basename(lock)}. Candidate SHA-256: ${fingerprint}`)
  }
  return validated
}

// 分类原文会直接输出，不能只在索引中去掉首尾空白。
function strictString(value, field, file) {
  if (requiredString(value, field, file) !== value) fail(file, `${field} must not have surrounding whitespace`)
  return value
}

function identifiers(value, field, file, allowedValues) {
  const items = stringArray(value, field, file, { allowedValues })
  if (items.some((item, index) => item !== value[index])) fail(file, `${field} must not have surrounding whitespace`)
  if (items.some((item) => !flatId.test(item))) fail(file, `${field} must contain kebab-case identifiers`)
  return new Set(items)
}

export function validateTaxonomy(taxonomy, file) {
  assertKeys(taxonomy, taxonomyKeys, taxonomyKeys, 'taxonomy', file)
  if (taxonomy.version !== 2) fail(file, 'version must be 2')
  assertObject(taxonomy.topics, 'topics', file)
  if (!Object.keys(taxonomy.topics).length) fail(file, 'topics must not be empty')
  if (!Array.isArray(taxonomy.tags) || !taxonomy.tags.length) fail(file, 'tags must be a non-empty array')

  const tagBySlug = new Map()
  const slugByLabel = new Map()
  for (const entry of taxonomy.tags) {
    assertKeys(entry, tagKeys, tagKeys, 'tag', file)
    const slug = strictString(entry.slug, 'tags[].slug', file)
    const label = strictString(entry.label, 'tags[].label', file)
    if (!flatId.test(slug) || tagBySlug.has(slug)) fail(file, `invalid or duplicate tag slug: ${slug}`)
    if (slugByLabel.has(label)) fail(file, `duplicate tag label: ${label}`)
    tagBySlug.set(slug, { slug, label })
    slugByLabel.set(label, slug)
  }

  const topicTags = new Map()
  const unassigned = new Set(tagBySlug.keys())
  for (const [topic, value] of Object.entries(taxonomy.topics)) {
    strictString(topic, 'topic name', file)
    assertKeys(value, topicKeys, topicKeys, `topics.${topic}`, file)
    const slugs = identifiers(value.tags, `topics.${topic}.tags`, file, tagBySlug)
    topicTags.set(topic, slugs)
    for (const slug of slugs) unassigned.delete(slug)
  }
  if (unassigned.size) fail(file, `tags not assigned to any topic: ${[...unassigned].join(', ')}`)

  const modules = identifiers(taxonomy.hardware_modules, 'hardware_modules', file)
  const stages = identifiers(taxonomy.design_stages, 'design_stages', file)
  const roles = identifiers(taxonomy.interview_roles, 'interview_roles', file)
  const clusters = identifiers(taxonomy.clusters, 'clusters', file)
  const depths = new Set(stringArray(taxonomy.depths, 'depths', file))
  if (depths.size !== depthValues.size || taxonomy.depths.some((depth) => !depthValues.has(depth))) {
    fail(file, 'depths must contain L1, L2, and L3')
  }
  return { taxonomy, tagBySlug, slugByLabel, topicTags, modules, stages, roles, depths, clusters }
}
