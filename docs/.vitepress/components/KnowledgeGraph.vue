<template>
  <div class="kg-wrap" :style="wrapStyle" ref="stageRef">
    <canvas ref="canvasRef" class="kg-canvas" aria-hidden="true"></canvas>
    <nav class="kg-accessible" aria-label="知识图谱文章链接">
      <ul>
        <li v-for="node in accessibleNodes" :key="node.key">
          <a :href="withBase(node.route)">{{ node.label }}</a>
        </li>
      </ul>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import { data as generatedGraph } from '../../knowledge-graph.data.mts'
import {
  createGraph, createView, findNodeAt, focusTarget, selectGraph, toWorld as worldPoint,
  updatePhysics, type GraphNode, type SeedNode
} from '../lib/knowledge-graph.ts'
import { drawGraph } from '../lib/knowledge-graph-draw.ts'

const props = withDefaults(defineProps<{ height?: number }>(), {
  height: 620
})

const wrapStyle = computed(() => ({
  height: `${props.height}px`
}))

const { isDark } = useData()
const graphData = selectGraph(generatedGraph)
const accessibleNodes = computed(() => graphData.nodes.filter((node): node is SeedNode & { route: string } => Boolean(node.route)))

const stageRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)

let cleanup = () => {}

onMounted(() => {
  const stage = stageRef.value
  const canvas = canvasRef.value
  if (!stage || !canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const graph = createGraph(graphData)
  if (!graph.nodes.length || !graph.edges.length) return

  const state = {
    ...createView(),
    panning: false, draggingNode: null as GraphNode | null,
    pointerX: 0, pointerY: 0, pointerDownX: 0, pointerDownY: 0
  }
  let pointerId: number | null = null
  let frameId: number | null = null
  let visible = false
  let disposed = false

  function wakeUp() {
    if (visible && !disposed && frameId === null) frameId = requestAnimationFrame(tick)
  }

  const tick = () => {
    frameId = null
    const moving = updatePhysics(graph, state)
    state.hoverAnimTime += 0.05
    drawGraph(ctx, graph, state, stage.clientWidth, stage.clientHeight, isDark.value)
    // 聚焦高亮是静态的，只有悬停呼吸和布局运动需要连续绘制。
    if (moving || state.hoverNode) wakeUp()
  }

  const stopFrame = () => {
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
  }
  const stopWatch = watch(isDark, wakeUp)
  const toWorld = (x: number, y: number) =>
    worldPoint(state, stage.clientWidth, stage.clientHeight, x, y)

  const resize = () => {
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(stage.clientWidth * dpr)
    canvas.height = Math.floor(stage.clientHeight * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    wakeUp()
  }

  const smoothFocus = (node: GraphNode | null) => {
    Object.assign(state, focusTarget(state.scale, node))
    wakeUp()
  }

  const onPointerDown = (e: PointerEvent) => {
    if (pointerId !== null || e.target !== canvas) return
    pointerId = e.pointerId
    wakeUp()
    const rect = stage.getBoundingClientRect()
    const wpos = toWorld(e.clientX - rect.left, e.clientY - rect.top)
    const hit = findNodeAt(graph, wpos.x, wpos.y)

    state.pointerX = e.clientX; state.pointerY = e.clientY
    state.pointerDownX = e.clientX; state.pointerDownY = e.clientY
    if (hit) { state.draggingNode = hit; hit.fixed = true }
    else { state.panning = true }
    stage.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (pointerId !== null && pointerId !== e.pointerId) return
    const dx = e.clientX - state.pointerX; const dy = e.clientY - state.pointerY
    state.pointerX = e.clientX; state.pointerY = e.clientY

    const rect = stage.getBoundingClientRect()
    const wpos = toWorld(e.clientX - rect.left, e.clientY - rect.top)

    if (!state.draggingNode && !state.panning) {
      const newHover = findNodeAt(graph, wpos.x, wpos.y)
      if (state.hoverNode?.id !== newHover?.id) {
        state.hoverNode = newHover
        wakeUp()
      }
      stage.style.cursor = state.hoverNode ? 'pointer' : 'grab'
    }

    if (state.draggingNode) {
      state.draggingNode.x = wpos.x; state.draggingNode.y = wpos.y
      state.draggingNode.vx = 0; state.draggingNode.vy = 0
      stage.style.cursor = 'grabbing'
      wakeUp()
    } else if (state.panning) {
      state.targetTx += dx; state.targetTy += dy
      state.tx = state.targetTx; state.ty = state.targetTy
      stage.style.cursor = 'grabbing'
      wakeUp()
    }
  }

  const endGesture = () => {
    const id = pointerId
    pointerId = null
    if (state.draggingNode) state.draggingNode.fixed = false
    state.draggingNode = null; state.panning = false
    stage.style.cursor = state.hoverNode ? 'pointer' : 'grab'
    if (id !== null && stage.hasPointerCapture(id)) stage.releasePointerCapture(id)
    wakeUp()
  }

  const clearHover = () => {
    if (!state.hoverNode) return
    state.hoverNode = null
    if (pointerId === null) stage.style.cursor = 'grab'
    wakeUp()
  }

  const cancelGesture = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return
    endGesture()
    clearHover()
  }

  const onPointerUp = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return
    endGesture()
    const rect = stage.getBoundingClientRect()
    const wpos = toWorld(e.clientX - rect.left, e.clientY - rect.top)
    const hit = findNodeAt(graph, wpos.x, wpos.y)

    const pointerDistance = Math.hypot(e.clientX - state.pointerDownX, e.clientY - state.pointerDownY)
    const isClick = pointerDistance <= 5

    if (isClick && hit?.route) {
      window.location.href = withBase(hit.route)
    } else if (isClick) {
      smoothFocus(hit)
    }
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const rect = stage.getBoundingClientRect()
    const sx = e.clientX - rect.left; const sy = e.clientY - rect.top
    const before = toWorld(sx, sy)

    const factor = e.deltaY < 0 ? 1.2 : 0.8
    state.targetScale = Math.min(3.5, Math.max(0.2, state.targetScale * factor))
    state.targetTx -= before.x * (state.targetScale - state.scale)
    state.targetTy -= before.y * (state.targetScale - state.scale)
    wakeUp()
  }

  const resetFocus = () => smoothFocus(null)
  const observer = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting
    if (visible) wakeUp()
    else stopFrame()
  }, { threshold: 0 })
  observer.observe(stage)

  resize()
  stage.style.cursor = 'grab'
  const listeners = new AbortController()
  const { signal } = listeners
  window.addEventListener('resize', resize, { signal })
  stage.addEventListener('pointerdown', onPointerDown, { signal })
  stage.addEventListener('pointermove', onPointerMove, { signal })
  stage.addEventListener('pointerup', onPointerUp, { signal })
  stage.addEventListener('wheel', onWheel, { passive: false, signal })
  stage.addEventListener('dblclick', resetFocus, { signal })
  stage.addEventListener('pointercancel', cancelGesture, { signal })
  stage.addEventListener('lostpointercapture', cancelGesture, { signal })
  stage.addEventListener('pointerleave', clearHover, { signal })

  cleanup = () => {
    disposed = true
    listeners.abort()
    observer.disconnect()
    stopWatch()
    stopFrame()
    endGesture()
  }
})

onUnmounted(() => cleanup())
</script>

<style scoped>
.kg-wrap {
  width: 100%;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  position: relative;
  background-color: var(--vp-c-bg);
  transition: background-color 0.4s ease;
}

.kg-canvas { 
  width: 100%; 
  height: 100%; 
  display: block; 
  touch-action: none; 
}

.kg-accessible {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.kg-accessible:focus-within {
  position: absolute;
  z-index: 2;
  inset: 12px auto auto 12px;
  width: min(420px, calc(100% - 24px));
  height: auto;
  max-height: calc(100% - 24px);
  padding: 16px;
  margin: 0;
  overflow: auto;
  clip: auto;
  white-space: normal;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
}
</style>
