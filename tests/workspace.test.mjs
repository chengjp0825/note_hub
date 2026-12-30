import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createTask, inspectWorkspace, taskEnv, testDirectory } from '../scripts/workspace.mjs'

// 连命令入口也放在独立副本里，清理测试不能触碰开发者正在使用的目录。
function fixture(t) {
  const cwd = testDirectory(t)
  const base = path.join(cwd, '.notehub-build')
  fs.mkdirSync(path.join(cwd, 'scripts'))
  for (const name of ['workspace.mjs', 'workspace-cli.mjs']) {
    fs.copyFileSync(new URL('../scripts/' + name, import.meta.url), path.join(cwd, 'scripts', name))
  }
  function node(status, ...args) {
    const result = spawnSync(process.execPath, args, {
      cwd, encoding: 'utf8', env: { ...taskEnv(cwd), NOTEHUB_WORKER: '0' }
    })
    assert.ifError(result.error)
    assert.equal(result.status, status, result.stderr || result.stdout)
    return result.stdout + result.stderr
  }
  const cli = (status, ...args) => node(status, 'scripts/workspace-cli.mjs', ...args)
  return { base, cli, node }
}

test('检查不创建目录，命令退出时释放主任务和 worker 的临时文件并透传失败', t => {
  const { base, cli } = fixture(t)
  assert.match(cli(0, 'check'), /0 B/)
  assert.ok(!fs.existsSync(base))
  assert.match(cli(1, 'run', path.join(base, 'missing-command')), /ENOENT/)
  assert.deepEqual(fs.readdirSync(path.join(base, 'runtime')), [])
  for (const [flags, code, group] of [[[], 0, 'main'], [['--worker'], 7, 'workers']]) {
    const output = cli(code, 'run', ...flags, process.execPath, '-e', `
      const dir = require('node:os').tmpdir()
      require('node:assert/strict').equal(dir, process.env.NOTEHUB_TASK_DIR)
      require('node:fs').writeFileSync(dir + '/test.log', 'test')
      console.log(dir)
      process.exitCode = ${code}
    `)
    assert.equal(path.dirname(output.trim()), path.join(base, 'runtime', group))
    assert.deepEqual(fs.readdirSync(path.join(base, 'runtime')), [])
  }
})

test('清理跳过并行任务，仅移除已退出进程的残留，重复执行无副作用', t => {
  const { base, cli, node } = fixture(t)
  const main = createTask({ base, worker: false })
  const worker = createTask({ base, worker: true })
  const other = createTask({ base, worker: true })
  assert.notEqual(worker.dir, other.dir)
  for (const { dir } of [main, worker, other]) fs.writeFileSync(path.join(dir, 'in-use'), 'active')
  const abandoned = node(0, '--input-type=module', '-e', `
    import { createTask } from './scripts/workspace.mjs'
    console.log(createTask({ worker: true }).dir)
  `).trim()
  const ref = path.join(base, 'references')
  fs.mkdirSync(ref)
  fs.writeFileSync(path.join(ref, 'source'), 'original')
  fs.symlinkSync(ref, path.join(abandoned, 'linked'), 'dir')
  const tools = path.join(base, 'tools')
  fs.mkdirSync(tools)
  fs.writeFileSync(path.join(tools, 'current'), 'tool')
  assert.match(cli(1, 'check'), /任务已退出/)
  assert.ok(fs.existsSync(abandoned))
  assert.match(cli(0, 'clean'), /已清理/)
  assert.ok(!fs.existsSync(abandoned))
  assert.doesNotMatch(cli(0, 'clean'), /已清理/)
  assert.equal(fs.readFileSync(path.join(ref, 'source'), 'utf8'), 'original')
  assert.equal(fs.readFileSync(path.join(tools, 'current'), 'utf8'), 'tool')
  const { sizes, active } = inspectWorkspace({ base })
  assert.equal(active.length, 3)
  assert.ok(sizes.runtime > 0 && sizes.references > 0 && sizes.tools > 0)
  for (const task of [worker, other, main]) {
    assert.equal(fs.readFileSync(path.join(task.dir, 'in-use'), 'utf8'), 'active')
    task.close()
  }
  assert.deepEqual(fs.readdirSync(path.join(base, 'runtime')), [])
})

test('入口进程已退出时，登记的进程仍然活跃就不能清理', t => {
  const { cli, node } = fixture(t)
  const dir = node(0, '--input-type=module', '-e', `
    import { createTask } from './scripts/workspace.mjs'
    const task = createTask()
    task.protectChild(process.ppid)
    console.log(task.dir)
  `).trim()
  assert.match(cli(0, 'clean'), /运行中/)
  assert.ok(fs.existsSync(dir))
  fs.renameSync(path.join(dir, '.child-' + process.pid), path.join(dir, '.child-bad'))
  assert.match(cli(1, 'clean'), /无法确认归属/)
  assert.ok(fs.existsSync(dir))
})

test('拒绝历史目录、散落文件、未知任务和无法核实的进程空间', t => {
  const { base, cli } = fixture(t)
  const parent = path.join(base, 'runtime', 'workers')
  fs.mkdirSync(parent, { recursive: true })
  fs.mkdirSync(path.join(base, 'phase3'))
  fs.writeFileSync(path.join(base, 'test.log'), 'data')
  fs.mkdirSync(path.join(base, 'runtime', 'cache'))
  fs.mkdirSync(path.join(parent, 'manual'))
  fs.mkdirSync(path.join(parent, 'unknown-123456-AbCdEf'))
  for (const command of ['check', 'clean', 'check']) {
    const output = cli(1, command)
    for (const name of ['phase3', 'test.log', 'cache', 'manual', 'unknown-123456-AbCdEf']) {
      assert.ok(output.includes(name), output)
    }
  }
})

test('拒绝由符号链接替换的根目录、运行目录和任务容器', t => {
  const { base } = fixture(t)
  const outside = path.join(path.dirname(base), 'outside')
  fs.mkdirSync(outside)
  for (const dir of [base, path.join(base, 'runtime'), path.join(base, 'runtime', 'main')]) {
    fs.symlinkSync(outside, dir, 'dir')
    assert.throws(() => createTask({ base, worker: false }), /符号链接/)
    assert.throws(() => inspectWorkspace({ base, clean: true }), /符号链接/)
    assert.deepEqual(fs.readdirSync(outside), [])
    fs.unlinkSync(dir)
    fs.mkdirSync(dir)
  }
})
