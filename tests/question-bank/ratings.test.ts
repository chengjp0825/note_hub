import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { effectScope, shallowRef } from 'vue'
import { useQuestionRatings } from '../../docs/.vitepress/composables/useQuestionRatings.ts'
import { QUESTION_RATINGS_KEY as key, type QuestionIndexItem } from '../../docs/.vitepress/lib/question-bank-client.ts'

test('未在浏览器加载时可以直接销毁评分作用域', () => {
  assert.equal(typeof window, 'undefined')
  const scope = effectScope()
  scope.run(() => useQuestionRatings(shallowRef([]), shallowRef({}), shallowRef(null)))
  scope.stop()
})

function mount(t: TestContext, supportsLocks = true) {
  const storage = {
    raw: null as string | null,
    getItem: t.mock.fn((): string | null => storage.raw),
    setItem: t.mock.fn((name: string, raw: string) => {
      assert.equal(name, key)
      storage.raw = raw
    })
  }
  // 手动授予或拒绝锁，精确控制其他页面写入与本页回调的先后顺序。
  const queue: ReturnType<typeof Promise.withResolvers<void>>[] = []
  const locks = {
    request(name: string, write: () => void) {
      assert.equal(name, key)
      const gate = Promise.withResolvers<void>()
      queue.push(gate)
      return gate.promise.then(write)
    }
  }
  const target = Object.assign(new EventTarget(), {
    localStorage: storage, navigator: supportsLocks ? { locks } : {}
  })
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: target })
  const scope = effectScope()
  t.after(() => {
    scope.stop()
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const [a, b] = ['a', 'b'].map(id => ({ id } as QuestionIndexItem))
  const active = shallowRef(a)
  const state = scope.run(() =>
    useQuestionRatings(shallowRef([a, b]), shallowRef({ old: 'a' }), active))!
  function changed(name: string | null = key, storageArea: object = storage) {
    target.dispatchEvent(Object.assign(new Event('storage'), { key: name, storageArea, newValue: '{}' }))
  }
  function restore() {
    target.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  }
  return { ...state, a, b, active, storage, queue, scope, changed, restore }
}

test('等待迁移时显示已有进度，迁移和评分均在获得同一把锁后重读合并', async t => {
  const { storage, queue, ratings, loadRatings, rate, ratingSaving, pendingRatings, active, b } = mount(t)
  storage.raw = '{"old":"review"}'
  const loading = loadRatings()
  assert.deepEqual(ratings.value, { a: 'review' })
  assert.equal(storage.setItem.mock.callCount(), 0)
  storage.raw = '{"old":"review","b":"uncertain"}'
  queue.shift()!.resolve()
  await loading
  assert.deepEqual(JSON.parse(storage.raw), { a: 'review', b: 'uncertain' })

  const saving = rate('mastered')
  assert.equal(ratingSaving.value, true)
  assert.equal(ratings.value.a, 'review')
  active.value = b
  assert.equal(ratingSaving.value, false)
  assert.equal(pendingRatings.value, true)
  storage.raw = '{"a":"review","b":"mastered","future":"uncertain"}'
  queue.shift()!.resolve()
  await saving
  assert.equal(pendingRatings.value, false)
  assert.deepEqual(ratings.value, { a: 'mastered', b: 'mastered' })
  assert.deepEqual(JSON.parse(storage.raw), { ...ratings.value, future: 'uncertain' })
})

test('同步只读取本地评分最新值，忽略无关事件，处理清除、损坏、缓存恢复和卸载', async t => {
  const errors = t.mock.method(console, 'error', () => {})
  const { storage, ratings, loadRatings, changed, restore, scope, ratingLoadError } = mount(t, false)
  await loadRatings()
  storage.raw = '{"old":"uncertain"}'
  changed('other')
  changed(key, {})
  assert.deepEqual(ratings.value, {})
  changed()
  assert.deepEqual(ratings.value, { a: 'uncertain' })
  storage.raw = '{'
  changed()
  assert.match(ratingLoadError.value, /无法读取/)
  assert.equal(errors.mock.callCount(), 1)
  storage.raw = null
  changed(null)
  assert.deepEqual(ratings.value, {})
  assert.equal(ratingLoadError.value, '')
  storage.raw = '{"b":"review"}'
  restore()
  assert.deepEqual(ratings.value, { b: 'review' })
  scope.stop()
  const reads = storage.getItem.mock.callCount()
  changed()
  restore()
  assert.equal(storage.getItem.mock.callCount(), reads)
  assert.equal(storage.setItem.mock.callCount(), 0)
})

test('拒锁时不绕过保护，保存错误只属于原题，重试成功可恢复', async t => {
  const errors = t.mock.method(console, 'error', () => {})
  const { queue, loadRatings, rate, storage, active, a, b, ratingLoadError, ratingError, failedRatingIds, singleTabOnly } = mount(t)
  storage.raw = '{"old":"review"}'
  const loading = loadRatings()
  queue.shift()!.reject(new Error('denied'))
  await loading
  assert.ok(ratingLoadError.value)
  const saving = rate('mastered')
  active.value = b
  queue.shift()!.reject(new Error('denied'))
  await saving
  assert.equal(singleTabOnly.value, false)
  assert.equal(storage.setItem.mock.callCount(), 0)
  assert.equal(errors.mock.callCount(), 2)
  assert.equal(ratingError.value, '')
  assert.deepEqual([...failedRatingIds.value], [a.id])
  active.value = a
  assert.match(ratingError.value, /未保存/)
  const retry = rate('mastered')
  queue.shift()!.resolve()
  await retry
  assert.equal(ratingError.value, '')
  assert.equal(failedRatingIds.value.size, 0)
  assert.equal(ratingLoadError.value, '')
  assert.deepEqual(JSON.parse(storage.raw), { a: 'mastered' })
})

test('同题连续点击时旧请求失败不打断后一次保存', async t => {
  const errors = t.mock.method(console, 'error', () => {})
  const { queue, rate, ratingSaving, ratingError, ratings } = mount(t)
  const first = rate('uncertain')
  const second = rate('mastered')
  queue.shift()!.reject(new Error('denied'))
  await first
  assert.equal(errors.mock.callCount(), 1)
  assert.equal(ratingSaving.value, true)
  assert.equal(ratingError.value, '')
  queue.shift()!.resolve()
  await second
  assert.equal(ratingSaving.value, false)
  assert.deepEqual(ratings.value, { a: 'mastered' })
})

test('没有锁接口时提示单页使用，保留重读合并与配额错误处理', async t => {
  const errors = t.mock.method(console, 'error', () => {})
  const { loadRatings, storage, rate, ratings, singleTabOnly, ratingError } = mount(t, false)
  await loadRatings()
  assert.equal(singleTabOnly.value, true)
  storage.raw = '{"b":"review"}'
  await rate('uncertain')
  storage.setItem.mock.mockImplementation(() => { throw new Error('quota') })
  await rate('mastered')
  assert.equal(errors.mock.callCount(), 1)
  assert.match(ratingError.value, /未保存/)
  assert.deepEqual(ratings.value, { a: 'uncertain', b: 'review' })
})

test('卸载后跳过排队的自动迁移，已点击的评分仍保存且不再更新旧视图', async t => {
  const { loadRatings, rate, queue, storage, scope, ratings } = mount(t)
  storage.raw = '{"old":"review"}'
  const loading = loadRatings()
  const saving = rate('mastered')
  scope.stop()
  queue.shift()!.resolve()
  await loading
  assert.equal(storage.setItem.mock.callCount(), 0)
  queue.shift()!.resolve()
  await saving
  assert.deepEqual(JSON.parse(storage.raw), { a: 'mastered' })
  assert.deepEqual(ratings.value, { a: 'review' })
})
