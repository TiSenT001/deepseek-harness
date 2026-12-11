/** Shared CSSProperties constants for the version-control panel. */

import type { CSSProperties } from 'react'

export const ROOT: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minHeight: 0,
  color: 'var(--dsw-alias-label-primary)',
  background: 'var(--dsw-alias-bg-base)',
}

export const TOOLBAR: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 12px',
  borderBottom: '1px solid var(--dsw-alias-border-l1)',
  flexWrap: 'wrap',
}

export const BUTTON: CSSProperties = {
  appearance: 'none',
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  lineHeight: '18px',
  cursor: 'pointer',
}

export const SMALL: CSSProperties = { ...BUTTON, padding: '1px 6px', fontSize: 11, lineHeight: '16px' }
export const TAB_BUTTON: CSSProperties = { ...BUTTON, padding: '3px 8px', fontSize: 11 }
export const TAB_ACTIVE: CSSProperties = { ...TAB_BUTTON, borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }
export const SELECT: CSSProperties = {
  padding: '2px 4px',
  fontSize: 11,
  borderRadius: 6,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  maxWidth: 120,
}
export const MUTED: CSSProperties = { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 }

/** One conflicted path inside the merge preview bar. */
export const CONFLICT_CHIP: CSSProperties = {
  maxWidth: 168,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  padding: '1px 6px',
  borderRadius: 4,
  fontSize: 11,
  color: 'var(--dsw-alias-state-warn-primary)',
  background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent)',
  border: '1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent)',
}
export const TITLE: CSSProperties = { fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dsw-alias-label-secondary)' }

/** Icon-and-label toolbar action; the single button face of the panel. */
export const ACTION: CSSProperties = {
  ...BUTTON,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '3px 9px',
}

/** Square icon-only toolbar action. */
export const ICON_ACTION: CSSProperties = { ...ACTION, padding: '3px 6px' }

/** Current-branch chip opening the switch menu. */
export const BRANCH_CHIP: CSSProperties = {
  ...ACTION,
  fontWeight: 600,
  maxWidth: 220,
}

/** Ahead/behind count pinned on a sync action. */
export const COUNT_BADGE: CSSProperties = {
  fontSize: 10,
  lineHeight: '14px',
  padding: '0 4px',
  borderRadius: 7,
  background: 'var(--dsw-alias-bg-layer-2)',
  color: 'var(--dsw-alias-label-secondary)',
}

/** Hairline between two toolbar groups. */
export const DIVIDER: CSSProperties = { width: 1, alignSelf: 'stretch', background: 'var(--dsw-alias-border-l1)', margin: '0 2px' }

/** Kind chip leading a conflict row, naming the Plastic item kind the path falls under. */
export const CONFLICT_KIND: CSSProperties = { ...COUNT_BADGE, flexShrink: 0, fontWeight: 600 }

/** Filter field with a leading icon. */
export const FILTER_WRAP: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '0 6px',
  borderRadius: 6,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-secondary)',
}

export const FILTER_INPUT: CSSProperties = {
  width: 130,
  padding: '2px 0',
  fontSize: 11,
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
}

export const DETAIL: CSSProperties = {
  width: 340,
  minWidth: 240,
  borderLeft: '1px solid var(--dsw-alias-border-l1)',
  overflow: 'auto',
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}
