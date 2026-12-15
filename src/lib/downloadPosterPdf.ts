/**
 * downloadPosterPdf — saves the poster as a PDF file, with no print dialog.
 *
 * The poster is drawn to an image exactly as it looks on screen
 * (modern-screenshot) and placed on a single PDF page the size of the
 * poster (jsPDF). Browsers add a date, title, URL and page numbers to
 * anything that goes through their print dialog; this path skips it, so
 * the file holds the poster and nothing else.
 *
 * Both libraries are loaded on the first click only, so they add nothing
 * to the initial page load.
 *
 * Photos come from iNaturalist, Wikimedia Commons and GBIF-linked hosts.
 * Most allow cross-origin reads; a photo from a host that does not (older
 * iNaturalist photos on static.inaturalist.org, for one) is left out, so
 * its card shows its plain photo area instead of a broken image.
 */

export interface DownloadPosterOptions {
  /** Place name; becomes the PDF filename. */
  placeName: string
}

/** Pixel density of the image inside the PDF (2 = twice the screen size). */
const EXPORT_SCALE = 2.5
const JPEG_QUALITY = 0.92
/** CSS px to PDF points. */
const PX_TO_PT = 0.75

/** Interactive bits that make no sense on paper. */
const EXCLUDED_CLASSES = [
  'bento-species-info',
  'bento-sources__datasets',
  'bento-sources-panel',
  'bento-grid-loading',
  'bento-lost__cta',
]

export function sanitizeFilename(input: string): string {
  return (
    input
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim() || 'poster'
  )
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/**
 * Reads every photo in the poster as a data URL. The page loaded them as
 * plain <img>, and the browser cached those responses without CORS headers
 * (S3 sends them only when asked), so each is fetched anew with
 * `cache: 'reload'`. Photos that cannot be read come back missing.
 */
async function readPhotos(root: HTMLElement): Promise<Map<string, string>> {
  const urls = new Set(
    Array.from(root.querySelectorAll('img'))
      .map((img) => img.currentSrc || img.src)
      .filter((src) => src && !src.startsWith('data:')),
  )
  const photos = new Map<string, string>()
  await Promise.all(
    Array.from(urls).map(async (url) => {
      try {
        const res = await fetch(url, { mode: 'cors', cache: 'reload' })
        if (!res.ok) return
        photos.set(url, await blobToDataUrl(await res.blob()))
      } catch {
        // Host without CORS: leave the photo out.
      }
    }),
  )
  return photos
}

/** Resolves once every photo in the poster has loaded (or given up). */
async function waitForImages(root: HTMLElement, timeoutMs = 8000) {
  const images = Array.from(root.querySelectorAll('img'))
  const settle = Promise.all(
    images.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
    ),
  )
  await Promise.race([settle, new Promise((r) => setTimeout(r, timeoutMs))])
}

export async function downloadPosterPdf(
  node: HTMLElement,
  opts: DownloadPosterOptions,
): Promise<void> {
  await document.fonts?.ready
  await waitForImages(node)

  const [{ domToCanvas }, { jsPDF }] = await Promise.all([
    import('modern-screenshot'),
    import('jspdf'),
  ])

  const photos = await readPhotos(node)
  const keepNode = (child: Node): boolean => {
    if (!(child instanceof Element)) return true
    if (EXCLUDED_CLASSES.some((name) => child.classList.contains(name))) return false
    if (child instanceof HTMLImageElement) {
      const src = child.currentSrc || child.src
      return src.startsWith('data:') || photos.has(src)
    }
    return true
  }

  const background = getComputedStyle(node).backgroundColor
  const rect = node.getBoundingClientRect()
  const canvas = await domToCanvas(node, {
    scale: EXPORT_SCALE,
    backgroundColor: background,
    filter: keepNode,
    timeout: 15000,
    fetchFn: async (url) => photos.get(url) ?? false,
  })

  const widthPt = rect.width * PX_TO_PT
  const heightPt = rect.height * PX_TO_PT
  const pdf = new jsPDF({
    orientation: widthPt >= heightPt ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [widthPt, heightPt],
    compress: true,
  })
  pdf.setProperties({ title: `Bee Around - ${opts.placeName}` })
  pdf.addImage(
    canvas.toDataURL('image/jpeg', JPEG_QUALITY),
    'JPEG',
    0,
    0,
    widthPt,
    heightPt,
  )
  const url = URL.createObjectURL(pdf.output('blob'))
  const link = document.createElement('a')
  link.href = url
  link.download = `Bee Around - ${sanitizeFilename(opts.placeName)}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Revoke later: some browsers read the URL after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
