import assert from 'node:assert/strict'
import test from 'node:test'
import { shallowRef } from 'vue'
import { useQuestionPagination } from '../../docs/.vitepress/composables/useQuestionPagination.ts'
import type { QuestionIndexItem } from '../../docs/.vitepress/lib/question-bank-client.ts'

function questions(count: number) {
  return Array.from({ length: count }, (_, i) => ({ id: String(i) } as QuestionIndexItem))
}

test('恢复页码可跨过旧筛选结果，显式裁剪后扩大结果不会跳页', () => {
  const items = shallowRef(questions(1))
  const p = useQuestionPagination(items)
  p.restorePage(4, 5)
  assert.equal(p.pagedItems.value.length, 1)
  items.value = questions(17)
  assert.equal(p.page.value, 4)
  assert.deepEqual(p.pagedItems.value, items.value.slice(15))
  items.value = questions(8)
  p.clampPage()
  items.value = questions(30)
  assert.equal(p.page.value, 2)
  p.resetPage()
  assert.equal(p.page.value, 1)
  assert.equal(p.pageSize.value, 5)
})

test('手动翻页受上下限约束，修改每页数量立即规范化并回到第一页', () => {
  const p = useQuestionPagination(shallowRef(questions(201)))
  for (const [input, expected] of [[1, 1], [5.9, 5], [101, 100], [NaN, 12], [0, 12]]) {
    p.page.value = 999
    assert.equal(p.page.value, p.pageCount.value)
    p.pageSize.value = input
    assert.equal(p.pageSize.value, expected)
    assert.equal(p.normalizedPageSize.value, expected)
    assert.equal(p.page.value, 1)
    assert.equal(p.pagedItems.value.length, expected)
  }
  p.page.value = -3
  assert.equal(p.page.value, 1)
})

test('恢复时非法值使用默认值，小数向下取整，每页最多 100 条', () => {
  const p = useQuestionPagination(shallowRef(questions(201)))
  for (const value of [null, NaN, Infinity, -1, 0, 0.9]) {
    p.restorePage(2.9, 120)
    assert.equal(p.page.value, 2)
    assert.equal(p.pageSize.value, 100)
    p.restorePage(value, value)
    assert.equal(p.page.value, 1)
    assert.equal(p.pageSize.value, 12)
  }
})

test('空集保留第一页，裁剪后不会恢复越界页码', () => {
  const items = shallowRef(questions(0))
  const p = useQuestionPagination(items)
  p.restorePage(8, 1)
  p.clampPage()
  assert.equal(p.pageCount.value, 1)
  assert.deepEqual(p.pagedItems.value, [])
  items.value = questions(10)
  assert.equal(p.page.value, 1)
})
