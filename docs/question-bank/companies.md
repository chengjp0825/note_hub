# 按公司浏览

公司列表与题目数量根据岗位题库构建数据自动生成。同一道题可能由多家公司共用，跨公司合并题会计入各来源公司，因此各公司题目数之和会大于去重后的题库总数。

<QuestionBankCompanies />

<script setup>
import QuestionBankCompanies from '../.vitepress/components/QuestionBankCompanies.vue'
</script>
