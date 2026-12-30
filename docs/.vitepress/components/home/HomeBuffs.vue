<template>
  <section class="section">
    <div class="section-header">
      <div class="section-label">// 服务器联机增益</div>
      <h2 class="section-title">告别单机闭门造车</h2>
      <p class="section-desc">已为你接通硬核火力支援，疑难杂症随时摇人。</p>
    </div>

    <div class="buff-row">
      <div class="buff-item" style="--delay: 6">
        <span class="buff-emoji">🪦</span>
        <div class="buff-text">
          <h4>Bug 墓地</h4>
          <p>埋葬着无数前辈的血泪史。从 FPGA 综合报错到 insmod 加载失败，看一眼少掉两根头发。</p>
        </div>
      </div>
      <div class="buff-item" style="--delay: 7">
        <span class="buff-emoji">🎯</span>
        <div class="buff-text">
          <h4>反向拷打指南</h4>
          <p>重构你的底层逻辑。带入 C++ 架构的工程视角，面试时气场全开。</p>
        </div>
      </div>
      <div class="buff-item" style="--delay: 8">
        <span class="buff-emoji">🔄</span>
        <div class="buff-text">
          <h4>永不宕机的 Patch</h4>
          <p>发现文档有错？直接提 PR 糊我脸上。一本由玩家共同进化的活文档。</p>
        </div>
      </div>
      <div class="buff-item" style="--delay: 9">
        <span class="buff-emoji">📈</span>
        <div class="buff-text">
          <h4>波形图社交</h4>
          <p>屏蔽闲聊水群。示波器截图和工程技术就是这里的唯一货币。</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped src="./section.css"></style>
<style scoped>
/* =========================================
   BUFF ROW
   ========================================= */
.buff-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1rem;
}

.buff-item {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  opacity: 0;
  transform: translateY(12px);
  transition: opacity 0.4s var(--ease-out) calc(var(--delay) * 0.06s + 0.3s),
              transform 0.4s var(--ease-out) calc(var(--delay) * 0.06s + 0.3s);
}

.loaded .buff-item {
  opacity: 1;
  transform: translateY(0);
}

.buff-emoji {
  font-size: 1.25rem;
  flex-shrink: 0;
  margin-top: 0.1rem;
}

.buff-text h4 {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-1);
  margin: 0 0 0.35rem;
  transition: color 0.2s ease;
}

.buff-text p {
  font-size: 0.82rem;
  color: var(--text-2);
  line-height: 1.65;
  margin: 0;
  transition: color 0.2s ease;
}

@media (max-width: 800px) {
  .buff-row   { grid-template-columns: repeat(2, 1fr); }
}

@media (max-width: 560px) {
  .buff-row  { grid-template-columns: 1fr; }
}
</style>
