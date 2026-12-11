// INFOGRAFÍA SITREP CANTONAL (PDF): copia independiente de infographicPdf.js.
// Las filas de los SP spSitRepCant-* son por parroquia. No modifica el nacional ni el provincial.
import jsPDFPackage from 'jspdf'
import autoTable from 'jspdf-autotable'
import { buildMunicipalCoeSummary, uniqueActiveCoeRows } from './coeConfig.js'
import { implementedShelterCount, shelterLocationText } from './shelterText.js'
import { reconcileRoadKilometers } from './roadCategorySummary.js'
import { declarationBlocks } from './declarationText.js'
import {
  buildProvinceImpactMap,
  ECUADOR_PROVINCES,
  impactColor,
  impactLegend,
  provinceImpactValue,
  provinceChartLabel,
  shortProvinceLabel,
} from './impactMap.js'
import {
  buildCantonImpactMap,
  cantonImpactValue,
  cantonLabelPoint,
  cantonMapBounds,
  cantonProjection,
  projectedCantonPolygons,
  provinceCantons,
} from './cantonImpactMap.js'
import { sitrepFileName } from './sitrepFileName.js'
import { manualHeaderLines } from './manualHydroBulletin.js'
import { renderFittedFreeBlocks } from './freeBulletinLayout.js'

const JsPDF = jsPDFPackage.jsPDF || jsPDFPackage

const PAGE = { width: 297, height: 210, margin: 8, headerBottom: 26, footerTop: 198 }
const COLORS = {
  navy: [31, 60, 105],
  darkNavy: [9, 42, 91],
  blue: [49, 103, 176],
  pale: [221, 230, 244],
  orange: [241, 113, 33],
  lightOrange: [251, 231, 217],
  white: [255, 255, 255],
  black: [20, 25, 32],
  gray: [108, 117, 130],
  line: [205, 214, 226],
  red: [236, 24, 34],
}

const EVENT_TYPES = [
  ['Inundacion', 'Inundación'],
  ['Deslizamiento', 'Deslizamiento'],
  ['Lluvias_Intensas', 'Lluvias intensas'],
  ['Erosion_Hidrica', 'Erosión hídrica'],
  ['Hundimiento', 'Hundimiento'],
  ['Aluvion', 'Aluvión (flujos)'],
  ['Vendaval', 'Vendaval'],
  ['Caidas_Colapso', 'Caídas (colapso)'],
  ['Tormenta_Electrica', 'Tormenta eléctrica'],
  ['Granizada', 'Granizada'],
  ['Reptacion', 'Reptación'],
  ['Avalancha', 'Avalancha'],
  ['Nevada', 'Nevada'],
  ['Exceso_Humedad', 'Exceso de humedad'],
  ['Torbellino', 'Torbellino'],
  ['Colapso_Infraestructura', 'Colapso de infraestructura'],
]

const METRICS = [
  ['Fallecidos', 'Personas\nfallecidas', '01 persona fallecida.png'],
  ['AfectadosPersonas', 'Personas\nafectadas', '04 personas afectadas.png'],
  ['DamnificadosPersonas', 'Personas\ndamnificadas', '06 personas damnificadas.png'],
  ['AfectadosViviendas', 'Viviendas\nafectadas', 'vivienda afectada.png'],
  ['DestruidosViviendas', 'Viviendas\ndestruidas', 'vivienda destruida.png'],
  ['AfectadosPuentes', 'Puentes\nafectados', 'puente afectado.png'],
  ['DestruidosPuentes', 'Puentes\ndestruidos', 'puente destruido.png'],
  ['AfectadosKilometros', 'Km de vías\nafectadas', 'metros vias afectados.png', true],
]

const PAGE_TWO_ICONS = [
  'necesidad alojamiento.png',
  'alojamientos temporales_mtt4.png',
  'total familias.png',
  'total personas.png',
]

const ASSISTANCE_LOGO_URL = new URL('../assets/asistenciaLogo.png', import.meta.url).href

const TEMPLATE_FILES = {
  fontMedium: 'BarlowCondensed-Medium.ttf',
  fontBold: 'BarlowCondensed-Bold.ttf',
  fontBoldItalic: 'BarlowCondensed-BoldItalic.ttf',
  fontBlack: 'BarlowCondensed-Black.ttf',
  fontItalic: 'BarlowCondensed-LightItalic.ttf',
}

const FONT_SIZE = {
  text14px: 10.5,
  heading24px: 18,
}

function n(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const raw = String(value ?? '').trim()
  const normalized = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  const number = Number(normalized)
  return Number.isFinite(number) ? number : 0
}

// Igual que en el SITREP: los bonos no se cuentan como bienes de asistencia, así que
// "Total Bienes" (que en la base los incluye) se recalcula sin ellos y no salen en el gráfico.
function withoutBonos(items) {
  return (items || []).map((row) => {
    const bonoKeys = Object.keys(row || {}).filter((key) => /bono/i.test(key))
    if (!bonoKeys.length) return row
    const bonos = bonoKeys.reduce((total, key) => total + n(row[key]), 0)
    const clean = Object.fromEntries(Object.entries(row).filter(([key]) => !bonoKeys.includes(key)))
    return row?.['Total Bienes'] !== undefined ? { ...clean, 'Total Bienes': n(row['Total Bienes']) - bonos } : clean
  })
}

function sum(items, key) {
  return items.reduce((total, row) => total + n(row?.[key]), 0)
}

function fmt(value, decimals = false) {
  const numeric = n(value)
  return numeric.toLocaleString('es-EC', {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  })
}

function localDate(value, fallback = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(value || ''))
  if (!match) return fallback
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0))
}

function metadata(options) {
  const start = localDate(options.startDate)
  const end = localDate(options.endDate)
  const date = (value, withTime = false) => value.toLocaleString('es-EC', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  })
  const headerDate = (value, withTime = false) => {
    const day = String(value.getDate()).padStart(2, '0')
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const year = value.getFullYear()
    const time = `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`
    return `${day}-${month}-${year}${withTime ? ` ${time}` : ''}`
  }
  return {
    start,
    end,
    startText: date(start),
    endText: date(end, true),
    headerStartText: headerDate(start),
    headerEndText: headerDate(end, true),
    reference: options.sitrepNumber ? `Referencia SITREP No. ${options.sitrepNumber}` : 'Referencia SITREP',
  }
}

function assetUrl(folder, file, baseUrl) {
  const productionBase = import.meta.env?.VITE_API_ENV === 'prod'
    ? import.meta.env?.VITE_API_PROD_URL
    : ''
  const base = baseUrl
    || import.meta.env?.VITE_ASSET_BASE_URL
    || productionBase
    || import.meta.env?.BASE_URL
    || '/'
  return `${base.endsWith('/') ? base : `${base}/`}assets/${folder}/${encodeURIComponent(file)}`
}

async function asDataUrl(url, maxDimension = null) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`No se pudo cargar el recurso de la infografía: ${url}`)
  const blob = await response.blob()
  if (maxDimension && typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return canvas.toDataURL('image/png')
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  return `data:${response.headers.get('content-type') || 'application/octet-stream'};base64,${btoa(binary)}`
}

