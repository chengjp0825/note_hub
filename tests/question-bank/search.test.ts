import assert from 'node:assert/strict'
import test, { after, type TestContext } from 'node:test'
import { createServer } from 'vite'
import { createRenderer, nextTick } from 'vue'

// 替换网络数据和 Vue 模板，直接挂载实际 composable。
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [{
    name: 'test-question-index',
    load(id) {
      if (id.endsWith('/question-bank-data.ts')) return 'export const questionBankClient = {}'
      if (id.endsWith('/QuestionAnswer.vue')) return 'export default {}'
    }
  }]
})
after(() => server.close())
const { questionBankClient } = await server.ssrLoadModule('/docs/.vitepress/lib/question-bank-data.ts')
const { useQuestionBank } = await server.ssrLoadModule('/docs/.vitepress/composables/useQuestionBank.ts')
const renderer = createRenderer({
  createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null,
  nextSibling: () => null, createElement: () => ({}), createText: () => ({}),
  setText() {}, setElementText() {}, patchProp() {}
})

const index = {
  questions: ['spi', 'uart'].map(id => ({
    id, question: id, topic: 'bus', roles: [], companies: [], tags: [], tagSlugs: [],
    hardware_modules: [], cluster: null
  })),
  aliases: {}, stats: { tags: [], companies: [], topics: [] }
}

function mount(t: TestContext, Worker: Function, pending = Promise.resolve(index)) {
  const writes = t.mock.fn()
  const listen = t.mock.fn()
  const remove = t.mock.fn()
  const globals = {
    window: {
      navigator: {},
      location: new URL('https://example.org/?q=spi'),
      history: { replaceState: writes }, dispatchEvent() {},
      localStorage: { getItem: () => null, setItem() {} },
      addEventListener: listen, removeEventListener: remove
    },
    Worker
  }
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  questionBankClient.loadIndex = () => pending
  let bank: ReturnType<typeof useQuestionBank>
  const app = renderer.createApp({
    setup() {
      bank = useQuestionBank()
      return () => null
    }
  })
  app.mount({})
  return { bank, writes, listen, remove, unmount: () => app.unmount() }
}

test('索引返回前卸载，禁止写 URL、注册监听或创建 Worker', async t => {
  const pending = Promise.withResolvers<typeof index>()
  const worker = t.mock.fn()
  const { unmount, writes, listen, bank } = mount(t, worker, pending.promise)
  unmount()
  pending.resolve(index)
  await nextTick()
  assert.equal(writes.mock.callCount(), 0)
  assert.equal(listen.mock.callCount(), 0)
  assert.equal(worker.mock.callCount(), 0)
  assert.equal(bank.questions.value.length, 0)
})

test('Worker 构造失败时仍可在主线程更新筛选', async t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const { bank, unmount } = mount(t, class {
    constructor() { throw new Error('blocked') }
  })
  await Promise.resolve()
  await nextTick()
  assert.equal(warn.mock.callCount(), 1)
  assert.equal(bank.loading.value, false)
  assert.equal(bank.message.value, '')
  assert.equal(bank.items.value[0].id, 'spi')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  bank.query.value = 'uart'
  await nextTick()
  t.mock.timers.tick(120)
  assert.equal(bank.items.value[0].id, 'uart')
  unmount()
})

function mountWithWorker(t: TestContext) {
  const post = t.mock.fn()
  const terminate = t.mock.fn()
  let worker!: Worker
  const mounted = mount(t, class {
    constructor() { worker = this as unknown as Worker }
    postMessage = post
    terminate = terminate
  })
  return { ...mounted, post, terminate, get worker() { return worker } }
}

test('空关键词首屏不重复检索，结构化筛选立即发送，相同结果保留列表引用', async t => {
  const mounted = mountWithWorker(t)
  window.location.href = 'https://example.org/'
  await Promise.resolve()
  await nextTick()
  const { worker, bank, post, unmount } = mounted
  const receive = worker.onmessage!.bind(worker)
  receive(new MessageEvent('message', { data: { type: 'ready' } }))
  assert.equal(post.mock.callCount(), 1)
  const initial = bank.items.value
  bank.topic.value = 'bus'
  await nextTick()
  assert.equal(post.mock.callCount(), 2)
  const { topic, requestId } = post.mock.calls[1].arguments[0]
  assert.equal(topic, 'bus')
  receive(new MessageEvent('message', { data: { type: 'results', requestId, ids: ['spi', 'uart'] } }))
  assert.equal(bank.items.value, initial)
  unmount()
})

test('连续输入合并，期间变更专题立即提交当前关键词并取消定时请求', async t => {
  const mounted = mountWithWorker(t)
  await Promise.resolve()
  await nextTick()
  const { worker, bank, post, unmount } = mounted
  t.mock.timers.enable({ apis: ['setTimeout'] })
  bank.query.value = 'ua'
  await nextTick()
  t.mock.timers.tick(40)
  bank.query.value = 'uart'
  await nextTick()
  t.mock.timers.tick(59)
  assert.equal(post.mock.callCount(), 1)
  bank.topic.value = 'bus'
  await nextTick()
  assert.equal(post.mock.callCount(), 2)
  assert.equal(post.mock.calls[1].arguments[0].query, 'uart')
  assert.equal(post.mock.calls[1].arguments[0].topic, 'bus')
  worker.onmessage!(new MessageEvent('message', { data: { type: 'ready' } }))
  t.mock.timers.tick(120)
  assert.equal(post.mock.callCount(), 2)
  unmount()
})

