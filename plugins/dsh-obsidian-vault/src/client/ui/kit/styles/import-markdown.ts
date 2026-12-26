/**
 * IMPORT_MARKDOWN_STYLE rules: the Markdown import dialog and its file list,
 * folder picker, failure list, and the explorer's busy import button.
 * @module dsh-obsidian-vault/client/ui/kit/styles/import-markdown
 */
export const IMPORT_MARKDOWN_STYLE = `
.ov-explorer-tool[disabled] { opacity: .4; cursor: default; }
.ov-explorer-tool[disabled]:hover {
  background: none;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
}
.ov-md-import-dialog { width: min(560px, 94vw); }
.ov-md-import-picker {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px;
  border: 1px dashed var(--dsw-alias-border-l2, #3a3a42);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, #1b1b1f);
  transition: border-color .12s ease, background .12s ease;
}
.ov-md-import-picker[data-dragging='true'] {
  border-color: var(--dsw-alias-brand-primary, #4d6bfe);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent);
}
.ov-md-import-drop-hint {
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 11px;
  line-height: 1.5;
}
.ov-md-import-files-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font-size: 12px;
}
.ov-md-import-count {
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.ov-md-import-empty {
  margin: 0;
  padding: 14px;
  border: 1px dashed var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 8px;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 12px;
  text-align: center;
}
.ov-md-import-files {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: min(30vh, 240px);
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}
.ov-md-import-file {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, #1b1b1f);
}
.ov-md-import-file-icon {
  display: inline-flex;
  flex: 0 0 auto;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
}
.ov-md-import-file-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary, #e8e8ea);
  font-size: 12.5px;
}
.ov-md-import-file-size {
  flex: 0 0 auto;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.ov-md-import-remove {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: none;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  cursor: pointer;
}
.ov-md-import-remove:hover {
  background: var(--dsw-alias-bg-layer-2, #232329);
  color: var(--dsw-alias-label-primary, #e8e8ea);
}
.ov-md-import-remove[disabled] { opacity: .4; cursor: default; }
.ov-md-import-remove[disabled]:hover {
  background: none;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
}
.ov-md-import-remove:focus-visible,
.ov-md-import-dialog .ov-select-trigger:focus-visible,
.ov-md-import-dialog .ov-dialog-button:focus-visible,
.ov-md-import-dialog .ov-dialog-close:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-brand-primary, #4d6bfe);
  outline-offset: 1px;
}
.ov-md-import-folder {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.ov-md-import-folder-label {
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font-size: 12px;
}
.ov-md-import-folder .ov-select {
  flex: 1 1 180px;
  min-width: 0;
}
.ov-md-import-folder .ov-select-trigger { width: 100%; }
.ov-md-import-progress {
  margin: 0;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.ov-md-import-failures {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #ff6b6b) 40%, transparent);
  border-radius: 7px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ff6b6b) 8%, transparent);
}
.ov-md-import-failures-title {
  color: var(--dsw-alias-state-error-primary, #ff6b6b);
  font-size: 12px;
  font-weight: 600;
}
.ov-md-import-summary {
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font-size: 11.5px;
  line-height: 1.5;
}
.ov-md-import-failure-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ov-md-import-failure {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  font-size: 12px;
  line-height: 1.5;
}
.ov-md-import-failure-name {
  color: var(--dsw-alias-label-primary, #e8e8ea);
  word-break: break-all;
}
.ov-md-import-failure-reason {
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  word-break: break-word;
}
.ov-md-import-failure-detail {
  flex: 1 1 100%;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 11px;
  word-break: break-word;
}
`
