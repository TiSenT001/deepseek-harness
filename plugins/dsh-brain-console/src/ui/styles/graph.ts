/** 神经全景：工具栏、画布、侧栏与页面级全高布局。 */
export const graph = `/* ---- 视图容器 ---- */
.bc-graph {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
.bc-root[data-view='graph'] .bc-scroll {
  overflow: hidden;
  padding: 14px 18px 16px;
}
.bc-root[data-view='graph'] .bc-inner {
  height: 100%;
  max-width: none;
  gap: 10px;
}

/* ---- 标题行 ---- */
.bc-graph-head {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
}
.bc-graph-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
}
.bc-graph-stats {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---- 工具栏 ---- */
.bc-graph-toolbar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-secondary);
}
.bc-graph-toolbar-spacer {
  flex: 1 1 auto;
}
.bc-graph-search {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 200px;
  min-width: 160px;
  max-width: 300px;
}
.bc-graph-search-icon {
  position: absolute;
  left: 8px;
  display: inline-flex;
  color: var(--dsw-alias-label-tertiary);
  pointer-events: none;
}
.bc-graph-search-input {
  width: 100%;
  height: 26px;
  padding: 0 26px 0 26px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  outline: none;
}
.bc-graph-search-input::placeholder {
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-search-input:focus {
  border-color: var(--dsw-alias-brand-primary);
}
.bc-graph-search-clear {
  position: absolute;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.bc-graph-search-clear:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-search-results {
  position: absolute;
  top: 30px;
  left: 0;
  right: 0;
  z-index: 12;
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 264px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
}
.bc-graph-search-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 26px;
  padding: 3px 7px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}
.bc-graph-search-item:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-search-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-graph-search-type {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
}
.bc-graph-search-empty {
  padding: 6px 7px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

/* ---- 胶囊按钮 / 浮层 ---- */
.bc-graph-pop {
  position: relative;
}
.bc-graph-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
}
.bc-graph-chip:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-chip[data-active='true'] {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-graph-chip-count {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-graph-chip-badge {
  min-width: 14px;
  height: 14px;
  padding: 0 4px;
  border-radius: 7px;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base, #fff);
  font-size: 9px;
  line-height: 14px;
  text-align: center;
}
.bc-graph-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
}
.bc-graph-pop-panel {
  position: absolute;
  top: 30px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.3);
}
.bc-graph-pop-panel[data-positioned='false'] {
  visibility: hidden;
}
.bc-graph-pop-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bc-graph-pop-title {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-pop-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.bc-graph-pop .bc-graph-chip {
  height: 22px;
  padding: 0 7px;
}
.bc-graph-pop-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l2);
}
.bc-graph-pop-action {
  padding: 2px 4px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.bc-graph-pop-action:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
}
.bc-graph-pop-note {
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}
.bc-graph-toggle:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-graph-toggle[data-on] {
  color: var(--dsw-alias-label-primary);
}
.bc-graph-toggle-knob {
  position: relative;
  flex: none;
  width: 24px;
  height: 13px;
  border-radius: 7px;
  background: var(--dsw-alias-border-l2);
  transition: background 0.15s ease;
}
.bc-graph-toggle[data-on] .bc-graph-toggle-knob {
  background: var(--dsw-static-blue-500);
}
.bc-graph-toggle-knob::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #fff;
  transition: left 0.15s ease;
}
.bc-graph-toggle[data-on] .bc-graph-toggle-knob::after {
  left: 13px;
}
.bc-graph-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-graph-select {
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
}
.bc-graph-range {
  display: grid;
  grid-template-columns: 56px 1fr 36px;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-graph-range input[type='range'] {
  width: 100%;
  height: 2px;
  margin: 0;
  appearance: none;
  border-radius: 1px;
  background: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  cursor: pointer;
}
.bc-graph-range input[type='range']::-webkit-slider-thumb {
  appearance: none;
  width: 11px;
  height: 11px;
  border: none;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
}
.bc-graph-range input[type='range']::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border: none;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
}
.bc-graph-range-value {
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

/* ---- 缩放组 ---- */
.bc-graph-zoom {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.bc-graph-value {
  min-width: 42px;
  margin-right: 2px;
  text-align: right;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-graph-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.bc-graph-icon-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

/* ---- 画布 ---- */
.bc-graph-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  gap: 8px;
  min-height: 0;
}
.bc-graph-canvas-wrap {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 220px;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.bc-graph-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: none;
}
.bc-graph-labels {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.bc-graph-tooltip {
  position: absolute;
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-width: 300px;
  padding: 3px 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
  transform: translate(-50%, 0);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.1s ease;
}
.bc-graph-tooltip[data-visible='true'] {
  opacity: 1;
}
.bc-graph-tooltip-title {
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.bc-graph-tooltip-meta {
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-hint {
  position: absolute;
  left: 10px;
  bottom: 8px;
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
  opacity: 0.8;
  pointer-events: none;
}
.bc-graph-expanding {
  position: absolute;
  right: 10px;
  bottom: 8px;
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--dsw-alias-bg-overlay, rgba(0, 0, 0, 0.4));
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
}
.bc-graph-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, transparent);
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  pointer-events: none;
}
.bc-graph-body[data-side='open'] .bc-graph-overlay {
  right: 240px;
}
.bc-graph-error {
  flex: none;
}

/* ---- 侧栏 ---- */
.bc-graph-side {
  display: flex;
  flex: 0 0 232px;
  flex-direction: column;
  gap: 10px;
  width: 232px;
  overflow-y: auto;
  padding-right: 2px;
}
.bc-graph-side-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bc-graph-side-title {
  margin: 0;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-side-empty {
  margin: 0;
  padding: 4px 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-selected {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.bc-graph-selected-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-selected-label {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-graph-selected-meta {
  margin: 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-selected-actions {
  display: flex;
  gap: 4px;
}
.bc-graph-fields {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  font-size: 11px;
}
.bc-graph-fields > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.bc-graph-fields dt {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-fields dd {
  margin: 0;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.bc-graph-edge-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 220px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.bc-graph-edge-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding: 3px 6px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}
.bc-graph-edge-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-edge-dir {
  flex: none;
  width: 10px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
}
.bc-graph-edge-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-graph-edge-weight {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.bc-graph-action {
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.bc-graph-action:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-node-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 300px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.bc-graph-node-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 4px 6px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}
.bc-graph-node-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-node-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-graph-node-degree {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.bc-graph-stats-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0;
  font-size: 11px;
}
.bc-graph-stats-list > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.bc-graph-stats-list dt {
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-stats-list dd {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

/* ---- 窄屏：画布独占，详情收起 ---- */
@media (max-width: 900px) {
  .bc-graph-side,
  .bc-graph-side-toggle {
    display: none;
  }
  .bc-graph-body[data-side='open'] .bc-graph-overlay {
    right: 0;
  }
}

.bc-settings-collapse {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.bc-settings-collapse h3 {
  margin: 0;
}
.bc-settings-caret {
  display: inline-block;
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
  transition: transform 0.15s ease;
}
.bc-settings-caret[data-collapsed='true'] {
  transform: rotate(-90deg);
}`