async function asBase64(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`No se pudo cargar la fuente de la infografía: ${url}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  return btoa(binary)
}

async function loadAssets(baseUrl, logoUrl = new URL('../assets/LOGOECUADOR.png', import.meta.url).href) {
  const templateEntries = Object.entries(TEMPLATE_FILES)
  const templateValues = await Promise.all(templateEntries.map(([key, file]) => (
    key.startsWith('font') ? asBase64(assetUrl('sitrep-template', file, baseUrl)) : asDataUrl(assetUrl('sitrep-template', file, baseUrl))
  )))
  const iconFiles = [...new Set([...METRICS.map(([, , icon]) => icon), ...PAGE_TWO_ICONS])]
  const icons = await Promise.all(iconFiles.map((file) => asDataUrl(assetUrl('iconos%20SITREP', file, baseUrl), 96)))
  return {
    logo: await asDataUrl(logoUrl),
    assistanceLogo: await asDataUrl(ASSISTANCE_LOGO_URL, 96),
    ...Object.fromEntries(templateEntries.map(([key], index) => [key, templateValues[index]])),
    icons: Object.fromEntries(iconFiles.map((file, index) => [file, icons[index]])),
  }
}

function registerFonts(doc, assets) {
  [['Medium', 'normal', assets.fontMedium], ['Bold', 'bold', assets.fontBold], ['BoldItalic', 'bolditalic', assets.fontBoldItalic], ['Black', 'black', assets.fontBlack], ['Italic', 'italic', assets.fontItalic]]
    .forEach(([name, style, source]) => {
      doc.addFileToVFS(`BarlowCondensed-${name}.ttf`, source)
      doc.addFont(`BarlowCondensed-${name}.ttf`, 'BarlowCondensed', style)
    })
}

function font(doc, style = 'normal', size = 7, color = COLORS.black) {
  doc.setFont('BarlowCondensed', style)
  doc.setFontSize(size)
  doc.setTextColor(...color)
}

function emphasizedNumber(doc, value, x, y, size, color, align = 'left') {
  const text = fmt(value)
  const shadow = color === COLORS.orange ? [166, 72, 21] : [130, 136, 145]
  font(doc, 'italic', size, shadow)
  doc.text(text, x + 0.45, y + 0.55, { align })
  font(doc, 'italic', size, color)
  doc.setDrawColor(...color)
  doc.setLineWidth(0.18)
  doc.text(text, x, y, { align, renderingMode: 'fillThenStroke' })
  doc.text(text, x + 0.1, y, { align })
}

function sectionBand(doc, x, y, width, title, dark = false) {
  doc.setFillColor(...(dark ? COLORS.darkNavy : COLORS.pale))
  doc.rect(x, y, width, 6.5, 'F')
  font(doc, 'bold', FONT_SIZE.text14px, dark ? COLORS.white : COLORS.black)
  doc.text(title, x + width / 2, y + 4.5, { align: 'center' })
}

function renderHeader(doc, assets, meta, pageNumber, pageCount) {
  doc.setFillColor(...COLORS.navy)
  doc.roundedRect(5, 4, 222, 20, 3, 3, 'F')
  font(doc, 'bolditalic', FONT_SIZE.heading24px, COLORS.white)
  doc.text('AFECTACIONES POR LLUVIAS CON INCIDENCIA DEL EVENTO EL NIÑO EN EL ECUADOR', 17, 12.2)
  doc.text(`Inicio ${meta.headerStartText} al ${meta.headerEndText} ${meta.reference}`, 17, 19)
  doc.addImage(assets.logo, 'PNG', 231, 7, 61, 10.3)
  font(doc, 'bold', 6.4, COLORS.navy)
  doc.text(`Página ${pageNumber} de ${pageCount}`, 291, 22.3, { align: 'right' })
}

function footerPolyline(doc, points) {
  if (points.length < 2) return
  const vectors = points.slice(1).map(([x, y], index) => [x - points[index][0], y - points[index][1]])
  doc.lines(vectors, points[0][0], points[0][1], [1, 1], 'S', false)
}

function renderFooterLandscape(doc) {
  doc.setDrawColor(72, 72, 72)
  doc.setLineWidth(0.18)
  footerPolyline(doc, [
    [194, 204.2], [198, 204.1], [200, 202.8], [203, 202.1], [207, 202.4], [210, 203.7],
    [215, 204], [220, 204], [224, 203.5], [227, 204], [235, 204.1], [239, 203.9],
    [244, 204.2], [249, 204.2], [251, 202.5], [254, 202.4], [258, 204.2], [266, 204.2],
    [271, 203.9], [276, 204.1], [281, 203.6], [288, 203.7],
  ])
  footerPolyline(doc, [[197, 204.1], [197.7, 202.8], [199.2, 202.2], [201, 202.6]])
  footerPolyline(doc, [[215, 204], [216.8, 202.9], [218.4, 203], [219.7, 204]])
  footerPolyline(doc, [[251, 202.5], [252.5, 201.7], [254.2, 201.8], [256, 203]])
  footerPolyline(doc, [[275, 204], [276, 201.8], [278, 200.8], [280.2, 201.4], [281, 203.6]])
  footerPolyline(doc, [[278, 200.8], [278.6, 199.6], [280, 199.1], [281.4, 199.5], [282.2, 200.4]])
}

function renderFooter(doc) {
  doc.setFillColor(196, 81, 16)
  doc.rect(5, PAGE.footerTop - 1.5, 287, 1.4, 'F')
  font(doc, 'bold', 7.2, COLORS.navy)
  doc.text('Producto elaborado por:', 8, 202)
  doc.text('Dirección de Monitoreo de Eventos Adversos', 8, 206)
  font(doc, 'normal', 5.3, COLORS.navy)
  doc.text('Para acceder a todos los informes de situación e infografías generadas por la SNGR visite', 71, 201)
  doc.text('el siguiente enlace:', 71, 203.4)
  font(doc, 'normal', 4.6, COLORS.blue)
  doc.text('https://www.gestionderiesgos.gob.ec/informes-de-situacion-actual-por-eventos-adversos-ecuador/', 71, 205.8)
  renderFooterLandscape(doc)
}

function decorate(doc, assets, meta) {
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    renderHeader(doc, assets, meta, page, pages)
    renderFooter(doc)
  }
}

function renderNarrative(doc, options, meta) {
  const totalEvents = sum(options.tipoLluviasItems, 'NumeroEventos') || sum(options.items, 'NumeroEventos')
  const parishes = n(options.dpaTotals?.TotalParroquias)
  const ranked = EVENT_TYPES.map(([key, label]) => ({ label, value: sum(options.tipoLluviasItems, key) }))
    .filter((item) => item.value > 0).sort((a, b) => b.value - a.value)
  const rankedText = ranked.slice(0, 5).map((item) => `${item.label} (${fmt(totalEvents ? item.value / totalEvents * 100 : 0, true)}%)`).join(', ')
  const provinceRanking = options.items.map((row) => ({ province: row?.Provincia, value: n(row?.ImpactadasPersonas) }))
    .filter((row) => row.province).sort((a, b) => b.value - a.value).slice(0, 8).map((row) => row.province)
  font(doc, 'normal', FONT_SIZE.text14px, COLORS.black)
  const summary = `Desde el ${meta.startText} hasta la fecha, por lluvias se han registrado ${fmt(totalEvents)} eventos adversos en el cantón ${options.cantonName}${parishes ? `, afectando a ${fmt(parishes)} parroquias` : ''}.`
  doc.text(summary, 9, 29.2)
  doc.text(`Los eventos más recurrentes son: ${rankedText || 'sin datos reportados'}.`, 9, 33.8)
  font(doc, 'normal', FONT_SIZE.text14px, COLORS.navy)
  const provinceLead = 'Las parroquias con mayor impacto a personas son:'
  const provinceLeadX = 9
  doc.text(provinceLead, provinceLeadX, 38.5)
  const provinceNames = provinceRanking.join(', ') || 'Sin datos reportados'
  const provinceNamesX = provinceLeadX + doc.getTextWidth(provinceLead) + 1.5
  const provinceNamesWidth = PAGE.width - PAGE.margin - provinceNamesX
  let provinceNamesSize = FONT_SIZE.text14px
  font(doc, 'bold', provinceNamesSize, COLORS.orange)
  while (provinceNamesSize > 8 && doc.getTextWidth(provinceNames) > provinceNamesWidth) {
    provinceNamesSize -= 0.25
    font(doc, 'bold', provinceNamesSize, COLORS.orange)
  }
  doc.text(provinceNames, provinceNamesX, 38.5)
}

function raisedCard(doc, x, y, width, height) {
  doc.setFillColor(175, 180, 188)
  doc.roundedRect(x + 1.2, y + 1.4, width, height, 1.5, 1.5, 'F')
  doc.setFillColor(...COLORS.white)
  doc.setDrawColor(218, 222, 228)
  doc.setLineWidth(0.2)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'FD')
  doc.setFillColor(244, 246, 249)
  doc.roundedRect(x + 0.8, y + height - 1.5, width - 1.6, 0.8, 0.4, 0.4, 'F')
}

function renderMetricCards(doc, options, assets) {
  const y = 43
  const peopleMetrics = METRICS.filter(([key]) => ['AfectadosPersonas', 'DamnificadosPersonas'].includes(key))
  const remainingMetrics = METRICS.filter(([key]) => !['AfectadosPersonas', 'DamnificadosPersonas'].includes(key))
  const peopleX = 13
  const peopleWidth = 50
  const peopleGap = 1.2
  const peopleHeight = 13.7

  peopleMetrics.forEach(([key, label, icon], index) => {
    const cardX = peopleX + index * (peopleWidth + peopleGap)
    const accent = index === 0 ? COLORS.orange : COLORS.red
    raisedCard(doc, cardX, y, peopleWidth, peopleHeight)
    doc.addImage(assets.icons[icon], 'PNG', cardX + 1.7, y + 3.2, 8, 8)
    font(doc, 'bold', 18, accent)
    doc.text(fmt(sum(options.items, key)), cardX + 10.5, y + 8.5)
    font(doc, 'normal', 8.8, accent)
    doc.text(label.split('\n'), cardX + 34.5, y + 5.2)
  })

  const totalAffected = sum(options.items, 'AfectadosPersonas')
  const totalDamaged = sum(options.items, 'DamnificadosPersonas')
  const totalX = 34
  const totalY = 58.7
  const totalWidth = 56
  const totalHeight = 8.2
  raisedCard(doc, totalX, totalY, totalWidth, totalHeight)
  doc.setDrawColor(...COLORS.red)
  doc.setLineWidth(0.22)
  peopleMetrics.forEach((_, index) => {
    const centerX = peopleX + index * (peopleWidth + peopleGap) + peopleWidth / 2
    doc.line(centerX, y + peopleHeight, centerX, totalY - 1.4)
    doc.line(centerX - 0.8, totalY - 2.4, centerX, totalY - 1.4)
    doc.line(centerX + 0.8, totalY - 2.4, centerX, totalY - 1.4)
  })
  font(doc, 'bold', 6.3, COLORS.black)
  doc.text('TOTAL de Personas impactadas:', totalX + 4.5, totalY + 3.5)
  font(doc, 'normal', 4.8, COLORS.black)
  doc.text('(afectados + damnificados)', totalX + 10.5, totalY + 6.2)
  font(doc, 'black', 11.5, COLORS.black)
  doc.text(fmt(totalAffected + totalDamaged), totalX + totalWidth - 4, totalY + 5.4, { align: 'right' })

  const x = 133
  const width = 25.5
  const gap = 0.7
  remainingMetrics.forEach(([key, label, icon, decimal], index) => {
    const cardX = x + index * (width + gap)
    raisedCard(doc, cardX, y, width, 22.5)
    doc.addImage(assets.icons[icon], 'PNG', cardX + 1.2, y + 9, 7.2, 7.2)
    font(doc, 'bold', 20, COLORS.orange)
    doc.text(fmt(sum(options.items, key), Boolean(decimal)), cardX + width / 2, y + 8.4, { align: 'center' })
    font(doc, 'normal', 9.2, COLORS.gray)
    doc.text(label.split('\n'), cardX + 8.8, y + 13.8)
  })
}

function drawProvince(doc, province, x, y, width, height, fill, stroke = [83, 98, 117], lineWidth = 0.12) {
  const scaleX = width / 600
  const scaleY = height / 600
  doc.setFillColor(...fill)
  doc.setDrawColor(...stroke)
  doc.setLineWidth(lineWidth)
  province.paths.forEach((polygon) => {
    const ring = polygon[0] || []
    if (ring.length < 3) return
    const vectors = ring.slice(1).map(([px, py], index) => {
      const [previousX, previousY] = ring[index]
      return [(px - previousX) * scaleX, (py - previousY) * scaleY]
    })
    doc.lines(vectors, x + ring[0][0] * scaleX, y + ring[0][1] * scaleY, [1, 1], 'FD', true)
  })
}

function drawMapShadow(doc, x, y, width, height) {
  const shadow = [175, 180, 188]
  ECUADOR_PROVINCES.forEach((province) => {
    drawProvince(
      doc,
      province,
      x + 1.2,
      y + 1.4,
      width,
      height,
      shadow,
      shadow,
      0.08,
    )
  })
}

function renderMap(doc, options) {
  const x = 8
  const y = 62
  const width = 97
  const height = 97
  if (options.reportScope === 'cantonal') {
    const cantons = provinceCantons(options.provinceName)
    const summary = buildCantonImpactMap(options.items)
    const project = cantonProjection(cantonMapBounds(cantons))
    cantons.forEach((canton) => {
      const value = cantonImpactValue(summary, canton.name)
      const fill = impactColor(value, summary.maximum, value !== undefined).rgb
      projectedCantonPolygons(canton, project).forEach((polygon) => polygon.forEach((ring) => {
        if (ring.length < 3) return
        const points = ring.map(([pointX, pointY]) => [x + pointX * width / 600, y + pointY * height / 600])
        const vectors = points.slice(1).map(([pointX, pointY], index) => [pointX - points[index][0], pointY - points[index][1]])
        doc.setFillColor(...fill)
        doc.setDrawColor(63, 75, 63)
        doc.setLineWidth(0.12)
        doc.lines(vectors, points[0][0], points[0][1], [1, 1], 'FD', true)
      }))
    })
    cantons.forEach((canton) => {
      const [labelX, labelY] = cantonLabelPoint(canton, project)
      font(doc, 'bold', 1.8, [45, 56, 72])
      doc.text(canton.name.toUpperCase(), x + labelX * width / 600, y + labelY * height / 600, { align: 'center', maxWidth: 12 })
    })
  } else {
    const summary = buildProvinceImpactMap(options.items)
    drawMapShadow(doc, x, y, width, height)
    ECUADOR_PROVINCES.forEach((province) => {
      const value = provinceImpactValue(summary, province.name)
      drawProvince(doc, province, x, y, width, height, impactColor(value, summary.maximum, value !== undefined).rgb)
    })
    ECUADOR_PROVINCES.forEach((province) => {
      const [labelX, labelY] = province.label
      font(doc, 'bold', province.name.includes('Santo Domingo') ? 2.2 : 2.8, [45, 56, 72])
      doc.text(shortProvinceLabel(province.name), x + labelX * width / 600, y + labelY * height / 600, { align: 'center' })
    })
  }
  const legendX = 78
  const legendY = 121
  const legendWidth = 27
  const legendHeight = 28
  doc.setFillColor(...COLORS.white)
  doc.setDrawColor(143, 177, 216)
  doc.roundedRect(legendX, legendY, legendWidth, legendHeight, 1, 1, 'FD')
  font(doc, 'bold', 4.6, COLORS.navy)
  doc.text('Escala de afectación', legendX + 2.3, legendY + 3.5)
  doc.text('(Población impactada)', legendX + 2.3, legendY + 6.2)
  impactLegend().forEach((entry, index) => {
    const rowX = legendX + 2.3
    const rowY = legendY + 7.8 + index * 3.35
    doc.setFillColor(...entry.color.rgb)
    doc.setDrawColor(213, 221, 232)
    doc.rect(rowX, rowY, 4.2, 2.4, 'FD')
    font(doc, 'normal', 3.5, COLORS.navy)
    doc.text(entry.label, rowX + 5.3, rowY + 1.75)
  })
}

function drawSector(doc, centerX, centerY, radius, start, end, color, explode = 0) {
  const middle = (start + end) / 2
  const originX = centerX + Math.cos(middle) * explode
  const originY = centerY + Math.sin(middle) * explode
  const points = []
  const steps = Math.max(3, Math.ceil((end - start) / (Math.PI / 20)))
  for (let index = 0; index <= steps; index += 1) {
    const angle = start + (end - start) * index / steps
    points.push([originX + Math.cos(angle) * radius, originY + Math.sin(angle) * radius])
  }
  const absolute = [[originX, originY], ...points]
  const vectors = absolute.slice(1).map(([x, y], index) => [x - absolute[index][0], y - absolute[index][1]])
  doc.setFillColor(...color)
  doc.setDrawColor(...COLORS.white)
  doc.setLineWidth(0.7)
  doc.lines(vectors, originX, originY, [1, 1], 'FD', true)
}

function renderEventDonut(doc, rows) {
  sectionBand(doc, 105, 69, 79, 'Cantidad de eventos adversos por lluvias', true)
  const ranked = EVENT_TYPES.map(([key, label]) => ({ label, value: sum(rows, key) }))
    .filter((item) => item.value > 0)
  const reportedTotal = sum(rows, 'NumeroEventos')
  const categorizedTotal = ranked.reduce((total, item) => total + item.value, 0)
  if (reportedTotal > categorizedTotal) ranked.push({ label: 'Otros eventos', value: reportedTotal - categorizedTotal })
  ranked.sort((a, b) => b.value - a.value)
  const sliceTotal = ranked.reduce((total, item) => total + item.value, 0)
  const displayTotal = reportedTotal || sliceTotal
  if (!sliceTotal) {
    font(doc, 'normal', 8, COLORS.gray); doc.text('Sin datos reportados', 145, 108, { align: 'center' })
    return
  }
  const palette = [[42, 83, 147], [54, 101, 172], [74, 119, 187], [95, 138, 197], [119, 154, 205], [142, 171, 214], [164, 187, 223], [186, 202, 231]]
  const slices = []
  let angle = -Math.PI / 2
  ranked.forEach((item) => {
    const end = angle + item.value / sliceTotal * Math.PI * 2
    slices.push({ ...item, start: angle, end, middle: (angle + end) / 2 })
    angle = end
  })
  const centerX = 145
  const centerY = 114.5
  const radius = 24.2
  doc.setFillColor(69, 83, 109); doc.circle(centerX + 0.9, centerY + 1.5, radius + 0.3, 'F')
  slices.forEach((slice, index) => {
    drawSector(doc, centerX, centerY, radius, slice.start, slice.end, palette[index % palette.length], index < 2 ? 1.05 : 0)
  })
  doc.setFillColor(...COLORS.white); doc.circle(centerX, centerY, 10.3, 'F')
  font(doc, 'bold', 14.5, COLORS.black); doc.text(fmt(displayTotal), centerX, centerY - 1.2, { align: 'center' })
  font(doc, 'bold', 9.2, COLORS.navy); doc.text(['eventos', 'adversos'], centerX, centerY + 3.3, { align: 'center' })

  slices.slice(0, 2).forEach((slice) => {
    const labelRadius = 18
    const labelX = centerX + Math.cos(slice.middle) * labelRadius
    const labelY = centerY + Math.sin(slice.middle) * labelRadius - 1.2
    font(doc, 'bold', 7.6, COLORS.white)
    doc.text([slice.label, fmt(slice.value)], labelX, labelY, { align: 'center' })
  })
  const smallSlices = slices.slice(2, 9)
  smallSlices.forEach((slice, index) => {
    const anchorX = centerX + Math.cos(slice.middle) * (radius - 0.7)
    const anchorY = centerY + Math.sin(slice.middle) * (radius - 0.7)
    const radialX = centerX + Math.cos(slice.middle) * (radius + 2.2)
    const radialY = centerY + Math.sin(slice.middle) * (radius + 2.2)
    const position = smallSlices.length === 1 ? 0.5 : index / (smallSlices.length - 1)
    const targetX = 109.5 + position * 71
    const targetY = 78 + Math.abs(position - 0.5) * 14
    const labelLines = [...doc.splitTextToSize(slice.label, 11.5), fmt(slice.value)]
    const connectorY = targetY + (labelLines.length - 1) * 2.15 + 0.8
    doc.setDrawColor(...COLORS.navy); doc.setLineWidth(0.28)
    doc.line(anchorX, anchorY, radialX, radialY)
    doc.line(radialX, radialY, targetX, connectorY)
    font(doc, 'bold', 5.7, COLORS.blue)
    doc.text(labelLines, targetX, targetY, { align: 'center' })
  })
}

function renderProvinceTable(doc, items) {
  sectionBand(doc, 190, 69, 100, 'Detalle de afectaciones a nivel parroquial', true)
  const rows = items.map((row) => ({
    province: String(row?.Provincia || '').replace(/Santo Domingo de (los|Los) Ts[aá]chilas/i, 'Santo Domingo'),
    deceased: n(row?.Fallecidos),
    impacted: n(row?.ImpactadasPersonas),
    affectedHomes: n(row?.AfectadosViviendas),
    destroyedHomes: n(row?.DestruidosViviendas),
    roads: n(row?.AfectadosKilometros),
  })).filter((row) => row.province).sort((a, b) => b.impacted - a.impacted)
  // Sin columnas de estimaciones (personas, familias y viviendas estimadas).
  const body = rows.map((row) => [row.province, fmt(row.deceased), fmt(row.impacted), fmt(row.affectedHomes), fmt(row.destroyedHomes), fmt(row.roads, true)])
  body.push(['Total', fmt(rows.reduce((a, x) => a + x.deceased, 0)), fmt(rows.reduce((a, x) => a + x.impacted, 0)), fmt(rows.reduce((a, x) => a + x.affectedHomes, 0)), fmt(rows.reduce((a, x) => a + x.destroyedHomes, 0)), fmt(rows.reduce((a, x) => a + x.roads, 0), true)])
  const maximum = Math.max(1, ...rows.map((row) => row.impacted))
  autoTable(doc, {
    startY: 75,
    margin: { left: 190, right: 7 },
    tableWidth: 100,
    head: [['Parroquia', 'Personas\nfallecidas', 'Personas\nimpactadas', 'Viviendas\nafectadas', 'Viviendas\ndestruidas', 'Km vías\nafectadas']],
    body,
    theme: 'plain',
    styles: { font: 'BarlowCondensed', fontSize: 5.8, cellPadding: 0.06, halign: 'center', minCellHeight: 2.55 },
    headStyles: { fillColor: COLORS.white, textColor: COLORS.navy, fontStyle: 'bold', fontSize: 5.5, lineWidth: 0 },
    alternateRowStyles: { fillColor: [241, 246, 252] },
    columnStyles: { 0: { halign: 'left', cellWidth: 25 }, 1: { cellWidth: 14 }, 2: { cellWidth: 16 }, 3: { cellWidth: 15 }, 4: { cellWidth: 15 }, 5: { cellWidth: 15 } },
    didParseCell: ({ cell, row, column, section }) => {
      if (section === 'head' && column.index === 0) cell.styles.halign = 'center'
      if (section !== 'body') return
      if (row.index === body.length - 1) {
        cell.styles.fillColor = COLORS.blue; cell.styles.textColor = COLORS.white; cell.styles.fontStyle = 'bold'
      } else if (column.index === 2) {
        const ratio = rows[row.index].impacted / maximum
        cell.styles.fillColor = ratio > 0.5 ? [245, 183, 64] : ratio > 0.1 ? [252, 216, 134] : [255, 242, 215]
      }
    },
  })
}

function renderProvinceChart(doc, items) {
  sectionBand(doc, 7, 152, 119, 'Número de eventos vs Personas Impactadas por parroquia', true)
  const rows = items.map((row) => ({ label: provinceChartLabel(row?.Provincia), events: n(row?.NumeroEventos), people: n(row?.ImpactadasPersonas) }))
    .filter((row) => row.label && (row.events || row.people)).sort((a, b) => b.people - a.people || b.events - a.events)
  if (!rows.length) return
  const x = 11; const y = 161; const width = 111; const height = 17
  const maxPeople = Math.max(1, ...rows.map((row) => row.people)); const maxEvents = Math.max(1, ...rows.map((row) => row.events))
  for (let index = 0; index <= 4; index += 1) {
    const gy = y + height - index * height / 4
    doc.setDrawColor(224, 228, 233); doc.setLineWidth(0.1); doc.line(x, gy, x + width, gy)
    font(doc, 'normal', 3.2, COLORS.gray)
    doc.text(fmt(Math.round(maxEvents * index / 4)), x - 1.2, gy + 0.8, { align: 'right' })
    doc.text(fmt(Math.round(maxPeople * index / 4)), x + width + 1.2, gy + 0.8)
  }
  const slot = width / rows.length
  const barWidth = Math.max(1, slot * 0.5)
  const bars = rows.map((row, index) => {
    const barX = x + index * slot + (slot - barWidth) / 2
    const barHeight = row.events / maxEvents * height
    return { x: barX, width: barWidth, height: barHeight, top: y + height - barHeight }
  })
  const centers = bars.map((bar) => bar.x + bar.width / 2)
  const points = centers.map((centerX, index) => [centerX, y + height - rows[index].people / maxPeople * height])
  const valueLabel = (text, centerX, top, fillColor) => {
    font(doc, 'normal', 3.25, COLORS.gray)
    const labelWidth = Math.max(4, doc.getTextWidth(text) + 1)
    doc.setFillColor(...fillColor)
    doc.rect(centerX - labelWidth / 2, top, labelWidth, 2.8, 'F')
    doc.text(text, centerX, top + 1.95, { align: 'center' })
  }
  font(doc, 'normal', 3.2, COLORS.gray)
  const maxProvinceLabelWidth = Math.max(...rows.map((row) => doc.getTextWidth(row.label.toUpperCase())))
  const labelAngle = 65
  const labelRadians = labelAngle * Math.PI / 180
  const eventLabels = rows.map(() => null)
  rows.forEach((row, index) => {
    const bar = bars[index]
    const centerX = centers[index]
    doc.setFillColor(69, 114, 190); doc.rect(bar.x, bar.top, bar.width, bar.height, 'F')
    if (row.events) eventLabels[index] = { text: fmt(row.events), centerX, top: Math.max(y - 2.4, bar.top - 3) }
    const provinceLabel = row.label.toUpperCase()
    const labelAnchorY = y + height + 2
    const labelWidth = doc.getTextWidth(provinceLabel)
    const rightAlignedX = centerX + labelWidth * (1 - Math.cos(labelRadians))
    const rightAlignedY = labelAnchorY + labelWidth * Math.sin(labelRadians)
    doc.text(provinceLabel, rightAlignedX, rightAlignedY, { angle: labelAngle, align: 'right' })
  })
  doc.setDrawColor(...COLORS.orange); doc.setLineWidth(0.65)
  for (let index = 1; index < points.length; index += 1) doc.line(points[index - 1][0], points[index - 1][1], points[index][0], points[index][1])
  points.forEach(([px, py]) => { doc.setFillColor(...COLORS.orange); doc.circle(px, py, 0.55, 'F') })
  eventLabels.filter(Boolean).forEach((label) => valueLabel(label.text, label.centerX, label.top, [218, 227, 244]))
  points.forEach(([px, py], index) => {
    if (!rows[index].people) return
    let top = Math.max(y - 2.4, py - 3.4)
    const eventLabel = eventLabels[index]
    if (eventLabel && Math.abs(top - eventLabel.top) < 2.8) top = eventLabel.top + 3
    valueLabel(fmt(rows[index].people), px, top, COLORS.lightOrange)
  })
  const labelDepth = maxProvinceLabelWidth * Math.sin(labelRadians)
  const legendY = Math.min(194.2, y + height + Math.max(12, labelDepth + 3.2))
  const legendX = x + width / 2 - 28
  doc.setFillColor(69, 114, 190); doc.rect(legendX, legendY - 1.8, 4.5, 2.1, 'F')
  font(doc, 'normal', 4.2, COLORS.gray); doc.text('Nro. de eventos', legendX + 5.5, legendY)
  doc.setDrawColor(...COLORS.orange); doc.setLineWidth(0.6); doc.line(legendX + 34, legendY - 0.9, legendX + 39, legendY - 0.9)
  doc.setFillColor(...COLORS.orange); doc.circle(legendX + 36.5, legendY - 0.9, 0.55, 'F')
  doc.text('Personas Impactadas', legendX + 40, legendY)
}

// Recuadro (mm) del boletín en la página 1, debajo de la banda "Situación meteorológica".
const INFO_HYDRO_BOX = { x: 131, y: 160, width: 157, height: 35.5 }

function renderHydrometeorology(doc, data) {
  sectionBand(doc, 129, 152, 161, 'Situación meteorológica', true)
  if (!data) {
    font(doc, 'normal', FONT_SIZE.text14px, COLORS.gray); doc.text('No se adjuntó boletín hidrometeorológico.', 132, 165)
    return
  }
  // Boletín libre: el contenido de la infografía (o, si no se armó, el del SITREP)
  // se reduce en la misma proporción hasta entrar en el recuadro.
  if (data.format === 'manual' && Array.isArray(data.blocks)) {
    renderFittedFreeBlocks(doc, data.infoBlocks?.length ? data.infoBlocks : data.blocks, INFO_HYDRO_BOX, {
      baseSize: 6.4,
      setFont: (style, size) => font(doc, style, size, COLORS.black),
    })
    return
  }
  if (data.format === 'manual' && data.manual) {
    renderManualWarning(doc, data)
    return
  }
  if (data.type === 'forecast') {
    const regionOrder = ['COSTA Y GALÁPAGOS', 'SIERRA', 'AMAZONÍA', 'LITORAL', 'INTERANDINA', 'AMAZÓNICA', 'INSULAR']
    const maps = regionOrder.map((region) => (
      data.maps?.find((map) => String(map.region || '').toUpperCase() === region)
    )).filter(Boolean)
    const visuals = [
      ...maps.map((map) => ({ label: map.region, image: map.image })),
      ...(data.legendImage ? [{ label: 'ESCALA DE LLUVIAS', image: data.legendImage }] : []),
    ]
    const contentX = 132
    const contentWidth = 155
    font(doc, 'normal', 6.2, COLORS.black)
    const lines = doc.splitTextToSize(String(data.text || data.label || 'Pronóstico procesado.'), contentWidth).slice(0, 3)
    doc.text(lines, contentX, 162)
    if (!visuals.length) return

    const gap = 2
    const slotWidth = (contentWidth - gap * (visuals.length - 1)) / visuals.length
    const mapsY = 161 + lines.length * 2.1
    const imageTop = mapsY + 3.2
    const imageBoxHeight = Math.max(8, 195.5 - imageTop)
    visuals.forEach((visual, index) => {
      const slotX = contentX + index * (slotWidth + gap)
      font(doc, 'bold', 5.8, COLORS.navy)
      doc.text(visual.label, slotX + slotWidth / 2, mapsY + 2.7, { align: 'center' })
      const properties = doc.getImageProperties(visual.image)
      const scale = Math.min((slotWidth - 1) / properties.width, imageBoxHeight / properties.height)
      const imageWidth = properties.width * scale
      const imageHeight = properties.height * scale
      doc.addImage(
        visual.image,
        properties.fileType || 'PNG',
        slotX + (slotWidth - imageWidth) / 2,
        imageTop,
        imageWidth,
        imageHeight,
      )
    })
    return
  }
  const image = data.mapImage || data.images?.[0] || data.tableImage
  if (!String(data.detailText || '').trim() && (data.detailParts?.length || data.detailImage)) {
    renderWarningDetailImages(doc, data, image)
    return
  }
  const textWidth = image ? 125 : 154
  const textValue = String(data.detailText || data.text || data.label || 'Boletín procesado.')
    .replace(/\r\n?/g, '\n')
    .replace(/\s*[•▪]\s*/g, '\n• ')
    .replace(/\s*(¿?QU[EÉ] PUEDE PASAR\??)\s*/gi, '\n$1\n')
    .replace(/\s*(ZONAS AFECTADAS)\s*/gi, '\n$1\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const rawLines = textValue.split('\n').map((line) => line.trim()).filter(Boolean)
  const availableHeight = 31.5
  let textSize = 5.2
  let lineHeight = 2
  let lines = []
  do {
    font(doc, 'normal', textSize, COLORS.black)
    lines = rawLines.flatMap((line) => doc.splitTextToSize(line, textWidth))
    lineHeight = textSize * 0.38
    if (lines.length * lineHeight <= availableHeight || textSize <= 3.8) break
    textSize -= 0.2
  } while (textSize >= 3.8)
  let textY = 162.5
  lines.forEach((line) => {
    const heading = /QU[EÉ] PUEDE PASAR|ZONAS AFECTADAS/i.test(line)
    font(doc, heading ? 'bold' : 'normal', textSize, heading ? COLORS.orange : COLORS.black)
    doc.text(line, 132, textY)
    textY += lineHeight
  })
  if (image) {
    const properties = doc.getImageProperties(image)
    const box = { x: 259, y: 160, width: 28, height: 33 }
    const scale = Math.min(box.width / properties.width, box.height / properties.height)
    const width = properties.width * scale
    const height = properties.height * scale
    doc.addImage(image, properties.fileType || 'PNG', box.x + (box.width - width) / 2, box.y, width, height)
  }
}

// Advertencia gráfica (sin capa de texto): se usa el recorte de la página 2,
// el mismo del SITREP. Los bloques "¿Qué puede pasar?" y "Zonas afectadas"
// van lado a lado para que el texto se lea; el mapa queda a la derecha.
// Boletín ingresado a mano: en lugar de las capturas de la advertencia, el texto
// en dos columnas (encabezado y párrafos | zonas afectadas) y el mapa a la derecha.
function renderManualWarning(doc, data) {
  const manual = data.manual
  const mapImage = data.mapImage
  const area = { x: 132, y: 161, width: mapImage ? 124 : 153, height: 33.5 }
  const gap = 4
  const columnWidth = (area.width - gap) / 2
  const headerLines = manualHeaderLines(manual)
  const columns = [
    [
      ...headerLines.map((text, index) => ({ text, bold: true, dot: index === 0, after: index === headerLines.length - 1 ? 0.8 : 0 })),
      ...manual.paragraphs.map((text) => ({ text, after: 0.8 })),
    ],
    [
      ...(manual.zones.length ? [{ text: 'ZONAS AFECTADAS:', bold: true, color: COLORS.orange, after: 0.4 }] : []),
      ...manual.zones.map((text) => ({ text, bullet: true, after: 0.5 })),
    ],
  ]
  const layout = (size) => columns.map((blocks) => blocks.map((block) => {
    font(doc, block.bold ? 'bold' : 'normal', size)
    const indent = block.bullet ? 2.2 : block.dot ? 2.8 : 0
    return { ...block, indent, lines: doc.splitTextToSize(block.text, columnWidth - indent) }
  }))
  const heightOf = (blocks, lineHeight) => blocks.reduce((total, block) => total + block.lines.length * lineHeight + block.after, 0)
  let size = 5.4
  let measured = layout(size)
  while (size > 3.6 && Math.max(...measured.map((blocks) => heightOf(blocks, size * 0.4))) > area.height) {
    size -= 0.2
    measured = layout(size)
  }
  const lineHeight = size * 0.4
  measured.forEach((blocks, columnIndex) => {
    const x = area.x + columnIndex * (columnWidth + gap)
    let y = area.y + 0.5
    blocks.forEach((block) => {
      if (block.dot) {
        doc.setFillColor(...manual.alertRgb); doc.setDrawColor(90, 52, 16); doc.setLineWidth(0.12)
        doc.circle(x + 1, y - lineHeight * 0.32, Math.min(1, lineHeight * 0.45), 'FD')
      }
      font(doc, block.bold ? 'bold' : 'normal', size, block.color || COLORS.black)
      if (block.bullet) doc.text('•', x + 0.4, y)
      block.lines.forEach((line) => { doc.text(line, x + block.indent, y); y += lineHeight })
      y += block.after
    })
  })
  if (mapImage) {
    const properties = doc.getImageProperties(mapImage)
    const box = { x: 259, y: 158.5, width: 28, height: 36 }
    const scale = Math.min(box.width / properties.width, box.height / properties.height)
    doc.addImage(mapImage, properties.fileType || 'PNG', box.x + (box.width - properties.width * scale) / 2, box.y, properties.width * scale, properties.height * scale)
  }
}

function renderWarningDetailImages(doc, data, mapImage) {
  const area = { x: 131, y: 158.5, width: mapImage ? 126 : 156, height: 36.5 }
  const parts = data.detailParts?.length
    ? data.detailParts.map((part) => part.image)
    : [data.detailImage]
  const gap = 2.5
  const slotWidth = (area.width - gap * (parts.length - 1)) / parts.length
  parts.forEach((partImage, index) => {
    const properties = doc.getImageProperties(partImage)
    const scale = Math.min(slotWidth / properties.width, area.height / properties.height)
    const width = properties.width * scale
    const height = properties.height * scale
    const slotX = area.x + index * (slotWidth + gap)
    doc.addImage(partImage, properties.fileType || 'PNG', slotX + (slotWidth - width) / 2, area.y, width, height)
  })
  if (mapImage) {
    const properties = doc.getImageProperties(mapImage)
    const box = { x: 259, y: 158.5, width: 28, height: 36 }
    const scale = Math.min(box.width / properties.width, box.height / properties.height)
    const width = properties.width * scale
    const height = properties.height * scale
    doc.addImage(mapImage, properties.fileType || 'PNG', box.x + (box.width - width) / 2, box.y, width, height)
  }
}

function numericSeries(items) {
  const excluded = new Set(['ProvinciaID', 'Provincia', 'Provincias', 'Familias Beneficiadas', 'Personas Beneficiadas', 'Total Bienes'])
  const totals = new Map()
  items.forEach((row) => Object.entries(row || {}).forEach(([key, value]) => {
    if (excluded.has(key)) return
    const number = n(value)
    if (number > 0) totals.set(key, (totals.get(key) || 0) + number)
  }))
  return [...totals.entries()].map(([label, value]) => ({ label: label.replaceAll('_', ' '), value })).sort((a, b) => b.value - a.value).slice(0, 12)
}

function renderAssistanceChart(doc, x, y, width, height, items, color) {
  const rows = numericSeries(items)
  if (!rows.length) {
    font(doc, 'normal', 6.5, COLORS.gray); doc.text('Sin desglose de bienes reportado.', x + width / 2, y + height / 2, { align: 'center' })
    return
  }
  const maximum = Math.max(...rows.map((row) => row.value), 1)
  const slot = width / rows.length
  doc.setDrawColor(218, 224, 232)
  doc.setLineWidth(0.15)
  doc.line(x, y + height, x + width, y + height)
  const labelAngle = 65
  const labelRadians = labelAngle * Math.PI / 180
  rows.forEach((row, index) => {
    const barHeight = row.value / maximum * height
    const center = x + slot * index + slot / 2
    const barWidth = Math.min(7.5, slot * 0.62)
    doc.setFillColor(...color)
    doc.rect(center - barWidth / 2, y + height - barHeight, barWidth, barHeight, 'F')
    font(doc, 'normal', 4.2, COLORS.gray)
    doc.text(fmt(row.value), center, y + height - barHeight - 1, { align: 'center' })
    doc.setDrawColor(...COLORS.gray)
    doc.setLineWidth(0.12)
    doc.line(center, y + height, center, y + height + 1.2)
    font(doc, 'normal', 3.8, COLORS.gray)
    const labelWidth = doc.getTextWidth(row.label)
    const labelAnchorY = y + height + 2
    const rightAlignedX = center + labelWidth * (1 - Math.cos(labelRadians))
    const rightAlignedY = labelAnchorY + labelWidth * Math.sin(labelRadians)
    doc.text(row.label, rightAlignedX, rightAlignedY, { angle: labelAngle, align: 'right' })
  })
}

function renderAssistance(doc, options, assets) {
  const sectionX = 7
  const sectionWidth = 139.5
  sectionBand(doc, sectionX, 26, sectionWidth, 'Asistencia Humanitaria')
  const sngrTotal = sum(options.asistenciaItems, 'Total Bienes')
  const systemTotal = sum(options.asistenciaSNDGIRDItems, 'Total Bienes')
  font(doc, 'bold', 8.8, COLORS.black)
  doc.text(doc.splitTextToSize(`Por eventos producidos por lluvias desde el ${metadata(options).startText} a la fecha, la SNGR y el SNDGIRD han entregado asistencia humanitaria a la población afectada, la cual se detalla a continuación:`, 118), 10, 39)
  const cards = [
    [sngrTotal, 'TOTAL DE BIENES DE ASISTENCIA\nHUMANITARIA ENTREGADO - SNGR'],
    [systemTotal, 'TOTAL DE BIENES DE ASISTENCIA\nHUMANITARIA ENTREGADO -\nSNDGIRD'],
  ]
  cards.forEach(([value, label], index) => {
    const centerX = sectionX + sectionWidth * (index + 0.5) / cards.length
    doc.addImage(assets.assistanceLogo, 'PNG', centerX - 21, 55, 11, 12)
    emphasizedNumber(doc, value, centerX - 9, 66.5, 30, COLORS.orange)
    font(doc, 'bold', 8.3, COLORS.navy); doc.text(label.split('\n'), centerX, 73, { align: 'center' })
  })
  font(doc, 'bold', 10, COLORS.black)
  doc.text(`La SNGR ha entregado a población afectada un total de ${fmt(sngrTotal)} bienes de`, 10, 91)
  doc.text('asistencia humanitaria, a continuación se detallan algunos de los tipos de bienes:', 10, 95)
  renderAssistanceChart(doc, 10, 99, sectionWidth - 7, 18, options.asistenciaItems, COLORS.orange)
  font(doc, 'bold', 10, COLORS.black)
  doc.text(`Las instituciones del SNDGIRD han entregado un total de ${fmt(systemTotal)} bienes de`, 10, 143)
  doc.text('asistencia humanitaria:', 10, 147)
  renderAssistanceChart(doc, 10, 152, sectionWidth - 7, 18, options.asistenciaSNDGIRDItems, [85, 154, 211])
}

function renderActiveShelters(doc, options, assets, x, width) {
  sectionBand(doc, x, 140.5, width, 'ALOJAMIENTOS ACTIVOS')
  const shelters = options.alojamientosItems || []
  // Implementados (tabla 5.3 del SITREP) + activados, familias y personas (5.1).
  // La primera columna es más ancha: debajo lleva la lista de provincias.
  const metrics = [
    [implementedShelterCount(options), 'Total de Alojamientos\nImplementados', 'necesidad alojamiento.png', 1.4],
    [shelters.length, 'Total de Alojamientos\nActivados', 'alojamientos temporales_mtt4.png', 1],
    [sum(shelters, 'Familias'), 'Número de Familias\nAlojadas', 'total familias.png', 1],
    [sum(shelters, 'Personas'), 'Número de Personas\nAlojadas', 'total personas.png', 1],
  ]
  const totalWeight = metrics.reduce((total, metric) => total + metric[3], 0)
  let slotX = x
  metrics.forEach(([value, label, icon, weight], index) => {
    const slotWidth = width * weight / totalWeight
    const centerX = slotX + slotWidth / 2
    if (assets.icons[icon]) doc.addImage(assets.icons[icon], 'PNG', centerX - 6.5, 149.5, 13, 13)
    emphasizedNumber(doc, value, centerX, 172.5, 28, COLORS.orange, 'center')
    font(doc, 'bold', 6.6, COLORS.navy)
    doc.text(label.split('\n'), centerX, 178.5, { align: 'center' })
    if (index === 0) {
      // Lista completa de provincias bajo "Implementados": fuente adaptable, nunca se recorta.
      const location = shelterLocationText(options)
      const textWidth = slotWidth - 2
      let size = 5
      let lines
      do {
        font(doc, 'normal', size, COLORS.gray)
        lines = doc.splitTextToSize(location, textWidth)
        if (lines.length <= 5 || size <= 3.4) break
        size -= 0.2
      } while (size > 3.4)
      doc.text(lines, centerX, 186.8, { align: 'center', lineHeightFactor: 1.15 })
    }
    slotX += slotWidth
  })
}


function renderCoeAndDeclarations(doc, options, assets) {
  const x = 150.5
  const width = 139.5
  const national = uniqueActiveCoeRows(options.nationalCoeItems, ['TipoCOE'])
  const provincial = uniqueActiveCoeRows(options.provincialCoeItems, ['Provincia'])
  const municipal = buildMunicipalCoeSummary(options.municipalCoeItems)
  const parish = uniqueActiveCoeRows(options.parishCoeItems, ['Provincia', 'Canton', 'Parroquia'])
  sectionBand(doc, x, 26, width, 'COE ACTIVADOS')
  const counts = [
    [national.length, 'COE Nacional'], [provincial.length, 'COE Provinciales'],
    [municipal.totalActive, 'COE Cantonales'], [parish.length, 'COE Parroquiales'],
  ]
  counts.forEach(([value, label], index) => {
    const centerX = x + width * (index + 0.5) / counts.length
    emphasizedNumber(doc, value, centerX, 43, 30, COLORS.black, 'center')
    font(doc, 'bold', 8, COLORS.navy)
    doc.text(label, centerX, 48.5, { align: 'center' })
  })

  sectionBand(doc, x, 52, width, 'DECLARATORIAS DE ALERTAS Y EMERGENCIAS')
  // Solo territorios con su fecha (formato de la infografía oficial). La altura
  // de cada recuadro se adapta al texto y la letra se reduce si hace falta,
  // para que ninguna lista se corte.
  const blocks = declarationBlocks(options.alertDeclarations || [], options.emergencyDeclarations || [])
  const textWidth = width - 19
  const available = 139 - 61
  const gap = 1.9
  let size = 6.2
  let layout
  do {
    const lineHeight = size * 0.4
    layout = blocks.map((block) => {
      const lines = wrapSegments(doc, block.segments, textWidth, size)
      return { ...block, lines, lineHeight, height: Math.max(11, 6.6 + lines.length * lineHeight + 1) }
    })
    const total = layout.reduce((sum, block) => sum + block.height, 0) + gap * (layout.length - 1)
    if (total <= available || size <= 4) break
    size -= 0.2
  } while (size > 4)
  let top = 61
  layout.forEach((block) => {
    emphasizedNumber(doc, block.count, x + 2, top + Math.min(8.5, block.height / 2 + 3), 28, COLORS.black)
    doc.setFillColor(...COLORS.pale)
    doc.rect(x + 11, top, width - 14, block.height, 'F')
    font(doc, 'bold', 11, block.alert ? COLORS.red : COLORS.black)
    doc.text(block.title, x + 16, top + 4.2)
    let lineY = top + 7.6
    block.lines.forEach((line) => {
      let cursor = x + 16
      line.forEach((part) => {
        font(doc, part.bold ? 'bold' : 'normal', size, part.name && block.alert ? COLORS.blue : COLORS.black)
        doc.text(part.text, cursor, lineY)
        cursor += doc.getTextWidth(part.text)
      })
      lineY += block.lineHeight
    })
    top += block.height + gap
  })
  renderActiveShelters(doc, options, assets, x, width)
}

// Ajuste de línea para texto con partes en negrita: corta por palabras
// respetando el estilo de cada segmento.
function wrapSegments(doc, segments, maxWidth, size) {
  const tokens = segments.flatMap((segment) => String(segment.text).split(/(\s+)/).filter((piece) => piece !== '')
    .map((piece) => ({ text: piece, bold: Boolean(segment.bold), name: Boolean(segment.name) })))
  const lines = []
  let line = []
  let lineWidth = 0
  tokens.forEach((token) => {
    font(doc, token.bold ? 'bold' : 'normal', size)
    const tokenWidth = doc.getTextWidth(token.text)
    const isSpace = /^\s+$/.test(token.text)
    if (!isSpace && line.length && lineWidth + tokenWidth > maxWidth) {
      while (line.length && /^\s+$/.test(line.at(-1).text)) line.pop()
      lines.push(line)
      line = []
      lineWidth = 0
    }
    if (isSpace && !line.length) return
    const previous = line.at(-1)
    if (previous && previous.bold === token.bold && previous.name === token.name) previous.text += token.text
    else line.push({ ...token })
    lineWidth += tokenWidth
  })
  if (line.length) lines.push(line)
  return lines
}

export async function buildCantonalInfographicPdf(options = {}) {
  const normalized = {
    items: [], tipoLluviasItems: [], asistenciaItems: [], asistenciaSNDGIRDItems: [], alojamientosItems: [], dpaTotals: null,
    nationalCoeItems: [], provincialCoeItems: [], municipalCoeItems: [], parishCoeItems: [],
    alertDeclarations: [], emergencyDeclarations: [], ...options,
  }
  // El SITREP manda: km de vías unificados con los metros, igual que en el SITREP.
  // Cantonal: la etiqueta de cada fila es la parroquia (las secciones leen Provincia).
  normalized.items = reconcileRoadKilometers(normalized.items || [])
    .map((row) => ({ ...row, Provincia: row?.Parroquia || row?.Provincia }))
  normalized.asistenciaItems = withoutBonos(normalized.asistenciaItems)
  normalized.asistenciaSNDGIRDItems = withoutBonos(normalized.asistenciaSNDGIRDItems)
  const assets = await loadAssets(normalized.assetBaseUrl, normalized.logoUrl)
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  registerFonts(doc, assets)
  const meta = metadata(normalized)
  renderNarrative(doc, normalized, meta)
  renderMetricCards(doc, normalized, assets)
  renderMap(doc, normalized)
  renderEventDonut(doc, normalized.tipoLluviasItems)
  renderProvinceTable(doc, normalized.items)
  renderProvinceChart(doc, normalized.items)
  renderHydrometeorology(doc, normalized.hydrometeorology)
  doc.addPage('a4', 'landscape')
  renderAssistance(doc, normalized, assets)
  renderCoeAndDeclarations(doc, normalized, assets)
  decorate(doc, assets, meta)
  return doc
}

// Vista previa del recuadro "Situación meteorológica" (formulario de boletines).
let previewAssetsPromise = null
export async function buildInfographicHydroPreviewPdf(hydrometeorology, assetBaseUrl = null) {
  previewAssetsPromise ||= loadAssets(assetBaseUrl).catch((error) => { previewAssetsPromise = null; throw error })
  const assets = await previewAssetsPromise
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  registerFonts(doc, assets)
  renderHydrometeorology(doc, hydrometeorology)
  return { doc, crop: { x: 127, y: 150, width: 165, height: 47.5 } }
}

export async function exportCantonalInfographicPdf(options = {}) {
  options = { ...options, report24h: false, reportScope: 'cantonal' }
  const doc = await buildCantonalInfographicPdf(options)
  doc.save(sitrepFileName(options, 'pdf', { prefix: 'Infografia_SitRep', territory: options.cantonName || '' }))
}
