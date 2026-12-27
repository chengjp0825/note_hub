import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createGraph, createView, findNodeAt, focusTarget, neighborsOf, selectGraph,
  toScreen, toWorld, updatePhysics, type SeedNode
} from '../docs/.vitepress/lib/knowledge-graph.ts'

const nodes: SeedNode[] = [
  { key: 'root', kind: 'core', label: '中心' },
  { key: 'page:/a', kind: 'normal', label: '甲' },
  { key: 'page:/b', kind: 'project', label: '乙', route: '/b.html' }
]

function fixture() {
  return createGraph({
    nodes,
    edges: [['root', 'page:/a'], ['page:/a', 'page:/b'], ['root', 'missing']]
  }, () => 0.5)
}

test('缺少节点或边时保留备用文章和链接', () => {
  for (const data of [selectGraph({ nodes, edges: [] }), selectGraph({ nodes: [], edges: [['a', 'b']] })]) {
    assert.equal(data.nodes.length, 4)
    assert.ok(data.nodes.every(n => n.route?.endsWith('.html')))
    assert.equal(createGraph(data).edges.length, 3)
  }
})

test('忽略缺失端点，按有效度数设置半径，保留页面路由', () => {
  const graph = fixture()
  assert.deepEqual(graph.nodes.map(n => n.route), [undefined, '/a', '/b.html'])
  assert.deepEqual(graph.nodes.map(n => [n.degree, n.r]), [[1, 16], [2, 7], [1, 5]])
  assert.deepEqual(neighborsOf(graph, 1), new Set([0, 1, 2]))
  assert.deepEqual(neighborsOf(graph, 0), new Set([0, 1]))
})

test('重复键不会导致边指向越界索引', () => {
  const graph = createGraph({ nodes: [...nodes, nodes[0]], edges: [['root', 'page:/b']] })
  assert.deepEqual(graph.edges, [{ a: 0, b: 2 }])
})

test('缩放平移后坐标可逆，重叠时优先命中上层节点', () => {
  const view = { ...createView(), tx: -30, ty: 20, scale: 2 }
  const p = toScreen(view, 800, 600, 10, -5)
  assert.deepEqual(p, { x: 390, y: 310 })
  assert.deepEqual(toWorld(view, 800, 600, p.x, p.y), { x: 10, y: -5 })
  const graph = fixture()
  assert.equal(findNodeAt(graph, 14, 0)?.id, 2)
  assert.equal(findNodeAt(graph, 22, 0)?.id, 0)
  assert.equal(findNodeAt(graph, 23, 0), null)
})

test('无路由节点按目标缩放比例居中', () => {
  const node = { ...fixture().nodes[0], x: 100, y: -50 }
  const target = focusTarget(1, node)
  assert.equal(target.targetScale, 1.8)
  const view = { ...createView(), scale: target.targetScale, tx: target.targetTx, ty: target.targetTy }
  assert.deepEqual(toScreen(view, 800, 600, node.x, node.y), { x: 400, y: 300 })
})

test('重合节点保持有限坐标，固定节点不随布局移动', () => {
  const graph = fixture()
  const view = createView()
  assert.equal(updatePhysics(graph, view), false)
  assert.ok(graph.nodes.every(n => n.x === 0 && n.y === 0))
  const root = graph.nodes[0]
  root.fixed = true
  root.x = 400
  assert.equal(updatePhysics(graph, view), true)
  assert.equal(root.x, 400)
  assert.ok(graph.nodes[1].x > 0)
})

test('仅纵向移动时持续更新，静态聚焦后停止', () => {
  const graph = fixture()
  const view = { ...createView(), targetTy: 100, focusNode: 0 }
  assert.equal(updatePhysics(graph, view), true)
  for (let i = 0; i < 60 && updatePhysics(graph, view); i++) {}
  assert.ok(Math.abs(view.ty - 100) <= 0.5)
  assert.equal(updatePhysics(graph, view), false)
})
