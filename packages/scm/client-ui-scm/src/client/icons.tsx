/**
 * Panel glyphs the shared icon sprite does not carry. Each is a 16×16
 * currentColor outline with a 1.5px stroke, matching the ui-primitives icons.
 */

import type { JSX } from 'react'

/** Shared icon props: rendered size and an optional class. */
export interface ScmIconProps {
  readonly size?: number
  readonly className?: string
}

/** One 16×16 outline icon. */
type Glyph = (props: ScmIconProps) => JSX.Element

/**
 * Wrap path content as one icon.
 * @param content - SVG path content inside the 16×16 frame.
 * @returns the icon component.
 */
function glyph(content: JSX.Element): Glyph {
  return ({ size = 16, className }: ScmIconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <g stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        {content}
      </g>
    </svg>
  )
}

/** Download refs only: arrow onto a dashed tray. */
export const IconScmFetch: Glyph = glyph(
  <>
    <path d="M8 1.5v7M4.5 5.5 8 9l3.5-3.5" />
    <path d="M2 12.5h2.4M6.4 12.5h3.2M11.6 12.5H14" strokeDasharray="0.1 2.9" />
  </>,
)

/** Pull into the workspace: arrow into a solid tray. */
export const IconScmPull: Glyph = glyph(
  <>
    <path d="M8 1.5v7M4.5 5.5 8 9l3.5-3.5" />
    <path d="M2 10.8v1.9A1.3 1.3 0 0 0 3.3 14h9.4a1.3 1.3 0 0 0 1.3-1.3v-1.9" />
  </>,
)

/** Push out of the workspace: arrow out of a solid tray. */
export const IconScmPush: Glyph = glyph(
  <>
    <path d="M8 10.5v-7M4.5 6.5 8 3l3.5 3.5" />
    <path d="M2 10.8v1.9A1.3 1.3 0 0 0 3.3 14h9.4a1.3 1.3 0 0 0 1.3-1.3v-1.9" />
  </>,
)

/** Label on a changeset. */
export const IconScmTag: Glyph = glyph(
  <>
    <path d="M8.9 2H3a1 1 0 0 0-1 1v5.9c0 .27.11.52.3.7l6.1 6.1a1 1 0 0 0 1.4 0l4.5-4.5a1 1 0 0 0 0-1.4l-6.1-6.1a1 1 0 0 0-.7-.2Z" />
    <circle cx="5.5" cy="5.5" r="1" />
  </>,
)

/** GitHub mark: cat head with pointed ears. */
export const IconScmGithub: Glyph = glyph(
  <>
    <path d="M3.1 6.3 2.3 3.3c1.8 0 3.1.9 3.8 1.7a5.3 5.3 0 0 1 3.8 0c.7-.8 2-1.7 3.8-1.7l-.8 3c.5.7.8 1.5.8 2.4 0 3-2.4 4.3-5.7 4.3s-5.7-1.3-5.7-4.3c0-.9.3-1.7.8-2.4Z" />
    <path d="M6 9.3v.9M10 9.3v.9" />
  </>,
)

/** Review request: one branch raising into another. */
export const IconScmPr: Glyph = glyph(
  <>
    <circle cx="4" cy="3.4" r="1.6" />
    <circle cx="4" cy="12.6" r="1.6" />
    <circle cx="11.4" cy="3.4" r="1.6" />
    <path d="M4 5v6" />
    <path d="M11.4 5v2.6a2.8 2.8 0 0 1-2.8 2.8H6.4" />
  </>,
)

/** Merge one branch into another. */
export const IconScmMerge: Glyph = glyph(
  <>
    <circle cx="4" cy="3" r="1.5" />
    <circle cx="12" cy="3" r="1.5" />
    <circle cx="8" cy="13" r="1.5" />
    <path d="M4 4.5v1.8a3 3 0 0 0 3 3h1M12 4.5v1.8a3 3 0 0 1-3 3H9" />
    <path d="M8 9.3v2.2" />
  </>,
)

/** Rebase: replay commits onto a new base. */
export const IconScmRebase: Glyph = glyph(
  <>
    <path d="M2 13.5h12" />
    <circle cx="3.5" cy="13.5" r="1.4" fill="var(--dsw-alias-bg-layer-1, #fff)" />
    <circle cx="5" cy="3.5" r="1.4" fill="var(--dsw-alias-bg-layer-1, #fff)" />
    <circle cx="8.5" cy="3.5" r="1.4" fill="var(--dsw-alias-bg-layer-1, #fff)" />
    <circle cx="12" cy="3.5" r="1.4" fill="var(--dsw-alias-bg-layer-1, #fff)" />
    <path d="M5 4.9v3.3a2.3 2.3 0 0 0 2.3 2.3h.9" />
    <path d="M6.7 8.9 8.2 10.4 6.7 11.9" transform="rotate(90 8.2 10.4)" />
  </>,
)

/** Cherry-pick one commit. */
export const IconScmCherry: Glyph = glyph(
  <>
    <circle cx="5" cy="11.2" r="2" />
    <circle cx="11" cy="12" r="2" />
    <path d="M5 9.2C5 6.4 7 4.2 10.4 3.4M11 10c0-2.4-.4-4.6-1-6.6" />
  </>,
)

/** Magnifier with a plus. */
export const IconScmZoomIn: Glyph = glyph(
  <>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5 14 14M4.75 7h4.5M7 4.75v4.5" />
  </>,
)

/** Magnifier with a minus. */
export const IconScmZoomOut: Glyph = glyph(
  <>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5 14 14M4.75 7h4.5" />
  </>,
)

/** Funnel filter. */
export const IconScmFilter: Glyph = glyph(
  <path d="M2 2.5h12L9.4 7.8v4.1L6.6 13.3V7.8L2 2.5Z" />,
)

/** Workspace home position. */
export const IconScmHome: Glyph = glyph(
  <>
    <path d="M2.5 6.8 8 2l5.5 4.8" />
    <path d="M4 6.2V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6.2" />
  </>,
)

/** Jump to the previous change block: chevron up over a diff line. */
export const IconScmDiffPrev: Glyph = glyph(
  <>
    <path d="M4.5 5.5 8 2l3.5 3.5" />
    <path d="M3 9.5h10M3 12.8h10" />
  </>,
)

/** Jump to the next change block: chevron down under a diff line. */
export const IconScmDiffNext: Glyph = glyph(
  <>
    <path d="M4.5 10.5 8 14l3.5-3.5" />
    <path d="M3 3.2h10M3 6.5h10" />
  </>,
)

/** Reading mode: the detail panel fills the whole panel. */
export const IconScmMaximize: Glyph = glyph(
  <>
    <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
  </>,
)

/** Timeline running left to right: commits along a horizontal axis. */
export const IconScmTimelineRow: Glyph = glyph(
  <>
    <path d="M2 8h12" />
    <circle cx="4.4" cy="8" r="1.5" />
    <circle cx="8" cy="8" r="1.5" />
    <circle cx="11.6" cy="8" r="1.5" />
  </>,
)

/** Timeline running top to bottom: commits along a vertical axis. */
export const IconScmTimelineColumn: Glyph = glyph(
  <>
    <path d="M8 2v12" />
    <circle cx="8" cy="4.4" r="1.5" />
    <circle cx="8" cy="8" r="1.5" />
    <circle cx="8" cy="11.6" r="1.5" />
  </>,
)
