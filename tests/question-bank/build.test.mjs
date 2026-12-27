import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { parse, stringify } from 'yaml'

const root = path.resolve(import.meta.dirname, '../..')
const script = path.join(root, 'scripts/build-question-bank.mjs')
const config = new URL('../../docs/.vitepress/lib/question-bank-config-data.mjs', import.meta.url)
const companiesLoader = new URL('../../docs/question-companies.data.mts', import.meta.url)

function workspace(t) {
  const build = path.join(root, '.notehub-build')
  fs.mkdirSync(build, { recursive: true })
  const cwd = fs.mkdtempSync(path.join(build, 'question-bank-'))
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  return cwd
}

// 负例会覆写副本，逐层检查来源并只向新建的普通文件写入内容。
function copyContent(source, dest) {
  function directory(relative) {
    const dir = path.join(source, relative)
    assert.ok(fs.lstatSync(dir).isDirectory(), `来源必须是非符号链接目录：${dir}`)
    fs.mkdirSync(path.join(dest, relative))
    return dir
  }
  function copy(relative) {
    const file = path.join(source, relative)
    assert.ok(fs.lstatSync(file).isFile(), `来源必须是普通文件：${file}`)
    fs.writeFileSync(path.join(dest, relative), fs.readFileSync(file), { flag: 'wx' })
  }
  directory('')
  for (const name of ['question-bank', 'question-bank-raw']) {
    for (const file of fs.readdirSync(directory(name))) {
      if (/\.ya?ml$/i.test(file)) copy(path.join(name, file))
    }
  }
  for (const file of ['question-bank-taxonomy.yaml', 'question-bank-taxonomy.sha256', 'interview-probes.yaml']) copy(file)
}

test('拒绝来源目录和 YAML 文件的符号链接', t => {
  const cwd = workspace(t)
  const source = path.join(cwd, 'source')
  const target = path.join(cwd, 'target')
  const bank = path.join(source, 'question-bank')
  fs.mkdirSync(source)
  fs.mkdirSync(target)
  const file = path.join(target, 'sample.yaml')
  fs.writeFileSync(file, 'id: sample')
  fs.symlinkSync(target, bank, 'dir')
  assert.throws(() => copyContent(source, path.join(cwd, 'dir-copy')), /来源必须是非符号链接目录/)
  fs.unlinkSync(bank)
  fs.mkdirSync(bank)
  fs.symlinkSync(file, path.join(bank, 'sample.yaml'))
  assert.throws(() => copyContent(source, path.join(cwd, 'file-copy')), /来源必须是普通文件/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'id: sample')
})

