import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'

const dir = path.resolve('content/question-bank-raw')
const legacyTypes = new Map([
  ['整理档', '平台 UP 主整理'],
  ['题单', '公开题单（亲历待核）'],
  ['待复核', '历史面经（原帖待复核）']
])

// 只校验人工核查过的版本。离线检查无法通过作者昵称或网址判断亲历。
export function verifySources(sources, { firsthand, legacy }) {
  const names = [...Object.keys(firsthand), ...Object.keys(legacy)]
  if (new Set(names).size !== names.length || names.length !== sources.size) {
    throw new Error('原档和复核清单不一一对应')
  }
  for (const [file, source] of sources) {
    const personal = Object.hasOwn(firsthand, file)
    const check = personal ? firsthand[file] : legacy[file]
    if (!check || !check.evidence?.trim() || !/^\d{4}-\d\d-\d\d$/.test(check.date)) {
      throw new Error(`${file} 缺少来源复核记录`)
    }
    if (personal) {
      if (check.status !== '亲历' || source.source_type !== '个人面经' || !source.url?.startsWith('https://')) {
        throw new Error(`${file} 新面经须有本人经历和原帖链接`)
      }
    } else if (!legacyTypes.has(check.status) || legacyTypes.get(check.status) !== source.source_type ||
               (check.status === '整理档') !== (source.url === null)) {
      throw new Error(`${file} 历史档案的来源状态不符`)
    }
    if (check.via) {
      const original = new URL(source.url)
      const via = new URL(check.via)
      if (via.origin !== original.origin || via.pathname !== original.pathname) {
        throw new Error(`${file} 复核地址没有指向同一原帖`)
      }
    }
    const sha = createHash('sha256').update(JSON.stringify(source)).digest('hex')
    if (check.records !== source.questions.length || sha !== check.sha256) {
      throw new Error(`${file} 来源、原问或关联变更，请复核后再更新清单。候选 SHA-256 ${sha}`)
    }
  }
}

export function readSourceReview() {
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8')
  const sources = new Map(fs.readdirSync(dir).filter(f => /\.ya?ml$/i.test(f)).map(f => [f, parse(read(f))]))
  return { sources, review: JSON.parse(read('review.json')) }
}

// 清单由审稿时维护，不能由本次构建的输出反推。
export const approved = fs.readFileSync(new URL('./approved-ids.txt', import.meta.url), 'utf8').trim().split(/\s+/)

export function verifyIds(ids, label) {
  const actual = new Set(ids)
  const expected = new Set(approved)
  const missing = approved.filter(id => !actual.has(id))
  const extra = ids.filter(id => !expected.has(id))
  if (missing.length || extra.length || actual.size !== ids.length || expected.size !== approved.length) {
    throw new Error(`${label} 与审稿清单不符，请检查重复、缺失 [${missing}] 和新增 [${extra}]`)
  }
}
