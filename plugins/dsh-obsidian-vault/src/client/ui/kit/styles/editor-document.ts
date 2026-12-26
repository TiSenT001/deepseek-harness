/** EDITOR_DOCUMENT_STYLE rules: the Live Preview Markdown document editor (CodeMirror 6). */
export const EDITOR_DOCUMENT_STYLE = `/* Document editor: toolbar + CodeMirror surface + status, matching reading-view metrics. */
.ov-lp-editor {
  container-type: inline-size;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  color: var(--dsw-alias-label-primary, #e8e8ea);
}
.ov-lp-surface {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
}
.ov-lp-surface .cm-editor {
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  background: transparent;
  color: inherit;
  font-family: inherit;
}
.ov-lp-surface .cm-editor.cm-focused { outline: none; }
.ov-lp-surface .cm-scroller {
  overflow: auto;
  font-family: inherit;
  line-height: 1.6;
  scrollbar-width: thin;
}
.ov-lp-surface .cm-content {
  box-sizing: border-box;
  width: 100%;
  max-width: calc(var(--ov-line-width, 700px) + 64px);
  margin: 0 auto;
  padding: 32px 32px 64px;
  font-size: 16px;
  line-height: 1.6;
  color: var(--dsw-alias-label-primary, #e8e8ea);
  caret-color: var(--dsw-alias-brand-primary, #7d94ff);
  outline: none;
}
.ov-lp-surface .cm-line { padding: 0 2px; }
.ov-lp-surface .cm-content ::selection {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 28%, transparent);
}
.ov-lp-surface .cm-cursor,
.ov-lp-surface .cm-dropCursor {
  border-left-color: var(--dsw-alias-brand-primary, #7d94ff);
}
.ov-lp-surface .cm-selectionBackground { background: transparent; }

/* Toolbar: the heading select stays fixed while format buttons scroll horizontally
   on narrow panes; the select's themed listbox must not be clipped by the scroller. */
.ov-lp-toolbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  white-space: nowrap;
  min-width: 0;
}
.ov-lp-tool-heading { display: inline-flex; flex: 0 0 auto; align-items: center; }
.ov-lp-tool-scroll {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
}
.ov-lp-heading-select { flex: 0 0 auto; }
.ov-lp-heading-select .ov-select-trigger {
  min-width: 68px;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-2, #24242a);
  border-color: var(--dsw-alias-border-l1, #2a2a30);
  color: var(--dsw-alias-label-primary, #e8e8ea);
  font-size: 12px;
  line-height: 1.5;
}
.ov-lp-heading-select .ov-select-trigger:hover {
  border-color: var(--dsw-alias-border-l2, #3a3a42);
}
.ov-lp-heading-select .ov-select-menu { min-width: 96px; z-index: 80; }
.ov-lp-tool-group { display: inline-flex; flex: 0 0 auto; align-items: center; gap: 3px; }
.ov-lp-tool-sep {
  display: inline-block;
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--dsw-alias-border-l1, #2a2a30);
}
.ov-lp-tool {
  flex: 0 0 auto;
  padding: 3px 8px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
}
.ov-lp-tool:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2, #24242a);
  color: var(--dsw-alias-label-primary, #e8e8ea);
}
.ov-lp-tool:disabled { opacity: .45; cursor: default; }
.ov-lp-tool:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-brand-primary, #4d6bfe);
  outline-offset: 1px;
}
.ov-lp-status { flex: 0 0 auto; }
.ov-lp-file-input { display: none; }

/* CodeMirror search panel (find + replace) restyled with the vault tokens. */
.ov-lp-editor .cm-panels {
  background: var(--dsw-alias-bg-layer-2, #24242a);
  color: var(--dsw-alias-label-primary, #e8e8ea);
  border-bottom: 1px solid var(--dsw-alias-border-l1, #2a2a30);
}
.ov-lp-editor .cm-search {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-family: inherit;
  font-size: 12px;
}
.ov-lp-editor .cm-search br { flex-basis: 100%; height: 0; }
.ov-lp-editor .cm-search .cm-textfield {
  min-width: 140px;
  max-width: 220px;
  padding: 3px 7px;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  color: var(--dsw-alias-label-primary, #e8e8ea);
  font-family: inherit;
  font-size: 12px;
}
.ov-lp-editor .cm-search .cm-textfield:focus {
  outline: 1px solid var(--dsw-alias-brand-primary, #7d94ff);
  outline-offset: 1px;
}
.ov-lp-editor .cm-search .cm-button {
  padding: 3px 8px;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  background-image: none;
  color: var(--dsw-alias-label-primary, #e8e8ea);
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}
.ov-lp-editor .cm-search .cm-button:hover { background: var(--dsw-alias-bg-layer-3, #2c2c33); }
.ov-lp-editor .cm-search label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font-size: 12px;
}
.ov-lp-editor .cm-search input[type="checkbox"] { accent-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.ov-lp-editor .cm-searchMatch { background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #d29922) 35%, transparent); }
.ov-lp-editor .cm-searchMatch-selected {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 45%, transparent);
  outline: 1px solid var(--dsw-alias-brand-primary, #4d6bfe);
}
.ov-lp-editor .cm-panels input[type="text"]:focus { outline: 1px solid var(--dsw-alias-brand-primary, #7d94ff); }

/* Inline typography. */
.ov-lp-strong { font-weight: 650; }
.ov-lp-em { font-style: italic; }
.ov-lp-strike { color: var(--dsw-alias-label-tertiary, #8b8b94); text-decoration: line-through; }
.ov-lp-highlight {
  padding: 0.05em 0.2em;
  border-radius: 3px;
  background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #d29922) 32%, transparent);
}
.ov-lp-inline-code {
  padding: 0.12em 0.36em;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2, #232329);
  font-family: var(--dsw-font-code, ui-monospace, monospace);
  font-size: 0.88em;
}
.ov-lp-link { color: var(--dsw-alias-brand-primary, #7d94ff); text-decoration: none; cursor: text; }
.ov-lp-link:hover { text-decoration: underline; }
.ov-lp-link.ov-unresolved { color: var(--dsw-alias-label-tertiary, #8b8b94); text-decoration: underline dashed; }
.ov-lp-link.ov-ambiguous { text-decoration: underline dotted; }
.ov-lp-tag {
  padding: 0 2px;
  border-radius: 4px;
  color: var(--dsw-alias-brand-primary, #7d94ff);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 12%, transparent);
}
.ov-lp-comment { color: var(--dsw-alias-label-tertiary, #8b8b94); font-style: italic; opacity: .82; }

/* Headings and block rhythm. */
.ov-lp-h1, .ov-lp-h2, .ov-lp-h3, .ov-lp-h4, .ov-lp-h5, .ov-lp-h6 {
  font-weight: 650;
  line-height: 1.3;
}
.ov-lp-h1 { font-size: 1.618em; padding-top: 0.9em; padding-bottom: 0.25em; }
.ov-lp-h2 { font-size: 1.462em; padding-top: 0.85em; padding-bottom: 0.25em; }
.ov-lp-h3 { font-size: 1.318em; padding-top: 0.8em; padding-bottom: 0.2em; }
.ov-lp-h4 { font-size: 1.188em; padding-top: 0.75em; padding-bottom: 0.2em; }
.ov-lp-h5 { font-size: 1.076em; padding-top: 0.7em; padding-bottom: 0.15em; color: var(--dsw-alias-label-secondary, #b6b6bd); }
.ov-lp-h6 { font-size: 1em; padding-top: 0.7em; padding-bottom: 0.15em; color: var(--dsw-alias-label-secondary, #b6b6bd); }

/* Lists, tasks, quotes, callouts. */
.ov-lp-bullet {
  display: inline-block;
  min-width: 1.1em;
  color: var(--dsw-alias-label-secondary, #b6b6bd);
}
.ov-lp-list-num { color: var(--dsw-alias-label-secondary, #b6b6bd); font-variant-numeric: tabular-nums; }
.ov-lp-checkbox {
  margin: 0 0.45em 0 0;
  vertical-align: middle;
  accent-color: var(--dsw-alias-brand-primary, #4d6bfe);
  cursor: pointer;
}
.ov-lp-quote {
  padding-left: 12px;
  border-left: 3px solid var(--dsw-alias-brand-primary, #4d6bfe);
  color: var(--dsw-alias-label-secondary, #b6b6bd);
}
.ov-lp-callout {
  --ov-callout-color: var(--dsw-alias-brand-primary, #4d6bfe);
  padding-right: 10px;
  padding-left: 12px;
  border-left: 3px solid var(--ov-callout-color);
  background: color-mix(in srgb, var(--ov-callout-color) 9%, transparent);
}
.ov-lp-callout[data-callout="warning"],
.ov-lp-callout[data-callout="caution"],
.ov-lp-callout[data-callout="attention"] { --ov-callout-color: var(--dsw-alias-state-warning-primary, #d29922); }
.ov-lp-callout[data-callout="danger"],
.ov-lp-callout[data-callout="error"],
.ov-lp-callout[data-callout="failure"],
.ov-lp-callout[data-callout="fail"],
.ov-lp-callout[data-callout="bug"] { --ov-callout-color: var(--dsw-alias-state-error-primary, #f85149); }
.ov-lp-callout[data-callout="success"],
.ov-lp-callout[data-callout="check"],
.ov-lp-callout[data-callout="done"],
.ov-lp-callout[data-callout="tip"],
.ov-lp-callout[data-callout="hint"],
.ov-lp-callout[data-callout="important"] { --ov-callout-color: var(--dsw-alias-state-success-primary, #3fb950); }
.ov-lp-callout[data-callout="question"],
.ov-lp-callout[data-callout="help"],
.ov-lp-callout[data-callout="faq"] { --ov-callout-color: var(--dsw-alias-state-warning-primary, #d29922); }
.ov-lp-callout[data-callout="quote"],
.ov-lp-callout[data-callout="cite"] { --ov-callout-color: var(--dsw-alias-label-tertiary, #8b8b94); }
.ov-lp-callout-header { padding-top: 7px; }
.ov-lp-callout-end { padding-bottom: 8px; }
.ov-lp-callout-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ov-callout-color);
  font-size: 0.9em;
  font-weight: 650;
}
.ov-lp-callout-title .ov-callout-mark {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ov-callout-color);
}

/* Horizontal rules. */
.ov-lp-hr { padding: 0.85em 0; color: var(--dsw-alias-label-tertiary, #8b8b94); }
.ov-lp-hr-widget {
  display: inline-block;
  width: 100%;
  height: 1px;
  background: var(--dsw-alias-border-l2, #3a3a42);
  vertical-align: middle;
}

/* Images. */
.ov-lp-image { display: inline-block; max-width: 100%; vertical-align: middle; }
.ov-lp-image img {
  display: block;
  max-width: 100%;
  max-height: 70vh;
  border-radius: 6px;
}

/* Fenced code blocks (widget and active source lines). */
.ov-lp-code-widget {
  margin: 0;
  padding: 12px 14px;
  overflow-x: auto;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  font-family: var(--dsw-font-code, ui-monospace, monospace);
  font-size: 0.86em;
  line-height: 1.55;
  cursor: pointer;
}
.ov-lp-code-lang {
  margin-bottom: 6px;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-family: var(--dsw-font-ui, inherit);
  font-size: 11px;
}
.ov-lp-code-widget pre { margin: 0; }
.ov-lp-code-widget code {
  padding: 0;
  border-radius: 0;
  background: none;
  font-family: inherit;
  font-size: inherit;
  white-space: pre;
}
.ov-lp-code-line {
  padding-right: 12px;
  padding-left: 12px;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  font-family: var(--dsw-font-code, ui-monospace, monospace);
  font-size: 0.86em;
  line-height: 1.55;
}
.ov-lp-code-fence { color: var(--dsw-alias-label-tertiary, #8b8b94); }

/* Tables: rendered widget and active aligned source rows. */
.ov-lp-table-widget {
  padding: 4px 0;
  overflow-x: auto;
  cursor: pointer;
}
.ov-lp-table-widget table {
  margin: 0;
  border-collapse: collapse;
  font-size: 0.94em;
}
.ov-lp-table-widget th,
.ov-lp-table-widget td {
  padding: 5px 10px;
  border: 1px solid var(--dsw-alias-border-l1, #2a2a30);
  text-align: left;
  vertical-align: top;
}
.ov-lp-table-widget th {
  background: var(--dsw-alias-bg-layer-2, #232329);
  font-weight: 600;
}
.ov-lp-table-line {
  overflow-x: auto;
  font-family: var(--dsw-font-code, ui-monospace, monospace);
  font-size: 0.86em;
  white-space: pre;
  scrollbar-width: thin;
}
.ov-lp-table-head { color: var(--dsw-alias-label-primary, #e8e8ea); font-weight: 600; }
.ov-lp-table-delim { color: var(--dsw-alias-label-tertiary, #8b8b94); }

/* Frontmatter: collapsed property list widget and active YAML source lines. */
.ov-lp-frontmatter-widget {
  /* Block widgets must not carry vertical margins: CodeMirror measures their
     box height without margins, which would shift click-to-line mapping. */
  margin: 0;
  cursor: pointer;
}
.ov-lp-frontmatter-widget:hover { border-color: var(--dsw-alias-border-l2, #3a3a42); }
.ov-lp-frontmatter {
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  color: var(--dsw-alias-label-secondary, #b6b6bd);
  font-family: var(--dsw-font-code, ui-monospace, monospace);
  font-size: 0.86em;
}

@container (max-width: 640px) {
  .ov-lp-surface .cm-content { padding: 20px 16px 48px; }
  .ov-lp-toolbar { padding: 5px 8px; }
  .ov-lp-h1 { font-size: 1.45em; }
  .ov-lp-h2 { font-size: 1.32em; }
  .ov-lp-h3 { font-size: 1.2em; }
  .ov-lp-status { padding: 5px 10px; }
}
`