test('历史恢复按新筛选结果裁剪，保留页码、未知参数及锚点，离站后不改 URL', async t => {
  const mounted = mountWithWorker(t)
  await Promise.resolve()
  await nextTick()
  const { bank, writes, listen, worker, post, unmount } = mounted
  const restore = listen.mock.calls.find(call => call.arguments[0] === 'popstate')!.arguments[1]
  const receive = worker.onmessage!.bind(worker)
  receive(new MessageEvent('message', { data: { type: 'ready' } }))
  const previous = post.mock.calls.at(-1)!.arguments[0]
  assert.equal(bank.items.value.length, 1)
  window.location.href = 'https://example.org/?pageSize=1&page=2&source=kept#filters-role'
  restore()
  const request = post.mock.calls.at(-1)!.arguments[0]
  receive(new MessageEvent('message', { data: { type: 'results', requestId: request.requestId, ids: ['spi', 'uart'] } }))
  receive(new MessageEvent('message', { data: { type: 'results', requestId: previous.requestId, ids: ['spi'] } }))
  await nextTick()
  assert.equal(bank.page.value, 2)
  assert.equal(bank.pagedItems.value[0].id, 'uart')
  const url = new URL(writes.mock.calls.at(-1)!.arguments[2], window.location.href)
  assert.equal(url.searchParams.get('source'), 'kept')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.hash, '#filters-role')
  window.location.href = 'https://example.org/?q=spi&pageSize=1&page=8'
  restore()
  await nextTick()
  assert.equal(bank.page.value, 1)
  assert.doesNotMatch(writes.mock.calls.at(-1)!.arguments[2], /[?&]page=/)
  const before = writes.mock.callCount()
  window.location.href = 'https://example.org/guide?q=other'
  restore()
  await nextTick()
  assert.equal(writes.mock.callCount(), before)
  assert.equal(bank.query.value, 'spi')
  unmount()
})

test('读取失败单独提示，写入失败只在对应题显示，重试成功后恢复统计', async t => {
  const errors = t.mock.method(console, 'error', () => {})
  const { bank, unmount } = mountWithWorker(t)
  const storage = window.localStorage
  const read = t.mock.method(storage, 'getItem', () => '{')
  await Promise.resolve()
  await nextTick()
  read.mock.restore()
  const write = t.mock.method(storage, 'setItem', () => { throw new Error('quota') })
  bank.active.value = bank.questions.value[0]
  bank.rate('review')
  assert.match(bank.ratingError.value, /未保存/)
  assert.deepEqual(bank.ratings.value, {})
  bank.active.value = bank.questions.value[1]
  assert.equal(bank.ratingError.value, '')
  assert.match(bank.ratingLoadError.value, /无法读取/)
  write.mock.restore()
  bank.rate('mastered')
  assert.equal(bank.ratingLoadError.value, '')
  assert.deepEqual(bank.ratings.value, { uart: 'mastered' })
  assert.equal(errors.mock.callCount(), 2)
  unmount()
})

test('回滚导致分片消失时提示刷新，临时服务错误允许原地重试', async t => {
  const errors = t.mock.method(console, 'error', () => {})
  const { bank, unmount } = mountWithWorker(t)
  await Promise.resolve()
  await nextTick()
  bank.active.value = bank.questions.value[0]
  for (const status of [404, 503]) {
    questionBankClient.loadDetails = async () => { throw new Error(`HTTP ${status}`) }
    await bank.show()
    assert.match(bank.answerError.value, new RegExp(`HTTP ${status}`))
    assert.equal(bank.answerNeedsRefresh.value, status === 404)
    assert.equal(bank.answerLoading.value, false)
  }
  assert.equal(errors.mock.callCount(), 2)
  unmount()
})

test('运行中出错后按最新条件降级，忽略已终止 Worker 的消息', async t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const mounted = mountWithWorker(t)
  await Promise.resolve()
  await nextTick()
  const { bank, worker, post, terminate, unmount } = mounted
  const receive = worker.onmessage!.bind(worker)
  receive(new MessageEvent('message', { data: { type: 'ready' } }))
  const { requestId } = post.mock.calls[1].arguments[0]
  bank.query.value = 'uart'
  worker.onmessageerror!(new MessageEvent('messageerror'))
  receive(new MessageEvent('message', { data: { type: 'results', requestId, ids: [] } }))
  assert.equal(bank.items.value[0].id, 'uart')
  assert.equal(warn.mock.callCount(), 1)
  unmount()
  assert.equal(terminate.mock.callCount(), 1)
})

test('防抖期间丢弃旧结果，卸载时取消搜索和监听', async t => {
  const mounted = mountWithWorker(t)
  await Promise.resolve()
  await nextTick()
  const { bank, worker, post, terminate, unmount, listen, remove } = mounted
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const receive = worker.onmessage!.bind(worker)
  receive(new MessageEvent('message', { data: { type: 'ready' } }))
  const first = post.mock.calls[1].arguments[0]
  bank.query.value = 'uart'
  await nextTick()
  receive(new MessageEvent('message', { data: { type: 'results', requestId: first.requestId, ids: [] } }))
  assert.equal(bank.items.value[0].id, 'spi')
  t.mock.timers.tick(120)
  const last = post.mock.calls[2].arguments[0]
  assert.equal(last.query, 'uart')
  receive(new MessageEvent('message', { data: { type: 'results', requestId: last.requestId, ids: ['uart'] } }))
  assert.equal(bank.items.value[0].id, 'uart')
  bank.query.value = ''
  await nextTick()
  unmount()
  t.mock.timers.tick(120)
  assert.equal(post.mock.callCount(), 3)
  assert.equal(terminate.mock.callCount(), 1)
  assert.equal(worker.onmessage, null)
  for (const { arguments: [name, handler] } of listen.mock.calls) {
    assert.ok(remove.mock.calls.some(call => call.arguments[0] === name && call.arguments[1] === handler), name)
  }
})
