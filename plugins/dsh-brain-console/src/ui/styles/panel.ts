/** 概览指标与状态点。 */
export const panel = `/* ---- 概览指标 ---- */
.bc-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
}
.bc-kpis-secondary {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.bc-kpi.bc-kpi-secondary {
  flex: 1 1 220px;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 6px 10px;
}
.bc-kpi.bc-kpi-secondary .bc-kpi-value {
  font-size: 13px;
  font-weight: 600;
}
.bc-kpi.bc-kpi-secondary .bc-kpi-hint {
  margin-left: auto;
}
.bc-kpi {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.bc-kpi[data-tone='warn'] {
  border-color: transparent;
  background: var(--dsw-alias-state-warn-tertiary);
}
.bc-kpi-label {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-kpi-value {
  font-size: calc(var(--dsh-content-font-size, 14px) + 6px);
  font-weight: 500;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-kpi-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 可点开的指标卡（失败边明细） */
.bc-kpi-action {
  cursor: pointer;
  font: inherit;
  text-align: left;
}
@media (hover: hover) {
  .bc-kpi-action:hover {
    border-color: var(--dsw-alias-border-l4);
  }
}
/* 顶部异常提示 chip：只有运行中但健康探测失败时出现 */
.bc-header-alert {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  height: 22px;
  padding: 0 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 10%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
@media (hover: hover) {
  .bc-header-alert:hover {
    background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 16%, transparent);
  }
}
.bc-header-alert:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

/* 指标卡里的迷你趋势线 */
.bc-spark {
  display: block;
  margin-top: 3px;
  color: var(--dsw-alias-label-tertiary);
}
`
