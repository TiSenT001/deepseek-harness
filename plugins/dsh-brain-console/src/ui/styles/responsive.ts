/** 窄窗口与响应式规则。 */
export const responsive = `/* ---- 窄窗口 ---- */
@media (max-width: 900px) {
  .bc-header {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .bc-header-actions {
    margin-left: auto;
  }
  .bc-kpis {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }
  .bc-kpi {
    padding: 8px 10px;
  }
  .bc-graph-toolbar-row {
    gap: 8px;
  }
  .bc-graph-search-input {
    width: 170px;
  }
  .bc-graph-side {
    display: none;
  }
  .bc-graph-head-actions > button[aria-label='收起详情'],
  .bc-graph-head-actions > button[aria-label='展开详情'] {
    display: none;
  }
}
@media (max-width: 760px) {
  .bc-graph-hint {
    display: none;
  }
  .bc-header-alert {
    font-size: 11px;
  }
}
@media (max-width: 600px) {
  .bc-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .bc-kpi.bc-kpi-secondary {
    flex: 1 1 100%;
  }
  .bc-grid {
    grid-template-columns: 1fr;
  }
  .bc-header {
    gap: 4px 8px;
  }
  .bc-title {
    font-size: 15px;
  }
  .bc-header-alert {
    padding-inline: 6px;
  }
  .bc-graph-head {
    flex-direction: column;
    align-items: flex-start;
  }
  .bc-graph-search {
    flex: 1 1 100%;
  }
  .bc-graph-search-input {
    width: 100%;
  }
  .bc-graph-toolbar-row {
    gap: 6px;
  }
  .bc-settings-wide {
    width: 100%;
  }
  .bc-settings-input-wide {
    width: 100%;
    min-width: 0;
  }
  .bc-tabs {
    overflow-x: auto;
  }
  .bc-tab {
    flex: 0 0 auto;
    white-space: nowrap;
  }
}
@media (max-width: 720px) {
  .bc-scroll {
    padding: 14px 14px 20px;
  }
  .bc-inner {
    gap: 16px;
  }
  .bc-header-actions {
    width: 100%;
    margin-left: 0;
  }
  .bc-updated {
    margin-right: auto;
  }
  .bc-dock-filter {
    width: 110px;
  }
  .bc-dock {
    width: calc(100% - 28px);
    margin-bottom: 12px;
  }
  .bc-dock-body {
    height: 160px;
  }
  /* 窄屏：卡片操作按钮换到第二行，单元名拿到整行宽度，不再截成 brain_se… */
  .bc-card-top {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .bc-card-top .bc-spacer {
    flex: 1 1 100%;
    height: 0;
  }
  .bc-actions {
    margin-left: auto;
  }
}
.bc-embed-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
.bc-embed-job {
  margin-top: 12px;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-embed-job-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-embed-job-head strong {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
.bc-embed-job-head > span {
  flex: 1 1 auto;
  font-variant-numeric: tabular-nums;
}
.bc-embed-current {
  margin-top: 4px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-embed-failures {
  margin-top: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-embed-failures summary {
  cursor: pointer;
}
.bc-embed-failures ul {
  margin: 6px 0 0;
  padding-left: 16px;
  max-height: 120px;
  overflow: auto;
}
.bc-embed-failures code {
  font-size: 11px;
}

.bc-failed-ignore {
  flex: none;
  padding: 1px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  cursor: pointer;
}
.bc-failed-ignore:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-border-l2);
}
.bc-failed-ignore:disabled {
  opacity: 0.45;
  cursor: default;
}

/* 统一对话框容器：dialog 限高到视口可用区，内容区自己滚动，头/脚固定。 */
.bc-dialog-capped {
  max-height: 100%;
}
.bc-dialog-content {
  min-height: 0;
  max-height: 100%;
}
.bc-dialog-scroll {
  max-height: min(68vh, 720px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 2px;
}

/* 索引对话框的分区标签：概览 / 分块 / 定时任务 / 手动补嵌 */
.bc-tabs {
  display: flex;
  gap: 2px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  margin-bottom: 10px;
}
.bc-tab {
  position: relative;
  border: none;
  background: transparent;
  padding: 6px 10px;
  border-radius: 6px 6px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.bc-tab:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-tab[data-active] {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  box-shadow: inset 0 -2px 0 var(--dsw-alias-label-primary);
}
.bc-tab-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-left: 5px;
  vertical-align: 1px;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
}
.bc-tab-dot[data-tone='warn'] {
  background: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-tab-panel {
  display: flex;
  flex-direction: column;
}
.bc-tab-section {
  margin-bottom: 14px;
}
.bc-tab-section > h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-tab-hint {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
}

.bc-index-health {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.bc-index-health h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-index-note {
  margin-left: 6px;
  font-size: 11px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
}
.bc-index-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-index-row strong {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  text-align: right;
}
.bc-index-warn {
  color: var(--dsw-alias-state-warning-primary, #e0b341) !important;
}
.bc-index-sample {
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
}
.bc-index-domain-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 90px auto;
  gap: 8px;
  align-items: center;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-index-domain-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bc-index-domain-bar {
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.14));
}
.bc-index-domain-bar > div {
  height: 100%;
  border-radius: 2px;
  background: var(--dsw-alias-label-primary, #f9fafb);
}
.bc-index-domain-row > span:last-child {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.bc-cron-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 4px 0 8px;
  padding: 6px 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 35%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 8%, transparent);
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.bc-cron-alert-text {
  color: var(--dsw-alias-label-primary);
}
.bc-cron-alert-actions {
  display: inline-flex;
  gap: 6px;
  margin-left: auto;
}
.bc-cron-flag {
  margin-left: 6px;
  padding: 0 5px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-cron-row[data-zombie='true'] {
  opacity: 0.55;
}

.bc-cron-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 6px 0 4px;
}
.bc-cron-filter-input {
  flex: 1 1 120px;
  min-width: 100px;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}
.bc-cron-filter-count {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
}

.bc-cron-all {
  margin-top: 6px;
}
.bc-cron-all > summary {
  cursor: pointer;
  list-style: none;
  padding: 2px 0;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  user-select: none;
}
.bc-cron-all > summary::-webkit-details-marker {
  display: none;
}
.bc-cron-all > summary::before {
  content: '▸';
  margin-right: 6px;
  display: inline-block;
  transition: transform 0.12s ease;
}
.bc-cron-all[open] > summary::before {
  transform: rotate(90deg);
}
.bc-cron-all-list {
  margin-top: 4px;
  padding-left: 2px;
}

.bc-cron-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto auto;
  gap: 8px;
  align-items: center;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-cron-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary, #3fb950);
}
.bc-cron-row[data-status='warn'] .bc-cron-dot {
  background: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-cron-row[data-status='bad'] .bc-cron-dot {
  background: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-cron-row[data-status='unknown'] .bc-cron-dot {
  background: var(--dsw-alias-label-tertiary, #8b8b94);
}
.bc-cron-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-cron-age {
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.bc-cron-interval {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

.bc-index-health {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.bc-index-section {
  display: block;
  margin: 0 0 4px;
  padding: 0 0 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-index-section:last-child {
  border-bottom: 0;
}
.bc-index-section > summary {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  cursor: pointer;
  list-style: none;
  user-select: none;
}
.bc-index-section > summary::-webkit-details-marker {
  display: none;
}
.bc-index-section > summary::before {
  content: '▸';
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  transition: transform 0.12s ease;
}
.bc-index-section[open] > summary::before {
  transform: rotate(90deg);
}
.bc-index-section > summary h4 {
  margin: 0;
}
.bc-index-section > summary:hover h4 {
  color: var(--dsw-alias-label-primary);
}
.bc-auto {
  display: flex;
  flex-direction: column;
}`
