<script setup lang="ts">
import { provide } from 'vue'
import { data } from '../../question-links.data.mts'
import { QUESTION_BANK_KEY, useQuestionBank } from '../composables/useQuestionBank'
import QuestionBankContext from './QuestionBankContext.vue'
import QuestionBankDrawer from './QuestionBankDrawer.vue'
import QuestionBankFilters from './QuestionBankFilters.vue'
import QuestionBankList from './QuestionBankList.vue'
import './question-bank-drawer.css'

const bank = useQuestionBank(data.articles)
provide(QUESTION_BANK_KEY, bank)
</script>

<template>
  <div class="bank-layout">
    <section class="bank">
      <header>
        <p>CAREER / INTERVIEW LAB</p>
        <h1>岗位题库</h1>
        <span>选择目标范围，先独立作答，再查看岗位视角和工程验证方法。</span>
      </header>
      <QuestionBankFilters />
      <QuestionBankList />
      <QuestionBankDrawer />
    </section>
    <QuestionBankContext />
  </div>
</template>

<style scoped>
.bank-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 204px;
  gap: 20px;
  align-items: start;
  min-width: 0;
  padding-bottom: 56px;
}

.bank {
  min-width: 0;
  max-width: none;
  padding: 0;
}

.bank header {
  display: block;
  padding: 6px 0 0;
  border: 0;
}

.bank header > p {
  margin: 0 0 2px;
  color: var(--qb-accent-strong);
  font: 700 0.64rem var(--vp-font-family-mono);
  letter-spacing: 0.14em;
}

.bank header h1 {
  display: block;
  margin: 0 0 2px;
  padding: 0;
  border: 0;
  color: var(--vp-c-text-1);
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.28;
  letter-spacing: -0.02em;
}

.bank header > span {
  display: block;
  margin: 0 0 16px;
  color: var(--vp-c-text-2);
  font-size: 0.8rem;
  font-weight: 400;
  line-height: 1.55;
}

@media (max-width: 1100px) {
  .bank-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
}

@media (max-width: 640px) {
  .bank-layout {
    padding-bottom: 36px;
  }

  .bank header {
    padding-top: 4px;
  }

  .bank header h1 {
    font-size: 1.3rem;
  }

  .bank header > span {
    margin-bottom: 14px;
    font-size: 0.76rem;
  }
}
</style>
