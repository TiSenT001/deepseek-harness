/**
 * Browser-only image conversion for attachments: image formats the DSH
 * composer does not accept as drafts (SVG, BMP, AVIF, ICO) are rasterized to
 * PNG through a canvas. Nothing here runs during module load.
 * @module dsh-obsidian-vault/client/dsh/image-convert
 */
import { imageFileName } from './content.ts'

/**
 * Decode one image Blob into a drawable image element through an object URL.
 * @param blob - source image bytes.
 * @returns the decoded image.
 */
function decodeImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image decode failed'))
    }
    image.src = url
  })
}

/**
 * Convert one image Blob to a PNG File through a canvas.
 * @param blob - source image bytes.
 * @param name - proposed file name; its extension is replaced with `.png`.
 * @returns the PNG File.
 */
export async function convertImageBlobToPng(blob: Blob, name: string): Promise<File> {
  const image = await decodeImage(blob)
  const width = image.naturalWidth || image.width || 300
  const height = image.naturalHeight || image.height || 150
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('canvas 2d context unavailable')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error('png encoding failed'))
      else resolve(result)
    }, 'image/png')
  })
  return new File([png], imageFileName(name, 'image/png'), { type: 'image/png' })
}
