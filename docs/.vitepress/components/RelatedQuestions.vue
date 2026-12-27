<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import { data } from '../../question-links.data.mts'

const { frontmatter } = useData()
const questions = computed(() => {
  const id = frontmatter.value.knowledge?.id
  return data.find(article => article.id === id)?.questions ?? []
})
</script>

<template>
  <nav v-if="questions.length" class="related-questions" aria-label="关联练习">
    <strong>关联练习</strong>
    <a
      v-for="{ id, question } in questions"
      :key="id"
      :href="withBase('/question-bank/?question=' + encodeURIComponent(id))"
    >{{ question }}</a>
  </nav>
</template>

<style scoped>
.related-questions {
  display: grid;
  gap: 4px;
  margin: 20px 0;
  padding: 12px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
  font-size: 0.9rem;
  line-height: 1.6;
}

.related-questions a {
  padding: 3px 0;
  overflow-wrap: anywhere;
}

.related-questions a:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}
</style>
