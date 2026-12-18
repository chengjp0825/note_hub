<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { questionBankClient } from '../lib/question-bank-data'
import type { InterviewProbe } from '../lib/question-bank-client'

const roleLabels: Record<string, string> = {
  hardware: '硬件工程师',
  'embedded-linux': '嵌入式 Linux',
  'embedded-mcu': '嵌入式 MCU',
  fpga: 'FPGA 工程师'
}

const probes = ref<InterviewProbe[]>([])
const errorMessage = ref('')
const loading = ref(true)

onMounted(async () => {
  try {
    probes.value = (await questionBankClient.loadProbes()).probes
  } catch (error) {
    console.error('Failed to load interview probes', error)
    errorMessage.value = '面试准备卡片加载失败，请刷新页面重试。'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="probe-section">
    <div class="probe-heading">
      <p>PROJECT / EXPERIENCE PROBES</p>
      <h2>项目经历破冰卡</h2>
      <span>项目与行为经历不作为通用技术题计分；用证据、个人职责和复盘结果展开回答。</span>
    </div>

    <p v-if="loading" class="probe-loading">正在加载项目经历破冰卡…</p>
    <p v-else-if="errorMessage" class="probe-error" role="alert">{{ errorMessage }}</p>
    <div v-else class="probe-grid">
      <article v-for="probe in probes" :key="probe.id" class="probe-card">
        <p class="probe-id">{{ probe.id }}</p>
        <h3>{{ probe.prompt }}</h3>
        <div class="probe-meta">
          <span v-for="module in probe.hardware_modules" :key="module">{{ module }}</span>
          <span v-for="role in probe.roles" :key="role">{{ roleLabels[role] || role }}</span>
        </div>
        <div v-if="probe.topics?.length" class="probe-topics">
          <b>适用专题</b>
          <span>{{ probe.topics.join('、') }}</span>
        </div>
        <details>
          <summary>准备证据与追问</summary>
          <b>建议准备</b>
          <ul>
            <li v-for="item in probe.required_evidence" :key="item">{{ item }}</li>
          </ul>
          <b>可继续追问</b>
          <ul>
            <li v-for="item in probe.followups" :key="item">{{ item }}</li>
          </ul>
        </details>
      </article>
    </div>
  </section>
</template>

<style scoped>
.probe-section {
  margin: 52px 0;
}

.probe-heading {
  margin-bottom: 20px;
}

.probe-heading > p,
.probe-id {
  color: var(--vp-c-brand-1);
  font: 700 0.7rem var(--vp-font-family-mono);
  letter-spacing: 0.1em;
}

.probe-heading h2 {
  margin: 6px 0;
  border: 0;
  font-size: 1.5rem;
}

.probe-heading > span {
  color: var(--vp-c-text-2);
  font-size: 0.88rem;
}

.probe-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.probe-card {
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  background: var(--vp-c-bg);
}

.probe-id {
  margin: 0 0 10px;
}

.probe-card h3 {
  margin: 0 0 14px;
  border: 0;
  font-size: 1rem;
  line-height: 1.6;
}

.probe-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.probe-meta span,
.probe-topics span {
  padding: 4px 8px;
  border-radius: 99px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 0.72rem;
}

.probe-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 14px;
  color: var(--vp-c-text-3);
  font-size: 0.74rem;
}

.probe-card details {
  padding-top: 12px;
  border-top: 1px solid var(--vp-c-divider);
}

.probe-card summary {
  color: var(--vp-c-brand-1);
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 650;
}

.probe-card details > b {
  display: block;
  margin-top: 14px;
  font-size: 0.78rem;
}

.probe-card ul {
  margin: 6px 0 0;
  padding-left: 1.2rem;
  color: var(--vp-c-text-2);
  font-size: 0.78rem;
  line-height: 1.7;
}

.probe-card li + li {
  margin-top: 4px;
}

.probe-loading {
  color: var(--vp-c-text-2);
  font-size: 0.86rem;
}

.probe-error {
  padding: 14px;
  border: 1px solid var(--vp-c-danger-1);
  border-radius: 8px;
  color: var(--vp-c-danger-1);
}

@media (max-width: 720px) {
  .probe-grid {
    grid-template-columns: 1fr;
  }
}
</style>
