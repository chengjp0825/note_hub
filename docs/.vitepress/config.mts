import { defineConfig } from 'vitepress'
import { createMathjaxInstance, mathjax } from '@mdit/plugin-mathjax'
import { MermaidMarkdown } from 'vitepress-plugin-mermaid'
import { readQuestionBankStats } from './lib/question-bank-config-data.mjs'
import { checkQuestionPractice } from '../../scripts/question-links.mjs'

// Markdown 渲染是同步的，先加载 MathJax 4 的扩展和字体数据。
const math = await createMathjaxInstance({
  svg: {
    // 每个 SVG 自带字形，页面切换时不依赖其他公式的 ID。
    fontCache: 'none',
    // Vue 会移除 mjx-break 内的空格，行内公式保持为一个完整的 SVG。
    linebreaks: { inline: false }
  },
  transformer(html, display) {
    // 保留块公式的键盘焦点，便于在窄屏滚动长公式。
    return display ? html.replace(/^<mjx-container /, '<mjx-container tabindex="0" ') : html
  }
})
if (!math) throw new Error('MathJax 初始化失败')
const mathStyle = await math.outputStyle()

const questionBankStats = readQuestionBankStats()
const questionBankSidebar = [
  {
    text: '岗位题库',
    items: [
      { text: '全部题目', link: '/question-bank/' },
      { text: '题库使用指南', link: '/question-bank/guide' },
      { text: '面试准备', link: '/question-bank/interview-preparation' }
    ]
  },
  {
    text: '按岗位',
    collapsed: false,
    items: [
      { text: '岗位介绍', link: '/question-bank/roles' },
      { text: '硬件工程师', link: '/question-bank/?role=hardware#filters-role' },
      { text: 'FPGA 工程师', link: '/question-bank/?role=fpga#filters-role' },
      { text: '嵌入式 MCU', link: '/question-bank/?role=embedded-mcu#filters-role' },
      { text: '嵌入式 Linux', link: '/question-bank/?role=embedded-linux#filters-role' }
    ]
  },
  {
    text: '按专题',
    collapsed: false,
    items: questionBankStats.topics.map(({ name, count }) => ({
      text: `${name}（${count}）`,
      link: `/question-bank/?topic=${encodeURIComponent(name)}#filters-topic`
    }))
  },
  {
    text: '按公司',
    collapsed: true,
    items: [
      { text: '公司介绍', link: '/question-bank/companies' },
      ...questionBankStats.companies.map(({ name, count }) => ({
        text: `${name}（${count}）`,
        link: `/question-bank/?company=${encodeURIComponent(name)}#filters-company`
      }))
    ]
  }
]

