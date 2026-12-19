<script setup lang="ts">
import questionBankIndex from '../generated/question-bank/index.json?question-bank-schema=2'
import type { QuestionBankIndex } from '../lib/question-bank-client'

const stats = (questionBankIndex as QuestionBankIndex).stats

const profiles: Record<string, {
  focus: string
  description: string
  tags: string[]
  areas: { title: string; detail: string }[]
}> = {
  全志科技: {
    focus: '处理器平台 · 板级硬件',
    description: '题目集中在处理器平台、板级硬件与高速接口，覆盖器件选型、接口设计和整板验证。',
    tags: ['LPDDR', 'MIPI', 'USB', '以太网', '电源时序'],
    areas: [
      { title: '电源设计', detail: 'DCDC、LDO、MOSFET' },
      { title: '接口设计', detail: 'USB、MIPI、LPDDR' },
      { title: '板级调试', detail: '测量、返修、故障定位' }
    ]
  },
  诺瓦星云: {
    focus: '视频系统 · 高速板卡',
    description: '题目覆盖复杂数字系统、视频链路与高速板卡设计，强调系统方案、信号质量和整板联调。',
    tags: ['Zynq', 'GTX', 'PCIe', 'SATA', 'RGMII'],
    areas: [
      { title: '系统结构', detail: 'FPGA 与处理器协同' },
      { title: '高速链路', detail: 'PCIe、SATA、GTX' },
      { title: '测量验证', detail: '阻抗、抖动、纹波' }
    ]
  },
  新凯来: {
    focus: '工业控制 · 嵌入式系统',
    description: '题目集中在嵌入式 MCU、工业控制与软硬件协同，强调实时响应、通信可靠性和现场恢复能力。',
    tags: ['FreeRTOS', 'CAN', 'RS-485', 'Modbus', 'EtherCAT'],
    areas: [
      { title: '实时系统', detail: '中断、队列、任务同步' },
      { title: '工业通信', detail: 'CAN、Modbus、EtherCAT' },
      { title: '可靠运行', detail: '超时恢复、日志、安全控制' }
    ]
  },
  华睿科技: {
    focus: '处理器平台 · 硬件研发',
    description: '题目覆盖 DDR 布局与训练、高速接口、FPGA 资源评估、电源设计和板级 Bring-up 验证。',
    tags: ['DDR', 'FPGA', 'SerDes', '电源设计', 'Bring-up'],
    areas: [
      { title: '存储与布局', detail: 'DDR 拓扑、阻抗、时序裕量' },
      { title: '高速接口', detail: 'SerDes、GT 资源与链路训练' },
      { title: '电源与调试', detail: '环路分析、瞬态响应、板级验证' }
    ]
  }
}

function profileFor(name: string) {
  return profiles[name] || {
    focus: '工程实践 · 技术面试',
    description: '查看该公司相关题目，并结合岗位与技术标签开展练习。',
    tags: [],
    areas: [
      { title: '题目收录', detail: `${stats.companies.find((company) => company.name === name)?.count || 0} 道相关题目` },
      { title: '筛选练习', detail: '组合岗位与技术标签' },
      { title: '来源追溯', detail: '查看题目关联来源' }
    ]
  }
}
</script>

<template>
  <div class="career-page">
    <header class="career-hero">
      <p class="career-eyebrow">COMPANY / INTERVIEW MAP</p>
      <h1>从业务场景理解<br><span>公司面试重点</span></h1>
      <p class="career-lead">
        沿着公司业务、工程场景和核心技术三个层次定位复习范围，再组合岗位与技术标签开展练习。
      </p>
      <div class="career-stats">
        <div><strong>{{ String(stats.companies.length).padStart(2, '0') }}</strong><span>收录公司</span></div>
        <div><strong>{{ String(stats.roles.length).padStart(2, '0') }}</strong><span>岗位视角</span></div>
        <div><strong>{{ stats.totalQuestions }}</strong><span>工程题目</span></div>
      </div>
    </header>

    <section class="career-section">
      <div class="career-section-heading">
        <p>01 / COMPANY PROFILES</p>
        <h2>公司方向</h2>
      </div>
      <div class="career-company-list">
        <article v-for="(company, index) in stats.companies" :key="company.name" class="career-company-card">
          <div class="career-company-index">{{ String(index + 1).padStart(2, '0') }}</div>
          <div class="career-company-body">
            <div class="career-card-top">
              <span>{{ profileFor(company.name).focus }}</span>
              <b>{{ company.name }} · {{ company.count }} 道题</b>
            </div>
            <p>{{ profileFor(company.name).description }}</p>
            <div class="career-tags">
              <span v-for="tag in profileFor(company.name).tags" :key="tag">{{ tag }}</span>
            </div>
            <div class="career-focus-grid">
              <span v-for="area in profileFor(company.name).areas" :key="area.title">
                <b>{{ area.title }}</b>{{ area.detail }}
              </span>
            </div>
            <a class="career-action" :href="`/question-bank/?company=${encodeURIComponent(company.name)}#filters-company`">
              进入{{ company.name }}题目 <span>→</span>
            </a>
          </div>
        </article>
      </div>
    </section>

    <aside class="career-callout">
      <span>筛选建议</span>
      <p>先选择公司确定业务语境，再选择岗位明确回答视角，最后使用技术标签开展专项练习。</p>
      <a href="/question-bank/">打开题库筛选器 →</a>
    </aside>
  </div>
</template>
