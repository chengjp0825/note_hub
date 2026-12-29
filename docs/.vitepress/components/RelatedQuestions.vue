<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import { data } from '../../question-links.data.mts'

const { frontmatter } = useData()
const questions = computed(() => {
  const knowledge = frontmatter.value.knowledge
  if (!Array.isArray(knowledge?.questions) || !Object.hasOwn(data.articles, knowledge.id)) return []
  const ids: string[] = data.articles[knowledge.id].questionIds
  return ids.filter(id => Object.hasOwn(data.questions, id))
    .map(id => ({
      id, question: data.questions[id].question,
      href: withBase('/question-bank/?question=' + encodeURIComponent(id) + '&practiceArticle=' + encodeURIComponent(knowledge.id))
    }))
})
</script>

<template>
  <nav v-if="questions.length" class="related-questions" aria-label="关联练习">
    <strong>关联练习</strong>
    <!-- 让浏览器在原标签页导航。VitePress 1.6 的目录滚动回调在切到无侧栏页面后仍可能访问已卸载的标记。 -->
    <a
      v-for="{ id, question, href } in questions"
      :key="id"
      :href="href"
      target="_self"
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
