/**
 * Responsive overrides, mounted last so they win over the docked column widths.
 * The workspace marks its own width on the root element, so the main panel and a
 * copy rendered inside the right Sidebar each choose their layout independently
 * of the viewport.
 */
export const RESPONSIVE_STYLE = `.ov-root[data-ov-rail-narrow] .ov-rail {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(320px, 82%);
    z-index: 45;
    border-left: 1px solid var(--dsw-alias-border-l1, #2a2a30);
    background: var(--dsw-alias-bg-layer-1, #1d1d22);
    transform: translateX(102%);
    transition: transform var(--ov-motion-normal) var(--ov-ease);
  }
  /* A parked drawer slides past the workspace body, which can sit in from the
     viewport edge; hiding it keeps the closed pane off-screen and unclickable. */
  .ov-root[data-ov-rail-narrow] .ov-rail:not(.ov-pane-open) { visibility: hidden; }
  .ov-root[data-ov-rail-narrow] .ov-rail.ov-pane-open { transform: none; box-shadow: -10px 0 28px rgba(0, 0, 0, .45); }
  .ov-root[data-ov-rail-narrow] .ov-splitter:not(.ov-splitter-pane) { display: none; }
  .ov-root[data-ov-rail-narrow] .ov-statusbar-narrow-hide { display: none; }
  .ov-root[data-ov-rail-narrow] .ov-narrow-only { display: inline-flex; }
  .ov-root[data-ov-tree-narrow] .ov-explorer {
    position: absolute;
    top: 0;
    left: 0;
    bottom: 0;
    width: min(288px, 84%);
    z-index: 45;
    border-right: 1px solid var(--dsw-alias-border-l1, #2a2a30);
    background: var(--dsw-alias-bg-layer-1, #1d1d22);
    transform: translateX(-102%);
    transition: transform var(--ov-motion-normal) var(--ov-ease);
  }
  .ov-root[data-ov-tree-narrow] .ov-explorer:not(.ov-pane-open) { visibility: hidden; }
  .ov-root[data-ov-tree-narrow] .ov-explorer.ov-pane-open { transform: none; box-shadow: 10px 0 28px rgba(0, 0, 0, .45); }
  .ov-root[data-ov-tree-narrow] .ov-ribbon { flex-basis: 40px; width: 40px; }
  .ov-root[data-ov-tree-narrow] .ov-statusbar { gap: 8px; padding: 0 6px; }
`
