import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../.notehub-build')
const sections = ['tools', 'references', 'runtime']
const groups = ['main', 'workers']

// 不同沙箱可以共享工作树，但不一定能看到彼此的进程。
const namespace = process.platform === 'linux' ? fs.statSync('/proc/self/ns/pid').ino.toString(36) : 'host'

function directory(dir, create = false) {
  if (create) {
    try {
      fs.mkdirSync(dir)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (stat && !stat.isDirectory()) throw new Error(`要求真实目录，拒绝文件或符号链接：${dir}`)
  return !!stat
}

// 只移除空容器，并行任务可能先一步移走它或正在使用它。
function prune(dir) {
  try {
    fs.rmdirSync(dir)
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error
  }
}

export function createTask({ base = root, worker = process.env.NOTEHUB_WORKER === '1' } = {}) {
  const runtime = path.join(base, 'runtime')
  const parent = path.join(runtime, worker ? 'workers' : 'main')
  // 创建时就带上进程身份，避免先建目录后写标记期间被并行清理。
  let dir
  for (let attempt = 0; !dir; attempt++) {
    try {
      directory(base, true)
      directory(runtime, true)
      if (directory(parent, true)) dir = fs.mkdtempSync(path.join(parent, `${namespace}-${process.pid}-`))
    } catch (error) {
      if (error.code !== 'ENOENT' || attempt >= 4) throw error
    }
    if (!dir && attempt >= 4) throw new Error(`无法创建任务目录：${parent}`)
  }
  return {
    dir,
    // 入口进程若被强制结束，仍在执行的前台子进程也要受到保护。
    protectChild(pid) {
      if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('无效的子进程 PID')
      fs.writeFileSync(path.join(dir, `.child-${pid}`), '', { flag: 'wx' })
    },
    close() {
      if (directory(base) && directory(runtime) && directory(parent) && directory(dir)) {
        fs.rmSync(dir, { recursive: true })
        prune(parent)
      }
    }
  }
}

export function testDirectory(t) {
  const task = createTask()
  t.after(task.close)
  return task.dir
}

export function taskEnv(dir) {
  return { ...process.env, NOTEHUB_TASK_DIR: dir, TMPDIR: dir, TMP: dir, TEMP: dir }
}

function running(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    if (error.code === 'EPERM') return true
    throw error
  }
}

function taskState(dir) {
  const match = /^([a-z0-9]+)-([1-9]\d{0,9})-[a-zA-Z0-9]{6}$/.exec(path.basename(dir))
  if (!match || match[1] !== namespace || Number(match[2]) > 2147483647) return 'unknown'
  if (running(Number(match[2]))) return 'active'
  for (const name of entries(dir)) {
    if (!name.startsWith('.child-')) continue
    const pid = name.slice('.child-'.length)
    if (!/^[1-9]\d{0,9}$/.test(pid) || Number(pid) > 2147483647) return 'unknown'
    if (running(Number(pid))) return 'active'
  }
  return 'stale'
}

// 统计时不跟随链接，包含工具目录中 npm 创建的 .bin 链接。
function size(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return 0
  const bytes = stat.blocks === undefined ? stat.size : stat.blocks * 512
  if (!stat.isDirectory()) return bytes
  const names = entries(file)
  return names.reduce((total, name) => total + size(path.join(file, name)), names.length ? bytes : 0)
}

function entries(dir) {
  try {
    return fs.readdirSync(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

function inspectRuntime(runtime, clean, report) {
  for (const group of entries(runtime)) {
    if (!groups.includes(group)) {
      report.issues.push(`未知临时文件或目录 runtime/${group}`)
      continue
    }
    const parent = path.join(runtime, group)
    if (!directory(parent)) continue
    const ids = entries(parent)
    if (!clean && !ids.length) report.issues.push(`空任务目录 runtime/${group}，运行 npm run clean 清理`)
    for (const id of ids) {
      const dir = path.join(parent, id)
      const label = `runtime/${group}/${id}`
      if (!directory(dir)) continue
      const state = taskState(dir)
      if (state === 'unknown') {
        report.issues.push(`无法确认归属，已保留 ${label}`)
      } else if (state === 'active') {
        report.active.push(label)
      } else if (clean) {
        fs.rmSync(dir, { recursive: true, force: true })
        report.removed.push(label)
      } else {
        report.issues.push(`任务已退出，运行 npm run clean 清理 ${label}`)
      }
    }
    if (clean) prune(parent)
  }
}

export function inspectWorkspace({ base = root, clean = false } = {}) {
  const report = { sizes: {}, active: [], removed: [], issues: [] }
  if (!directory(base)) return report
  for (const name of entries(base)) {
    const dir = path.join(base, name)
    if (!sections.includes(name)) {
      report.issues.push(`根目录不允许 ${name}`)
    } else if (directory(dir) && name === 'runtime') {
      inspectRuntime(dir, clean, report)
    }
    report.sizes[name] = size(dir)
  }
  return report
}
