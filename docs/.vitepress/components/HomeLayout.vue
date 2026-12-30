<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import HomeHero from './home/HomeHero.vue'
import HomeQuadrants from './home/HomeQuadrants.vue'
import HomeModules from './home/HomeModules.vue'
import HomeBuffs from './home/HomeBuffs.vue'
import HomeTerminal from './home/HomeTerminal.vue'

const isLoaded = ref(false)
let entranceTimer

onMounted(() => {
  entranceTimer = setTimeout(() => { isLoaded.value = true }, 80)
})

onUnmounted(() => clearTimeout(entranceTimer))
</script>

<template>
  <div class="home-container" :class="{ loaded: isLoaded }">
    <div class="dot-grid" aria-hidden="true"></div>
    <HomeHero />
    <HomeQuadrants />
    <HomeModules />
    <HomeBuffs />
    <HomeTerminal />
  </div>
</template>

<style scoped>
/* =========================================
   TOKENS — VitePress theme-aware + terminal fixed
   ========================================= */
.home-container {
  /* VitePress theme variables: automatically switch light/dark */
  --bg:              var(--vp-c-bg);
  --surface:         var(--vp-c-bg-soft);
  --border:          var(--vp-c-border);
  --border-light:    var(--vp-c-divider);
  --text-1:          var(--vp-c-text-1);
  --text-2:          var(--vp-c-text-2);
  --text-3:          var(--vp-c-text-3);
  --accent:          var(--vp-c-brand-1);
  --accent-soft:     var(--vp-c-brand-soft);

  /* Tag colors — light mode defaults */
  --tag-blue-bg:     #eef3ff;
  --tag-blue-text:   #2d5ba8;
  --tag-orange-bg:   #fff3e6;
  --tag-orange-text: #b35a1a;
  --tag-green-bg:    #eefaf0;
  --tag-green-text:  #2a7a42;
  --tag-purple-bg:   #f5efff;
  --tag-purple-text: #6b3a9e;
  --green:           #27a05a;
  --green-dim:       #d4eddf;

  /* Shadows */
  --shadow-sm: 0 1px 3px var(--vp-c-shadow-1), 0 1px 2px var(--vp-c-shadow-2);
  --shadow-md: 0 4px 12px var(--vp-c-shadow-1), 0 2px 4px var(--vp-c-shadow-2);
  --shadow-lg: 0 12px 32px var(--vp-c-shadow-1), 0 4px 8px var(--vp-c-shadow-2);

  /* Easing & layout */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --radius: 10px;
  --radius-lg: 16px;
  --font-sans:  var(--vp-font-family-smaller), var(--vp-font-family-base), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-serif: var(--vp-font-family-smaller), Georgia, 'Times New Roman', serif;
  --font-mono:  var(--vp-font-family-smaller), ui-monospace, SFMono-Regular, 'Fira Code', Menlo, Monaco, Consolas, monospace;

  background: var(--bg);
  color: var(--text-1);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  padding-bottom: 5rem;
  position: relative;
  transition: background 0.2s ease, color 0.2s ease;
}

/* =========================================
   DARK MODE — adjust tag colors for dark bg
   ========================================= */
.dark {
  --tag-blue-bg:     rgba(45, 91, 168, 0.2);
  --tag-blue-text:   #7aa8e8;
  --tag-orange-bg:   rgba(179, 90, 26, 0.2);
  --tag-orange-text: #e8a87a;
  --tag-green-bg:    rgba(42, 122, 66, 0.2);
  --tag-green-text:  #7ed49a;
  --tag-purple-bg:   rgba(107, 58, 158, 0.2);
  --tag-purple-text: #b084e8;
  --green:           #4ade80;
  --green-dim:       rgba(74, 222, 128, 0.15);
}

/* =========================================
   DOT GRID BACKGROUND
   ========================================= */
.dot-grid {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background-image: radial-gradient(circle, var(--vp-c-border) 1px, transparent 1px);
  background-size: 28px 28px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 65%);
  -webkit-mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 65%);
  opacity: 0.6;
  transition: background-image 0.2s ease;
}
</style>
