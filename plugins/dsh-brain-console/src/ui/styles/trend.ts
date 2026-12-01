/** 指标趋势对话框。 */
export const trend = `/* ---- 指标趋势对话框 ---- */
.bc-trend {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bc-trend-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.bc-trend-ranges {
  display: flex;
  align-items: center;
  gap: 2px;
}
.bc-trend-readout {
  margin-left: auto;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-trend-chart {
  padding: 4px 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  cursor: crosshair;
}
.bc-trend-chart svg {
  display: block;
}
.bc-trend-line {
  fill: none;
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 1.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.bc-trend-area {
  fill: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  stroke: none;
}
.bc-backup-actions {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}
.bc-backup-restore,
.bc-backup-cancel {
  padding: 1px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  cursor: pointer;
}
.bc-backup-restore:hover:not(:disabled),
.bc-backup-cancel:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
}
.bc-backup-restore-danger {
  border-color: var(--dsw-alias-state-error-primary, #e35d6a);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-backup-restore:disabled,
.bc-backup-cancel:disabled {
  opacity: 0.45;
  cursor: default;
}
.bc-badge-auto {
  margin-left: 8px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px;
}

.bc-checkup-tag-btn {
  cursor: pointer;
  font: inherit;
  background: transparent;
}
.bc-checkup-tag-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-checkup-index {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}
.bc-checkup-usage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-checkup-usage-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 11px;
}
.bc-checkup-use-file {
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, monospace);
}
.bc-checkup-usage-row code {
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, monospace);
  white-space: pre-wrap;
  word-break: break-all;
}

.bc-checkup-delta {
  margin: 2px 0 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.05));
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}
.bc-checkup-bloat {
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-checkup-bloat:last-child {
  border-bottom: 0;
}
.bc-checkup-row-btn {
  width: 100%;
  border: none;
  background: transparent;
  cursor: pointer;
  color: inherit;
  text-align: left;
}
.bc-checkup-row-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-checkup-columns {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 8px;
}
.bc-checkup-tag-type {
  margin-left: 5px;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, monospace);
}
.bc-checkup-trend {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 0 4px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-checkup-trend-row {
  display: grid;
  grid-template-columns: 72px 1fr 56px 36px;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-checkup-trend-range {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.bc-checkup-history-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 4px;
}
.bc-checkup-trend-row > strong {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.bc-checkup-spark {
  color: var(--dsw-alias-label-tertiary);
  height: 18px;
}

.bc-checkup-history {
  margin-top: 10px;
}
.bc-checkup-history > summary {
  cursor: pointer;
  list-style: none;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  user-select: none;
}
.bc-checkup-history > summary::-webkit-details-marker {
  display: none;
}
.bc-checkup-history > summary::before {
  content: '▸';
  margin-right: 6px;
  display: inline-block;
  transition: transform 0.12s ease;
}
.bc-checkup-history[open] > summary::before {
  transform: rotate(90deg);
}
.bc-checkup-history-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
}
.bc-checkup-history-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 2px 0;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.bc-checkup-history-at {
  min-width: 118px;
  color: var(--dsw-alias-label-tertiary);
}

.bc-header-alert[data-tone='bad'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 10%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}

.bc-settings-wide {
  flex: 1 1 260px;
}
.bc-settings-input-wide {
  flex: 1;
  min-width: 180px;
  padding: 3px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-settings-derived {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-settings-derived-row {
  display: flex;
  gap: 8px;
}
.bc-settings-derived-row > span {
  min-width: 72px;
}
.bc-settings-derived-row > code {
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, monospace);
  word-break: break-all;
}
`
