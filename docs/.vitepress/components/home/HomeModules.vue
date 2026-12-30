<template>
  <section class="section">
    <div class="section-header">
      <div class="section-label">// 专业装备</div>
      <h2 class="section-title">两个核心入口</h2>
    </div>

    <div class="mod-grid">
      <a href="/interview-questions/" class="mod-card" style="--delay: 4">
        <div class="mod-icon">🎯</div>
        <div class="mod-body">
          <h3>那我问你</h3>
          <p>面试官的终极拷问模拟器。从 Linux 驱动黑洞到 FPGA 时序地狱，从 C++ 模板魔法到软件协议死锁。每个问题都有标准答案 + 深度解析。</p>
        </div>
        <div class="mod-arrow">→</div>
      </a>

      <a href="/should-know/" class="mod-card" style="--delay: 5">
        <div class="mod-icon">📚</div>
        <div class="mod-body">
          <h3>你知道吗</h3>
          <p>那些“本该知道却总是忘记”的硬核基础。从 AC 耦合原理到服务迁“云”陷阱，从 Git 版本管理到信号完整性。主打一个非教科书式、不搭嘎的血泪经验。</p>
        </div>
        <div class="mod-arrow">→</div>
      </a>
    </div>
  </section>

  <!-- HIGHLIGHTS -->
  <section class="section">
    <div class="section-header">
      <div class="section-label">// 本站亮点</div>
      <h2 class="section-title">不是普通教程站</h2>
      <p class="section-desc">阅读过程中会突然触发提问与交互演示，帮助你把概念真正记住，而不是看完就忘。</p>
    </div>

    <div class="mod-grid">
      <div class="mod-card highlight-card" style="--delay: 5">
        <div class="mod-icon">❓</div>
        <div class="mod-body">
          <h3>正文会突然冒出的提问环节</h3>
          <p>你会在正文里遇到「那我问你」和「那我接着问你」的突击环节，用面试式追问帮你及时检查理解深度。</p>
          <div class="mod-preview qa-preview" aria-hidden="true">
            <div class="qa-head">那我问你</div>
            <div class="qa-line">为什么差分更抗共模干扰？</div>
            <div class="qa-chip-row">
              <span class="qa-chip">那我问你</span>
              <span class="qa-chip">那我接着问你</span>
            </div>
          </div>
        </div>
      </div>

      <div class="mod-card highlight-card" style="--delay: 6">
        <div class="mod-icon">🧪</div>
        <div class="mod-body">
          <h3>正文会突然出现交互式演示</h3>
          <p>遇到难以理解的抽象概念时，正文会直接插入交互式演示，让你边拖参数边看结果。</p>
          <div class="mod-preview frame-preview" aria-hidden="true">
            <div class="frame-topbar">
              <i></i><i></i><i></i>
              <span>IIC Demo</span>
            </div>
            <div class="frame-body">
              <div class="frame-chart"></div>
              <div class="frame-controls">
                <span></span><span></span><span></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped src="./section.css"></style>
<style scoped>
/* =========================================
   MODULE CARDS
   ========================================= */
.mod-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1.25rem;
}

.mod-card {
  display: flex;
  align-items: flex-start;
  gap: 1.25rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 1.75rem;
  text-decoration: none;
  color: inherit;
  box-shadow: var(--shadow-sm);
  transition: box-shadow 0.2s ease, transform 0.2s ease,
              border-color 0.2s ease, background 0.2s ease;
  opacity: 0;
  transform: translateY(16px);
}

.loaded .mod-card {
  opacity: 1;
  transform: translateY(0);
  transition: opacity 0.5s var(--ease-out) calc(var(--delay) * 0.08s + 0.3s),
              transform 0.5s var(--ease-out) calc(var(--delay) * 0.08s + 0.3s),
              box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease;
}

.mod-card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-4px);
  border-color: var(--text-3);
}

.highlight-card {
  cursor: default;
}

.highlight-card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-4px);
  border-color: var(--text-3);
}

.mod-icon {
  font-size: 1.6rem;
  flex-shrink: 0;
  line-height: 1.2;
}

.mod-body { flex: 1; min-width: 0; }

.mod-body h3 {
  font-family: var(--font-serif);
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--text-1);
  margin: 0 0 0.5rem;
  transition: color 0.2s ease;
}

.mod-body p {
  font-size: 0.88rem;
  color: var(--text-2);
  line-height: 1.75;
  margin: 0;
  transition: color 0.2s ease;
}

.mod-preview {
  margin-top: 0.9rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  overflow: hidden;
}

.qa-preview {
  padding: 0.75rem;
}

.qa-head {
  font-size: 0.74rem;
  font-weight: 700;
  color: #e8a832;
  margin-bottom: 0.45rem;
}

.qa-line {
  font-size: 0.8rem;
  color: var(--text-1);
  margin-bottom: 0.5rem;
}

.qa-chip-row {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.qa-chip {
  font-size: 0.68rem;
  color: var(--text-2);
  background: var(--surface);
  border: 1px solid var(--border-light);
  border-radius: 999px;
  padding: 0.18rem 0.48rem;
}

.frame-topbar {
  height: 24px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.frame-topbar i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-3);
  opacity: 0.6;
}

.frame-topbar span {
  margin-left: auto;
  font-size: 0.68rem;
  color: var(--text-3);
  font-family: var(--font-mono);
}

.frame-body {
  padding: 8px;
}

.frame-chart {
  height: 52px;
  border-radius: 6px;
  background: linear-gradient(135deg, rgba(59,130,246,0.2), rgba(59,130,246,0.06));
  border: 1px solid var(--border-light);
}

.frame-controls {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 7px;
}

.frame-controls span {
  height: 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border-light);
}

.mod-arrow {
  font-size: 1.25rem;
  color: var(--text-3);
  flex-shrink: 0;
  margin-top: 0.25rem;
  transition: transform 0.2s ease, color 0.2s ease;
}

.mod-card:hover .mod-arrow {
  transform: translateX(4px);
  color: var(--text-2);
}

@media (max-width: 800px) {
  .mod-grid   { grid-template-columns: 1fr; }
}
</style>
