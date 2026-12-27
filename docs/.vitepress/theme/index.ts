/// <reference types="vite/client" />
// docs/.vitepress/theme/index.ts
import DefaultTheme from 'vitepress/theme'
import { withBase, type Theme } from 'vitepress'
import type { Zoom } from 'medium-zoom'
import { matchesQuestionSidebar, readQuestionFilters } from '../lib/question-bank-query'
import { defineAsyncComponent } from 'vue'
import './style.css'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app, router }) {
    app.component(
      'Mermaid',
      defineAsyncComponent(() => import('../components/Mermaid.vue'))
    )

    if (!import.meta.env.SSR) {
      let sidebarFrame: number | undefined
      const syncSidebar = () => {
        if (sidebarFrame !== undefined) return
        sidebarFrame = requestAnimationFrame(() => {
          sidebarFrame = undefined
          syncQuestionBankSidebar()
        })
      }

      let zoom: Zoom | undefined
      let zoomRequest = 0
      // medium-zoom 在 document 上处理已绑定图片，首次点击在冒泡到 window 后接管。
      window.addEventListener('click', async (event) => {
        const request = ++zoomRequest
        const image = event.target
        if (event.defaultPrevented || !(image instanceof HTMLImageElement) ||
          !image.matches('#app img:not(a img, button img, .medium-zoom-image)')) return
        try {
          const { default: createZoom } = await import('medium-zoom')
          if (request !== zoomRequest || !image.isConnected) return
          if (!zoom) {
            const instance = createZoom({ margin: 24, background: 'rgba(0,0,0,0.85)' })
            // 打开动画期间 detach 会解除绑定，但库暂时拒绝关闭。切页后补关悬空的遮罩。
            instance.on('opened', () => {
              if (!instance.getImages().includes(instance.getZoomedImage())) void instance.close()
            })
            zoom = instance
          }
          await zoom.attach(image).open({ target: image })
        } catch (error) {
          console.error('图片放大失败，请刷新页面重试。', error)
        }
      })

      const previousAfterRouteChanged = router.onAfterRouteChanged
      router.onAfterRouteChanged = async (to) => {
        await previousAfterRouteChanged?.(to)
        // 侧栏跨岗位时 VitePress 会复用同一个题库页面，pushState 不触发 popstate。
        window.dispatchEvent(new Event('question-bank-route-change'))
        syncSidebar()
        zoomRequest++
        zoom?.detach()
      }
      window.addEventListener('question-bank-filter-change', syncSidebar)
      window.addEventListener('popstate', syncSidebar)
      syncSidebar()
    }
  }
} satisfies Theme

function syncQuestionBankSidebar() {
  const path = withBase('/question-bank/').replace(/\/$/, '')
  const current = new URL(window.location.href)
  const inBank = current.pathname.replace(/\/$/, '') === path
  document.body.classList.toggle('question-bank-sidebar-ready', inBank)
  document.querySelectorAll('.VPSidebarItem.question-bank-current')
    .forEach(item => item.classList.remove('question-bank-current'))
  if (!inBank) return

  const active = readQuestionFilters(current.searchParams)
  document.querySelectorAll<HTMLAnchorElement>('.VPSidebarItem .link[href]').forEach(link => {
    const target = new URL(link.href)
    if (target.origin !== current.origin || target.pathname.replace(/\/$/, '') !== path) return
    if (!matchesQuestionSidebar(active, readQuestionFilters(target.searchParams))) return
    const item = link.closest('.VPSidebarItem')
    item?.classList.add('question-bank-current')
    item?.parentElement?.closest('.VPSidebarItem.collapsible')?.classList.remove('collapsed')
  })
}
