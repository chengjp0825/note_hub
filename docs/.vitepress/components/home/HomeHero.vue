<template>
  <section class="hero">
    <!-- Circuit decoration SVG -->
    <svg class="circuit-deco" viewBox="0 0 400 340" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <!-- Trace 1: top-right horizontal -->
      <path class="trace" d="M 280 40 L 360 40 L 360 80 L 310 80" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="310" cy="80" r="3" class="node"/>
      <circle cx="360" cy="40" r="3" class="node"/>

      <!-- Trace 2: right side vertical with branches -->
      <path class="trace" d="M 360 80 L 360 140 L 320 140 L 320 180" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="320" cy="180" r="3" class="node"/>

      <!-- Trace 3: horizontal going left -->
      <path class="trace" d="M 200 180 L 240 180 L 240 220 L 360 220 L 360 260" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="200" cy="180" r="3" class="node"/>
      <circle cx="360" cy="260" r="3" class="node"/>

      <!-- Trace 4: bottom left branch -->
      <path class="trace" d="M 200 180 L 200 260 L 160 260 L 160 300" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="160" cy="300" r="3" class="node"/>

      <!-- Trace 5: small chip outline -->
      <rect x="270" y="30" width="50" height="35" rx="3" class="chip-box" stroke-width="1.2"/>
      <path class="trace" d="M 275 30 L 275 20 L 290 20" stroke-width="1.2" stroke-linecap="round"/>
      <path class="trace" d="M 295 30 L 295 20 L 315 20" stroke-width="1.2" stroke-linecap="round"/>
      <path class="trace" d="M 320 30 L 320 20 L 330 20" stroke-width="1.2" stroke-linecap="round"/>
      <path class="trace" d="M 275 65 L 275 75 L 290 75" stroke-width="1.2" stroke-linecap="round"/>
      <path class="trace" d="M 315 65 L 315 75 L 330 75" stroke-width="1.2" stroke-linecap="round"/>

      <!-- Trace 6: scattered dots/nodes -->
      <circle cx="100" cy="60" r="2.5" class="node"/>
      <circle cx="100" cy="60" r="6" class="node-ring"/>
      <circle cx="140" cy="120" r="2.5" class="node"/>
      <path class="trace" d="M 100 60 L 120 60 L 120 120 L 140 120" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>

      <circle cx="80" cy="200" r="2.5" class="node"/>
      <circle cx="50" cy="200" r="2.5" class="node"/>
      <path class="trace" d="M 50 200 L 80 200" stroke-width="1" stroke-linecap="round"/>

      <!-- Additional subtle traces -->
      <path class="trace trace-faint" d="M 340 120 L 380 120 L 380 160" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="380" cy="160" r="2" class="node node-small"/>
    </svg>

    <div class="hero-inner">
      <div class="hero-eyebrow">
        <span class="eyebrow-dot"></span>
        笔记与技术分享
      </div>
      <div class="hero-title-row">
        <img class="hero-logo-inline" src="/favicon.svg" alt="NoteHub Logo" />
        <h1 class="hero-title">NoteHub</h1>
      </div>
      <p class="hero-lead">别在数据手册里单排了，这儿有活人。</p>
      <p class="hero-sub">基于 Diátaxis 架构的赛博修理铺。拒绝纸上谈兵，专治三类疑难杂症：软件卡死、硬件漏电，以及面试官的无理取闹。</p>
      <div class="hero-actions">
        <a href="/microcontrollers/" class="btn btn-primary">接入节点</a>
        <a href="/interview-questions/" class="btn btn-secondary">接受拷打</a>
        <a href="/CONTRIBUTING" class="btn btn-ghost">投稿规范</a>
      </div>
    </div>
  </section>
</template>

<style scoped src="./button.css"></style>
<style scoped>
/* =========================================
   HERO
   ========================================= */
.hero {
  max-width: 960px;
  margin: 0 auto;
  padding: 8rem 2rem 6rem;
  border-bottom: 1px solid var(--border-light);
  position: relative;
  overflow: hidden;
  z-index: 1;
  transition: border-color 0.2s ease;
}

/* Circuit decoration SVG */
.circuit-deco {
  position: absolute;
  right: -10px;
  top: 50%;
  transform: translateY(-50%);
  width: 380px;
  height: 320px;
  pointer-events: none;
  z-index: 0;
  opacity: 0.45;
}

