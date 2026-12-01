/** 备份/缓存/失败边/单元详情/分组停止/空态。 */
export const dialogs = `/* ---- 备份清理对话框 ---- */
.bc-backup-keep {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.bc-stepper {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xs);
  overflow: hidden;
}
.bc-stepper-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.bc-stepper-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover-solid);
  color: var(--dsw-alias-label-primary);
}
.bc-stepper-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.bc-stepper-value {
  min-width: 28px;
  text-align: center;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.bc-backup-list {
  display: flex;
  flex-direction: column;
  max-height: 280px;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  --dsh-scrollbar-thumb: var(--dsw-alias-border-l2);
}
.bc-backup-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 7px 10px;
  font-size: 12px;
}
.bc-backup-row + .bc-backup-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-backup-row[data-doomed='true'] {
  background: var(--dsw-alias-state-error-tertiary);
}
.bc-backup-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.bc-backup-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-backup-sub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.bc-backup-tag {
  flex: none;
  min-width: 44px;
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
}
.bc-backup-row[data-doomed='true'] .bc-backup-tag {
  color: var(--dsw-alias-state-error-primary);
}
.bc-backup-empty {
  padding: 32px 0;
  text-align: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-backup-error {
  margin-bottom: 8px;
  padding: 8px 10px;
  border-inline-start: 3px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.bc-backup-done {
  margin-top: 8px;
  color: var(--dsw-alias-state-success-primary);
  font-size: 12px;
}

/* ---- 缓存清理对话框 ---- */
.bc-cache-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  overflow: auto;
  max-height: 300px;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}
.bc-cache-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 10px;
  font-size: 12px;
}
.bc-cache-row + .bc-cache-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-cache-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  cursor: pointer;
}
.bc-cache-row[data-risk='protected'] .bc-cache-main {
  cursor: default;
}
.bc-cache-check {
  flex: none;
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: inherit;
}
.bc-cache-lock {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 15px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-cache-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bc-cache-size {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-cache-tag {
  flex: none;
  min-width: 48px;
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
}
.bc-cache-row[data-risk='confirm'] .bc-cache-tag {
  color: var(--dsw-alias-state-warn-primary);
}
.bc-cache-note {
  padding-left: 23px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}
.bc-cache-section {
  margin: 10px 0 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-cache-dir {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  word-break: break-all;
}
.bc-cache-dir code {
  font-family: var(--ds-font-family-code, monospace);
}
.bc-cache-failed {
  color: var(--dsw-alias-state-warn-primary);
}

/* ---- 失败边明细 ---- */
.bc-failed-list {
  display: flex;
  flex-direction: column;
  max-height: 320px;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}
.bc-failed-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 7px 10px;
  font-size: 12px;
}
.bc-failed-row + .bc-failed-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-failed-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.bc-failed-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-failed-count {
  flex: none;
  color: var(--dsw-alias-state-error-primary);
  font-variant-numeric: tabular-nums;
}
.bc-failed-sub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.bc-failed-more {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}

/* ---- 单元详情 ---- */
.bc-detail-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
}
.bc-detail-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 10px;
  padding: 4px 0;
  font-size: 12px;
}
.bc-detail-row + .bc-detail-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-detail-label {
  color: var(--dsw-alias-label-tertiary);
}
.bc-detail-value {
  margin: 0;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.bc-detail-mono {
  font-family: var(--ds-font-family-code, monospace);
  font-size: 11px;
}

/* ---- 分组停止确认 ---- */
.bc-stop-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0 0 10px;
  padding: 9px 12px;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}
.bc-stop-item {
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
}
.bc-stop-note {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}

/* ---- 空态 / 载入态 ---- */
.bc-loading,
.bc-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 56px 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
`
