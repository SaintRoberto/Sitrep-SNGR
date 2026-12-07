// Ingreso manual del boletín del INAMHI. El formato del boletín cambia a menudo,
// así que el analista pega el mapa, escribe el texto y llena el cuadro de rangos;
// el resultado tiene la misma forma que el boletín leído del PDF (type 'warning').

export const MANUAL_BULLETIN_STORAGE_KEY = 'sitrep.inamhiManualBulletin'
const MAX_IMAGE_SIDE = 1600
const DEFAULT_ROWS = [
  { zone: 'Región Litoral', range: '' },
  { zone: 'Región Interandina', range: '' },
  { zone: 'Región Amazónica', range: '' },
  { zone: 'Región Insular', range: '' },
]
export const EMPTY_MANUAL_BULLETIN = {
  title: '',
  text: '',
  mapImage: '',
  mapAspectRatio: 1,
  tableTitle: 'Rango estimado de precipitación diaria',
  zoneHeader: 'Región / Zona',
  rangeHeader: 'Rango estimado (mm)',
  rows: DEFAULT_ROWS,
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    image.src = source
  })
}

// Toda imagen se guarda como PNG (el PDF y el Word la insertan como PNG) y con
// un tamaño máximo para no inflar el documento.
export async function imageFileToPng(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Pega o selecciona una imagen (PNG o JPG).')
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    context.fillStyle = '#FFFFFF'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return { image: canvas.toDataURL('image/png'), aspectRatio: canvas.width / canvas.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function wrapCanvasText(context, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  words.forEach((word) => {
    const candidate = line ? `${line} ${word}` : word
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = candidate
    }
  })
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

// Dibuja el cuadro de rangos como imagen para insertarlo igual en el PDF y en el Word.
function renderRangeTable(bulletin) {
  const rows = bulletin.rows.filter((row) => row.zone.trim() || row.range.trim())
  if (!rows.length) return null
  const width = 1000
  const zoneWidth = 560
  const padding = 18
  const lineHeight = 30
  const measure = document.createElement('canvas').getContext('2d')
  measure.font = '600 24px Arial'
  const bodyLines = rows.map((row) => Math.max(
    wrapCanvasText(measure, row.zone, zoneWidth - padding * 2).length,
    wrapCanvasText(measure, row.range, width - zoneWidth - padding * 2).length,
  ))
  const titleHeight = bulletin.tableTitle.trim() ? 58 : 0
  const headerHeight = 50
  const rowHeights = bodyLines.map((count) => count * lineHeight + 20)
  const height = titleHeight + headerHeight + rowHeights.reduce((total, value) => total + value, 0) + 2
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, width, height)
  context.textBaseline = 'middle'
  let y = 1
  if (titleHeight) {
    context.fillStyle = '#1F3864'
    context.fillRect(1, y, width - 2, titleHeight)
    context.fillStyle = '#FFFFFF'
    context.font = 'bold 26px Arial'
    context.textAlign = 'center'
    context.fillText(bulletin.tableTitle.trim(), width / 2, y + titleHeight / 2)
    y += titleHeight
  }
  context.fillStyle = '#D9E2F3'
  context.fillRect(1, y, width - 2, headerHeight)
  context.fillStyle = '#1F3864'
  context.font = 'bold 23px Arial'
  context.textAlign = 'center'
  context.fillText(bulletin.zoneHeader.trim(), zoneWidth / 2, y + headerHeight / 2)
  context.fillText(bulletin.rangeHeader.trim(), zoneWidth + (width - zoneWidth) / 2, y + headerHeight / 2)
  y += headerHeight
  rows.forEach((row, index) => {
    const rowHeight = rowHeights[index]
    context.fillStyle = index % 2 ? '#F2F5FA' : '#FFFFFF'
    context.fillRect(1, y, width - 2, rowHeight)
    context.strokeStyle = '#A6A6A6'
    context.lineWidth = 1
    context.strokeRect(1, y, width - 2, rowHeight)
    context.beginPath(); context.moveTo(zoneWidth, y); context.lineTo(zoneWidth, y + rowHeight); context.stroke()
    context.fillStyle = '#141414'
    context.font = '600 24px Arial'
    const zoneLines = wrapCanvasText(context, row.zone, zoneWidth - padding * 2)
    context.textAlign = 'left'
    zoneLines.forEach((line, lineIndex) => context.fillText(line, padding, y + 10 + lineHeight * (lineIndex + 0.5)))
    const rangeLines = wrapCanvasText(context, row.range, width - zoneWidth - padding * 2)
    context.textAlign = 'center'
    rangeLines.forEach((line, lineIndex) => context.fillText(line, zoneWidth + (width - zoneWidth) / 2, y + 10 + lineHeight * (lineIndex + 0.5)))
    y += rowHeight
  })
  context.strokeStyle = '#7F8FA9'
  context.lineWidth = 2
  context.strokeRect(1, 1, width - 2, height - 2)
  return { image: canvas.toDataURL('image/png'), aspectRatio: width / height }
}

// Convierte lo ingresado en el objeto que usan el SITREP PDF/Word y la infografía.
export function buildManualHydrometeorology(bulletin) {
  const table = renderRangeTable(bulletin)
  const title = bulletin.title.trim()
  return {
    type: 'warning',
    format: 'manual',
    filename: 'Ingreso manual',
    label: title || 'Boletín del INAMHI',
    title,
    text: bulletin.text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    mapImage: bulletin.mapImage || null,
    mapAspectRatio: bulletin.mapAspectRatio || 1,
    tableImage: table?.image || null,
    tableAspectRatio: table?.aspectRatio || null,
  }
}

export function loadStoredManualBulletin() {
  try {
    const stored = JSON.parse(localStorage.getItem(MANUAL_BULLETIN_STORAGE_KEY) || 'null')
    if (!stored || typeof stored !== 'object') return null
    return { ...EMPTY_MANUAL_BULLETIN, ...stored, rows: Array.isArray(stored.rows) && stored.rows.length ? stored.rows : DEFAULT_ROWS }
  } catch {
    return null
  }
}