.trace {
  stroke: var(--text-3);
  fill: none;
}

.trace-faint {
  opacity: 0.4;
}

.node {
  fill: var(--text-3);
  opacity: 0.6;
}

.node-ring {
  fill: none;
  stroke: var(--text-3);
  stroke-width: 1;
  opacity: 0.25;
}

.node-small {
  opacity: 0.5;
}

.chip-box {
  fill: var(--surface);
  stroke: var(--text-3);
  opacity: 0.5;
}

.hero-inner {
  max-width: 600px;
  position: relative;
  z-index: 1;
}

.hero-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-family: var(--font-mono);
  font-size: 0.82rem;
  color: var(--text-3);
  margin-bottom: 1.5rem;
  opacity: 0;
  transform: translateY(10px);
  transition: opacity 0.5s var(--ease-out), transform 0.5s var(--ease-out), color 0.2s ease;
}

.loaded .hero-eyebrow { opacity: 1; transform: translateY(0); }

.hero-title-row {
  display: inline-flex;
  align-items: center;
  gap: 0.9rem;
  margin: 0 0 1.25rem;
  opacity: 0;
  transform: translateY(16px);
  transition: opacity 0.6s var(--ease-out) 0.05s, transform 0.6s var(--ease-out) 0.05s;
}

.loaded .hero-title-row { opacity: 1; transform: translateY(0); }

.hero-logo-inline {
  width: clamp(3.4rem, 8vw, 4.8rem);
  height: clamp(3.4rem, 8vw, 4.8rem);
  display: block;
  border-radius: 1rem;
}

.hero-title {
  font-family: var(--font-serif);
  font-size: clamp(3.5rem, 12vw, 6rem);
  font-weight: 700;
  color: var(--text-1);
  letter-spacing: -0.04em;
  line-height: 1;
  margin: 0;
  transition: color 0.2s ease;
}

.hero-lead {
  font-family: var(--font-serif);
  font-size: clamp(1.15rem, 2.5vw, 1.4rem);
  color: var(--text-1);
  margin: 0 0 0.9rem;
  font-weight: 500;
  line-height: 1.45;
  opacity: 0;
  transform: translateY(12px);
  transition: opacity 0.5s var(--ease-out) 0.1s, transform 0.5s var(--ease-out) 0.1s, color 0.2s ease;
}

.loaded .hero-lead { opacity: 1; transform: translateY(0); }

.hero-sub {
  font-size: 0.95rem;
  color: var(--text-2);
  line-height: 1.8;
  margin: 0 0 2.5rem;
  opacity: 0;
  transform: translateY(12px);
  transition: opacity 0.5s var(--ease-out) 0.15s, transform 0.5s var(--ease-out) 0.15s, color 0.2s ease;
}

.loaded .hero-sub { opacity: 1; transform: translateY(0); }

.hero-actions {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
  opacity: 0;
  transform: translateY(12px);
  transition: opacity 0.5s var(--ease-out) 0.2s, transform 0.5s var(--ease-out) 0.2s;
}

.loaded .hero-actions { opacity: 1; transform: translateY(0); }

.btn-primary {
  background: var(--text-1);
  color: var(--bg);
  border-color: var(--text-1);
  box-shadow: var(--shadow-sm);
}

.btn-primary:hover {
  filter: brightness(1.1);
  box-shadow: var(--shadow-md);
  transform: translateY(-1px);
}

.btn-secondary {
  background: var(--surface);
  color: var(--text-1);
  border-color: var(--border);
  box-shadow: var(--shadow-sm);
}

.btn-secondary:hover {
  border-color: var(--text-3);
  box-shadow: var(--shadow-md);
  transform: translateY(-1px);
}

.btn-ghost {
  background: transparent;
  color: var(--text-2);
  border-color: var(--border);
}

.btn-ghost:hover {
  color: var(--text-1);
  border-color: var(--text-3);
  background: var(--surface);
}

@media (max-width: 800px) {
  .hero       { padding: 6rem 1.5rem 4rem; }
}

@media (max-width: 560px) {
  .hero { padding-bottom: 3rem; }
  .circuit-deco { opacity: 0.2; width: 260px; right: -20px; }
  .hero-title-row { gap: 0.55rem; }
}
</style>
