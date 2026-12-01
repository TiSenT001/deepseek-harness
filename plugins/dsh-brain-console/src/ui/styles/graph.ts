/** 神经全景图与图谱侧栏。 */
export const graph = `.bc-graph {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bc-graph-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.bc-graph-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-head h2 {
  margin: 0;
  font-size: 16px;
}
.bc-graph-stats {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-graph-toolbar {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-graph-toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.bc-graph-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-control input[type='range'] {
  width: 108px;
}
.bc-graph-zoom {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.bc-graph-hint {
  position: absolute;
  right: 10px;
  bottom: 10px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  pointer-events: none;
}
.bc-graph-toolbar label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-select {
  background: transparent;
  color: var(--dsw-alias-label-primary);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 11px;
}
.bc-graph-value {
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-filter-menu {
  position: relative;
}
.bc-graph-filter-menu > summary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  list-style: none;
}
.bc-graph-filter-menu > summary::-webkit-details-marker {
  display: none;
}
.bc-graph-filter-panel {
  position: absolute;
  z-index: 6;
  top: 24px;
  left: 0;
  min-width: 220px;
  max-height: 260px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
}
.bc-graph-filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bc-graph-network-filter {
  position: relative;
}
.bc-graph-network-filter > summary {
  list-style: none;
  cursor: pointer;
}
.bc-graph-network-filter > summary::-webkit-details-marker {
  display: none;
}
.bc-graph-network-list {
  position: absolute;
  z-index: 5;
  top: 24px;
  left: 0;
  min-width: 200px;
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
}
.bc-graph-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.bc-graph-filter-label {
  color: var(--dsw-alias-label-tertiary);
  margin-left: 4px;
}
.bc-graph-chip {
  appearance: none;
  border: 1px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
}
.bc-graph-chip[data-active='true'] {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-graph-body {
  display: flex;
  gap: 10px;
  min-height: 420px;
  flex: 1;
}
.bc-graph-canvas-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  height: clamp(420px, 58vh, 720px);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.02));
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
.bc-graph-canvas:active {
  cursor: grabbing;
}
.bc-graph-expanding {
  position: absolute;
  left: 10px;
  bottom: 10px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-overlay, rgba(0, 0, 0, 0.4));
  padding: 2px 8px;
  border-radius: 4px;
}
.bc-graph-side {
  width: 196px;
  flex: 0 0 196px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}
.bc-graph-side h3 {
  margin: 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-weight: 600;
}
.bc-graph-node-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 320px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.02));
}
.bc-graph-node-btn {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  padding: 3px 4px;
  border-radius: 4px;
  cursor: pointer;
}
.bc-graph-node-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-node-degree {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-graph-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.bc-graph-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.bc-graph-empty {
  padding: 24px;
  text-align: center;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 8px;
}
@media (max-width: 780px) {
  .bc-graph-body { flex-direction: column; }
  .bc-graph-side { width: auto; flex-basis: auto; }
}

.bc-graph-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-search-input {
  background: transparent;
  color: var(--dsw-alias-label-primary);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 3px 8px 3px 26px;
  font-size: 11px;
  width: 220px;
}
.bc-graph-search-icon {
  position: absolute;
  left: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  color: var(--dsw-alias-label-tertiary);
  pointer-events: none;
}
.bc-graph-search-results {
  position: absolute;
  top: 26px;
  left: 0;
  z-index: 5;
  min-width: 240px;
  max-height: 220px;
  overflow-y: auto;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 4px;
  display: flex;
  flex-direction: column;
}
.bc-graph-search-item {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  background: transparent;
  border: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  padding: 4px 6px;
  border-radius: 4px;
  text-align: left;
  cursor: pointer;
}
.bc-graph-search-item:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-search-empty {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  padding: 4px 6px;
}
.bc-graph-selected {
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.02));
}
.bc-graph-selected-title {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-selected-id {
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, monospace);
  overflow-wrap: anywhere;
}
.bc-graph-selected-meta {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-selected-actions {
  display: flex;
  gap: 4px;
}
.bc-graph-tooltip {
  position: absolute;
  z-index: 6;
  pointer-events: none;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
