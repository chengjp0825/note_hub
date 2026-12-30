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
  grid-template-columns: minmax(0, 1fr) var(--qb-rail);
  gap: var(--qb-gap);
  align-items: start;
}

.bank {
  min-width: 0;
}

@media (max-width: 1100px) {
  .bank-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
}
</style>
