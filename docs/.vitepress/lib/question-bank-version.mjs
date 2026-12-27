// 只剔除产物顶层版本，保留答案等所有嵌套内容，便于构建后重新计算。
export function computeContentVersion(index, shards, hash) {
  for (const { contentVersion, ...payload } of [index, ...shards]) {
    hash.update(JSON.stringify(payload))
  }
  return hash.digest('hex')
}

export function requireContentVersion(payload, expected) {
  const version = payload?.contentVersion
  if (typeof version !== 'string' || !version.trim() ||
      (expected !== undefined && version !== expected)) {
    throw Object.assign(new Error('题库内容版本缺失或不一致'), {
      code: 'QUESTION_BANK_VERSION_MISMATCH'
    })
  }
  return version
}

export async function fetchQuestionDetail(url, index, request = fetch) {
  const version = requireContentVersion(index)
  const response = await request(`${url}?v=${encodeURIComponent(version)}`)
  if (!response.ok) {
    throw new Error(`Failed to load question detail shard ${url}: HTTP ${response.status}`)
  }
  const payload = await response.json()
  requireContentVersion(payload, version)
  return payload
}
