import assert from 'node:assert/strict'
import test, { after, type TestContext } from 'node:test'
import { createServer } from 'vite'
import { createRenderer, nextTick, ref } from 'vue'

// 替换网络数据和 Vue 模板，直接挂载实际 composable。
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [{
    name: 'test-question-index',
    load(id) {
      if (id.endsWith('/question-bank-data.ts')) return 'export const questionBankClient = {}'
      if (id.endsWith('/QuestionAnswer.vue')) return 'export default { name: "QuestionAnswer" }'
    }
  }]
})
after(() => server.close())
const { questionBankClient } = await server.ssrLoadModule('/docs/.vitepress/lib/question-bank-data.ts')
const { useQuestionDrawer } = await server.ssrLoadModule('/docs/.vitepress/composables/useQuestionDrawer.ts')
const renderer = createRenderer({
  createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null,
  nextSibling: () => null, createElement: () => ({}), createText: () => ({}),
  setText() {}, setElementText() {}, patchProp() {}
})

const [a, b, outside] = ['a', 'b', 'outside'].map((id, shard) => ({
  id, shard, answerViews: ['hardware', 'embedded-mcu']
}))
function answer(text: string) {
  return { questions: { a: { answers: { hardware: text }, answerPoints: { hardware: [text] } } } }
}

function mount(t: TestContext, history = false) {
  const items = ref([a, b])
  const roles = ref<string[]>([])
  const writes = t.mock.fn()
  const pending: ReturnType<typeof Promise.withResolvers<ReturnType<typeof answer>>>[] = []
  questionBankClient.loadDetails = () => {
    const request = Promise.withResolvers<ReturnType<typeof answer>>()
    pending.push(request)
    return request.promise
  }
  let drawer: ReturnType<typeof useQuestionDrawer>
  const app = renderer.createApp({
    setup() {
      drawer = useQuestionDrawer({ items, roles, setQuestionUrl: writes, backFromDrawer: () => history })
      return () => null
    }
  })
  app.mount({})
  let mounted = true
  function unmount() {
    if (mounted) app.unmount()
    mounted = false
  }
  t.after(unmount)
  return { drawer, items, roles, writes, pending, unmount }
}

test('顺序练习固定开练时的剩余题目，不跳入其他题或循环', t => {
  const { drawer, writes } = mount(t)
  const remaining = [b, a]
  drawer.startRemaining([])
  assert.equal(writes.mock.callCount(), 0)
  drawer.startRemaining(remaining)
  remaining.splice(0, 2, outside)
  assert.equal(drawer.practice.value.kind, 'remaining')
  assert.equal(drawer.active.value.id, 'b')
  assert.equal(drawer.canGoPrev.value, false)
  drawer.openNext()
  assert.equal(drawer.active.value.id, 'a')
  assert.equal(drawer.canGoNext.value, false)
  drawer.openNext()
  drawer.openPrev()
  assert.deepEqual(writes.mock.calls.map(call => call.arguments), [['b', 'push'], ['a', 'replace'], ['b', 'replace']])
})

test('A → B → A 时旧成功和旧失败均不能结束新请求或写入答案', async t => {
  const { drawer, pending } = mount(t)
  drawer.open(a)
  const first = drawer.show()
  drawer.openNext()
  assert.equal(drawer.answerLoading.value, false)
  assert.equal(drawer.answerShown.value, false)
  const second = drawer.show()
  drawer.applyQuestionFromUrl(a)
  const latest = drawer.show()
  pending[0].resolve(answer('旧'))
  pending[1].reject(new Error('HTTP 404'))
  await Promise.all([first, second])
  assert.equal(drawer.activeAnswer.value, '')
  assert.equal(drawer.answerLoading.value, true)
  assert.equal(drawer.answerError.value, '')
  assert.equal(drawer.answerNeedsRefresh.value, false)
  assert.equal(drawer.answerRenderer.value, undefined)
  pending[2].resolve(answer('新'))
  await latest
  drawer.applyQuestionFromUrl(a)
  assert.equal(drawer.answerLoading.value, false)
  assert.equal(drawer.activeAnswer.value, '新')
  assert.equal(drawer.answerRenderer.value.name, 'QuestionAnswer')
  assert.deepEqual(drawer.activeAnswerPoints.value, ['新'])
})

