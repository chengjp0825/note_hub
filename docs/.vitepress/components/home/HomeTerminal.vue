<script setup>
import { nextTick, ref } from 'vue'

const terminalInput = ref(null)
const terminalBody = ref(null)
const currentCommand = ref('')

const terminalLogs = ref([
  { type: 'info', text: 'NoteHub OS v1.0.0 (x86_64-linux-gnu)' },
  { type: 'info', text: 'Establishing secure connection to main branch... [OK]' },
  { type: 'warn', text: '警告：检测到野生 Bug。你的每一次 Commit 都在拯救同门。' },
  { type: 'success', text: '输入 `help` 查看可用命令，或输入 `join` 查看项目与社区状态。' }
])

const focusInput = () => {
  if (terminalInput.value)
    terminalInput.value.focus()
}

const runTerminalShortcut = async (command) => {
  currentCommand.value = command
  await executeCommand()
}

const executeCommand = async () => {
  const cmd = currentCommand.value.trim()
  if (!cmd)
    return

  terminalLogs.value.push({ type: 'input', text: cmd })
  currentCommand.value = ''

  const commandLower = cmd.toLowerCase()
  switch (commandLower) {
    case 'help':
      terminalLogs.value.push(
        { type: 'success', text: 'AVAILABLE COMMANDS:' },
        { type: 'info', text: '  help   - 打印此帮助信息' },
        { type: 'info', text: '  join   - 查看 GitHub 仓库与社区状态' },
        { type: 'info', text: '  buffs  - 扫描社区联机增益模块' },
        { type: 'info', text: '  clear  - 清屏 (掉 SAN 值恢复)' }
      )
      break
    case 'join':
      terminalLogs.value.push(
        { type: 'success', text: '>_ 正在生成跃迁门...' },
        { type: 'info', text: 'GitHub 仓库: https://github.com/chengjp0825/note_hub' },
        { type: 'info', text: '交流社区: 筹备中' }
      )
      break
    case 'buffs':
      terminalLogs.value.push(
        { type: 'success', text: '已挂载的服务器增益：' },
        { type: 'info', text: '- [Bug 墓地] 免疫 30% 硬件踩坑伤害' },
        { type: 'info', text: '- [反向拷打] 面试气场提升 50%' }
      )
      break
    case 'clear':
      terminalLogs.value = []
      break
    default:
      terminalLogs.value.push({ type: 'warn', text: `bash: ${cmd}: command not found. 输入 'help' 查看指令。` })
  }

  await nextTick()
  if (terminalBody.value) {
    terminalBody.value.scrollTop = terminalBody.value.scrollHeight
  }
}
</script>

<template>
  <section class="section terminal-section">
    <div class="section-header">
      <div class="section-label">// 终端联机</div>
      <h2 class="section-title">在本地完成所有操作</h2>
      <p class="section-desc terminal-desc">
        仿佛置身真实的服务器机房。点击
        <button type="button" class="terminal-chip" @click="runTerminalShortcut('help')">help</button>
        开始，或者点击
        <button type="button" class="terminal-chip terminal-chip-join" @click="runTerminalShortcut('join')">join</button>
        查看社区状态。
      </p>
    </div>

    <div class="console">
      <div class="console-titlebar">
        <div class="console-dots"><i></i><i></i><i></i></div>
        <span>bash — notehub_join_raid.sh</span>
        <span class="console-status">● 在线</span>
      </div>
      <div class="console-body" ref="terminalBody" @click="focusInput">
        <div v-for="(log, index) in terminalLogs" :key="index" class="log-line">
          <template v-if="log.type === 'input'">
            <span class="log-prompt">root@notehub:~#</span> <span class="log-cmd">{{ log.text }}</span>
          </template>
          <template v-else-if="log.type === 'info'">
            <span class="log-info">{{ log.text }}</span>
          </template>
          <template v-else-if="log.type === 'warn'">
            <span class="log-warn">{{ log.text }}</span>
          </template>
          <template v-else-if="log.type === 'success'">
            <span class="log-ok">{{ log.text }}</span>
          </template>
        </div>
        <div class="input-row">
          <span class="log-prompt">root@notehub:~#</span>
          <input
            ref="terminalInput"
            aria-label="NoteHub 命令输入"
            v-model="currentCommand"
            @keydown.enter="executeCommand"
            spellcheck="false"
            autocomplete="off"
          />
        </div>
      </div>
    </div>

    <div class="mobile-links">
      <a href="https://github.com/chengjp0825/note_hub" class="btn btn-small btn-outline" target="_blank" rel="noopener noreferrer">发起 PR</a>
    </div>
  </section>
</template>

<style scoped src="./section.css"></style>
<style scoped src="./button.css"></style>
<style scoped>
.console {
  background: #1c1c1e;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2), 0 2px 8px rgba(0, 0, 0, 0.1);
  border: 1px solid rgba(0, 0, 0, 0.3);
}

.console-titlebar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1.25rem;
  background: #28282a;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.console-dots { display: flex; gap: 7px; }

.console-dots i {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ff5f57;
  display: block;
}
.console-dots i:nth-child(2) { background: #ffbd2e; }
.console-dots i:nth-child(3) { background: #28c840; }

.console-titlebar > span {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.38);
}

.console-status {
  margin-left: auto;
  font-size: 0.72rem !important;
  color: #28c840 !important;
  opacity: 0.85;
}

.console-body {
  padding: 1.25rem 1.5rem;
  font-family: var(--font-mono);
  font-size: 0.875rem;
  line-height: 1.75;
  color: #d4d4d4;
  min-height: 220px;
  max-height: 340px;
  overflow-y: auto;
  cursor: text;
  background: #1c1c1e;
}

.console-body::-webkit-scrollbar { width: 5px; }
.console-body::-webkit-scrollbar-track { background: transparent; }
.console-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 3px; }

.log-line { margin-bottom: 0.4rem; }

.log-prompt { color: #6fba8a; margin-right: 0.65rem; font-weight: 600; white-space: nowrap; }
.log-cmd   { color: #e8e8e8; }
.log-info  { color: rgba(255,255,255,0.42); }
.log-warn  { color: #e8a832; font-weight: 600; }
.log-ok    { color: #4ec9b8; }

.input-row {
  display: flex;
  align-items: center;
  margin-top: 0.4rem;
}

.input-row input {
  background: transparent;
  border: none;
  outline: none;
  color: #e8e8e8;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  flex: 1;
  caret-color: #6fba8a;
}

.mobile-links {
  display: none;
  gap: 0.75rem;
  margin-top: 1.5rem;
  justify-content: center;
}

.inline-code {
  font-family: var(--font-mono);
  font-size: 0.85em;
  background: var(--vp-c-bg-mute);
  padding: 0.15em 0.45em;
  border-radius: 4px;
  color: var(--accent);
  transition: background 0.2s ease, color 0.2s ease;
}

.terminal-desc {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.terminal-chip {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-1);
  font-family: var(--font-mono);
  font-size: 0.82rem;
  line-height: 1;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease, background 0.18s ease;
}

.terminal-chip:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-sm);
  border-color: var(--text-3);
}

.terminal-chip:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.terminal-chip-join {
  color: var(--accent);
}

.btn-small {
  padding: 0.5rem 1rem;
  font-size: 0.85rem;
}

.btn-outline {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text-2);
  font-family: var(--font-sans);
}

.btn-outline:hover {
  border-color: var(--text-3);
  color: var(--text-1);
}

@media (max-width: 560px) {
  .console  { display: none; }
  .mobile-links { display: flex; }
}
</style>
