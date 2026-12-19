<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { questionBankClient } from '../lib/question-bank-data'
import { QUESTION_ROLE_LABELS, type InterviewProbe } from '../lib/question-bank-client'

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
          <span v-for="role in probe.roles" :key="role">{{ QUESTION_ROLE_LABELS[role] || role }}</span>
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
  margin: 36px 0;
}

.probe-heading {
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--qb-border);
}

.probe-heading > p,
.probe-id {
  margin: 0;
  color: var(--qb-accent-strong);
  font: 700 0.66rem var(--vp-font-family-mono);
  letter-spacing: 0.12em;
}

.probe-heading h2 {
  margin: 4px 0;
  border: 0;
  color: var(--vp-c-text-1);
  font-size: 1.35rem;
  line-height: 1.3;
  letter-spacing: -0.02em;
}

.probe-heading > span {
  color: var(--vp-c-text-2);
  font-size: 0.8rem;
  line-height: 1.55;
}

.probe-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.probe-card {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--qb-border);
  border-radius: 12px;
  background: var(--qb-surface);
  box-shadow: var(--qb-shadow);
}

.probe-id {
  margin-bottom: 8px;
  color: var(--vp-c-text-2);
}

.probe-card h3 {
  margin: 0 0 10px;
  border: 0;
  color: var(--vp-c-text-1);
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.55;
}

.probe-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 10px;
}

.probe-meta span,
.probe-topics span {
  padding: 2px 7px;
  border: 1px solid var(--qb-border);
  border-radius: 99px;
  background: var(--qb-surface-2);
  color: var(--vp-c-text-2);
  font-size: 0.68rem;
  line-height: 1.5;
}

.probe-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 10px;
  color: var(--vp-c-text-2);
  font-size: 0.7rem;
}

.probe-topics b {
  color: var(--vp-c-text-2);
  font-weight: 600;
}

.probe-card details {
  padding-top: 10px;
  border-top: 1px solid var(--qb-border);
}

.probe-card summary {
  color: var(--qb-accent-strong);
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
}

.probe-card summary:hover {
  color: var(--vp-c-brand-1);
}

.probe-card details > b {
  display: block;
  margin-top: 10px;
  color: var(--vp-c-text-2);
  font-size: 0.72rem;
  font-weight: 600;
}

.probe-card ul {
  margin: 4px 0 0;
  padding-left: 1.15rem;
  color: var(--vp-c-text-2);
  font-size: 0.74rem;
  line-height: 1.65;
}

.probe-card li + li {
  margin-top: 3px;
}

.probe-loading {
  color: var(--vp-c-text-2);
  font-size: 0.84rem;
}

.probe-error {
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--vp-c-red-1) 40%, var(--qb-border));
  border-radius: 10px;
  background: var(--vp-c-red-soft);
  color: var(--vp-c-red-1);
  font-size: 0.82rem;
}

@media (max-width: 720px) {
  .probe-grid {
    grid-template-columns: 1fr;
  }
}
</style>
