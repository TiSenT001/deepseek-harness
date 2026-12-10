/** 基础布局、标题行、连接与操作提示。 */
export const base = `.bc-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}

.bc-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 20px 24px 28px;
}

.bc-inner {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 1160px;
  margin: 0 auto;
}

/* ---- 标题行 ---- */
.bc-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
}
.bc-logo {
  display: inline-flex;
  color: var(--dsw-alias-label-secondary);
}
.bc-title {
  margin: 0;
  font-size: calc(var(--dsh-content-font-size, 14px) + 2px);
  font-weight: 500;
  letter-spacing: -0.01em;
}
.bc-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-count-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}
/* 点的填充色表示「全部运行」（成功色）；开启开机自启时，同一个点再套一圈成功色描边，
   两个状态叠在一个点上（双色）。悬停整颗胶囊给出自启说明。 */
.bc-count[data-tone='all'] .bc-count-dot {
  background: var(--dsw-alias-state-success-primary);
}
.bc-count[data-autostart='on'] .bc-count-dot {
  box-shadow: 0 0 0 1px var(--dsw-alias-bg-layer-1), 0 0 0 2.5px var(--dsw-alias-state-success-primary);
}
.bc-header-alert[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 10%, transparent);
  color: var(--dsw-alias-state-warning-primary, #e0b341);
}

.bc-header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-left: auto;
}
.bc-updated {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* ---- 连接 / 操作提示 ---- */
.bc-notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-inline-start: 3px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.bc-notice[data-kind='action'] {
  border-inline-start-color: var(--dsw-alias-state-warn-primary);
}
.bc-notice-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.bc-notice-title {
  font-weight: 500;
}
.bc-notice-text {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-notice-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}
`
