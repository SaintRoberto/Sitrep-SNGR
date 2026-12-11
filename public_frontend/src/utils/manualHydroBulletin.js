// Boletín del INAMHI ingresado a mano (opción adicional a subir el PDF).
// Sigue la diagramación "boletín para SITREP 2026-2027":
//   ● ADVERTENCIA # 92 / AMENAZA / VIGENCIA
//   mapa a la izquierda | párrafos, ZONAS AFECTADAS (viñetas) y la imagen del
//   cuadro "Cantidad estimada de precipitación diaria (mm/día)" a la derecha.
// El mapa y el cuadro se pegan como imágenes.

export const MANUAL_BULLETIN_STORAGE_KEY = 'sitrep.inamhiManualBulletin'
// 1200 px alcanza para el PDF/Word; con JPEG el boletín queda liviano.
const MAX_IMAGE_SIDE = 1200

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
  if (isFreeBulletin(value)) return normalizeFreeBulletin(value)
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

// Las imágenes se guardan como JPEG (pesan 5-10 veces menos que PNG) y con un
// tamaño máximo: el servidor de producción rechaza peticiones muy grandes.
const IMAGE_QUALITY = 0.85
// Presupuesto para todas las imágenes del boletín (caracteres base64, ~800 KB):
// así la petición queda por debajo de 1 MB, el límite típico del servidor.
const IMAGES_BUDGET = 800 * 1024
// Escalones de reducción si el boletín no entra en el presupuesto.
const SHRINK_STEPS = [[MAX_IMAGE_SIDE, IMAGE_QUALITY], [1000, 0.72], [850, 0.65], [700, 0.6], [600, 0.55], [500, 0.5], [420, 0.45], [350, 0.4]]

function encodeImage(image, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { src: canvas.toDataURL('image/jpeg', quality), aspectRatio: canvas.width / canvas.height }
}

// Formato de una imagen del boletín (data URL) para jsPDF / docx.
export function bulletinImageFormat(src) {
  return /^data:image\/jpe?g/i.test(String(src || '')) ? 'jpg' : 'png'
}

// Prepara las imágenes de las dos pestañas para guardar: todo a JPEG y, si el
// total pasa el presupuesto, se reduce resolución/calidad hasta que entre.
// Una imagen repetida (p. ej. copiada del SITREP a la infografía) se procesa una vez.
export async function shrinkBulletinImages(blockLists, budget = IMAGES_BUDGET) {
  const sources = [...new Set(blockLists.flatMap((blocks) => (blocks || [])
    .flatMap((block) => (block.type === 'images' ? block.images.map((image) => image.src) : []))))]
  const loaded = new Map(await Promise.all(sources.map(async (src) => [src, await loadImage(src).catch(() => null)])))
  const occurrences = blockLists.flatMap((blocks) => (blocks || [])
    .flatMap((block) => (block.type === 'images' ? block.images.map((image) => image.src) : [])))
  let encoded = new Map()
  for (const [maxSide, quality] of SHRINK_STEPS) {
    encoded = new Map(sources.map((src) => {
      const image = loaded.get(src)
      if (!image) return [src, src]
      // Primer escalón: un JPEG que ya cumple el tamaño se deja tal cual (no recomprimir en cada guardado).
      const alreadyFine = maxSide === MAX_IMAGE_SIDE && bulletinImageFormat(src) === 'jpg'
        && Math.max(image.naturalWidth, image.naturalHeight) <= maxSide
      return [src, alreadyFine ? src : encodeImage(image, maxSide, quality).src]
    }))
    // Se cuenta cada aparición: una imagen en las dos pestañas viaja dos veces.
    const total = occurrences.reduce((sum, src) => sum + (encoded.get(src) || src).length, 0)
    if (total <= budget) break
  }
  return blockLists.map((blocks) => (blocks || []).map((block) => (block.type === 'images'
    ? { ...block, images: block.images.map((image) => ({ ...image, src: encoded.get(image.src) || image.src })) }
    : block)))
}

