import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createTask, inspectWorkspace, taskEnv } from './workspace.mjs'

async function run(args) {
  const worker = args[0] === '--worker' || process.env.NOTEHUB_WORKER === '1'
  if (args[0] === '--worker') args.shift()
  if (!args.length) throw new Error('用法：npm run workspace:run -- [--worker] <命令> [参数...]')
  const task = createTask({ worker })
  try {
    const env = taskEnv(task.dir)
    if (worker) env.NOTEHUB_WORKER = '1'
    const child = spawn(args[0], args.slice(1), { env, stdio: 'inherit' })
    const closed = once(child, 'close')
    try {
      if (child.pid) task.protectChild(child.pid)
    } finally {
      // 登记失败时也要等子进程结束，再释放它的目录。
      const [code, signal] = await closed
      if (signal) throw new Error(`任务因 ${signal} 退出`)
      process.exitCode = code
    }
  } finally {
    task.close()
  }
}

const [action, ...args] = process.argv.slice(2)
if (action === 'run') {
  await run(args)
} else if (['check', 'clean'].includes(action) && !args.length) {
  const clean = action === 'clean'
  const { sizes, active, removed, issues } = inspectWorkspace({ clean })
  const format = n => n < 1024 ? `${n} B` : n < 1024 ** 2
    ? `${(n / 1024).toFixed(1)} KiB` : `${(n / 1024 ** 2).toFixed(1)} MiB`
  console.log('.notehub-build', format(Object.values(sizes).reduce((a, b) => a + b, 0)))
  for (const [name, bytes] of Object.entries(sizes)) console.log(' ', name, format(bytes))
  for (const dir of active) console.log('运行中，保留', dir)
  for (const dir of removed) console.log('已清理', dir)
  for (const issue of issues) console.error(issue)
  if (issues.length) process.exitCode = 1
} else {
  throw new Error('用法：node scripts/workspace-cli.mjs check | clean | run [--worker] <命令> [参数...]')
}
