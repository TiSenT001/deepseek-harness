/** 服务分组与单元卡片。 */
export const cards = `/* ---- 分组与卡片 ---- */
.bc-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bc-section-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bc-section-name {
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
}
.bc-section-count {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-section-warn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 20px;
  padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 10%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}
.bc-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}
.bc-rule {
  flex: 1 1 auto;
  height: 1px;
  background: var(--dsw-alias-border-l1);
}
.bc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 10px;
}
.bc-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 11px 13px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.bc-card-top {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.bc-name {
  min-width: 0;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-port {
  flex: none;
  padding: 0 6px;
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-interactive-bg-hover-solid);
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.bc-spacer {
  flex: 1 1 auto;
}
.bc-desc {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
}
.bc-meta-state {
  color: var(--dsw-alias-label-secondary);
}
.bc-meta-state[data-abnormal='true'] {
  color: var(--dsw-alias-state-error-primary);
}
.bc-meta-detail {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}
/* 图标按钮：28×28 方形，16px 图标居中；忙碌时保持可见（禁用态默认变淡） */
.bc-icon-btn {
  padding: 0;
  width: 28px;
}
.bc-icon-btn[aria-busy='true']:disabled {
  opacity: 1;
  cursor: progress;
}
/* 开关型图标按钮的按下态（例如该单元的日志面板正开着） */
.bc-icon-btn[aria-pressed='true'] {
  background: var(--dsw-alias-button-ghost-active-fill);
}
/* 破坏性动作平时与普通图标同色，悬停才转成错误色，避免一排红块压过内容 */
.bc-danger {
  color: var(--dsw-alias-label-secondary);
}
@media (hover: hover) {
  .bc-danger:hover:not(:disabled) {
    color: var(--dsw-alias-state-error-primary);
    background: var(--dsw-alias-interactive-bg-hover-danger);
  }
}
.bc-danger:focus-visible:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
}
`
