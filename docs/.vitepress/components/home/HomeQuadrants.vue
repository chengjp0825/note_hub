<template>
  <section class="section">
    <div class="section-header">
      <div class="section-label">// 知识收容协议</div>
      <h2 class="section-title">Diátaxis 四象限</h2>
      <p class="section-desc">确保排障时不再像无头苍蝇乱撞。每个内容都有明确的用途和学习路径。</p>
    </div>

    <div class="quad-grid">
      <div class="quad-card quad-large" style="--delay: 0">
        <div class="quad-meta">
          <span class="quad-num">01</span>
          <span class="quad-tag tag-blue">Learning · Action</span>
        </div>
        <h3>主线通关</h3>
        <p>带你从点亮第一颗 LED 到手搓 Linux 驱动底层架构的完整闭环。绝不卖关子，全是经过验证的干货。</p>
        <div class="quad-bar bar-blue"></div>
      </div>

      <div class="quad-card quad-tall" style="--delay: 1">
        <div class="quad-meta">
          <span class="quad-num">02</span>
          <span class="quad-tag tag-orange">Working · Action</span>
        </div>
        <h3>救火手册</h3>
        <p>深夜排查软件 Bug？主控跑飞无响应？别急着摔板子，这里提供针对真实翻车现场的精准排错 SOP，直接抄作业。</p>
        <div class="quad-bar bar-orange"></div>
      </div>

      <div class="quad-card" style="--delay: 2">
        <div class="quad-meta">
          <span class="quad-num">03</span>
          <span class="quad-tag tag-green">Learning · Theory</span>
        </div>
        <h3>设定集</h3>
        <p>深挖底层逻辑与彩蛋。不仅要知其然，还要扒开各种编解码和协议背后那些隐秘的真相。</p>
        <div class="quad-bar bar-green"></div>
      </div>

      <div class="quad-card quad-large" style="--delay: 3">
        <div class="quad-meta">
          <span class="quad-num">04</span>
          <span class="quad-tag tag-purple">Working · Theory</span>
        </div>
        <h3>物理外挂</h3>
        <p>高频寄存器配置模板、引脚复用字典与 API 源码速查。拒绝繁文缛节，CV 工程师的快乐源泉。</p>
        <div class="quad-bar bar-purple"></div>
      </div>
    </div>
  </section>
</template>

<style scoped src="./section.css"></style>
<style scoped>
/* =========================================
   QUAD GRID (Diátaxis)
   ========================================= */
.quad-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.25rem;
}

.quad-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 1.75rem;
  box-shadow: var(--shadow-sm);
  position: relative;
  overflow: hidden;
  transition: box-shadow 0.2s ease, transform 0.2s ease, border-color 0.2s ease,
              background 0.2s ease;
  opacity: 0;
  transform: translateY(16px);
}

.loaded .quad-card {
  opacity: 1;
  transform: translateY(0);
  transition: opacity 0.5s var(--ease-out) calc(var(--delay) * 0.08s + 0.3s),
              transform 0.5s var(--ease-out) calc(var(--delay) * 0.08s + 0.3s),
              box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease;
}

.quad-card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-4px);
  border-color: var(--text-3);
}

/* Left accent bars */
.quad-bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  border-radius: 3px 0 0 3px;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.bar-blue   { background: var(--tag-blue-text); }
.bar-orange { background: var(--tag-orange-text); }
.bar-green  { background: var(--tag-green-text); }
.bar-purple { background: var(--tag-purple-text); }

.quad-card:hover .quad-bar { opacity: 1; }

/* Grid layout */
.quad-large { grid-column: span 2; }
.quad-tall  { grid-row: span 2; }

.quad-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1.1rem;
}

.quad-num {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--text-3);
  font-weight: 500;
  transition: color 0.2s ease;
}

.quad-tag {
  display: inline-block;
  font-size: 0.68rem;
  font-weight: 600;
  padding: 0.2rem 0.6rem;
  border-radius: 5px;
  letter-spacing: 0.04em;
  transition: background 0.2s ease, color 0.2s ease;
}

.quad-tag.tag-blue   { background: var(--tag-blue-bg);   color: var(--tag-blue-text); }
.quad-tag.tag-orange { background: var(--tag-orange-bg); color: var(--tag-orange-text); }
.quad-tag.tag-green  { background: var(--tag-green-bg);   color: var(--tag-green-text); }
.quad-tag.tag-purple { background: var(--tag-purple-bg);  color: var(--tag-purple-text); }

.quad-card h3 {
  font-family: var(--font-serif);
  font-size: 1.3rem;
  font-weight: 700;
  color: var(--text-1);
  margin: 0 0 0.75rem;
  transition: color 0.2s ease;
}

.quad-card p {
  font-size: 0.88rem;
  color: var(--text-2);
  line-height: 1.78;
  margin: 0;
  transition: color 0.2s ease;
}

@media (max-width: 800px) {
  .quad-grid { grid-template-columns: repeat(2, 1fr); }
  .quad-large { grid-column: span 2; }
  .quad-tall  { grid-row: span 1; }
}

@media (max-width: 560px) {
  .quad-grid { grid-template-columns: 1fr; }
  .quad-large, .quad-tall { grid-column: span 1; grid-row: auto; }
}
</style>
