/** 设置页。 */
export const settings = `.bc-settings {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0 16px;
}
.bc-settings-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.bc-settings-head h2 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-settings-head p,
.bc-settings-group p {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-tertiary);
}
.bc-settings-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-settings-group h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-settings-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-settings-row label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.bc-settings-input {
  width: 64px;
  padding: 3px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-settings-notice {
  padding: 6px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #3fb950) 12%, transparent);
  color: var(--dsw-alias-state-success-primary, #3fb950);
  font-size: 12px;
}

.bc-section-collapse {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
  font-size: 11px;
}
.bc-section-collapse:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-section-collapse > span {
  display: inline-block;
  transition: transform 0.12s ease;
}
.bc-section-collapse > span[data-collapsed] {
  transform: rotate(-90deg);
}
.bc-dock-levels {
  display: inline-flex;
  gap: 2px;
}
.bc-dock-level {
  padding: 1px 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  cursor: pointer;
}
.bc-dock-level[data-active] {
  border-color: var(--dsw-alias-label-secondary);
  color: var(--dsw-alias-label-primary);
}
.bc-settings-order {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bc-settings-order-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.bc-settings-order-name {
  flex: 1;
  color: var(--dsw-alias-label-primary);
}

.bc-dep-zoom {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bc-dep-zoom-value {
  min-width: 42px;
  text-align: center;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-dep-edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 10;
  pointer-events: stroke;
  cursor: pointer;
}
.bc-dep-edge[data-active='true'] {
  stroke: var(--dsw-alias-label-primary);
  stroke-width: 2;
}
.bc-dep-edge[data-active='true'] + .bc-dep-edge-hit {
  stroke: transparent;
}
.bc-dep-node[data-active='true'] rect {
  stroke: var(--dsw-alias-label-primary);
  stroke-width: 1.6;
}
.bc-dep-row[data-active='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  border-radius: 4px;
}

.bc-dependency {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bc-dep-graph {
  display: block;
  min-height: 120px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-dep-group {
  font-size: 11px;
  fill: var(--dsw-alias-label-tertiary);
}
.bc-dep-edge {
  fill: none;
  stroke: var(--dsw-alias-border-l2);
  stroke-width: 1.2;
}
.bc-dep-node {
  cursor: pointer;
  color: var(--dsw-alias-label-primary);
}
.bc-dep-node rect {
  fill: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.08));
  stroke: var(--dsw-alias-border-l2);
}
.bc-dep-node[data-running='true'] rect {
  stroke: var(--dsw-alias-state-success-primary, #3fb950);
}
.bc-dep-node:hover rect {
  fill: var(--dsw-alias-interactive-bg-hover);
}
.bc-dep-node text {
  font-size: 11px;
  fill: var(--dsw-alias-label-primary);
}
.bc-dep-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 180px;
  overflow-y: auto;
}
.bc-dep-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-dep-from {
  font-family: var(--ds-font-family-code, monospace);
}
.bc-dep-to {
  font-family: var(--ds-font-family-code, monospace);
  color: var(--dsw-alias-label-primary);
}
.bc-dep-arrow {
  color: var(--dsw-alias-label-tertiary);
}
.bc-dep-note {
  color: var(--dsw-alias-label-tertiary);
}

.bc-storage {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bc-storage-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px 16px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-storage-total {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.bc-storage-total > span {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-storage-total > strong {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.bc-storage-time {
  margin-left: auto;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-storage-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.bc-storage-head {
  display: grid;
  grid-template-columns: 1fr auto 44px;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}
.bc-storage-label {
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-storage-head > strong {
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.bc-storage-share {
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-storage-bar {
  height: 5px;
  border-radius: 3px;
  background: var(--dsw-alias-border-l1);
  overflow: hidden;
}
.bc-storage-fill {
  height: 100%;
  border-radius: 3px;
  background: var(--dsw-alias-label-secondary);
}
.bc-storage-meta {
  display: flex;
  gap: 10px;
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-storage-hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.bc-checkup-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
.bc-checkup-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-checkup-cell > span {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-checkup-cell > strong {
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.bc-checkup-cell[data-tone='bad'] > strong {
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-checkup-cell[data-tone='warn'] > strong {
  color: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-checkup-section {
  margin: 8px 0;
}
.bc-checkup-section h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-checkup-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bc-checkup-tag {
  padding: 1px 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  font-size: 11px;
  font-family: var(--ds-font-family-code, monospace);
  color: var(--dsw-alias-label-secondary);
}
.bc-checkup-tag[data-tone='bad'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-checkup-tag[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 45%, transparent);
  color: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-checkup-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bc-checkup-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

.bc-auto-bundle-missing {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  text-decoration: line-through;
}

.bc-auto-summary {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-auto-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bc-auto-row {
  padding: 7px 4px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-auto-main {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}
.bc-auto-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary, #3fb950);
}
.bc-auto-row[data-ok='false'] .bc-auto-dot {
  background: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-auto-unit {
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, monospace);
}
.bc-auto-attempt,
.bc-auto-ok,
.bc-auto-time {
  color: var(--dsw-alias-label-tertiary);
}
.bc-auto-time {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.bc-auto-sub,
.bc-auto-bundle {
  margin-left: 15px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-auto-bundle {
  margin-top: 2px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-auto-bundle-link {
  color: var(--dsw-alias-label-secondary);
  text-decoration: underline dotted;
  text-underline-offset: 2px;
}
.bc-auto-bundle-link:hover {
  color: var(--dsw-alias-label-primary);
}

.bc-trend-limit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-trend-limit-input {
  width: 96px;
  padding: 2px 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}

.bc-trend-chart {
  position: relative;
}
.bc-trend-threshold {
  stroke: var(--dsw-alias-state-warning-primary, #e0b341);
  stroke-width: 1.2;
  stroke-dasharray: 5 4;
  opacity: 0.8;
}
.bc-trend-threshold-tag {
  position: absolute;
  right: 8px;
  transform: translateY(-50%);
  padding: 1px 7px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 45%, transparent);
  border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #1d1d22) 88%, transparent);
  color: var(--dsw-alias-state-warning-primary, #e0b341);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
  pointer-events: none;
  backdrop-filter: blur(2px);
}
.bc-trend-threshold-tag-over {
  color: var(--dsw-alias-label-primary, #f9fafb);
  border-color: var(--dsw-alias-state-error-primary, #e35d6a);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 22%, var(--dsw-alias-bg-layer-1, #1d1d22));
}
.bc-trend-delta {
  margin-right: 8px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.bc-trend-delta-bad {
  color: var(--dsw-alias-state-error-primary, #e35d6a);
  font-weight: 600;
}

.bc-trend-marker {
  position: absolute;
  box-sizing: border-box;
  width: 9px;
  height: 9px;
  margin: -4.5px 0 0 -4.5px;
  border: 1.5px solid var(--dsw-alias-label-primary, #f9fafb);
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--dsw-alias-label-primary, #f9fafb) 12%, transparent);
  pointer-events: none;
}
.bc-trend-guide {
  stroke: var(--dsw-alias-border-l4);
  stroke-width: 1;
}
.bc-trend-dot {
  fill: var(--dsw-alias-brand-primary);
}
.bc-trend-axis {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.bc-trend-empty {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-trend-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}
`
