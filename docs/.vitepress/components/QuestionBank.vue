<script setup lang="ts">
import { onMounted, provide } from 'vue'
import { QUESTION_BANK_KEY, useQuestionBank } from '../composables/useQuestionBank'
import QuestionBankContext from './QuestionBankContext.vue'
import QuestionBankDrawer from './QuestionBankDrawer.vue'
import QuestionBankFilters from './QuestionBankFilters.vue'
import QuestionBankList from './QuestionBankList.vue'
import './question-bank-drawer.css'

const bank = useQuestionBank()
provide(QUESTION_BANK_KEY, bank)

onMounted(() => {
  document.querySelector('style[data-question-bank-layout]')?.remove()
  const style = document.createElement('style')
  style.dataset.questionBankLayout = 'true'
  style.textContent = 'body:has(.bank) .content-container{max-width:1200px!important}.VPDoc:has(.bank){max-width:1200px!important;padding-bottom:0!important}.VPDoc:has(.bank) .container{display:block;max-width:none}.VPDoc:has(.bank) .aside{display:none}.VPDoc:has(.bank) .content{width:100%;max-width:none}.VPDoc:has(.bank) .bank{max-width:none;width:100%;padding-bottom:0!important}@media(max-width:960px){body:has(.bank) .content-container{max-width:100%!important}.VPDoc:has(.bank){max-width:100%!important}}'
  document.head.appendChild(style)
})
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
.bank{max-width:1040px;margin:auto;padding:20px 20px 64px}.bank header{padding:28px 0 26px;border-bottom:1px solid var(--vp-c-divider)}.bank header>p{margin:0 0 12px}header p{color:#168260;font:700 .72rem var(--vp-font-family-mono);letter-spacing:.12em}.bank header h1{display:block;margin:0 0 12px;line-height:1.08;font-size:clamp(2.25rem,4vw,3.3rem);letter-spacing:-.06em}.bank header>span{display:block;color:var(--vp-c-text-2);line-height:1.6}.bank-layout{display:grid;grid-template-columns:minmax(0,1fr) 230px;gap:32px;min-width:0;align-items:start}.bank{max-width:none!important;min-width:0;padding-top:0}@media(max-width:1100px){.bank-layout{grid-template-columns:minmax(0,1fr)}}@media(max-width:640px){.bank{padding-inline:14px}}
</style>
