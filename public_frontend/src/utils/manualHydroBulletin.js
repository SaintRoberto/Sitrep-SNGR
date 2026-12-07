// Boletín del INAMHI ingresado a mano (opción adicional a subir el PDF).
// Sigue la diagramación "boletín para SITREP 2026-2027":
//   ● ADVERTENCIA # 92 / AMENAZA / VIGENCIA
//   mapa a la izquierda | párrafos, ZONAS AFECTADAS (viñetas) y la imagen del
//   cuadro "Cantidad estimada de precipitación diaria (mm/día)" a la derecha.
// El mapa y el cuadro se pegan como imágenes.

export const MANUAL_BULLETIN_STORAGE_KEY = 'sitrep.inamhiManualBulletin'
const MAX_IMAGE_SIDE = 1600

export const ALERT_COLORS = {
  amarilla: { label: 'Amarilla', hex: '#F2C40F', rgb: [242, 196, 15] },
  naranja: { label: 'Naranja', hex: '#F07A1A', rgb: [240, 122, 26] },
  roja: { label: 'Roja', hex: '#D9261C', rgb: [217, 38, 28] },
}

export const EMPTY_MANUAL_BULLETIN = {
  alertColor: 'naranja',
  title: '',
  threat: '',
  validity: '',
  mapImage: '',
  mapAspectRatio: 1,
  text: '',
  zones: ['Región Litoral: ', 'Región Interandina: ', 'Región Amazónica: '],
  tableImage: '',
  tableAspectRatio: 1,
}

function cleanText(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n')
}

// Completa y limpia un boletín (por ejemplo, uno leído de la base de datos).
export function normalizeManualBulletin(value) {
  const source = value && typeof value === 'object' ? value : {}
  return {
    ...EMPTY_MANUAL_BULLETIN,
    ...source,
    alertColor: ALERT_COLORS[source.alertColor] ? source.alertColor : EMPTY_MANUAL_BULLETIN.alertColor,
    zones: Array.isArray(source.zones) ? source.zones.map(cleanText) : EMPTY_MANUAL_BULLETIN.zones,
  }
}

export function loadStoredManualBulletin() {
  try {
    const stored = JSON.parse(localStorage.getItem(MANUAL_BULLETIN_STORAGE_KEY) || 'null')
    return stored && typeof stored === 'object' ? normalizeManualBulletin(stored) : null
  } catch {
    return null
  }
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
// un tamaño máximo para no inflar el documento ni la base de datos.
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

// Convierte el boletín en el objeto que usan el SITREP (PDF/Word/HTML) y la infografía.
export function buildManualHydrometeorology(value, source = {}) {
  const bulletin = normalizeManualBulletin(value)
  const paragraphs = cleanText(bulletin.text).split(/\n\s*\n/).map((item) => item.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const zones = bulletin.zones.map((item) => item.replace(/\s+/g, ' ').trim()).filter((item) => item && !/^[^:]+:$/.test(item))
  const title = bulletin.title.trim()
  const threat = bulletin.threat.trim()
  const validity = bulletin.validity.trim()
  const text = [
    paragraphs.join('\n\n'),
    zones.length ? `ZONAS AFECTADAS:\n${zones.map((zone) => `• ${zone}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
  return {
    type: 'warning',
    format: 'manual',
    filename: source.filename || 'Ingreso manual',
    label: title || 'Boletín del INAMHI',
    title,
    text,
    mapImage: bulletin.mapImage || null,
    mapAspectRatio: bulletin.mapAspectRatio || 1,
    tableImage: bulletin.tableImage || null,
    tableAspectRatio: bulletin.tableAspectRatio || null,
    manual: {
      alertColor: bulletin.alertColor,
      alertRgb: ALERT_COLORS[bulletin.alertColor].rgb,
      alertHex: ALERT_COLORS[bulletin.alertColor].hex,
      title,
      threat,
      validity,
      paragraphs,
      zones,
    },
  }
}

// Líneas del encabezado: "ADVERTENCIA # 92", "AMENAZA: ...", "VIGENCIA: ...".
export function manualHeaderLines(manual) {
  return [
    manual.title,
    manual.threat ? `AMENAZA: ${manual.threat}` : '',
    manual.validity ? `VIGENCIA: ${manual.validity}` : '',
  ].filter(Boolean)
}
