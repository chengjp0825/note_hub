import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, relative, resolve, sep } from 'node:path'
import { createTask, taskEnv } from '../../scripts/workspace.mjs'

const { chromium } = createRequire(resolve(process.env.NOTEHUB_BROWSER_TOOLS || '.notehub-build/tools', 'package.json'))('playwright-core')
const root = resolve(process.env.NOTEHUB_DIST || 'docs/.vitepress/dist')
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
}
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''))
  if (!file.startsWith(root + sep)) return res.writeHead(403).end()
  try {
    const data = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(data)
  } catch (error) {
    if (error.code === 'ENOENT') return res.writeHead(404).end()
    console.error(error)
    res.writeHead(500).end()
  }
})

export async function withQuestionBankBrowser(run) {
  const task = createTask()
  const original = process.env.TMPDIR
  process.env.TMPDIR = task.dir
  try {
    await runBrowser(run, task.dir)
  } finally {
    if (original === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = original
    task.close()
  }
}

async function runBrowser(run, dir) {
  let browser
  const errors = []
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const bank = `http://127.0.0.1:${server.address().port}/question-bank/`
    // Playwright 配置目录用绝对路径，Chrome 的 Unix 套接字用同一目录的短相对路径。
    const env = taskEnv(dir)
    if (process.platform === 'linux') env.TMPDIR = relative(process.cwd(), dir)
    browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true, env })
    await run({ browser, bank, errors, dir })
  } finally {
    try {
      await browser?.close()
    } finally {
      await new Promise(resolve => server.close(resolve))
      if (errors.length) throw new AggregateError(errors, '题库页面发生未捕获异常')
    }
  }
}