test('题库生成器', async (t) => {
  const cwd = workspace(t)
  copyContent(path.join(root, 'content'), path.join(cwd, 'content'))

  function records(directory) {
    const dir = path.join('content', directory)
    return fs.readdirSync(path.join(cwd, dir)).filter(name => /\.ya?ml$/i.test(name)).sort().map(name => {
      const file = path.join(dir, name)
      const source = fs.readFileSync(path.join(cwd, file), 'utf8')
      return { file, source, data: parse(source) }
    })
  }

  function run(status, args = [script]) {
    const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' })
    assert.ifError(result.error)
    assert.equal(result.status, status, result.stderr || result.stdout)
    return result
  }

  // 子测试串行复用副本，每次都恢复原文，避免一个负例影响后续校验。
  function reject(name, targets, mutate, reason) {
    return t.test(name, (subtest) => {
      for (const { file, source, data } of targets) {
        const dest = path.join(cwd, file)
        subtest.after(() => fs.writeFileSync(dest, source))
        const copy = structuredClone(data)
        mutate(copy)
        fs.writeFileSync(dest, stringify(copy, { lineWidth: 0 }))
      }
      const lines = run(1).stderr.split(/\r?\n/)
      assert.ok(lines.includes(`Error: [question-bank] ${reason}`), lines.join('\n'))
    })
  }

  const questions = records('question-bank')
  const [first, second] = questions
  const statsArgs = ['--input-type=module', '-e',
    `import { readQuestionBankStats } from '${config.href}'; console.log(JSON.stringify(readQuestionBankStats()))`]
  await t.test('无索引时站点统计和生成器都拒绝未审核的分类变更', subtest => {
    const file = path.join(cwd, 'content/question-bank-taxonomy.yaml')
    const source = fs.readFileSync(file, 'utf8')
    subtest.after(() => fs.writeFileSync(file, source))
    const data = parse(source, { stringKeys: true })
    data.tags[0].label += '变更'
    fs.writeFileSync(file, stringify(data))
    for (const args of [statsArgs, [script]]) {
      assert.match(run(1, args).stderr, /Candidate SHA-256: [a-f0-9]{64}/)
    }
  })
  await t.test('生成索引、追问和关联的答案分片', subtest => {
    const file = path.join(cwd, first.file)
    subtest.after(() => fs.writeFileSync(file, first.source))
    const input = structuredClone(first.data)
    const role = input.roles[0]
    input.answers[role] = input.answers[role].replace(/^- /gm, '-   ') + '\n'
    fs.writeFileSync(file, stringify(input, { lineWidth: 0 }))
    const sourceStats = JSON.parse(run(0, statsArgs).stdout)
    run(0)
    const read = file => JSON.parse(fs.readFileSync(path.join(cwd, file), 'utf8'))
    const index = read('docs/.vitepress/generated/question-bank/index.json')
    assert.deepEqual(index.stats, sourceStats)
    // 直接运行公司的构建期加载器，防止将题目、来源或无关统计一起打进介绍页。
    const companyPage = run(0, ['--experimental-strip-types', '--input-type=module', '-e',
      `import loader from '${companiesLoader.href}'; console.log(JSON.stringify(await loader.load()))`])
    assert.deepEqual(JSON.parse(companyPage.stdout), {
      companies: sourceStats.companies.map(({ name, count }) => ({ name, count })),
      roleCount: sourceStats.roles.length,
      totalQuestions: questions.length
    })
    assert.deepEqual(index.questions.map(q => q.id).sort(), questions.map(q => q.data.id).sort())
    assert.ok(read('docs/.vitepress/generated/question-bank/probes.json').probes.length > 0)
    const { id, shard } = index.questions.find(q => q.id === first.data.id)
    const detail = read(`docs/public/generated/question-bank/details-${String(shard).padStart(2, '0')}.json`)
    assert.equal(detail.contentVersion, index.contentVersion)
    const expected = Object.fromEntries(Object.entries(input.answers).map(([key, answer]) => [
      key, answer.trim().split(/\r?\n/).map(line => line.replace(/^-\s+/, '- ').trimEnd()).join('\n')
    ]))
    assert.deepEqual(detail.questions[id].answers, expected)
  })

  await reject('拒绝未知字段', [first], q => { q.unexpected = true },
    `${first.file}: question contains unknown fields: unexpected`)
  await reject('拒绝重复题干', [second], q => { q.question = first.data.question },
    `${second.file}: question duplicates ${first.file}`)
  await reject('拒绝未注册主题', [first], q => { q.topic = 'unknown-topic' },
    `${first.file}: topic must exist in the controlled taxonomy`)
  await reject('拒绝缺少角色答案', [first], q => { delete q.answers[q.roles[0]] },
    `${first.file}: answers keys must exactly match roles`)

  const linked = item => item.question_bank_ids?.length
  const raw = records('question-bank-raw').find(record => record.data.questions.some(linked))
  await reject('拒绝原始记录引用不存在的题目', [raw], record => {
    record.questions.find(linked).question_bank_ids[0] = 'missing-test-question'
  }, `${raw.file}: question_bank_ids references missing formal question "missing-test-question"`)

  const cluster = questions.find(q => q.data.cluster).data.cluster
  const members = questions.filter(q => q.data.cluster === cluster)
  await reject('追问簇至少保留两题', members.slice(1), q => { q.cluster = null },
    `cluster "${cluster}" has 1 question(s); at least two are required`)
})