test('卸载后忽略迟到的答案和 finally 写入', async t => {
  const { drawer, pending, unmount } = mount(t)
  drawer.open(a)
  const loading = drawer.show()
  unmount()
  const before = drawer.answerLoading.value
  pending[0].resolve(answer('迟到'))
  await loading
  assert.equal(drawer.activeAnswer.value, '')
  assert.equal(drawer.answerRenderer.value, undefined)
  assert.equal(drawer.answerLoading.value, before)
})

test('空列表、单题、首尾循环及筛选外题目导航', t => {
  const { drawer, items, writes } = mount(t)
  items.value = []
  drawer.openRandom()
  drawer.openNext()
  drawer.applyQuestionFromUrl(outside)
  drawer.openPrev()
  assert.equal(writes.mock.callCount(), 0)
  items.value = [a, b]
  drawer.openNext()
  assert.equal(drawer.active.value.id, 'a')
  drawer.openPrev()
  assert.equal(drawer.active.value.id, 'b')
  drawer.openNext()
  assert.equal(drawer.active.value.id, 'a')
  drawer.applyQuestionFromUrl(outside)
  drawer.openPrev()
  assert.equal(drawer.active.value.id, 'b')
  items.value = [b]
  drawer.openNext()
  drawer.openPrev()
  assert.equal(writes.mock.callCount(), 4)
  drawer.close()
  assert.equal(drawer.active.value, null)
  assert.deepEqual(writes.mock.calls.at(-1)?.arguments, [null])
})

test('角色优先、键盘切换、随机换题及历史返回后的焦点恢复', async t => {
  const { drawer, roles, writes } = mount(t, true)
  const focus = t.mock.fn()
  roles.value = ['embedded-mcu']
  drawer.open(a, { currentTarget: { focus } })
  assert.equal(drawer.view.value, 'embedded-mcu')
  drawer.onTabKeydown({ key: 'ArrowRight', preventDefault() {} }, drawer.view.value)
  await nextTick()
  assert.equal(drawer.view.value, 'hardware')
  drawer.openRandom()
  drawer.close()
  assert.equal(drawer.active.value.id, 'b')
  drawer.applyQuestionFromUrl(null)
  await nextTick()
  assert.deepEqual(writes.mock.calls.map(call => call.arguments), [['a', 'push'], ['b', 'replace']])
  assert.deepEqual(focus.mock.calls[0].arguments, [{ preventScroll: true }])
})

test('练习只在指定范围切换，到边界停止，关闭后回到原来的循环顺序', t => {
  const { drawer, items, writes } = mount(t)
  drawer.startReview([b, a])
  items.value = [a, outside, b]
  assert.equal(drawer.active.value.id, 'b')
  assert.equal(drawer.canGoPrev.value, false)
  drawer.openPrev()
  assert.equal(writes.mock.callCount(), 1)
  drawer.openNext()
  assert.equal(drawer.active.value.id, 'a')
  assert.equal(drawer.canGoNext.value, false)
  drawer.openNext()
  assert.equal(writes.mock.callCount(), 2)
  drawer.close()
  drawer.open(b)
  drawer.openNext()
  assert.equal(drawer.active.value.id, 'a')
  drawer.applyQuestionFromUrl(a, { kind: 'article', title: '文章', items: [a] })
  assert.equal(drawer.canGoPrev.value, false)
  assert.equal(drawer.canGoNext.value, false)
  const before = writes.mock.callCount()
  drawer.openNext()
  drawer.openPrev()
  assert.equal(writes.mock.callCount(), before)
  assert.equal(drawer.active.value.id, a.id)
})

test('历史记录在同题换岗时更新默认视角', t => {
  const { drawer, roles } = mount(t)
  roles.value = ['hardware']
  drawer.applyQuestionFromUrl(a)
  roles.value = ['embedded-mcu']
  drawer.applyQuestionFromUrl(a)
  assert.equal(drawer.view.value, 'embedded-mcu')
})
