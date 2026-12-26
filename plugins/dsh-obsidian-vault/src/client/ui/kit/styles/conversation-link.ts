/** CONVERSATION_LINK_STYLE rules: the "add to conversation" target chooser and notices. */
export const CONVERSATION_LINK_STYLE = `
.ov-conv-link-dialog { width: min(560px, 94vw); }
.ov-conv-link-hint {
  margin: 0;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 11px;
  line-height: 1.5;
}
.ov-conv-link-row-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ov-conv-link-row-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ov-conv-link-badge {
  flex: 0 0 auto;
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 40%, transparent);
  border-radius: 4px;
  color: var(--dsw-alias-brand-primary, #7d94ff);
  font-size: 10px;
  font-weight: 600;
  line-height: 15px;
}
.ov-conv-link-row-current,
.ov-conv-link-row-current:hover {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent);
}
.ov-conv-link-new {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
}
.ov-conv-link-new-workspace {
  min-width: 0;
  color: var(--dsw-alias-label-tertiary, #8b8b94);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
`