export default defineConfig({
  lang: 'zh-CN',
  title: 'NoteHub',
  description: '笔记与技术分享',
  head: [
    ['style', { id: 'mathjax-svg' }, mathStyle],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['link', { rel: 'alternate icon', href: '/favicon.svg' }]
  ],

  // 自行注册公式插件时，需让 Vue 在服务端保留 MathJax 的自定义标签。
  vue: {
    template: {
      compilerOptions: { isCustomElement: tag => tag.startsWith('mjx-') }
    }
  },
  markdown: {
    config(md) {
      md.use(mathjax, math)
      MermaidMarkdown(md, {})
    }
  },
  transformHtml(html, _file, { page, pageData, content, siteData }) {
    checkQuestionPractice(page, pageData.frontmatter, content, siteData.base)
    // VitePress 1.6 也会预加载动态导入，shouldPreload 返回 false 仍会发出预取请求。
    // 只移除已知可选脚本的加载提示，保留入口及其静态依赖。
    return html.replace(
      /<link rel="(?:modulepreload|prefetch)" href="[^"]*\/chunks\/(VPLocalSearchBox|Mermaid|medium-zoom\.esm|QuestionAnswer)\.[\w-]+\.js">/g,
      (hint, name) => name === 'QuestionAnswer' && page !== 'question-bank/index.md' ? hint : ''
    )
  },

  // 大型功能必须保留为按需加载，构建警告用于防止首次加载体积回升。
  vite: {
    build: {
      chunkSizeWarningLimit: 750,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/cytoscape')) return 'cytoscape'
            return undefined
          }
        }
      }
    }
  },

  // Mermaid 插件配置

  themeConfig: {
    logo: '/favicon.svg', 
    lastUpdated: {
      text: '最后更新于'
    },

    outline: {
      level: [2, 3],
      label: 'On this page' // 可选：自定义大纲标题
    },

    // 2. 开启本地搜索
    search: {
      provider: 'local',
      options: {
        locales: {
          root: {
            translations: {
              button: { buttonText: '搜索', buttonAriaLabel: '搜索' },
              modal: {
                noResultsText: '无法找到相关结果',
                resetButtonTitle: '清除查询条件',
                footer: { selectText: '选择', navigateText: '切换', closeText: '关闭' }
              }
            }
          }
        }
      }
    },

    // 3. 导航栏配置
    nav: [
      { text: '首页', link: '/' },
      { text: '那我问你', link: '/interview-questions/' },
      { text: '岗位题库', link: '/question-bank/' },
      { text: '你知道吗', link: '/should-know/' },
      { text: '微控制器', link: '/microcontrollers/' },
      { text: 'FPGA', link: '/fpga/' },
      { text: '通信协议', link: '/protocols/' },
      { text: '效率工具', link: '/efficiency-tools/' },
    ],

    // 4. 侧边栏配置
    sidebar: {
      '/question-bank/': questionBankSidebar,
      '/contributing/': [
        {
          text: '投稿规范',
          collapsed: false,
          items: [
            { text: '概述', link: '/contributing/' },
            { text: '模板文件', link: '/TEMPLATE' },
            { text: '排版与组件', link: '/contributing/formatting' },
            { text: '内容结构', link: '/contributing/structure' },
            { text: '题库采集规范', link: '/contributing/question-bank-workflow' },
            { text: 'GitHub 新手教程', link: '/contributing/github-guide' },
            { text: '常见问题', link: '/contributing/faq' },
          ],
        },
      ],
      '/interview-questions/': [
        {
          text: '那我问你',
          link: '/interview-questions/'
        },
        {
          text: 'LINUX 开发',
          collapsed: false,
          base: '/interview-questions/',
          items: [
            { text: 'Linux驱动开发', link: 'linux/linux-driver' },
            { text: 'Linux应用开发', link: 'linux/linux-app' }
          ],
        },
        {
          text: 'FPGA 开发',
          collapsed: true,
          base: '/interview-questions/',
          items: [
            { text: 'FPGA开发', link: 'fpga/fpga' },
          ],
        },
        {
          text: '其它',
          collapsed: true,
          base: '/interview-questions/',
          items: [
            { text: 'C/C++编程', link: 'others/cpp' },
            { text: '通信协议', link: 'others/protocols' },
            { text: '硬件设计', link: 'others/hardware' },
          ],
        },
      ],
      '/should-know/': [
        {
          text: '你知道吗',
          link: '/should-know/'
        },
        {
          text: 'SI/PI 信号与电源完整性',
          collapsed: false,
          items: [
            { text: 'PCB 走线的 50 Ω', link: '/should-know/si-pi/pcb-trace-impedance' },
            { text: '示波器上的方波', link: '/should-know/si-pi/oscilloscope-square-wave' },
            { text: 'AC 耦合', link: '/should-know/si-pi/ac-coupling' },
            { text: '差分信号', link: '/should-know/si-pi/differential-signaling-lvds' },
            { text: '预加重与去加重', link: '/should-know/si-pi/pre-emphasis-de-emphasis' },
            { text: 'PCB 上的电源与地', link: '/should-know/si-pi/pcb-power-ground' },
            { text: '芯片的供电网络', link: '/should-know/si-pi/chip-power-delivery' },
            { text: '滤波器设计', link: '/under-construction' },
          ],
        },
        {
          text: 'Git 版本控制',
          collapsed: false,
          items: [
            { text: 'Github Action', link: '/should-know/git/github-action' },
          ],
        },
        {
          text: '云服务',
          collapsed: false,
          items: [
            { text: '个人云端极速同步方案', link: '/should-know/cloud/personal-cloud-sync' },
            { text: '七牛云 + PicGo 免费图床实践', link: '/should-know/cloud/qiniu-cloud-picgo' },
          ],
        }
      ],
      '/efficiency-tools/': [
        {
          text: '科研与 AI 工具',
          collapsed: false,
          items: [
            { text: 'AI 工具最佳实践', link: '/efficiency-tools/' },
          ],
        },
      ],
      '/microcontrollers/': [
        {
          text: '微控制器 (MCU)',
          collapsed: false,
          items: [
            { text: '概述', link: '/microcontrollers/' },
            { text: 'STM32G0', link: '/microcontrollers/stm32g0' },
            { text: 'ESP32', link: '/microcontrollers/esp32' },
          ],
        },
      ],
      '/protocols/': [
        {
          text: '通信协议',
          link: '/protocols/'
        },
        {
          text: '硬件通信协议',
          collapsed: false,
          items: [
            { text: 'I2C 总线', link: '/protocols/hardware/i2c' },
            { text: 'SPI 总线', link: '/protocols/hardware/spi' },
          ],
        },
        {
          text: '网络与远程协议',
          collapsed: false,
          items: [
            { text: 'SSH 协议', link: '/protocols/network/ssh' },
            { text: 'HTTP 协议', link: '/protocols/network/http' },
            { text: 'SSL/TLS 协议', link: '/protocols/network/tls' },
            { text: 'HTTPS 协议', link: '/protocols/network/https' },
          ],
        },
      ],
      '/fpga/': [
        {
          text: 'FPGA 开发',
          collapsed: false,
          items: [
            { text: '概述', link: '/fpga/' },
            { text: 'XC7K325T', link: '/fpga/xc7k325t' },
          ],
        },
      ],
    },
  },
})
