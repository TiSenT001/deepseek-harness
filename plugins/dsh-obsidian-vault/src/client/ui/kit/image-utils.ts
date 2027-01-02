/**
 * Browser image helpers shared by the canvas loader, pasted-image insertion and
 * vault-level PureRef import. They only read natural sizes and render small
 * preview copies; no vault state lives here.
 * @module dsh-obsidian-vault/client/ui/kit/image-utils
 */

/** Longest edge of the copy drawn for a zoomed-out canvas. */
const THUMB_MAX_EDGE = 256

/**
 * File name used for a card's small copy. The name keeps the source stem so a
 * stored thumbnail stays readable next to its original in `附件/`.
 * @param name - original file name, with or without a folder or extension.
 * @returns a `.png` file name ending in `-thumb`.
 */
export function thumbnailFileName(name: string): string {
  const normalized = name.replace(/\\/g, '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1).trim()
  const stem = base.replace(/\.[A-Za-z0-9]{1,8}$/, '') || 'image'
  return `${stem}-thumb.png`
}

/**
 * Read a picture's natural pixel size.
 * @param source - data URL, object URL, or image URL.
 * @returns the size, or null when the browser cannot decode the picture.
 */
export async function imagePixelSize(source: string): Promise<{ readonly w: number; readonly h: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      resolve(image.naturalWidth > 0 && image.naturalHeight > 0
        ? { w: image.naturalWidth, h: image.naturalHeight }
        : null)
    }
    image.onerror = () => resolve(null)
    image.src = source
  })
}

/**
 * Downscale one picture for the zoomed-out view.
 * @param dataUrl - source image as a data URL.
 * @returns a PNG data URL, or null when the browser cannot decode the source.
 */
export async function thumbnailOf(dataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const sourceW = image.naturalWidth
      const sourceH = image.naturalHeight
      if (sourceW === 0 || sourceH === 0) {
        resolve(null)
        return
      }
      const ratio = Math.min(1, THUMB_MAX_EDGE / Math.max(sourceW, sourceH))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(sourceW * ratio))
      canvas.height = Math.max(1, Math.round(sourceH * ratio))
      const context = canvas.getContext('2d')
      if (context === null) {
        resolve(null)
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => resolve(null)
    image.src = dataUrl
  })
}
