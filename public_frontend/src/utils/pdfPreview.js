import * as pdfjs from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker'

if (!pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker()

const MM_TO_PT = 72 / 25.4

// Dibuja zonas (en mm) de un PDF de jsPDF y las devuelve como imágenes PNG.
// crops: [{ page, x, y, width, height }]
export async function renderPdfCrops(doc, crops, pixelsPerMm = 5) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(doc.output('arraybuffer')) }).promise
  try {
    const images = []
    for (const crop of crops) {
      const page = await pdf.getPage(crop.page)
      const scale = pixelsPerMm / MM_TO_PT
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(crop.width * pixelsPerMm))
      canvas.height = Math.max(1, Math.round(crop.height * pixelsPerMm))
      const context = canvas.getContext('2d')
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.translate(-crop.x * pixelsPerMm, -crop.y * pixelsPerMm)
      await page.render({ canvasContext: context, viewport }).promise
      images.push(canvas.toDataURL('image/png'))
    }
    return images
  } finally {
    pdf.destroy()
  }
}
