/**
 * Geometry for imported image cards: one card keeps its source aspect ratio,
 * and several cards pack into rows without stretching any picture.
 * @module dsh-obsidian-vault/client/pur/image-layout
 */

/** Source pixel size or desired card size. */
export interface ImageSize {
  /** Width. */
  readonly w: number
  /** Height. */
  readonly h: number
}

/** One positioned card in the auto grid. */
export interface ImageCell extends ImageSize {
  /** Left edge. */
  readonly x: number
  /** Top edge. */
  readonly y: number
}

/** Bounds and spacing for {@link layoutImages}. */
export interface ImageLayoutOptions {
  /** Gap between cards and rows, in world units. Defaults to 24. */
  readonly gap?: number
  /** Wrap once a row would exceed this width. Defaults to 1180. */
  readonly maxRowWidth?: number
}

/**
 * Card size at the source aspect ratio, scaled down to the maximum box.
 * @param source - natural pixel size.
 * @param maxWidth - widest card. Defaults to 360.
 * @param maxHeight - tallest card. Defaults to 480.
 * @returns the card size; a zero-sized source falls back to 4:3.
 */
export function imageCardSize(source: ImageSize, maxWidth = 360, maxHeight = 480): ImageSize {
  if (source.w <= 0 || source.h <= 0) return { w: 300, h: 200 }
  const scale = Math.min(1, maxWidth / source.w, maxHeight / source.h)
  return {
    w: Math.max(1, Math.round(source.w * scale)),
    h: Math.max(1, Math.round(source.h * scale)),
  }
}

/**
 * Pack cards into rows, preserving every card's own width and height.
 * @param sizes - desired card sizes, in insertion order.
 * @param options - gap and row width.
 * @returns positioned cells with the grid's top-left at 0,0.
 */
export function layoutImages(
  sizes: readonly ImageSize[],
  { gap = 24, maxRowWidth = 1180 }: ImageLayoutOptions = {},
): readonly ImageCell[] {
  const cells: ImageCell[] = []
  let x = 0
  let y = 0
  let rowHeight = 0
  for (const size of sizes) {
    const width = Math.max(1, size.w)
    const height = Math.max(1, size.h)
    if (x > 0 && x + width > maxRowWidth) {
      x = 0
      y += rowHeight + gap
      rowHeight = 0
    }
    cells.push({ x, y, w: width, h: height })
    x += width + gap
    rowHeight = Math.max(rowHeight, height)
  }
  return cells
}

/**
 * Bounding size of a laid-out grid.
 * @param cells - positioned cells.
 * @returns width and height, or zero for an empty grid.
 */
export function gridBounds(cells: readonly ImageCell[]): ImageSize {
  if (cells.length === 0) return { w: 0, h: 0 }
  let width = 0
  let height = 0
  for (const cell of cells) {
    width = Math.max(width, cell.x + cell.w)
    height = Math.max(height, cell.y + cell.h)
  }
  return { w: width, h: height }
}
