import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { parse, stringify } from 'yaml'
import { readQuestionBankInput } from '../../scripts/question-bank-input.mjs'
import { approved, readSourceReview, verifyIds, verifySources } from './review.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const script = path.join(root, 'scripts/build-question-bank.mjs')
const config = new URL('../../docs/.vitepress/lib/question-bank-config-data.mjs', import.meta.url)
const companiesLoader = new URL('../../docs/question-companies.data.mts', import.meta.url)

test('正式题和别名与独立清单相符，索引和源文件同时漏题也应失败', () => {
  const { questions, aliases } = readQuestionBankInput()
  verifyIds(questions.map(q => q.id), '源题库')
  assert.equal(aliases.get('allwinner-power-sequence-010'), 'nova-power-test-015')
  assert.equal(aliases.get('nova-low-voltage-ripple-017'), 'nova-ripple-spec-016')
  assert.throws(() => verifyIds(approved.slice(1), '漏题'), /清单不符/)
  assert.throws(() => verifyIds([...approved, approved[0]], '重复'), /清单不符/)
})

test('复核清单涵盖全部原档，题单、机构来源和变更的历史关联不能冒充已核面经', () => {
  const { sources, review } = readSourceReview()
  verifySources(sources, review)
  const change = (file, edit) => {
    const copy = structuredClone(sources)
    edit(copy.get(file))
    return () => verifySources(copy, review)
  }
  const current = 'hisilicon-board-development.yaml'
  assert.throws(change(current, s => { s.source_type = '培训机构题集' }), /本人经历/)
  assert.throws(change(current, s => { s.url = null }), /本人经历/)
  assert.throws(change(current, s => { s.round = '一面' }), /原问或关联/)
  assert.throws(change(current, s => { s.year = 2025 }), /原问或关联/)
  assert.throws(change(current, s => { s.questions[0].raw_question += '追问' }), /原问或关联/)
  assert.throws(change('cvte-hardware-components.yaml', s => { s.source_type = '个人面经' }), /来源状态/)
  assert.throws(change(current, s => { s.url += '0' }), /原问或关联/)
  assert.throws(change('nova-hardware-round1.yaml', s => { s.questions[2].question_bank_ids = [] }), /原问或关联/)
  assert.throws(change('allwinner-hardware-round1.yaml', s => {
    s.questions.find(q => q.probe_ids?.length && !q.question_bank_ids.length).probe_ids = []
  }), /原问或关联/)
  assert.throws(change('innosilicon-fpga.yaml', s => {
    s.questions.find(q => q.question_bank_ids.length > 1).question_bank_ids.pop()
  }), /原问或关联/)
  sources.delete(current)
  assert.throws(() => verifySources(sources, review), /一一对应/)
})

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

  function run(status, args = [script], directory = cwd) {
    const result = spawnSync(process.execPath, args, { cwd: directory, encoding: 'utf8' })
    assert.ifError(result.error)
    assert.equal(result.status, status, result.stderr || result.stdout)
    return result
  }

  // 子测试串行复用副本，每次都恢复原文，避免一个负例影响后续校验。
  function reject(name, targets, mutate, reason, commands = [[script]]) {
    return t.test(name, (subtest) => {
      for (const { file, source, data } of targets) {
        const dest = path.join(cwd, file)
        subtest.after(() => fs.writeFileSync(dest, source))
        const copy = structuredClone(data)
        mutate(copy)
        fs.writeFileSync(dest, stringify(copy, { lineWidth: 0 }))
      }
      for (const args of commands) {
        const lines = run(1, args).stderr.split(/\r?\n/)
        assert.ok(lines.includes(`Error: [question-bank] ${reason}`), lines.join('\n'))
      }
    })
  }

  const questions = records('question-bank')
  const [first, second] = questions
  const statsArgs = ['--input-type=module', '-e',
    `import { readQuestionBankStats } from '${config.href}'; console.log(JSON.stringify(readQuestionBankStats()))`]
  const companyArgs = ['--experimental-strip-types', '--input-type=module', '-e',
    `import loader from '${companiesLoader.href}'; console.log(JSON.stringify(await loader.load()))`]
  const interview = questions.find(q => q.data.companies.length === 1)
  const shared = questions.find(q => q.data.companies.length > 1)
  // 此时副本还没有索引，侧栏的回退读取也必须执行相同的来源校验。
  const both = [statsArgs, [script]]
  const evidence = records('question-bank-raw').filter(({ data }) =>
    data.questions.some(item => item.question_bank_ids.includes(interview.data.id)))
  await reject('缺省来源的旧题也必须有原始面经', evidence, raw => {
    for (const item of raw.questions) {
      item.question_bank_ids = item.question_bank_ids.filter(id => id !== interview.data.id)
    }
  }, `${interview.file}: must have at least one matching raw question source`, both)
  await reject('拒绝未知来源类别', [interview], q => { q.origin = 'other' },
    `${interview.file}: origin must be interview, foundation or scenario`, both)
  await reject('面经题不能多报公司', [interview], q => { q.companies.push('无对应面经的公司') },
    `${interview.file}: companies must match raw source companies`, both)
  await reject('面经题不能漏报公司', [shared], q => { q.companies.pop() },
    `${shared.file}: companies must match raw source companies`, both)
  await reject('岗位基础题不能挂靠公司', [interview], q => {
    q.origin = 'foundation'
    q.basis = '课内练习'
  }, `${interview.file}: foundation questions must have empty companies`, both)
  await reject('工程场景题不能冒用原始面经', [interview], q => {
    q.origin = 'scenario'
    q.basis = '模拟故障'
    q.companies = []
  }, `${interview.file}: scenario questions cannot have raw sources`, both)
  await t.test('无原始面经的编写题必须写明依据', subtest => {
    const id = 'fixture-missing-basis'
    const file = `content/question-bank/${id}.yaml`
    const question = {
      ...interview.data, id, origin: 'foundation', basis: '  ', companies: [], aliases: undefined,
      question: '测试编题依据缺失时的处理', cluster: null
    }
    const dest = path.join(cwd, file)
    fs.writeFileSync(dest, stringify(question), { flag: 'wx' })
    subtest.after(() => fs.unlinkSync(dest))
    for (const args of both) {
      assert.ok(run(1, args).stderr.includes(`${file}: foundation questions must have a non-empty basis`))
    }
  })
  await t.test('混合题库的岗位、专题和公司统计相互独立', subtest => {
    const mixed = workspace(subtest)
    copyContent(path.join(root, 'content'), path.join(mixed, 'content'))
    const original = JSON.parse(run(0, statsArgs, mixed).stdout)
    const added = [
      ['foundation', 'fpga', 'FPGA 逻辑设计', 'rtl-design'],
      ['scenario', 'embedded-linux', '嵌入式 Linux', 'linux-driver']
    ]
    for (const [origin, role, topic, tag] of added) {
      const q = {
        id: 'fixture-' + origin, origin, basis: '测试用例 ' + origin,
        question: '测试问题 ' + origin, roles: [role], companies: [], topic, tagSlugs: [tag],
        answers: { [role]: '## 作答要点\n- 确认输入条件\n- 比较观测结果\n- 检查边界情况' },
        hardware_modules: [], design_stages: ['rtl-fw'], interview_role: 'principle', depth: 'L1', cluster: null
      }
      fs.writeFileSync(path.join(mixed, 'content/question-bank', q.id + '.yaml'), stringify(q), { flag: 'wx' })
    }
    const stats = JSON.parse(run(0, statsArgs, mixed).stdout)
    assert.equal(stats.totalQuestions, original.totalQuestions + 2)
    assert.deepEqual(stats.companies, original.companies)
    run(0, [script], mixed)
    const index = JSON.parse(fs.readFileSync(path.join(mixed, 'docs/.vitepress/generated/question-bank/index.json'), 'utf8'))
    assert.deepEqual(index.stats, stats)
    for (const [origin, role, topic, tag] of added) {
      const q = index.questions.find(q => q.id === 'fixture-' + origin)
      assert.equal(q.origin, origin)
      assert.equal(q.basis, '测试用例 ' + origin)
      assert.deepEqual(q.companies, [])
      assert.deepEqual(q.sources, [])
      for (const [key, field, value] of [['topics', 'name', topic], ['roles', 'name', role], ['tags', 'slug', tag]]) {
        const previous = original[key].find(s => s[field] === value)?.count ?? 0
        assert.equal(stats[key].find(s => s[field] === value).count, previous + 1)
      }
    }
    assert.ok(stats.topics.every(t => t.count > 0))
    assert.ok(stats.tags.every(t => t.count > 0))
    const companyStats = JSON.parse(run(0, companyArgs, mixed).stdout)
    assert.deepEqual(companyStats.companies, original.companies)
    const interviews = questions.filter(q => q.data.companies.length)
    assert.equal(companyStats.totalQuestions, interviews.length)
    assert.equal(companyStats.roleCount, new Set(interviews.flatMap(q => q.data.roles)).size)
  })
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
    const companyPage = run(0, companyArgs)
    const interviews = questions.filter(q => q.data.companies.length)
    assert.deepEqual(JSON.parse(companyPage.stdout), {
      companies: sourceStats.companies.map(({ name, count }) => ({ name, count })),
      roleCount: new Set(interviews.flatMap(q => q.data.roles)).size,
      totalQuestions: interviews.length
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