export async function imageFileToPng(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Pega o selecciona una imagen (PNG o JPG).')
  const url = URL.createObjectURL(file)
  try {
    const { src, aspectRatio } = encodeImage(await loadImage(url), MAX_IMAGE_SIDE, IMAGE_QUALITY)
    return { image: src, aspectRatio }
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Convierte el boletín en el objeto que usan el SITREP (PDF/Word/HTML) y la infografía.
export function buildManualHydrometeorology(value, source = {}) {
  if (isFreeBulletin(value)) return buildFreeHydrometeorology(value, source)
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

// ---------------------------------------------------------------------------
// Boletín libre (versión 2): un documento tipo Word sin secciones fijas.
// Se guarda como { version: 2, title, blocks } y cada bloque es:
//   { type: 'p', align, bullet, runs: [{ text, bold, italic }] }   párrafo
//   { type: 'images', align, images: [{ src, aspectRatio, width }] } fila de imágenes
// (width: porcentaje del ancho del texto que ocupa la imagen).
// ---------------------------------------------------------------------------

export const EMPTY_FREE_BULLETIN = { version: 2, title: '', blocks: [], infoBlocks: [] }
const ALIGNS = new Set(['left', 'center', 'right', 'justify'])

export function isFreeBulletin(value) {
  return Array.isArray(value?.blocks)
}

function clampWidth(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.min(100, Math.max(5, Math.round(number))) : 100
}

function normalizeBlock(block) {
  if (!block || typeof block !== 'object') return null
  const align = ALIGNS.has(block.align) ? block.align : 'left'
  if (block.type === 'images') {
    const images = (Array.isArray(block.images) ? block.images : [])
      .filter((image) => typeof image?.src === 'string' && image.src.startsWith('data:image/'))
      .map((image) => ({ src: image.src, aspectRatio: Number(image.aspectRatio) > 0 ? Number(image.aspectRatio) : 1, width: clampWidth(image.width) }))
    return images.length ? { type: 'images', align, images } : null
  }
  const runs = (Array.isArray(block.runs) ? block.runs : [])
    .map((run) => ({ text: String(run?.text ?? '').replace(/\r\n?|\n/g, ' '), bold: Boolean(run?.bold), italic: Boolean(run?.italic) }))
    .filter((run) => run.text)
  return { type: 'p', align, bullet: Boolean(block.bullet), runs }
}

export function normalizeFreeBulletin(value) {
  const source = value && typeof value === 'object' ? value : {}
  return {
    version: 2,
    title: String(source.title ?? ''),
    blocks: (Array.isArray(source.blocks) ? source.blocks : []).map(normalizeBlock).filter(Boolean),
    // Contenido propio de la infografía (recuadro fijo). Vacío: se usa el del SITREP.
    infoBlocks: (Array.isArray(source.infoBlocks) ? source.infoBlocks : []).map(normalizeBlock).filter(Boolean),
  }
}

// Boletín con el formulario anterior (secciones fijas) → documento libre, para editarlo.
export function legacyToFreeBulletin(value) {
  const old = normalizeManualBulletin(value)
  const paragraph = (text, extra = {}) => ({ type: 'p', align: 'left', bullet: false, runs: text ? [{ text, bold: false, italic: false }] : [], ...extra })
  const blocks = [
    ...manualHeaderLines({ title: old.title.trim(), threat: old.threat.trim(), validity: old.validity.trim() })
      .map((line, index) => paragraph('', { runs: [{ text: line, bold: index === 0, italic: false }] })),
  ]
  if (old.mapImage) blocks.push({ type: 'images', align: 'center', images: [{ src: old.mapImage, aspectRatio: old.mapAspectRatio || 1, width: 55 }] })
  cleanText(old.text).split(/\n\s*\n/).map((item) => item.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .forEach((text) => blocks.push(paragraph(text, { align: 'justify' })))
  const zones = old.zones.map((item) => item.replace(/\s+/g, ' ').trim()).filter((item) => item && !/^[^:]+:$/.test(item))
  if (zones.length) {
    blocks.push(paragraph('ZONAS AFECTADAS:'))
    zones.forEach((zone) => blocks.push(paragraph(zone, { align: 'justify', bullet: true })))
  }
  if (old.tableImage) blocks.push({ type: 'images', align: 'center', images: [{ src: old.tableImage, aspectRatio: old.tableAspectRatio || 1, width: 70 }] })
  return normalizeFreeBulletin({ title: old.title, blocks })
}

// Cualquier boletín guardado (nuevo o del formulario anterior) como documento libre.
export function toFreeBulletin(value) {
  return isFreeBulletin(value) ? normalizeFreeBulletin(value) : legacyToFreeBulletin(value)
}

export function blockText(block) {
  return block.type === 'p' ? block.runs.map((run) => run.text).join('').replace(/\s+/g, ' ').trim() : ''
}

// Quita los párrafos vacíos del inicio y del final.
export function trimBlocks(source) {
  const blocks = [...source]
  const isEmpty = (block) => block.type === 'p' && !blockText(block)
  while (blocks.length && isEmpty(blocks[0])) blocks.shift()
  while (blocks.length && isEmpty(blocks[blocks.length - 1])) blocks.pop()
  return blocks
}

function buildFreeHydrometeorology(value, source = {}) {
  const bulletin = normalizeFreeBulletin(value)
  const blocks = trimBlocks(bulletin.blocks)
  const infoBlocks = trimBlocks(bulletin.infoBlocks)
  const images = blocks.filter((block) => block.type === 'images').flatMap((block) => block.images)
  const text = blocks.map((block) => {
    const value = blockText(block)
    return value && block.bullet ? `• ${value}` : value
  }).filter(Boolean).join('\n\n')
  const title = bulletin.title.trim()
  return {
    type: 'warning',
    format: 'manual',
    filename: source.filename || 'Ingreso manual',
    label: title || 'Boletín del INAMHI',
    title,
    blocks,
    infoBlocks,
    // Respaldo en texto (espacio fijo): todo el texto y la primera imagen.
    text,
    mapImage: images[0]?.src || null,
    mapAspectRatio: images[0]?.aspectRatio || 1,
    tableImage: null,
    tableAspectRatio: null,
  }
}

// ---- Editor (contentEditable) <-> bloques ----

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
}

export function freeImageHtml(image) {
  return `<img src="${escapeHtml(image.src)}" data-ratio="${image.aspectRatio}" style="width:${clampWidth(image.width)}%">`
}

export function blocksToHtml(blocks) {
  let html = ''
  let listOpen = false
  ;(blocks || []).forEach((block) => {
    const style = block.align && block.align !== 'left' ? ` style="text-align:${block.align}"` : ''
    if (block.type === 'p' && block.bullet) {
      if (!listOpen) { html += '<ul>'; listOpen = true }
      html += `<li${style}>${runsToHtml(block.runs) || '<br>'}</li>`
      return
    }
    if (listOpen) { html += '</ul>'; listOpen = false }
    const content = block.type === 'images'
      ? block.images.map(freeImageHtml).join(' ')
      : runsToHtml(block.runs)
    html += `<div${style}>${content || '<br>'}</div>`
  })
  if (listOpen) html += '</ul>'
  return html
}

function runsToHtml(runs) {
  return (runs || []).map((run) => {
    let html = escapeHtml(run.text)
    if (run.italic) html = `<i>${html}</i>`
    if (run.bold) html = `<b>${html}</b>`
    return html
  }).join('')
}

const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'TABLE', 'TR', 'TD', 'TH', 'SECTION', 'ARTICLE'])

function alignOf(element, inherited) {
  const value = (element.style?.textAlign || element.getAttribute?.('align') || '').toLowerCase()
  if (value === 'start') return 'left'
  if (value === 'end') return 'right'
  return ALIGNS.has(value) ? value : inherited
}

// Lee el contenido del editor y lo convierte en bloques.
export function htmlToBlocks(root) {
  const blocks = []
  let line = null
  const startLine = (context) => { line = { align: context.align, bullet: context.bullet, items: [] } }
  const flush = () => {
    if (!line) return
    let runs = []
    let images = []
    let wrote = false
    const pushRuns = () => {
      const trimmed = mergeRuns(runs)
      if (trimmed.length) { blocks.push({ type: 'p', align: line.align, bullet: line.bullet, runs: trimmed }); wrote = true }
      runs = []
    }
    const pushImages = () => {
      if (images.length) { blocks.push({ type: 'images', align: line.align, images }); wrote = true }
      images = []
    }
    line.items.forEach((item) => {
      if (item.image) { pushRuns(); images.push(item.image) } else { if (item.text.trim()) pushImages(); runs.push(item) }
    })
    pushRuns()
    pushImages()
    if (!wrote) blocks.push({ type: 'p', align: line.align, bullet: line.bullet, runs: [] })
    line = null
  }
  const walk = (node, context) => {
    if (node.nodeType === 3) {
      const text = node.nodeValue.replace(/[\r\n\t]+/g, ' ')
      if (!text) return
      if (!line) startLine(context)
      line.items.push({ text, bold: context.bold, italic: context.italic })
      return
    }
    if (node.nodeType !== 1) return
    const tag = node.tagName
    if (tag === 'BR') {
      if (!line) startLine(context)
      flush()
      return
    }
    if (tag === 'IMG') {
      const src = node.getAttribute('src') || ''
      if (!src.startsWith('data:image/')) return
      const ratio = Number(node.dataset.ratio) || (node.naturalWidth && node.naturalHeight ? node.naturalWidth / node.naturalHeight : 1)
      const width = parseFloat(node.style.width) || 100
      if (!line) startLine(context)
      line.items.push({ image: { src, aspectRatio: ratio, width: clampWidth(width) } })
      return
    }
    if (['SCRIPT', 'STYLE', 'META', 'TITLE'].includes(tag)) return
    const weight = node.style?.fontWeight
    const next = {
      align: alignOf(node, context.align),
      bullet: context.bullet || tag === 'LI',
      bold: context.bold || tag === 'B' || tag === 'STRONG' || weight === 'bold' || Number(weight) >= 600,
      italic: context.italic || tag === 'I' || tag === 'EM' || node.style?.fontStyle === 'italic',
    }
    if (weight === 'normal' || Number(weight) > 0 && Number(weight) < 600) next.bold = false
    const isBlock = BLOCK_TAGS.has(tag)
    if (isBlock) flush()
    node.childNodes.forEach((child) => walk(child, next))
    if (isBlock) flush()
  }
  root.childNodes.forEach((child) => walk(child, { align: 'left', bullet: false, bold: false, italic: false }))
  flush()
  return blocks.map(normalizeBlock).filter(Boolean)
}

function mergeRuns(items) {
  const runs = []
  items.forEach((item) => {
    const last = runs[runs.length - 1]
    if (last && last.bold === item.bold && last.italic === item.italic) last.text += item.text
    else runs.push({ text: item.text, bold: item.bold, italic: item.italic })
  })
  // Sin espacios sobrantes al inicio y al final del párrafo.
  if (runs.length) {
    runs[0].text = runs[0].text.replace(/^\s+/, '')
    runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, '')
  }
  return runs.map((run) => ({ ...run, text: run.text.replace(/\s+/g, ' ') })).filter((run) => run.text)
}
