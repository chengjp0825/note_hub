import { neighborsOf, toScreen, type Graph, type View } from './knowledge-graph.ts'

// 工具函数：Hex 转 RGBA 以支持透明度
function hexToRgba(hex: string, alpha: number) {
  // 处理可能传入的异常 Hex
  if (!hex || hex.length !== 7) return `rgba(128,128,128,${alpha})`
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function drawGraph(
  ctx: CanvasRenderingContext2D, graph: Graph, state: Readonly<View>,
  w: number, h: number, dark: boolean
) {
  const { nodes, edges } = graph
  ctx.clearRect(0, 0, w, h)

  const activeNodeId = state.focusNode !== null ? state.focusNode : state.hoverNode?.id
  const activeNeighbors = activeNodeId != null ? neighborsOf(graph, activeNodeId) : new Set<number>()

  const BASE_UNSELECTED = dark ? '#AAAAB3' : '#5C5C5C'
  const BASE_SELECTED   = dark ? '#8A5CEC' : '#8F6AEE'

  // 绘制连线
  edges.forEach(e => {
    const a = nodes[e.a]; const b = nodes[e.b]
    const pa = toScreen(state, w, h, a.x, a.y); const pb = toScreen(state, w, h, b.x, b.y)

    // 默认线透明度
    let alpha = dark ? 0.4 : 0.5
    let colorHex = BASE_UNSELECTED
    let width = 1

    // 连线激活状态判定
    if (activeNodeId != null) {
      const inFocus = activeNeighbors.has(a.id) && activeNeighbors.has(b.id)
      if (inFocus) {
        colorHex = BASE_SELECTED
        alpha = dark ? 0.9 : 0.8
        width = 2
      } else {
        // 暗化未选中的线
        alpha = dark ? 0.05 : 0.1
        colorHex = BASE_UNSELECTED
      }
    }

    ctx.strokeStyle = hexToRgba(colorHex, alpha)
    ctx.lineWidth = width * (1 + state.scale * 0.2)
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke()
  })

  // 绘制节点 (彻底移除渐变和阴影)
  nodes.forEach(n => {
    const p = toScreen(state, w, h, n.x, n.y)
    let r = n.r * state.scale
    let alpha = 1 // 纯色设计下，默认保持完全不透明
    let colorHex = BASE_UNSELECTED

    // 节点激活状态判定
    if (activeNodeId != null) {
      if (!activeNeighbors.has(n.id)) {
          // 边缘化节点降低透明度
          alpha = dark ? 0.15 : 0.2
      } else if (n.id === activeNodeId) {
          // 中心高亮节点
          colorHex = BASE_SELECTED
          r = Math.max(r, 22 * state.scale)
      } else {
          // 被点亮的朋友圈节点
          colorHex = BASE_SELECTED
      }
    }

    // 悬停呼吸效果
    if (state.hoverNode?.id === n.id) {
      r += (2 + Math.sin(state.hoverAnimTime) * 1.5) * state.scale
    }

    // 1. 绘制扁平纯色圆
    ctx.globalAlpha = alpha
    ctx.fillStyle = colorHex
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fill()

    // 2. 文本渲染
    // 为了在极简纯色下保持文字清晰度，未选中时字体跟随节点基色，选中时高亮
    let textColor = colorHex
    if (activeNodeId != null && activeNeighbors.has(n.id)) {
        textColor = dark ? '#FFFFFF' : '#000000' // 激活时用极致的黑白以区分
    }

    ctx.globalAlpha = alpha > 0.5 ? 1 : alpha
    ctx.fillStyle = textColor
    ctx.font = `${n.kind === 'core' ? 'bold' : 'normal'} 13px -apple-system,Segoe UI,sans-serif`

    if (state.scale > 0.5 || n.kind === 'core' || (activeNodeId != null && activeNeighbors.has(n.id))) {
      ctx.fillText(n.label, p.x + r + 6, p.y + 4)
    }
  })
  ctx.globalAlpha = 1
}
