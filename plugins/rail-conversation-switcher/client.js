/**
 * Rail conversation switcher: a collapsed-sidebar trigger, a session popover,
 * and completion/attention sounds driven by the Session status table.
 */
window.__ModuleLoader__.load({
  id: '@local/rail-conversation-switcher',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'railConversationSwitcher'
    const SOUND_STORAGE_KEY = 'dsh.rail-conversation-switcher.sound'
    const COALESCE_MS = 800
    const DEFAULT_VOLUME = 0.6
    const SOUND_GAIN = 0.5

    const zh = {
      trigger: '切换会话',
      title: '会话',
      close: '关闭',
      searchLabel: '过滤会话',
      searchPlaceholder: '过滤标题、工作区、路径或 ID',
      loading: '正在加载会话…',
      empty: '没有可切换的会话',
      noMatches: '没有匹配的会话',
      current: '当前',
      untitled: '未命名',
      running: '运行中',
      blocked: '待处理',
      unread: '未读',
      failed: '失败',
      sound: '提示音',
      volume: '音量',
      testCompleted: '试听完成音',
      testBlocked: '试听阻塞音',
      soundAria: '提示音设置',
      newConversation: '新建对话',
      newInWorkspace: '在 {workspace} 新建对话',
      ungrouped: '未分组',
      newWorkspace: '新建工作区',
      renameWorkspace: '重命名工作区',
      deleteWorkspace: '删除工作区',
      renameConversation: '重命名对话',
      archiveConversation: '归档对话',
      save: '保存',
      cancel: '取消',
      delete: '删除',
      archive: '归档',
      confirmDeleteWorkspace: '删除此工作区？会话和文件不会被删除。',
      confirmArchiveConversation: '归档此对话？可在已归档中恢复。',
      nameRequired: '请输入名称',
      namePlaceholder: '输入名称',
      actionFailed: '操作失败',
      workspaceEmpty: '暂无对话',
      archiveBlocked: '该对话仍在运行，请先停止后再归档',
      triggerUnread: '切换会话（{count} 个未读）',
    }

    const en = {
      trigger: 'Switch conversation',
      title: 'Conversations',
      close: 'Close',
      searchLabel: 'Filter conversations',
      searchPlaceholder: 'Filter by title, workspace, path, or ID',
      loading: 'Loading conversations…',
      empty: 'No conversations to switch to',
      noMatches: 'No matching conversations',
      current: 'Current',
      untitled: 'Untitled',
      running: 'Running',
      blocked: 'Waiting',
      unread: 'Unread',
      failed: 'Failed',
      sound: 'Sounds',
      volume: 'Volume',
      testCompleted: 'Test completion',
      testBlocked: 'Test attention',
      soundAria: 'Sound settings',
      newConversation: 'New conversation',
      newInWorkspace: 'New conversation in {workspace}',
      ungrouped: 'Ungrouped',
      newWorkspace: 'New workspace',
      renameWorkspace: 'Rename workspace',
      deleteWorkspace: 'Delete workspace',
      renameConversation: 'Rename conversation',
      archiveConversation: 'Archive conversation',
      save: 'Save',
      cancel: 'Cancel',
      delete: 'Delete',
      archive: 'Archive',
      confirmDeleteWorkspace: 'Delete this workspace? Conversations and files are kept.',
      confirmArchiveConversation: 'Archive this conversation? You can restore it from the archived list.',
      nameRequired: 'Enter a name',
      namePlaceholder: 'Enter a name',
      actionFailed: 'Action failed',
      workspaceEmpty: 'No conversations yet',
      archiveBlocked: 'This conversation is still running; stop it before archiving.',
      triggerUnread: 'Switch conversation ({count} unread)',
    }

    const CSS = `
.rcs-layer {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
}
.rcs-trigger {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: none;
  border-radius: 50%;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
@media (hover: hover) {
  .rcs-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.rcs-trigger[aria-expanded='true'] { background: var(--dsw-alias-interactive-bg-hover); }
.rcs-trigger svg { display: block; }
.rcs-unread-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-state-success-primary);
  box-shadow: 0 0 0 1.5px var(--dsw-specific-sidebar-fill);
  pointer-events: none;
}
.rcs-trigger:focus-visible,
.rcs-row:focus-visible,
.rcs-group-head:focus-visible,
.rcs-group-new:focus-visible,
.rcs-group-action:focus-visible,
.rcs-row-action:focus-visible,
.rcs-new:focus-visible,
.rcs-icon-button:focus-visible,
.rcs-test:focus-visible,
.rcs-inline-input:focus-visible,
.rcs-inline-button:focus-visible,
.rcs-search:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}
.rcs-panel {
  position: fixed;
  isolation: isolate;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 340px;
  max-width: calc(100vw - 24px);
  overflow: hidden;
  border: 0;
  border-radius: 12px;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent);
  font-family: inherit;
}
.rcs-panel::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  background: var(--dsw-specific-menu);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  content: '';
  pointer-events: none;
}
.rcs-header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 10px 10px 6px 12px;
  box-sizing: border-box;
}
.rcs-title {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.rcs-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.rcs-new {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}
@media (hover: hover) {
  .rcs-new:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.rcs-new svg { display: block; }
.rcs-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 50%;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.rcs-icon-button:disabled { opacity: 0.5; cursor: default; }
@media (hover: hover) {
  .rcs-icon-button:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-secondary);
  }
}
.rcs-search-wrap { flex: none; padding: 0 12px 8px; }
.rcs-search {
  width: 100%;
  height: 32px;
  box-sizing: border-box;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}
.rcs-search::placeholder { color: var(--dsw-alias-label-tertiary); }
.rcs-search:focus-visible { border-color: var(--dsw-alias-brand-primary); }
.rcs-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 8px 8px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-scrollbar-bg-l2) transparent;
}
.rcs-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 8px;
}
.rcs-group:first-child { margin-top: 0; }
.rcs-group-head-row {
  display: flex;
  align-items: center;
  gap: 2px;
}
.rcs-group-head {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
  padding: 2px 6px 2px 4px;
  box-sizing: border-box;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-caption);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .rcs-group-head:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
}
.rcs-group-head svg { display: block; flex: none; }
.rcs-group-new {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
@media (hover: hover) {
  .rcs-group-new:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.rcs-group-new svg { display: block; }
.rcs-group-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
}
.rcs-group-head-row:hover .rcs-group-actions,
.rcs-group-head-row:focus-within .rcs-group-actions {
  opacity: 1;
  pointer-events: auto;
}
.rcs-group-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
@media (hover: hover) {
  .rcs-group-action:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.rcs-group-action svg { display: block; }
@media (hover: none) {
  .rcs-group-actions { opacity: 1; pointer-events: auto; }
}
.rcs-group-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}
.rcs-group-count {
  flex: none;
  font-size: 10px;
  line-height: 14px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.rcs-group-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rcs-note {
  margin: 8px 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.rcs-row-wrap {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: 8px;
}
.rcs-row-wrap[data-state='running'] {
  background-image: linear-gradient(
    100deg,
    color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent) 15%,
    color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent) 50%,
    color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent) 85%
  );
  background-size: 200% 100%;
  animation: rcs-flow 2s linear infinite;
}
.rcs-row-wrap[data-state='blocked'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 24%, transparent);
}
.rcs-row-wrap[data-state='unread'] {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, transparent);
}
.rcs-row-wrap[data-state='failed'] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 22%, transparent);
}
.rcs-row-wrap::after {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  background: transparent;
  content: '';
  pointer-events: none;
}
@media (hover: hover) {
  .rcs-row-wrap:hover::after { background: var(--dsw-alias-interactive-bg-hover); opacity: 0.55; }
  .rcs-row-wrap:not([data-state]):hover::after { opacity: 1; }
}
.rcs-row-wrap[data-active] {
  box-shadow: inset 0 0 0 1.5px var(--dsw-alias-brand-primary);
}
@keyframes rcs-flow {
  from { background-position: 100% 0; }
  to { background-position: 0 0; }
}
@media (prefers-reduced-motion: reduce) {
  .rcs-row-wrap[data-state='running'] { animation: none; background-position: 50% 0; }
}
.rcs-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  padding: 7px 8px;
  box-sizing: border-box;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.rcs-row-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
}
.rcs-row-wrap:hover .rcs-row-actions,
.rcs-row-wrap:focus-within .rcs-row-actions {
  opacity: 1;
  pointer-events: auto;
}
.rcs-row-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
@media (hover: hover) {
  .rcs-row-action:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.rcs-row-action svg { display: block; }
@media (hover: none) {
  .rcs-row-actions { opacity: 1; pointer-events: auto; }
}
.rcs-row[data-current] .rcs-row-title { font-weight: 500; }
.rcs-row-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  gap: 1px;
}
.rcs-row-title {
  overflow: hidden;
  font-size: 13px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rcs-row-sub {
  overflow: hidden;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rcs-row-tail {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.rcs-state {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
}
.rcs-state[data-kind='running'] { color: var(--dsw-alias-brand-primary); }
.rcs-state[data-kind='blocked'] { color: var(--dsw-alias-state-warn-primary); }
.rcs-state[data-kind='unread'] { color: var(--dsw-alias-state-success-primary); }
.rcs-state[data-kind='failed'] { color: var(--dsw-alias-state-error-primary); }
.rcs-current {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
}
.rcs-sound {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
}
.rcs-sound-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.rcs-sound-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.rcs-sound-toggle input {
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
}
.rcs-volume {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.rcs-volume input {
  width: 84px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
}
.rcs-test-row {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}
.rcs-test {
  padding: 3px 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  cursor: pointer;
}
.rcs-test:disabled { opacity: 0.5; cursor: default; }
@media (hover: hover) {
  .rcs-test:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.rcs-notice {
  padding: 0 12px 8px;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-state-error-primary);
}
.rcs-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 12px 8px;
}
.rcs-form-label {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}
.rcs-form-message {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.rcs-form-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.rcs-form-row .rcs-search { flex: 1; min-width: 0; width: auto; }
.rcs-form-actions { justify-content: flex-end; }
.rcs-form-error {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-state-error-primary);
}
.rcs-inline-area {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  gap: 3px;
}
.rcs-inline-row {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 4px;
}
.rcs-inline-input {
  flex: 1;
  min-width: 0;
  height: 26px;
  box-sizing: border-box;
  padding: 0 7px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
}
.rcs-inline-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.rcs-inline-button {
  flex: none;
  height: 26px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  cursor: pointer;
}
.rcs-inline-button:disabled { opacity: 0.5; cursor: default; }
@media (hover: hover) {
  .rcs-inline-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.rcs-inline-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
}
.rcs-inline-error {
  overflow-wrap: anywhere;
  font-size: 11px;
  line-height: 14px;
  color: var(--dsw-alias-state-error-primary);
}
`

    function clampVolume(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_VOLUME
      return Math.min(1, Math.max(0, value))
    }

    function readSoundSettings() {
      try {
        const raw = window.localStorage.getItem(SOUND_STORAGE_KEY)
        if (raw !== null) {
          const parsed = JSON.parse(raw)
          if (parsed !== null && typeof parsed === 'object') {
            return {
              enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
              volume: clampVolume(parsed.volume),
            }
          }
        }
      } catch (error) {
        // Storage can be unavailable in restricted browsing modes; keep the defaults.
        void error
      }
      return { enabled: true, volume: DEFAULT_VOLUME }
    }

    function writeSoundSettings(settings) {
      try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(settings))
      } catch (error) {
        // A failed write keeps the in-memory setting for this page.
        void error
      }
    }

    function baseName(path) {
      if (typeof path !== 'string' || path.length === 0) return ''
      const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/)
      return parts[parts.length - 1] || path
    }

    /** Two short synthesized notes: rising for completion, falling for a blocking wait. */
    function playChime(context, kind, volume) {
      const level = clampVolume(volume) * SOUND_GAIN
      if (level < 0.001) return
      const notes = kind === 'blocked'
        ? [{ hz: 880, at: 0, length: 0.14 }, { hz: 660, at: 0.14, length: 0.2 }]
        : [{ hz: 660, at: 0, length: 0.13 }, { hz: 990, at: 0.11, length: 0.18 }]
      const origin = context.currentTime + 0.01
      for (const note of notes) {
        const start = origin + note.at
        const end = start + note.length
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(note.hz, start)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(level, start + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, end)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.start(start)
        oscillator.stop(end + 0.02)
      }
    }

    function createSoundEngine() {
      let settings = readSoundSettings()
      let audio
      let disposed = false

      const ensureContext = () => {
        if (disposed) return null
        if (audio !== undefined) return audio
        const Ctor = window.AudioContext || window.webkitAudioContext
        if (typeof Ctor !== 'function') {
          audio = null
          return audio
        }
        try {
          audio = new Ctor()
        } catch (error) {
          audio = null
        }
        return audio
      }

      const onGesture = () => {
        const context = ensureContext()
        if (context !== null && context.state === 'suspended') {
          context.resume().catch(() => {})
        }
      }

      const start = () => {
        window.addEventListener('pointerdown', onGesture, { capture: true, passive: true })
        window.addEventListener('keydown', onGesture, { capture: true })
        return () => {
          window.removeEventListener('pointerdown', onGesture, true)
          window.removeEventListener('keydown', onGesture, true)
        }
      }

      return {
        start,
        getSettings: () => ({ ...settings }),
        update: (patch) => {
          settings = {
            enabled: typeof patch.enabled === 'boolean' ? patch.enabled : settings.enabled,
            volume: typeof patch.volume === 'number' ? clampVolume(patch.volume) : settings.volume,
          }
          writeSoundSettings(settings)
        },
        play: (kind) => {
          if (!settings.enabled) return
          const context = audio
          if (context === undefined || context === null) return
          const emit = () => {
            if (disposed || audio !== context || !settings.enabled || context.state !== 'running') return
            playChime(context, kind, settings.volume)
          }
          if (context.state === 'running') {
            emit()
          } else if (context.state === 'suspended') {
            const requestedAt = Date.now()
            context.resume().then(() => {
              if (Date.now() - requestedAt < 1500) emit()
            }).catch(() => {})
          }
        },
        test: (kind) => {
          const context = ensureContext()
          if (context === null) return
          const emit = () => {
            if (disposed || context.state !== 'running') return
            playChime(context, kind, settings.volume)
          }
          if (context.state === 'running') {
            emit()
          } else {
            context.resume().then(emit).catch(() => {})
          }
        },
        dispose: () => {
          disposed = true
          const context = audio
          audio = undefined
          if (context !== undefined && context !== null) {
            try {
              void context.close().catch(() => {})
            } catch (error) {
              void error
            }
          }
        },
      }
    }

    /**
     * Watch the Session status table and queue at most one sound per coalescing window.
     * A pending interaction (approval, question, plan review) outranks a plain completion.
     */
    function installNotifier(ctx, sound) {
      const statusService = ctx.uiSession.sessionStatus
      const sessions = ctx.sessions
      let previous = null
      let offStatus = null
      let offList = null
      let timer = null
      let queued = null

      const snapshot = () => {
        const state = new Map()
        for (const [id, status] of statusService.getSnapshot()) {
          state.set(id, {
            running: status.running === true,
            pendingKey: status.pendingInteraction === undefined ? undefined : status.pendingInteraction.key,
          })
        }
        return state
      }

      const flush = () => {
        timer = null
        const kind = queued
        queued = null
        if (kind !== null) sound.play(kind)
      }

      const enqueue = (kind) => {
        if (kind === 'blocked') queued = 'blocked'
        else if (queued === null) queued = 'completed'
        if (timer === null) timer = window.setTimeout(flush, COALESCE_MS)
      }

      const onChange = () => {
        const next = snapshot()
        if (previous === null) {
          previous = next
          return
        }
        let blocked = false
        let completed = false
        const list = sessions.list.getSnapshot()
        for (const [id, current] of next) {
          const prior = previous.get(id)
          if (current.pendingKey !== undefined
            && (prior === undefined || current.pendingKey !== prior.pendingKey)) {
            blocked = true
          }
          if (prior !== undefined && prior.running && !current.running && current.pendingKey === undefined) {
            const summary = list.byId?.[id]
            // Subagent sessions are internal work; their completions do not end a user-visible turn.
            if (summary !== undefined && summary.origin !== 'subagent') completed = true
          }
        }
        previous = next
        if (blocked) enqueue('blocked')
        else if (completed) enqueue('completed')
      }

      const arm = () => {
        if (previous !== null) return
        previous = snapshot()
        offStatus = statusService.subscribe(onChange)
      }

      if (sessions.list.getSnapshot().phase === 'ready') {
        arm()
      } else {
        offList = sessions.list.subscribe(() => {
          if (previous === null && sessions.list.getSnapshot().phase === 'ready') {
            arm()
            if (offList !== null) {
              offList()
              offList = null
            }
          }
        })
      }

      return () => {
        if (offStatus !== null) offStatus()
        if (offList !== null) offList()
        if (timer !== null) window.clearTimeout(timer)
      }
    }

    function statusOf(row) {
      const status = row.status
      if (status === undefined || status === null) return null
      if (status.pendingInteraction !== undefined) return { kind: 'blocked', key: 'blocked' }
      if (status.running === true) return { kind: 'running', key: 'running' }
      if (status.completionUnread === true) {
        return status.completionFailed === true
          ? { kind: 'failed', key: 'failed' }
          : { kind: 'unread', key: 'unread' }
      }
      return null
    }

    function ChevronIcon() {
      return h('svg', {
        width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'bubble', d: 'M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5.6L7 20v-4.2A3 3 0 0 1 4 13z' }),
        h('path', { key: 'line1', d: 'M8 8.5h8' }),
        h('path', { key: 'line2', d: 'M8 12h5' }),
      ])
    }

    function CloseIcon() {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'a', d: 'M6 6l12 12' }),
        h('path', { key: 'b', d: 'M18 6L6 18' }),
      ])
    }

    function PlusIcon() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'a', d: 'M12 5v14' }),
        h('path', { key: 'b', d: 'M5 12h14' }),
      ])
    }

    function FolderPlusIcon() {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'folder', d: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }),
        h('path', { key: 'v', d: 'M12 11v5' }),
        h('path', { key: 'h', d: 'M9.5 13.5h5' }),
      ])
    }

    function PencilIcon() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'body', d: 'M4 20h4L18.5 9.5l-4-4L4 16v4z' }),
        h('path', { key: 'top', d: 'M13.5 6.5l4 4' }),
      ])
    }

    function TrashIcon() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'lid', d: 'M4 7h16' }),
        h('path', { key: 'top', d: 'M9 7V5h6v2' }),
        h('path', { key: 'can', d: 'M6 7l1 13h10l1-13' }),
        h('path', { key: 'l1', d: 'M10 11v6' }),
        h('path', { key: 'l2', d: 'M14 11v6' }),
      ])
    }

    function ArchiveIcon() {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, [
        h('path', { key: 'lid', d: 'M3 5h18v4H3z' }),
        h('path', { key: 'box', d: 'M5 9v10h14V9' }),
        h('path', { key: 'line', d: 'M10 13h4' }),
      ])
    }

    function GroupChevron({ collapsed }) {
      return h('svg', {
        width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      }, h('path', { d: collapsed ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6' }))
    }

    function describeError(error, t) {
      if (error !== null && typeof error === 'object') {
        const rpc = error.rpcError
        if (rpc !== undefined && rpc !== null && rpc.code === 'workspace/session-active') {
          return t('archiveBlocked')
        }
        if (rpc !== undefined && rpc !== null && typeof rpc.message === 'string' && rpc.message.length > 0) {
          return rpc.message
        }
        if (typeof error.message === 'string' && error.message.length > 0) return error.message
      }
      return String(error)
    }

    function ConversationSwitcher(props) {
      const {
        wide,
        t,
        openSession,
        startSession,
        renameWorkspace,
        renameSession,
        archiveSession,
        deleteWorkspace,
        pickDirectory,
        createWorkspace,
        getSoundSettings,
        setSoundSettings,
        testSound,
        useSessions,
        useSessionStatus,
        useWorkspaces,
      } = props
      const [open, setOpen] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const [activeId, setActiveId] = React.useState(null)
      const [collapsedGroups, setCollapsedGroups] = React.useState(() => new Set())
      const [editor, setEditor] = React.useState(null)
      const [confirm, setConfirm] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [creatingWorkspace, setCreatingWorkspace] = React.useState(false)
      const [sound, setSound] = React.useState(() => getSoundSettings())
      const [anchor, setAnchor] = React.useState(null)
      const generatedId = React.useId()
      const panelId = `rcs-panel-${generatedId.replace(/[^a-zA-Z0-9_-]/g, '')}`
      const rootRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const inputRef = React.useRef(null)
      const activeRowRef = React.useRef(null)
      const editorInputRef = React.useRef(null)

      const sessions = useSessions(state => state)
      const statuses = useSessionStatus(snapshot => snapshot)
      const workspaces = useWorkspaces(snapshot => snapshot)

      const panelReady = open && anchor !== null

      const closePopup = React.useCallback((restoreFocus) => {
        setOpen(false)
        setQuery('')
        setActiveId(null)
        setAnchor(null)
        setEditor(null)
        setConfirm(null)
        setNotice(null)
        if (restoreFocus) {
          const trigger = triggerRef.current
          if (trigger !== null) trigger.focus()
        }
      }, [])

      React.useEffect(() => {
        if (!open) return undefined
        const handleKey = (event) => {
          if (event.key !== 'Escape' || event.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          if (editor !== null) {
            setEditor(null)
            return
          }
          if (confirm !== null) {
            setConfirm(null)
            return
          }
          closePopup(true)
        }
        const handlePointer = (event) => {
          const root = rootRef.current
          if (root !== null && !root.contains(event.target)) closePopup(false)
        }
        document.addEventListener('keydown', handleKey, true)
        document.addEventListener('pointerdown', handlePointer, true)
        return () => {
          document.removeEventListener('keydown', handleKey, true)
          document.removeEventListener('pointerdown', handlePointer, true)
        }
      }, [open, closePopup, editor, confirm])

      React.useLayoutEffect(() => {
        if (!open) return undefined
        const trigger = triggerRef.current
        if (trigger === null) return undefined
        const measure = () => {
          const rect = trigger.getBoundingClientRect()
          const viewportWidth = document.documentElement.clientWidth || window.innerWidth
          const viewportHeight = document.documentElement.clientHeight || window.innerHeight
          const width = Math.min(340, viewportWidth - 24)
          const left = Math.max(8, Math.min(rect.right + 8, viewportWidth - width - 8))
          const bottom = Math.max(8, viewportHeight - rect.bottom)
          const maxHeight = Math.max(160, viewportHeight - bottom - 12)
          setAnchor({ left, bottom, maxHeight })
        }
        measure()
        window.addEventListener('resize', measure)
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
        if (observer !== null) observer.observe(trigger)
        return () => {
          window.removeEventListener('resize', measure)
          if (observer !== null) observer.disconnect()
        }
      }, [open])

      React.useEffect(() => {
        if (wide && open) closePopup(false)
      }, [wide, open, closePopup])

      React.useEffect(() => {
        if (open) setActiveId(null)
      }, [open])

      React.useEffect(() => {
        if (!panelReady) return
        const input = inputRef.current
        if (input !== null) input.focus()
      }, [panelReady])

      const editorKey = editor === null ? '' : `${editor.kind}:${editor.id}`
      React.useEffect(() => {
        if (editor === null) return
        const input = editorInputRef.current
        if (input === null) return
        input.focus()
        input.select()
      }, [editorKey])

      const currentId = Object.values(sessions.byId || {}).find(
        summary => summary !== null && summary !== undefined && (summary.retainedBy?.mainView ?? 0) > 0,
      )?.id
      const archived = new Set(workspaces.archivedSessionIds || [])
      const workspaceBySession = new Map()
      const workspaceGroups = []
      for (const workspace of workspaces.items || []) {
        const rawTitle = typeof workspace.title === 'string' ? workspace.title : ''
        const title = (rawTitle.trim().length > 0 ? rawTitle.trim() : baseName(workspace.path)) || t('ungrouped')
        workspaceGroups.push({ workspaceId: workspace.workspaceId, title, rawTitle })
        for (const id of workspace.sessionIds || []) {
          workspaceBySession.set(id, { workspaceId: workspace.workspaceId, title })
        }
      }
      const allRows = []
      for (const id of sessions.ids || []) {
        const summary = sessions.byId?.[id]
        if (summary === null || summary === undefined) continue
        if (archived.has(id)) continue
        if (summary.origin === 'subagent' || summary.origin === 'side') continue
        if (summary.blank === true) continue
        const title = typeof summary.title === 'string' && summary.title.trim().length > 0
          ? summary.title.trim()
          : t('untitled')
        const workspace = workspaceBySession.get(id)
        const workspaceName = workspace === undefined ? '' : workspace.title
        const rawTitle = typeof summary.title === 'string' ? summary.title : ''
        const subtitle = baseName(summary.cwd) || summary.displayTitle || ''
        allRows.push({
          id,
          title,
          rawTitle,
          subtitle,
          cwd: summary.cwd || '',
          workspaceId: workspace === undefined ? undefined : workspace.workspaceId,
          updatedAt: typeof summary.updatedAt === 'number' ? summary.updatedAt : 0,
          status: statuses === undefined || statuses === null ? undefined : statuses.get(id),
          isCurrent: id === currentId,
          haystack: [
            title,
            summary.title || '',
            summary.displayTitle || '',
            workspaceName || '',
            summary.cwd || '',
            id,
          ].join('\n').toLowerCase(),
        })
      }
      allRows.sort((left, right) => right.updatedAt - left.updatedAt
        || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      let unreadCount = 0
      for (const row of allRows) {
        if (row.status !== undefined && row.status !== null && row.status.completionUnread === true) {
          unreadCount += 1
        }
      }
      const triggerLabel = unreadCount > 0 ? t('triggerUnread', { count: unreadCount }) : t('trigger')
      const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
      const groups = []
      for (const workspace of workspaceGroups) {
        const groupRows = allRows.filter(row => row.workspaceId === workspace.workspaceId)
        groups.push({
          key: `workspace:${workspace.workspaceId}`,
          title: workspace.title,
          rawTitle: workspace.rawTitle,
          workspaceId: workspace.workspaceId,
          rows: groupRows,
        })
      }
      const ungroupedRows = allRows.filter(row => row.workspaceId === undefined)
      if (ungroupedRows.length > 0) {
        groups.push({ key: 'ungrouped', title: t('ungrouped'), rows: ungroupedRows })
      }
      const filteredGroups = []
      for (const group of groups) {
        const groupRows = terms.length === 0
          ? group.rows
          : group.rows.filter(row => terms.every(term => row.haystack.includes(term)))
        if (terms.length === 0 || groupRows.length > 0) {
          filteredGroups.push({
            key: group.key,
            title: group.title,
            rawTitle: group.rawTitle,
            workspaceId: group.workspaceId,
            rows: groupRows,
          })
        }
      }
      const visibleGroups = filteredGroups.map(group => ({
        ...group,
        collapsed: terms.length === 0 && collapsedGroups.has(group.key),
      }))
      const rows = visibleGroups.filter(group => !group.collapsed).flatMap(group => group.rows)
      const foundActiveIndex = rows.findIndex(row => row.id === activeId)
      const activeRowIndex = rows.length === 0 ? -1 : foundActiveIndex >= 0 ? foundActiveIndex : 0
      const activeRowId = activeRowIndex >= 0 ? rows[activeRowIndex].id : undefined

      React.useEffect(() => {
        if (!panelReady) return
        const row = activeRowRef.current
        if (row !== null) row.scrollIntoView({ block: 'nearest' })
      }, [panelReady, activeId, activeRowId, query])

      const selectRow = (id) => {
        closePopup(true)
        openSession(id)
      }

      const startConversation = (workspaceId) => {
        closePopup(false)
        startSession(workspaceId)
      }

      const toggleGroup = (key) => {
        setCollapsedGroups((current) => {
          const next = new Set(current)
          if (next.has(key)) next.delete(key)
          else next.add(key)
          return next
        })
      }

      const openRename = (kind, id, value) => {
        setConfirm(null)
        setNotice(null)
        setEditor({ kind, id, value, busy: false, error: null })
      }

      const askConfirm = (kind, id, title) => {
        setEditor(null)
        setNotice(null)
        setConfirm({ kind, id, title, busy: false, error: null })
      }

      const submitEditor = async (event) => {
        event.preventDefault()
        if (editor === null || editor.busy) return
        const value = editor.value.trim()
        if (value.length === 0) {
          setEditor({ ...editor, error: t('nameRequired') })
          return
        }
        setEditor({ ...editor, busy: true, error: null })
        try {
          if (editor.kind === 'workspace') await renameWorkspace(editor.id, value)
          else await renameSession(editor.id, value)
          setEditor(null)
        } catch (error) {
          setEditor((current) => current === null
            ? null
            : { ...current, busy: false, error: describeError(error, t) })
        }
      }

      const submitConfirm = async (event) => {
        event.preventDefault()
        if (confirm === null || confirm.busy) return
        setConfirm({ ...confirm, busy: true, error: null })
        try {
          if (confirm.kind === 'workspace') await deleteWorkspace(confirm.id)
          else await archiveSession(confirm.id)
          setConfirm(null)
        } catch (error) {
          setConfirm((current) => current === null
            ? null
            : { ...current, busy: false, error: describeError(error, t) })
        }
      }

      const createWorkspaceFlow = async () => {
        if (creatingWorkspace) return
        setNotice(null)
        setEditor(null)
        setConfirm(null)
        setCreatingWorkspace(true)
        try {
          const path = await pickDirectory()
          if (path === null) return
          await createWorkspace(path)
        } catch (error) {
          setNotice(`${t('actionFailed')}: ${describeError(error, t)}`)
        } finally {
          setCreatingWorkspace(false)
        }
      }

      const onSearchKeyDown = (event) => {
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (rows.length === 0) return
          event.preventDefault()
          if (event.key === 'ArrowDown') {
            const next = activeRowIndex < 0 ? 0 : (activeRowIndex + 1) % rows.length
            setActiveId(rows[next].id)
          } else {
            const next = activeRowIndex < 0 ? rows.length - 1 : (activeRowIndex - 1 + rows.length) % rows.length
            setActiveId(rows[next].id)
          }
          return
        }
        if (event.key === 'Enter') {
          if (activeRowIndex < 0) return
          event.preventDefault()
          selectRow(rows[activeRowIndex].id)
        }
      }

      const updateSound = (patch) => {
        setSoundSettings(patch)
        setSound((current) => ({ ...current, ...patch }))
      }

      const renderInlineEditor = () => h('form', { className: 'rcs-inline-area', onSubmit: submitEditor },
        h('div', { className: 'rcs-inline-row' },
          h('input', {
            ref: editorInputRef,
            className: 'rcs-inline-input',
            type: 'text',
            value: editor.value,
            placeholder: t('namePlaceholder'),
            'aria-label': t(editor.kind === 'workspace' ? 'renameWorkspace' : 'renameConversation'),
            disabled: editor.busy,
            onChange: (event) => {
              const value = event.target.value
              setEditor((current) => current === null ? null : { ...current, value, error: null })
            },
          }),
          h('button', {
            type: 'submit',
            className: 'rcs-inline-button',
            disabled: editor.busy || editor.value.trim().length === 0,
          }, t('save')),
          h('button', {
            type: 'button',
            className: 'rcs-inline-button',
            disabled: editor.busy,
            onClick: () => setEditor(null),
          }, t('cancel')),
        ),
        editor.error !== null && editor.error !== undefined
          ? h('div', { className: 'rcs-inline-error', role: 'alert' }, editor.error)
          : null,
      )

      const renderInlineConfirm = () => h('form', { className: 'rcs-inline-area', onSubmit: submitConfirm },
        h('div', { className: 'rcs-inline-row' },
          h('span', { className: 'rcs-inline-text' },
            confirm.kind === 'workspace' ? t('confirmDeleteWorkspace') : t('confirmArchiveConversation')),
          h('button', {
            type: 'button',
            className: 'rcs-inline-button',
            disabled: confirm.busy,
            onClick: () => setConfirm(null),
          }, t('cancel')),
          h('button', {
            type: 'submit',
            className: 'rcs-inline-button',
            disabled: confirm.busy,
          }, t(confirm.kind === 'workspace' ? 'delete' : 'archive')),
        ),
        confirm.error !== null && confirm.error !== undefined
          ? h('div', { className: 'rcs-inline-error', role: 'alert' }, confirm.error)
          : null,
      )

      const renderGroupHeader = (group, groupDomId) => {
        if (editor !== null && editor.kind === 'workspace' && editor.id === group.workspaceId) return renderInlineEditor()
        if (confirm !== null && confirm.kind === 'workspace' && confirm.id === group.workspaceId) return renderInlineConfirm()
        return h(React.Fragment, null,
          h('button', {
            type: 'button',
            className: 'rcs-group-head',
            'aria-expanded': !group.collapsed,
            'aria-controls': group.collapsed ? undefined : groupDomId,
            onClick: () => toggleGroup(group.key),
          },
            h(GroupChevron, { collapsed: group.collapsed }),
            h('span', { className: 'rcs-group-title' }, group.title),
            h('span', { className: 'rcs-group-count' }, String(group.rows.length)),
          ),
          group.workspaceId === undefined
            ? null
            : h('button', {
              type: 'button',
              className: 'rcs-group-new',
              'aria-label': t('newInWorkspace', { workspace: group.title }),
              title: t('newInWorkspace', { workspace: group.title }),
              onClick: () => startConversation(group.workspaceId),
            }, h(PlusIcon)),
          group.workspaceId === undefined
            ? null
            : h('div', { className: 'rcs-group-actions' },
              h('button', {
                type: 'button',
                className: 'rcs-group-action',
                'aria-label': t('renameWorkspace'),
                title: t('renameWorkspace'),
                onClick: () => openRename('workspace', group.workspaceId, group.rawTitle.trim() || group.title),
              }, h(PencilIcon)),
              h('button', {
                type: 'button',
                className: 'rcs-group-action',
                'aria-label': t('deleteWorkspace'),
                title: t('deleteWorkspace'),
                onClick: () => askConfirm('workspace', group.workspaceId, group.title),
              }, h(TrashIcon)),
            ),
        )
      }

      const renderSessionRow = (row, state, isActive) => {
        if (editor !== null && editor.kind === 'session' && editor.id === row.id) return renderInlineEditor()
        if (confirm !== null && confirm.kind === 'session' && confirm.id === row.id) return renderInlineConfirm()
        return h(React.Fragment, null,
          h('button', {
            type: 'button',
            ref: isActive ? activeRowRef : undefined,
            className: 'rcs-row',
            'data-current': row.isCurrent ? '' : undefined,
            'aria-current': row.isCurrent ? 'true' : undefined,
            onMouseEnter: () => setActiveId(row.id),
            onFocus: () => setActiveId(row.id),
            onClick: () => selectRow(row.id),
          },
          h('span', { className: 'rcs-row-text' },
            h('span', { className: 'rcs-row-title' }, row.title),
            h('span', { className: 'rcs-row-sub', title: row.cwd || row.subtitle }, row.subtitle),
          ),
          h('span', { className: 'rcs-row-tail' },
            state === null
              ? null
              : h('span', { className: 'rcs-state', 'data-kind': state.kind },
                t(state.key === 'blocked' ? 'blocked'
                  : state.key === 'running' ? 'running'
                    : state.key === 'failed' ? 'failed' : 'unread'),
              ),
            row.isCurrent
              ? h('span', { className: 'rcs-current' }, t('current'))
              : null,
          ),
          ),
          h('div', { className: 'rcs-row-actions' },
            h('button', {
              type: 'button',
              className: 'rcs-row-action',
              'aria-label': t('renameConversation'),
              title: t('renameConversation'),
              onClick: () => openRename('session', row.id, row.rawTitle.trim()),
            }, h(PencilIcon)),
            h('button', {
              type: 'button',
              className: 'rcs-row-action',
              'aria-label': t('archiveConversation'),
              title: t('archiveConversation'),
              onClick: () => askConfirm('session', row.id, row.title),
            }, h(ArchiveIcon)),
          ),
        )
      }

      if (wide) return null

      const panel = open && anchor !== null && h('section', {
        id: panelId,
        className: 'rcs-panel',
        role: 'dialog',
        'aria-label': t('title'),
        style: {
          left: `${anchor.left}px`,
          bottom: `${anchor.bottom}px`,
          maxHeight: `${anchor.maxHeight}px`,
        },
      },
      h('header', { className: 'rcs-header' },
        h('span', { className: 'rcs-title' }, t('title')),
        h('div', { className: 'rcs-header-actions' },
          h('button', {
            type: 'button',
            className: 'rcs-new',
            'aria-label': t('newConversation'),
            title: t('newConversation'),
            onClick: () => startConversation(),
          }, h(PlusIcon), h('span', null, t('newConversation'))),
          h('button', {
            type: 'button',
            className: 'rcs-icon-button',
            'aria-label': t('newWorkspace'),
            title: t('newWorkspace'),
            disabled: creatingWorkspace,
            onClick: () => { void createWorkspaceFlow() },
          }, h(FolderPlusIcon)),
          h('button', {
            type: 'button',
            className: 'rcs-icon-button',
            'aria-label': t('close'),
            title: t('close'),
            onClick: () => closePopup(true),
          }, h(CloseIcon)),
        ),
      ),
      notice !== null ? h('div', { className: 'rcs-notice', role: 'alert' }, notice) : null,
      h('div', { className: 'rcs-search-wrap' },
        h('input', {
          ref: inputRef,
          className: 'rcs-search',
          type: 'text',
          value: query,
          placeholder: t('searchPlaceholder'),
          'aria-label': t('searchLabel'),
          autoComplete: 'off',
          spellCheck: false,
          onKeyDown: onSearchKeyDown,
          onChange: (event) => {
            setQuery(event.target.value)
            setActiveId(null)
            setEditor(null)
            setConfirm(null)
          },
        }),
      ),
      h('div', { className: 'rcs-list' },
        sessions.phase !== 'ready' || workspaces.phase !== 'ready'
          ? h('p', { className: 'rcs-note' }, t('loading'))
            : filteredGroups.length === 0
              ? h('p', { className: 'rcs-note' }, terms.length === 0 ? t('empty') : t('noMatches'))
              : visibleGroups.map((group, groupIndex) => {
                const groupDomId = `${panelId}-group-${groupIndex}`
                return h('div', {
                  key: group.key,
                  className: 'rcs-group',
                  role: 'group',
                  'aria-label': group.title,
                },
                  h('div', { className: 'rcs-group-head-row' }, renderGroupHeader(group, groupDomId)),
                  group.collapsed
                    ? null
                    : h('div', { id: groupDomId, className: 'rcs-group-body' },
                      group.rows.length === 0
                        ? h('p', { className: 'rcs-note' }, t('workspaceEmpty'))
                        : group.rows.map((row) => {
                          const isActive = row.id === activeRowId
                          const state = statusOf(row)
                          return h('div', {
                            key: row.id,
                            className: 'rcs-row-wrap',
                            'data-state': state === null ? undefined : state.kind,
                            'data-active': isActive ? '' : undefined,
                          }, renderSessionRow(row, state, isActive))
                        }),
                    ),
                )
              }),
      ),
      h('footer', { className: 'rcs-sound', 'aria-label': t('soundAria') },
        h('div', { className: 'rcs-sound-row' },
          h('label', { className: 'rcs-sound-toggle' },
            h('input', {
              type: 'checkbox',
              checked: sound.enabled,
              onChange: (event) => updateSound({ enabled: event.target.checked }),
            }),
            h('span', null, t('sound')),
          ),
          h('label', { className: 'rcs-volume' },
            h('span', null, t('volume')),
            h('input', {
              type: 'range',
              min: 0,
              max: 100,
              step: 5,
              value: Math.round(sound.volume * 100),
              'aria-label': t('volume'),
              onChange: (event) => updateSound({ volume: Number(event.target.value) / 100 }),
            }),
          ),
        ),
        h('div', { className: 'rcs-test-row' },
          h('button', {
            type: 'button',
            className: 'rcs-test',
            onClick: () => testSound('completed'),
          }, t('testCompleted')),
          h('button', {
            type: 'button',
            className: 'rcs-test',
            onClick: () => testSound('blocked'),
          }, t('testBlocked')),
        ),
      ),
      )

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'rcs-layer', ref: rootRef },
          h('button', {
            ref: triggerRef,
            type: 'button',
            className: 'rcs-trigger',
            'aria-label': triggerLabel,
            title: triggerLabel,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': open ? panelId : undefined,
            onClick: () => {
              if (open) {
                closePopup(false)
              } else {
                setQuery('')
                setActiveId(null)
                setOpen(true)
              }
            },
          }, h(ChevronIcon), unreadCount > 0
            ? h('span', { className: 'rcs-unread-dot', 'aria-hidden': 'true' })
            : null),
          panel,
        ),
      )
    }

    return {
      inject: [
        'slots',
        'locale',
        'remote',
        'remote:session',
        'sessions',
        'workspaces',
        'uiSession',
        'uiSession:sessionStatus',
        'uiWorkspace',
      ],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'rail-conversation-switcher: dictionaries')
        const sound = createSoundEngine()
        ctx.effect(() => {
          const disposeAudio = sound.start()
          const disposeNotifier = installNotifier(ctx, sound)
          return () => {
            disposeNotifier()
            disposeAudio()
            sound.dispose()
          }
        }, 'rail-conversation-switcher: sound and notifications')

        const face = {
          openSession: (id) => { ctx.uiWorkspace.openSession(id) },
          startSession: (workspaceId) => { ctx.uiWorkspace.startSession(workspaceId) },
          renameWorkspace: async (workspaceId, title) => {
            await ctx.workspaces.rename(workspaceId, title)
          },
          renameSession: async (sessionId, title) => {
            const result = await ctx.remote.session.rename({ sessionId, title })
            if (!result.ok) throw new Error(result.error.message)
            void ctx.sessions.refresh().catch(() => {})
          },
          archiveSession: async (sessionId) => {
            await ctx.uiWorkspace.archiveSession(sessionId)
          },
          deleteWorkspace: async (workspaceId) => {
            await ctx.workspaces.delete(workspaceId)
          },
          pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
          createWorkspace: async (path) => {
            await ctx.workspaces.create({ path })
          },
          getSoundSettings: () => sound.getSettings(),
          setSoundSettings: (patch) => { sound.update(patch) },
          testSound: (kind) => { sound.test(kind) },
        }
        ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'rail-conversation-switcher',
          locale: NS,
          inject: () => face,
        }, ConversationSwitcher)), 'rail-conversation-switcher: slot')
      },
    }
  },
})
