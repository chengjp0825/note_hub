export type NodeKind = 'core' | 'project' | 'normal'
export interface GraphNode {
  id: number; label: string; kind: NodeKind;
  x: number; y: number; vx: number; vy: number;
  r: number; fixed: boolean; degree: number;
  route?: string;
}

export interface SeedNode {
  key: string
  label: string
  kind: NodeKind
  route?: string
}

export interface GraphData {
  nodes: SeedNode[]
  edges: [string, string][]
}

const fallbackNodes: SeedNode[] = [
  { key: 'page:/should-know/cloud/personal-cloud-sync', label: '个人云端极速同步方案', kind: 'core', route: '/should-know/cloud/personal-cloud-sync.html' },
  { key: 'page:/should-know/git/github-action', label: 'GitHub CI/CD', kind: 'project', route: '/should-know/git/github-action.html' },
  { key: 'page:/should-know/si-pi/ac-coupling', label: 'AC 耦合', kind: 'project', route: '/should-know/si-pi/ac-coupling.html' },
  { key: 'page:/should-know/si-pi/differential-signaling-lvds', label: '差分信号与 LVDS', kind: 'normal', route: '/should-know/si-pi/differential-signaling-lvds.html' }
]

const fallbackEdges: Array<[string, string]> = [
  ['page:/should-know/cloud/personal-cloud-sync', 'page:/should-know/git/github-action'],
  ['page:/should-know/si-pi/ac-coupling', 'page:/should-know/si-pi/differential-signaling-lvds'],
  ['page:/should-know/cloud/personal-cloud-sync', 'page:/should-know/si-pi/ac-coupling']
]

export function selectGraph(data: GraphData): GraphData {
  return data.nodes.length && data.edges.length
    ? data
    : { nodes: fallbackNodes, edges: fallbackEdges }
}

export function createGraph(graphData: GraphData, random = Math.random) {
  const map = new Map<string, GraphNode>()
  graphData.nodes.forEach((seed) => {
    const route = seed.route || (seed.key.startsWith('page:') ? seed.key.slice(5) : undefined)
    map.set(seed.key, {
      id: map.get(seed.key)?.id ?? map.size, label: seed.label, kind: seed.kind,
      x: (random() - 0.5) * 800, y: (random() - 0.5) * 600,
      vx: 0, vy: 0, r: 0, fixed: false, degree: 0,
      route
    })
  })

  const nodes = Array.from(map.values())
  const edges = graphData.edges
    .map(([a, b]) => {
      const na = map.get(a); const nb = map.get(b)
      if (!na || !nb) return null
      na.degree += 1; nb.degree += 1
      return { a: na.id, b: nb.id }
    })
    .filter((edge): edge is { a: number; b: number } => Boolean(edge))

  nodes.forEach(n => {
    n.r = n.kind === 'core' ? 16 : (n.degree > 3 ? 11 : (n.degree > 1 ? 7 : 5))
  })
  return { nodes, edges }
}

export type Graph = ReturnType<typeof createGraph>

export function createView() {
  return {
    scale: 1, targetScale: 1,
    tx: 0, targetTx: 0, ty: 0, targetTy: 0,
    hoverAnimTime: 0,
    hoverNode: null as GraphNode | null,
    focusNode: null as number | null
  }
}

export type View = ReturnType<typeof createView>

export function focusTarget(scale: number, node: GraphNode | null) {
  if (!node) return { targetScale: 1, targetTx: 0, targetTy: 0, focusNode: null }
  const targetScale = Math.max(1.8, scale)
  return {
    targetScale,
    targetTx: -node.x * targetScale,
    targetTy: -node.y * targetScale,
    focusNode: node.id
  }
}

export function toWorld(state: View, w: number, h: number, sx: number, sy: number) {
  return { x: (sx - w / 2 - state.tx) / state.scale, y: (sy - h / 2 - state.ty) / state.scale }
}

export function toScreen(state: View, w: number, h: number, wx: number, wy: number) {
  return { x: wx * state.scale + w / 2 + state.tx, y: wy * state.scale + h / 2 + state.ty }
}

export function neighborsOf({ edges }: Graph, id: number) {
  const set = new Set<number>([id])
  edges.forEach((e) => {
    if (e.a === id) set.add(e.b); if (e.b === id) set.add(e.a)
  })
  return set
}

export function findNodeAt({ nodes }: Graph, wx: number, wy: number) {
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const n = nodes[i]; const dx = wx - n.x; const dy = wy - n.y
    const rr = Math.max(14, n.r + 6)
    if (dx * dx + dy * dy <= rr * rr) return n
  }
  return null
}

export function updatePhysics({ nodes, edges }: Graph, state: View): boolean {
  const damp = 0.88
  const adaptiveRepulsion = (n: GraphNode) => n.degree > 3 ? 2500 : (n.degree > 1 ? 1500 : 800)
  const centerGravity = 0.005
  let totalKineticEnergy = 0

  for (let i = 0; i < nodes.length; i += 1) {
    const a = nodes[i]
    for (let j = i + 1; j < nodes.length; j += 1) {
      const b = nodes[j]
      let dx = b.x - a.x; let dy = b.y - a.y
      let d2 = dx * dx + dy * dy
      if (d2 < 0.01) d2 = 0.01
      const d = Math.sqrt(d2)
      const f = (adaptiveRepulsion(a) + adaptiveRepulsion(b)) / d2
      dx /= d; dy /= d
      if (!a.fixed) { a.vx -= dx * f; a.vy -= dy * f }
      if (!b.fixed) { b.vx += dx * f; b.vy += dy * f }
    }
  }

  edges.forEach(e => {
    const a = nodes[e.a]; const b = nodes[e.b]
    let dx = b.x - a.x; let dy = b.y - a.y
    const d = Math.sqrt(dx * dx + dy * dy) || 0.0001
    const targetLen = (a.degree > 3 || b.degree > 3) ? 140 : 90
    const stretch = d - targetLen
    const f = 0.003 * stretch
    dx /= d; dy /= d
    if (!a.fixed) { a.vx += dx * f; a.vy += dy * f }
    if (!b.fixed) { b.vx -= dx * f; b.vy -= dy * f }
  })

  nodes.forEach(n => {
    if (!n.fixed) {
      n.vx += (0 - n.x) * centerGravity
      n.vy += (0 - n.y) * centerGravity
      n.vx *= damp; n.vy *= damp; n.x += n.vx; n.y += n.vy
      totalKineticEnergy += Math.abs(n.vx) + Math.abs(n.vy)
    }
  })

  state.scale += (state.targetScale - state.scale) * 0.15
  state.tx += (state.targetTx - state.tx) * 0.15
  state.ty += (state.targetTy - state.ty) * 0.15

  return totalKineticEnergy > 0.5 ||
    Math.abs(state.targetScale - state.scale) > 0.01 ||
    Math.abs(state.targetTx - state.tx) > 0.5 ||
    Math.abs(state.targetTy - state.ty) > 0.5
}
