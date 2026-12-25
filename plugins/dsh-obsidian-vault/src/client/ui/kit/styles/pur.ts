/**
 * PurStudio canvas chrome: the element editor dialog frame, its sections and
 * field layouts, the menu sizing, the hover hint chip and the notice toast.
 * Every visual value comes from the shared tokens so the canvas panels read
 * like the rest of the workspace.
 * @module dsh-obsidian-vault/client/ui/kit/styles/pur
 */
export const PUR_STYLE = `
.ov-pur-dialog { width: min(460px, 92vw); max-height: 86vh; }
.ov-pur-dialog-wide { width: min(560px, 92vw); }
.ov-pur-esc { margin-left: auto; }
.ov-pur-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  flex: 0 0 auto;
}
.ov-pur-section { display: flex; flex-direction: column; gap: 8px; }
.ov-pur-section-head { display: flex; align-items: center; gap: 8px; }
.ov-pur-section-title {
  font-size: 11px;
  letter-spacing: .06em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
}
.ov-pur-section-rule { flex: 1; height: 1px; background: var(--dsw-alias-border-l1, #2a2a30); }
.ov-pur-fields { display: grid; gap: 8px; }
.ov-pur-row { display: flex; gap: 8px; align-items: center; }
.ov-pur-col { display: flex; flex-direction: column; gap: 4px; }
.ov-pur-span { grid-column: 1 / -1; justify-self: start; }
.ov-pur-start { align-self: flex-start; }
.ov-pur-check { display: flex; gap: 8px; align-items: center; }
.ov-pur-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; tab-size: 2; }
.ov-pur-menu { width: max-content; min-width: 168px; max-width: 280px; }
.ov-pur-menu-sub { min-width: 180px; max-height: 60vh; }
.ov-pur-menu-slider { width: 90px; }
.ov-pur-note-list { max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; }
.ov-pur-hint {
  position: absolute;
  padding: 3px 7px;
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  border: 1px solid var(--dsw-alias-border-l2, #3a3a42);
  box-shadow: 0 2px 8px rgba(0, 0, 0, .35);
  color: var(--dsw-alias-label-primary, #e8e8ea);
  white-space: nowrap;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 11px;
  pointer-events: none;
  z-index: 6;
}
.ov-pur-notice {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  border: 1px solid var(--dsw-alias-border-l2, #3a3a42);
  color: var(--dsw-alias-label-primary, #e8e8ea);
  border-radius: 6px;
  padding: 6px 14px;
  font-size: 12px;
  pointer-events: none;
}

/* Canvas right rail: inspector cards, board outline, image list and preview. */
.ov-pur-rail-stats { padding: 0 2px 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8b8b94); }
.ov-pur-rail-empty {
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 12px;
  line-height: 1.55;
  text-align: center;
  padding: 20px 10px;
  overflow-wrap: anywhere;
}
.ov-pur-rail-empty-hint { margin-top: 6px; font-size: 11px; line-height: 1.6; opacity: .85; }
.ov-pur-rail-card {
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  padding: 9px 10px;
  margin: 0 0 8px;
}
.ov-pur-rail-card-head { display: flex; align-items: center; gap: 6px; margin-bottom: 5px; }
.ov-pur-rail-kind {
  font-size: 10px;
  letter-spacing: .04em;
  text-transform: uppercase;
  color: var(--dsw-alias-brand-primary, #7d94ff);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 14%, transparent);
  border-radius: 999px;
  padding: 1px 7px;
  white-space: nowrap;
}
.ov-pur-rail-lock {
  margin-left: auto;
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 4px;
  padding: 0 5px;
  white-space: nowrap;
}
.ov-pur-rail-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--dsw-alias-label-primary, #e8e8ea);
  overflow-wrap: anywhere;
  margin-bottom: 4px;
}
.ov-pur-rail-rename { display: flex; align-items: center; gap: 4px; margin-bottom: 4px; }
.ov-pur-rail-rename-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 4px 6px;
  font: inherit;
  font-size: 12px;
  color: var(--dsw-alias-label-primary, #e8e8ea);
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 5px;
  outline: none;
}
.ov-pur-rail-rename-input:focus { border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.ov-pur-rail-summary {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 9em;
  overflow: auto;
  margin-bottom: 6px;
}
.ov-pur-rail-meta { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 10px; margin: 0; font-size: 11.5px; }
.ov-pur-rail-meta-key { color: var(--dsw-alias-label-tertiary, #8b8b94); white-space: nowrap; }
.ov-pur-rail-meta-value { margin: 0; color: var(--dsw-alias-label-secondary, #b6b6bd); overflow-wrap: anywhere; }
.ov-pur-rail-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.ov-pur-rail-action {
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  background: transparent;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  border-radius: 5px;
  padding: 3px 8px;
  font: inherit;
  font-size: 11px;
  line-height: 1.5;
  cursor: pointer;
  white-space: nowrap;
}
.ov-pur-rail-action:hover {
  border-color: var(--dsw-alias-border-l2, #3a3a42);
  color: var(--dsw-alias-label-primary, #e8e8ea);
  background: var(--dsw-alias-bg-layer-2, #232329);
}
.ov-pur-rail-action:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.ov-pur-rail-action-primary {
  color: var(--dsw-alias-brand-primary, #7d94ff);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent);
}
.ov-pur-rail-action-primary:hover {
  color: var(--dsw-alias-label-primary, #e8e8ea);
  border-color: var(--dsw-alias-brand-primary, #4d6bfe);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 18%, transparent);
}
.ov-pur-rail-search {
  width: calc(100% - 4px);
  margin: 0 2px 8px;
  padding: 5px 8px;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  color: inherit;
  font: inherit;
  font-size: 12px;
  box-sizing: border-box;
}
.ov-pur-rail-search:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.ov-pur-rail-search::placeholder { color: var(--dsw-alias-label-tertiary, #8b8b94); }
.ov-pur-rail-outline, .ov-pur-rail-images { display: flex; flex-direction: column; gap: 1px; }
.ov-pur-rail-row { display: flex; align-items: center; gap: 2px; border-radius: 4px; }
.ov-pur-rail-row:hover { background: var(--dsw-alias-bg-layer-2, #232329); }
.ov-pur-rail-row.ov-pur-rail-active { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 14%, transparent); }
.ov-pur-rail-caret {
  flex: 0 0 auto;
  width: 18px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font: inherit;
  font-size: 10px;
  padding: 0;
  border-radius: 4px;
  cursor: pointer;
}
.ov-pur-rail-caret:hover { background: var(--dsw-alias-bg-layer-2, #232329); color: var(--dsw-alias-label-primary, #e8e8ea); }
.ov-pur-rail-caret-empty { pointer-events: none; }
.ov-pur-rail-row-label {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  text-align: left;
  padding: 4px 6px 4px 2px;
  border-radius: 4px;
  cursor: pointer;
}
.ov-pur-rail-row-label:hover, .ov-pur-rail-row.ov-pur-rail-active .ov-pur-rail-row-label { color: var(--dsw-alias-label-primary, #e8e8ea); }
.ov-pur-rail-row-label:focus-visible,
.ov-pur-rail-caret:focus-visible,
.ov-pur-rail-image:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: -2px; }
.ov-pur-rail-row-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ov-pur-rail-row .ov-tab-count { flex: 0 0 auto; }
.ov-pur-rail-image {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
}
.ov-pur-rail-image:hover { background: var(--dsw-alias-bg-layer-2, #232329); }
.ov-pur-rail-image.ov-pur-rail-active { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 14%, transparent); }
.ov-pur-rail-thumb {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  background: var(--dsw-alias-bg-layer-2, #232329);
  display: flex;
  align-items: center;
  justify-content: center;
}
.ov-pur-rail-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ov-pur-rail-thumb-fallback { color: var(--dsw-alias-label-tertiary, #8b8b94); font-size: 16px; line-height: 1; }
.ov-pur-rail-image-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.ov-pur-rail-image-name { font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-secondary, #b6b6bd); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ov-pur-rail-image.ov-pur-rail-active .ov-pur-rail-image-name { color: var(--dsw-alias-label-primary, #e8e8ea); }
.ov-pur-rail-image-meta { font-size: 10.5px; line-height: 1.4; color: var(--dsw-alias-label-tertiary, #8b8b94); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Rail preview: header with back, image zoom, read-only note. */
.ov-pur-rail-preview { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.ov-pur-rail-preview-head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  flex: 0 0 auto;
}
.ov-pur-rail-preview-head .ov-button { flex: 0 0 auto; font-size: 11px; padding: 3px 6px; }
.ov-pur-rail-preview-locate { display: flex; gap: 4px; padding: 6px 10px 0; flex: 0 0 auto; }
.ov-pur-rail-preview-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  color: var(--dsw-alias-label-primary, #e8e8ea);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ov-pur-rail-preview-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 10px; }
.ov-pur-rail-preview-media { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 8px; padding: 8px 10px 12px; }
.ov-pur-rail-preview-tools { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; flex: 0 0 auto; }
.ov-pur-rail-preview-zoom { min-width: 38px; text-align: center; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8b8b94); }
.ov-pur-rail-preview-frame { flex: 0 0 auto; width: 100%; display: flex; justify-content: center; align-items: flex-start; padding: 4px 0; }
.ov-pur-rail-preview-img { display: block; height: auto; max-width: none; border-radius: 4px; background: var(--dsw-alias-bg-layer-2, #232329); }
.ov-pur-rail-preview-media .ov-pur-rail-meta { flex: 0 0 auto; }
.ov-pur-rail-preview-note-title { font-size: 15px; font-weight: 600; line-height: 1.35; color: var(--dsw-alias-label-primary, #e8e8ea); overflow-wrap: anywhere; }
.ov-pur-rail-preview-note-path { margin: 2px 0 10px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8b8b94); overflow-wrap: anywhere; }
.ov-pur-rail-preview-note-body { max-width: none; font-size: 13px; line-height: 1.55; color: var(--dsw-alias-label-primary, #e8e8ea); }
.ov-pur-rail-preview-note-body h1,
.ov-pur-rail-preview-note-body h2,
.ov-pur-rail-preview-note-body h3,
.ov-pur-rail-preview-note-body h4,
.ov-pur-rail-preview-note-body h5,
.ov-pur-rail-preview-note-body h6 { margin: 1.1em 0 .4em; }
.ov-pur-rail-preview-note-body h1 { font-size: 1.35em; }
.ov-pur-rail-preview-note-body h2 { font-size: 1.25em; }
.ov-pur-rail-preview-note-body h3 { font-size: 1.15em; }
.ov-pur-rail-preview-note-body h4,
.ov-pur-rail-preview-note-body h5,
.ov-pur-rail-preview-note-body h6 { font-size: 1em; }
.ov-pur-rail-preview-note-body p { margin: 0 0 .7rem; }
.ov-pur-rail-preview-note-body ul,
.ov-pur-rail-preview-note-body ol { margin: 0 0 .7rem; padding-left: 1.4em; }
`
