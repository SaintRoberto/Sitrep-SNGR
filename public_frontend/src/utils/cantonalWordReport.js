// SITREP CANTONAL (Word): copia independiente de wordReport.js. Los datos vienen de
// los SP spSitRepCant-Lluvias-* (filas por parroquia). No modifica el nacional ni el provincial.
import { shortHeaderLabel } from './shortLabel.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  HeadingLevel,
  HorizontalPositionRelativeFrom,
  ImageRun,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextDirection,
  TextRun,
  TextWrappingType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx'
import { buildMunicipalCoeSummary, uniqueActiveCoeRows } from './coeConfig.js'
import { highImpactEventMetaText, highImpactResponseActionGroups, normalizeHighImpactZone, sortHighImpactEventsByZone } from './highImpactEvents.js'
import {
  buildProvinceImpactMap,
  ECUADOR_PROVINCES,
  impactColor,
  impactLegend,
  provinceChartLabel,
  provinceImpactValue,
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
import { aggregateRoadCategories, isUndefinedRoadCategory, roadColumnLayout, roadKilometersTotal } from './roadCategorySummary.js'
import { PATRIMONY_ICON, PATRIMONY_LABEL, patrimonyTotal } from './patrimony.js'
import { sitrepFileName } from './sitrepFileName.js'
import { otrosNote } from './assistanceOtros.js'
import { buildCantonalBonosTable as buildBonosTable, cantonalBonosDetail as bonosDetail } from './cantonalBonosTable.js'
import { bulletinImageFormat, manualHeaderLines } from './manualHydroBulletin.js'

const COLORS = {
  navy: '1F3C69',
  darkNavy: '052B67',
  blue: '265499',
  pale: 'DAE3F4',
  alternate: 'E0E7F4',
  orange: 'EF7024',
  lightOrange: 'FCE8DA',
  gray: '808080',
  line: 'CDCDCD',
  black: '141414',
  white: 'FFFFFF',
  red: 'FF3150',
  yellow: 'FFE063',
  green: '42BA3C',
}

const PERCENTAGE_COLORS = {
  low: '66BB6A',
  mid: 'A5D66F',
  yellow: 'FFE57A',
  high: 'F0A96B',
  maximum: 'EF6B6B',
}

const PAGE_WIDTH_DXA = 11906
const PAGE_MARGIN_LEFT_DXA = 1135
const PAGE_MARGIN_RIGHT_DXA = 1020
const CONTENT_WIDTH_DXA = 9750
const FONT = 'Barlow Condensed'
const BORDERLESS = Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']
  .map((side) => [side, { style: BorderStyle.NONE, size: 0, color: COLORS.white }]))

const EVENT_TYPES = [
  ['Inundacion', 'Inundación'], ['Deslizamiento', 'Deslizamiento'], ['Lluvias_Intensas', 'Lluvias intensas'],
  ['Erosion_Hidrica', 'Erosión hídrica'], ['Hundimiento', 'Hundimiento'], ['Aluvion', 'Aluvión (flujos)'],
  ['Vendaval', 'Vendaval'], ['Caidas_Colapso', 'Caídas (colapso)'], ['Tormenta_Electrica', 'Tormenta eléctrica'],
  ['Granizada', 'Granizada'], ['Reptacion', 'Reptación'], ['Avalancha', 'Avalancha'], ['Nevada', 'Nevada'],
  ['Exceso_Humedad', 'Exceso humedad'], ['Torbellino', 'Torbellino'],
  ['Colapso_Infraestructura', 'Colapso infraestructura'],
].map(([key, label]) => ({ key, label }))

const SINGLE_LINE_DETAIL_KEYS = new Set([
  'ImpactadasPersonas',
  'EstimadasPersonas',
  'EstimadasFamilias',
  'EstimadasViviendas',
  'AfectadosPersonas',
  'DamnificadosPersonas',
  'AfectadosFamilias',
  'AfectadosViviendas',
  'AfectadosKilometros',
  'AfectadosMetros',
  'AfectadosHectareas',
  'PerdidosHectareas',
])

const DETAIL_COLUMNS = [
  ['Provincia', 'Provincia', 'text'], ['NumeroEventos', 'Nro. de eventos', 'number'],
  ['Fallecidos', 'Personas fallecidas', 'number'], ['Heridos', 'Personas heridas', 'number'],
  ['ImpactadasPersonas', 'Personas impactadas', 'number'],
  ['AfectadosPersonas', 'Personas afectadas', 'number'], ['DamnificadosPersonas', 'Personas damnificadas', 'number'],
  ['AfectadosFamilias', 'Familias afectadas', 'number'], ['DamnificadosFamilias', 'Familias damnificadas', 'number'],
  ['AfectadosViviendas', 'Viviendas afectadas', 'number'], ['DestruidosViviendas', 'Viviendas destruidas', 'number'],
  ['AfectadosPuentes', 'Puentes afectados', 'number'], ['DestruidosPuentes', 'Puentes destruidos', 'number'],
  ['AfectadosPrivados', 'Bienes privados afectados', 'number'], ['DestruidosPrivados', 'Bienes privados destruidos', 'number'],
  ['AfectadosPublicos', 'Bienes públicos afectados', 'number'], ['DestruidosPublicos', 'Bienes públicos destruidos', 'number'],
  ['DestruidosEducativos', 'Centros educativos destruidos', 'number'],
  ['AfectadosSalud', 'Centros de salud afectados', 'number'],
  ['DestruidosSalud', 'Centros de salud destruidos', 'number'],
  ['AfectadosKilometros', 'Km vías afectadas', 'decimal'],
  ['AfectadosHectareas', 'Hectáreas afectadas', 'decimal'], ['PerdidosHectareas', 'Hectáreas perdidas', 'decimal'],
  ['QuemadasHectareas', 'Hectáreas quemadas', 'decimal'], ['AfectadosAnimales', 'Animales afectados', 'number'],
  ['MuertosAnimales', 'Animales muertos', 'number'],
].map(([key, label, type]) => ({ key, label, type, singleLine: SINGLE_LINE_DETAIL_KEYS.has(key) }))

const INDICATORS = [
  ['Fallecidos', 'Personas Fallecidas', 'Afectación a Personas', '01 persona fallecida.png'],
  ['Heridos', 'Personas Heridas', 'Afectación a Personas', '02 personas heridas.png'],
  ['AfectadosPersonas', 'Personas Afectadas', 'Afectación a Personas', '04 personas afectadas.png'],
  ['DamnificadosPersonas', 'Personas Damnificadas', 'Afectación a Personas', '06 personas damnificadas.png'],
  ['AfectadosFamilias', 'Familias Afectadas', 'Afectación a Personas', '05 familias afectadas.png'],
  ['DamnificadosFamilias', 'Familias Damnificadas', 'Afectación a Personas', '07 familias damnificadas.png'],
  ['AfectadosViviendas', 'Viviendas Afectadas', 'Afectación a Viviendas', 'vivienda afectada.png'],
  ['DestruidosViviendas', 'Viviendas Destruidas', 'Afectación a Viviendas', 'vivienda destruida.png'],
  ['AfectadosKilometros', 'Km Vías Afectadas', 'Afectación a servicios básicos esenciales e infraestructura', 'metros vias afectados.png', true],
  ['AfectadosPuentes', 'Puentes Afectados', 'Afectación a servicios básicos esenciales e infraestructura', 'puente afectado.png'],
  ['DestruidosPuentes', 'Puentes Destruidos', 'Afectación a servicios básicos esenciales e infraestructura', 'puente destruido.png'],
  ['AfectadosPrivados', 'Bienes Privados Afectados', 'Afectación a servicios básicos esenciales e infraestructura', 'bienes privados afectados3.png'],
  ['DestruidosPrivados', 'Bienes Privados Destruidos', 'Afectación a servicios básicos esenciales e infraestructura', 'bienes privados destruidos.png'],
  ['AfectadosPublicos', 'Bienes Públicos Afectados', 'Afectación a servicios básicos esenciales e infraestructura', 'Infraestructura pública afectada.png'],
  ['DestruidosPublicos', 'Bienes Públicos Destruidos', 'Afectación a servicios básicos esenciales e infraestructura', 'Infraestructura pública destruida.png'],
  ['__Bienes Patrimoniales__', PATRIMONY_LABEL, 'Afectación a servicios básicos esenciales e infraestructura', PATRIMONY_ICON],
  ['AfectadosEducativos', 'Centros Educativos Afectados a la Infraestructura', 'Infraestructura sectorial', 'establecimiento educativo afectado.png'],
  ['DestruidosEducativos', 'Centros Educativos Destruidos', 'Infraestructura sectorial', 'establecimiento educativo destruido.png'],
  ['FuncionalEducativos', 'Centros Educativos Afectados Funcionalmente', 'Infraestructura sectorial', 'educacion_mtt5.png'],
  ['AfectadosSalud', 'Centros Salud Afectados', 'Infraestructura sectorial', 'establecimiento de salud afectados.png'],
  ['DestruidosSalud', 'Centros Salud Destruidos', 'Infraestructura sectorial', 'establecimiento de salud destruidos.png'],
  ['AfectadosHectareas', 'Hectáreas Afectadas', 'Afectaciones a medios de vida', 'hectareas cob vegetal afectadas2.png', true],
  ['PerdidosHectareas', 'Hectáreas Perdidas', 'Afectaciones a medios de vida', 'hectareas cob vegetal destruidas 2.png', true],
  ['QuemadasHectareas', 'Hectáreas Quemadas', 'Afectaciones a medios de vida', 'hectareas cob vegetal afectadas2 2.png', true],
  ['AfectadosAnimales', 'Animales Afectados', 'Afectaciones a medios de vida', 'animales afectados.png'],
  ['MuertosAnimales', 'Animales Muertos', 'Afectaciones a medios de vida', 'animales muertos.png'],
].map(([key, label, group, icon, decimal = false]) => ({ key, label, group, icon, decimal }))

const GROUPS = ['Afectación a Personas', 'Afectación a Viviendas',
  'Afectación a servicios básicos esenciales e infraestructura', 'Infraestructura sectorial', 'Afectaciones a medios de vida']

const REQUIRED_POINTS = [
  [
    ['Mediante Informe Técnico Ejecutivo ', false], ['ERFEN ', true],
    ['Nro. 007-2026, del 28 de agosto 2026, el Comité Nacional ERFEN (CN-ERFEN) declaró oficialmente el evento El Niño en el país. ', true],
    ['Con base a este antecedente, la ', false], ['SNGR ', true], ['emitió, el 29 de agosto de 2026, la declaratoria por nivel de ', false],
    { text: 'ALERTA ROJA ', bold: true, color: COLORS.white, shading: { fill: COLORS.red, type: ShadingType.CLEAR, color: 'auto' } },
    ['a nivel nacional, con base a la ', false], ['Resolución Nro. SNGR-238-2026.', true],
  ],
  [
    ['Durante los primeros días de octubre, ', false], ['INAMHI ', true],
    ['informó que, de acuerdo con las proyecciones realizadas sobre la evolución de las lluvias asociadas al ', false],
    ['El Niño, el Ecuador ', true], ['ingresó a una etapa inicial de transición y acoplamiento atmosférico, en respuesta a las condiciones cálidas presentes en el Pacífico.', false],
  ],
]

function n(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const raw = String(value ?? '').trim()
  const normalized = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  const number = Number(normalized)
  return Number.isFinite(number) ? number : 0
}

function fmt(value, decimals = false) {
  const number = n(value)
  const useDecimals = decimals || !Number.isInteger(number)
  return number.toLocaleString('es-EC', { minimumFractionDigits: useDecimals ? 2 : 0, maximumFractionDigits: useDecimals ? 2 : 0 })
}

function fmtInteger(value) {
  return n(value).toLocaleString('es-EC', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

function pct(value) {
  return `${n(value).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
}

function sum(items, key) {
  return items.reduce((total, row) => total + n(row?.[key]), 0)
}

// Los bonos no se muestran en las tablas de asistencia humanitaria, así que
// "Total Bienes" (que en la base los incluye) se recalcula sin ellos.
function withoutBonos(items) {
  return (items || []).map((row) => {
    const bonos = Object.keys(row || {}).filter((key) => /bono/i.test(key)).reduce((total, key) => total + n(row[key]), 0)
    return bonos && row?.['Total Bienes'] !== undefined ? { ...row, 'Total Bienes': n(row['Total Bienes']) - bonos } : row
  })
}

function has(items, key) {
  return items.some((row) => row?.[key] !== undefined && row?.[key] !== null && String(row[key]).trim() !== '')
}

function unique(items, keys) {
  return new Set(items.map((row) => keys.map((key) => row?.[key]).find((value) => String(value ?? '').trim()))
    .filter((value) => String(value ?? '').trim()).map(String)).size
}

function humanize(key) {
  return String(key).replaceAll('_', ' ').replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2').trim()
}

function localDate(value, fallback) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value || ''))
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0)) : fallback
}

function isDateColumn(column) {
  return /fecha|apertura|cierre/i.test(`${column?.key || ''} ${column?.label || ''}`)
}

function reportDate(value) {
  if (value === undefined || value === null || String(value).trim() === '') return ''
  const raw = String(value).trim()
  const calendarDate = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw)
  if (calendarDate) {
    const date = `${calendarDate[1]}-${calendarDate[2]}-${calendarDate[3]}`
    return calendarDate[4]
      ? `${date} ${calendarDate[4]}:${calendarDate[5]}:${calendarDate[6] || '00'}`
      : date
  }
  const parsed = value instanceof Date ? value : new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  const date = `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}-${String(parsed.getUTCDate()).padStart(2, '0')}`
  if (!(value instanceof Date) && !/\d{1,2}:\d{2}/.test(raw)) return date
  return `${date} ${String(parsed.getUTCHours()).padStart(2, '0')}:${String(parsed.getUTCMinutes()).padStart(2, '0')}:${String(parsed.getUTCSeconds()).padStart(2, '0')}`
}

function reportDateOnly(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const calendarDate = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(raw)
  if (calendarDate) return `${calendarDate[1]}-${calendarDate[2]}-${calendarDate[3]}`
  const parsed = value instanceof Date ? value : new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}-${String(parsed.getUTCDate()).padStart(2, '0')}`
}

// En las tablas, el nombre largo de Santo Domingo de los Tsáchilas se abrevia.
function abbreviateProvinceName(value) {
  const text = String(value ?? '')
  const plain = text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
  if (!/^santo domingo( de los tsachilas)?$/.test(plain)) return text
  return text === text.toUpperCase() ? 'STO DOMINGO' : 'Sto Domingo'
}

function tableValue(column, raw, row, rowIndex) {
  if (/^provincias?$/i.test(column?.key ?? '')) return abbreviateProvinceName(column.format ? column.format(raw, row, rowIndex) : raw)
  if (isDateColumn(column)) return column.format ? column.format(raw, row, rowIndex) : reportDate(raw)
  if ((column?.integer || ['number', 'decimal'].includes(column?.type)) && n(raw) === 0) return '-'
  if (column?.integer) return fmtInteger(raw)
  return column.format ? column.format(raw, row, rowIndex) : String(raw ?? '')
}

function periodMetadata(publishedAt, sitrepNumber, startDate, endDate) {
  const start = localDate(startDate, new Date(publishedAt.getFullYear(), 0, 1))
  const end = localDate(endDate, publishedAt)
  const longOptions = { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }
  const numericOptions = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }
  const startTitle = start.toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })
  const sourceDate = end.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const sourceTime = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
  return {
    year: end.getFullYear(),
    startLong: start.toLocaleString('es-EC', longOptions),
    endLong: end.toLocaleString('es-EC', longOptions),
    startTitle,
    startNumeric: start.toLocaleString('es-EC', numericOptions),
    endNumeric: end.toLocaleString('es-EC', numericOptions),
    startDateOnly: start.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    endDateOnly: sourceDate,
    title: `${sitrepNumber ? `SitRep ${sitrepNumber}` : 'SitRep'} – Lluvias con incidencia del Evento El Niño, del ${startTitle} a la fecha`,
    coverage: `Este informe cubre el período desde el ${start.toLocaleString('es-EC', numericOptions)} hasta el ${end.toLocaleString('es-EC', numericOptions)}`,
    source: `Fuente: Unidades de Monitoreo SNGR - Instituciones del SNDGIRD. ${sourceDate} - ${sourceTime}`,
  }
}

function assetUrl(folder, file, baseUrl) {
  const productionBase = import.meta.env?.VITE_API_ENV === 'prod' ? import.meta.env?.VITE_API_PROD_URL : ''
  const base = baseUrl || import.meta.env?.VITE_ASSET_BASE_URL || productionBase || import.meta.env?.BASE_URL || '/'
  return `${base.endsWith('/') ? base : `${base}/`}assets/${folder}/${encodeURIComponent(file)}`
}

async function imageData(url, maxDimension = null) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`No se pudo cargar el recurso Word: ${url}`)
  const blob = await response.blob()
  if (maxDimension && typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return canvas.toDataURL('image/png')
  }
  return new Uint8Array(await blob.arrayBuffer())
}

function textRun(text, bold = false, options = {}) {
  return new TextRun({
    text: String(text ?? ''), bold, font: FONT, size: options.size || 18,
    color: options.color || COLORS.black, italics: options.italics, shading: options.shading,
  })
}

function paragraphFromSegments(segments, options = {}) {
  return new Paragraph({
    children: segments.map((segment) => textRun(segment.text ?? segment[0], segment.bold ?? segment[1], segment)),
    alignment: options.alignment || AlignmentType.JUSTIFIED,
    spacing: { before: options.before || 0, after: options.after ?? 100, line: options.line || 250 },
    indent: options.indent,
    keepNext: options.keepNext,
    bullet: options.bullet ? { level: 0 } : undefined,
  })
}

function sentence(value) {
  const text = String(value ?? '').trim()
  if (!text || /[.!?]$/.test(text)) return text
  return `${text}.`
}

function highImpactZoneTitle(zone) {
  return new Paragraph({
    children: [textRun(`ZONA ${zone}`, true, { size: 20, color: COLORS.darkNavy, italics: true })],
    spacing: { before: 95, after: 28, line: 220 },
    indent: { left: 380 },
    keepNext: true,
  })
}

function sectionTitle(number, title) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    children: [textRun(`${number}. ${title}`, false, { size: 26, color: COLORS.blue })],
    spacing: { before: 160, after: 100 },
    border: { bottom: { color: COLORS.navy, style: BorderStyle.SINGLE, size: 7, space: 4 } },
    keepNext: true,
  })
}

function subsectionTitle(title, color = COLORS.darkNavy) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    children: [textRun(title, true, { size: 20, color })],
    spacing: { before: 130, after: 70 },
    keepNext: true,
  })
}

function sourceLine(metadata, note = '') {
  return new Paragraph({
    children: [textRun(`${metadata.source}${note}`, true, { size: 12 })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 120 },
  })
}

function proportionalWidths(columns, total = CONTENT_WIDTH_DXA, firstWide = false) {
  const weights = columns.map((column, index) => {
    if (column.width) return column.width
    if (firstWide && index === 0) return 2.3
    if (/observaci|descripci|anteced|situaci|coordinaci|ubicaci|provincia/i.test(`${column.key} ${column.label}`)) return 2.4
    if (/fecha|nombre|parroquia|cant[oó]n/i.test(`${column.key} ${column.label}`)) return 1.45
    return 1
  })
  const weightTotal = weights.reduce((acc, value) => acc + value, 0)
  const widths = weights.map((value) => Math.floor(total * value / weightTotal))
  widths[widths.length - 1] += total - widths.reduce((acc, value) => acc + value, 0)
  return widths
}

// 4.5 Personas fallecidas: No. y Provincia con el ancho justo de su contenido;
// el resto se reparte por pesos para que Descripción tenga más espacio.
function deceasedTableWidths(columns, items) {
  // Ancho aproximado de Barlow Condensed a 6.5 pt en DXA por carácter + márgenes de celda.
  const textDxa = (text) => Math.ceil(String(text ?? '').length * 6.5 * 0.5 * 20)
  const fitted = columns.map((column) => {
    if (column.key === '__no__') return Math.max(textDxa(column.label), textDxa('Total'), textDxa(items.length)) + 140
    if (column.key === 'Provincia') {
      return Math.max(textDxa(column.label), ...items.map((row, index) => textDxa(tableValue(column, row?.Provincia, row, index)))) + 140
    }
    return null
  })
  const weight = (column) => {
    if (/descripci/i.test(`${column.key} ${column.label}`)) return 3.6
    if (/fallecid/i.test(column.key)) return 0.75
    if (/fecha/i.test(column.key)) return 0.85
    if (/evento/i.test(column.key)) return 1.1
    return 1
  }
  const fixedTotal = fitted.reduce((total, width) => total + (width || 0), 0)
  const freeWeights = columns.reduce((total, column, index) => total + (fitted[index] ? 0 : weight(column)), 0)
  const widths = columns.map((column, index) => fitted[index] || Math.floor((CONTENT_WIDTH_DXA - fixedTotal) * weight(column) / freeWeights))
  widths[widths.length - 1] += CONTENT_WIDTH_DXA - widths.reduce((total, width) => total + width, 0)
  return widths
}

function shelterTableWidths(columns) {
  const weights = columns.map((column) => {
    if (column.key === '__no__') return 0.35
    if (column.key === 'Provincia') return 0.75
    if (['Parroquia', 'Nombre', 'Alojamiento'].includes(column.key)) return 2.1
    return 1
  })
  const totalWeight = weights.reduce((total, weight) => total + weight, 0)
  const widths = weights.map((weight) => Math.floor(CONTENT_WIDTH_DXA * weight / totalWeight))
  widths[widths.length - 1] += CONTENT_WIDTH_DXA - widths.reduce((total, width) => total + width, 0)
  return widths
}

function waterBodiesTableWidths(columns) {
  const weights = columns.map((column) => {
    if (column.key === '__no__') return 0.28
    if (column.key === 'Provincia') return 0.68
    if (['Parroquia', 'Sector', 'CuerpoHidrico'].includes(column.key)) return 2.1
    if (column.key === 'Canton') return 0.95
    return 1.05
  })
  const totalWeight = weights.reduce((total, weight) => total + weight, 0)
  const widths = weights.map((weight) => Math.floor(CONTENT_WIDTH_DXA * weight / totalWeight))
  widths[widths.length - 1] += CONTENT_WIDTH_DXA - widths.reduce((total, width) => total + width, 0)
  return widths
}

function keepNumericValueTogether(value) {
  return String(value).replace(/([.,])/g, '\u2060$1\u2060')
}

function percentageHeatColor(value, maximum) {
  const numericValue = n(value)
  if (maximum > 0 && numericValue === maximum) return PERCENTAGE_COLORS.maximum
  const percentageOfMaximum = maximum > 0 ? numericValue / maximum * 100 : 0
  if (percentageOfMaximum < 3) return PERCENTAGE_COLORS.low
  if (percentageOfMaximum < 10) return PERCENTAGE_COLORS.mid
  if (percentageOfMaximum < 30) return PERCENTAGE_COLORS.yellow
  return PERCENTAGE_COLORS.high
}

function detailTableWidths(columns, rows) {
  const protectedWidths = columns.map((column) => {
    if (!column.singleLine) return null
    const longestValue = rows.reduce((longest, row, rowIndex) => {
      const raw = row?.[column.key]
      const formatted = tableValue(column, raw, row, rowIndex)
      return Math.max(longest, String(formatted).length)
    }, 1)
    return Math.max(320, longestValue * 52 + 100)
  })
  const protectedTotal = protectedWidths.reduce((total, width) => total + (width || 0), 0)
  const flexibleWeights = columns.map((column, index) => {
    if (protectedWidths[index]) return 0
    if (column.key === '__no__') return 0.55
    if (column.key === 'Provincia') return 1.8
    return 1
  })
  const flexibleWeightTotal = flexibleWeights.reduce((total, weight) => total + weight, 0)
  const flexibleSpace = Math.max(0, CONTENT_WIDTH_DXA - protectedTotal)
  const widths = columns.map((_column, index) => protectedWidths[index]
    || Math.floor(flexibleSpace * flexibleWeights[index] / flexibleWeightTotal))
  widths[widths.length - 1] += CONTENT_WIDTH_DXA - widths.reduce((total, width) => total + width, 0)
  return widths
}

function verticalHeaderContentHeight(columns, fontSize) {
  const labels = columns.map((column) => String(column.label || ''))
  const fontPixels = fontSize * 2 / 3
  let contentPixels
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    context.font = `600 ${fontPixels}px "${FONT}", "Arial Narrow", Arial, sans-serif`
    contentPixels = Math.max(...labels.map((label) => context.measureText(label).width))
  } else {
    contentPixels = Math.max(...labels.map((label) => label.length)) * fontPixels * 0.55
  }
  return Math.ceil((contentPixels + 10) * 15)
}

function tableCell(value, options = {}) {
  const children = Array.isArray(value)
    ? value
    : [new Paragraph({
      children: [textRun(value, options.bold, { size: options.fontSize || 14, color: options.color || COLORS.black })],
      alignment: options.alignment || AlignmentType.CENTER,
      spacing: { before: 0, after: 0, line: options.lineSpacing || 210 },
    })]
  return new TableCell({
    children,
    width: options.width ? { size: options.width, type: WidthType.DXA } : undefined,
    shading: options.fill ? { fill: options.fill, type: ShadingType.CLEAR, color: 'auto' } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    textDirection: options.textDirection,
    margins: options.margins || { top: 70, bottom: 70, left: 75, right: 75 },
  })
}

function indicatorBand(title) {
  return new Table({
    rows: [new TableRow({
      cantSplit: true,
      children: [new TableCell({
        children: [new Paragraph({
          children: [textRun(title, false, { size: 20, color: COLORS.navy })],
          alignment: AlignmentType.CENTER,
          spacing: { before: 22, after: 22 },
        })],
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        shading: { fill: COLORS.pale, type: ShadingType.CLEAR, color: 'auto' },
        borders: BORDERLESS,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        verticalAlign: VerticalAlign.CENTER,
      })],
    })],
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [CONTENT_WIDTH_DXA],
    layout: TableLayoutType.FIXED,
    borders: BORDERLESS,
  })
}

function indicatorCell(item, assets, width = CONTENT_WIDTH_DXA / 2) {
  if (!item) return new TableCell({
    children: [new Paragraph({ spacing: { before: 0, after: 0 } })],
    width: { size: width, type: WidthType.DXA },
    borders: BORDERLESS,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  })

  const iconWidth = 650
  const labelWidth = 2760
  const valueWidth = width - iconWidth - labelWidth
  const icon = assets.icons?.[item.icon]
  const iconParagraph = new Paragraph({
    children: icon ? [new ImageRun({ type: 'png', data: icon, transformation: { width: 27, height: 27 } })] : [],
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 0 },
  })
  const content = new Table({
    rows: [new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          children: [iconParagraph], width: { size: iconWidth, type: WidthType.DXA }, borders: BORDERLESS,
          margins: { top: 25, bottom: 25, left: 20, right: 30 }, verticalAlign: VerticalAlign.CENTER,
        }),
        new TableCell({
          children: [new Paragraph({
            children: [textRun(`${item.label}:`, false, { size: 18, color: COLORS.orange })],
            alignment: AlignmentType.LEFT, spacing: { before: 0, after: 0 },
          })],
          width: { size: labelWidth, type: WidthType.DXA }, borders: BORDERLESS,
          margins: { top: 25, bottom: 25, left: 0, right: 20 }, verticalAlign: VerticalAlign.CENTER,
        }),
        new TableCell({
          children: [new Paragraph({
            children: [textRun(fmt(item.value, item.decimal), true, { size: 22, color: COLORS.navy })],
            alignment: AlignmentType.RIGHT, spacing: { before: 0, after: 0 },
          })],
          width: { size: valueWidth, type: WidthType.DXA }, borders: BORDERLESS,
          margins: { top: 25, bottom: 25, left: 15, right: 100 }, verticalAlign: VerticalAlign.CENTER,
        }),
      ],
    })],
    width: { size: width, type: WidthType.DXA },
    columnWidths: [iconWidth, labelWidth, valueWidth],
    layout: TableLayoutType.FIXED,
    borders: BORDERLESS,
  })

  return new TableCell({
    children: [content],
    width: { size: width, type: WidthType.DXA },
    borders: BORDERLESS,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    verticalAlign: VerticalAlign.CENTER,
  })
}

function dataTable(columns, rows, options = {}) {
  if (!columns.length) return null
  const tableWidth = options.tableWidth || CONTENT_WIDTH_DXA
  const widths = options.widths || proportionalWidths(columns, tableWidth, options.firstWide)
  const hasVerticalHeaders = Boolean(options.verticalHeaders)
  const headerFontSize = options.headerFontSize || (hasVerticalHeaders ? 12 : 13)
  const headerMargins = options.headerMargins || { top: 25, bottom: 25, left: 30, right: 30 }
  const cellMargins = options.cellMargins || { top: 10, bottom: 10, left: 30, right: 30 }
  const headerLineSpacing = options.headerLineSpacing || 200
  const bodyLineSpacing = options.lineSpacing || 200
  const header = new TableRow({
    tableHeader: true,
    height: hasVerticalHeaders
      ? { value: options.verticalHeaderHeight || verticalHeaderContentHeight(columns, headerFontSize), rule: HeightRule.ATLEAST }
      : undefined,
    children: columns.map((column, index) => {
      const horizontalEntityHeader = isHorizontalEntityHeader(column)
      const verticalHeader = !horizontalEntityHeader && (typeof options.verticalHeaders === 'function'
        ? options.verticalHeaders(column, index)
        : options.verticalHeaders)
      return tableCell(column.label, {
        width: widths[index], bold: true, fill: options.headerFill || COLORS.navy, color: COLORS.white,
        fontSize: headerFontSize,
        alignment: verticalHeader ? AlignmentType.LEFT : AlignmentType.CENTER,
        textDirection: verticalHeader
          ? TextDirection.BOTTOM_TO_TOP_LEFT_TO_RIGHT
          : horizontalEntityHeader ? TextDirection.LEFT_TO_RIGHT_TOP_TO_BOTTOM : undefined,
        margins: headerMargins,
        lineSpacing: headerLineSpacing,
      })
    }),
  })
  const body = rows.map((row, rowIndex) => new TableRow({
    cantSplit: true,
    children: columns.map((column, columnIndex) => {
      const raw = Array.isArray(row) ? row[columnIndex] : row?.[column.key]
      const formatted = tableValue(column, raw, row, rowIndex)
      const displayed = column.singleLine ? keepNumericValueTogether(formatted) : formatted
      const isTotal = options.totalRowIndex === rowIndex
      const columnFill = typeof column.fill === 'function' ? column.fill(raw, row, rowIndex) : column.fill
      const columnColor = typeof column.color === 'function' ? column.color(raw, row, rowIndex) : column.color
      return tableCell(displayed, {
        width: widths[columnIndex],
        bold: isTotal || column.bold,
        fill: isTotal ? COLORS.navy : (columnFill || (rowIndex % 2 ? COLORS.alternate : COLORS.white)),
        color: isTotal ? COLORS.white : (columnColor || COLORS.black),
        fontSize: options.fontSize || 13,
        alignment: column.align || (column.type === 'text' ? AlignmentType.LEFT : AlignmentType.CENTER),
        margins: cellMargins,
        lineSpacing: bodyLineSpacing,
      })
    }),
  }))
  return new Table({
    rows: [header, ...body],
    width: { size: tableWidth, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    alignment: options.alignment,
    margins: { top: 70, bottom: 70, left: 75, right: 75 },
    borders: Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']
      .map((side) => [side, { color: COLORS.line, style: BorderStyle.SINGLE, size: 3 }])),
  })
}

function verticalDataHeader(column) {
  return Boolean(column) && !isHorizontalEntityHeader(column)
}

function isHorizontalEntityHeader(column) {
  if (!column) return false
  if (column.horizontal) return true
  const key = String(column.key || '').trim().toLowerCase()
  const label = String(column.label || '').trim().toLowerCase()
  return key === '__no__' || isProvinceHeader(column) || /^(no\.?|nro\.?)$/.test(label)
}

function isProvinceHeader(column) {
  if (!column) return false
  return /^provincias?$/i.test(String(column.key || '').trim())
    || /^provincias?$/i.test(String(column.label || '').trim())
}

function addTable(children, table) {
  if (table) children.push(table)
}

function detectColumns(items, priority = []) {
  const keys = [...new Set(items.flatMap((row) => Object.keys(row || {})))]
  return [...priority.filter((key) => keys.includes(key)), ...keys.filter((key) => !priority.includes(key))]
    .filter((key) => {
      const values = items.map((row) => row?.[key]).filter((value) => String(value ?? '').trim())
      const numeric = values.length && values.every((value) => Number.isFinite(Number(String(value).replace(',', '.'))))
      return values.length && (!numeric || sum(items, key) !== 0)
    }).map((key) => {
      const values = items.map((row) => row?.[key]).filter((value) => String(value ?? '').trim())
      const numeric = values.length && values.every((value) => Number.isFinite(Number(String(value).replace(',', '.'))))
      const dateOnly = /fecha|apertura|cierre/i.test(key)
      const initialDate = key === 'FechaInicial'
      return {
        key,
        label: key === '__no__' ? 'No.' : humanize(key),
        type: numeric ? 'number' : 'text',
        format: numeric ? (value) => fmt(value) : dateOnly ? reportDateOnly : initialDate ? declarationDate : undefined,
      }
    })
}

function importantPoints({ items, tipoLluviasItems, asistenciaItems, eventosMesItems, dpaTotals, metadata, reportScope = 'national' }) {
  const points = []
  const total = sum(tipoLluviasItems, 'NumeroEventos') || sum(items, 'NumeroEventos')
  const types = EVENT_TYPES.map((type) => ({ ...type, total: sum(tipoLluviasItems, type.key) }))
    .filter((type) => type.total > 0).sort((a, b) => b.total - a.total).slice(0, 5)
  if (total > 0) {
    const provinces = reportScope === 'cantonal' ? 0 : (Number.isFinite(Number(dpaTotals?.TotalProvincias)) ? Number(dpaTotals.TotalProvincias) : unique(items, ['Provincia']))
    const cantons = Number.isFinite(Number(dpaTotals?.TotalCantones)) ? Number(dpaTotals.TotalCantones) : unique(items, ['Canton', 'CantonNombre'])
    const parishes = Number.isFinite(Number(dpaTotals?.TotalParroquias)) ? Number(dpaTotals.TotalParroquias) : unique(items, ['Parroquia', 'ParroquiaNombre'])
    points.push([
      [`Desde el ${metadata.startTitle} hasta la fecha, se han registrado `, false], [`${fmt(total)} eventos adversos por lluvias`, true],
      [reportScope === 'cantonal'
        ? ` afectando a ${fmt(parishes)} parroquias. `
        : ` afectando a ${fmt(provinces)} provincias, ${fmt(cantons)} cantones y ${fmt(parishes)} parroquias. `, false],
      ['Los eventos más recurrentes corresponden a: ', false],
      [types.map((type) => `${type.label.toLowerCase()} (${pct(type.total / total * 100)})`).join(', ') + '.', true],
    ])
  }
  const entityKey = reportScope === 'cantonal' ? 'Parroquia' : 'Provincia'
  const top = items.map((row) => ({ provincia: String(row?.[entityKey] || '').trim(), impactadas: n(row?.ImpactadasPersonas), eventos: n(row?.NumeroEventos) }))
    .filter((row) => row.provincia && row.impactadas > 0).sort((a, b) => b.impactadas - a.impactadas || b.eventos - a.eventos).slice(0, 8)
  if (top.length) points.push([[`Durante el período seleccionado, los ${reportScope === 'cantonal' ? 'parroquias' : 'territorios'} con mayor impacto a la población son: `, false], [`${top.map((row) => row.provincia).join(', ')}.`, true]])
  const monthlyRows = eventosMesItems.map((row) => ({
    month: String(row?.mes || '').trim(),
    events: n(row?.eventos),
    people: n(row?.personas_impactadas),
  })).filter((row) => row.month)
  const monthlyEvents = monthlyRows.reduce((totalValue, row) => totalValue + row.events, 0)
  const monthlyPeople = monthlyRows.reduce((totalValue, row) => totalValue + row.people, 0)
  const topEventMonth = [...monthlyRows].sort((a, b) => b.events - a.events)[0]
  const topPeopleMonth = [...monthlyRows].sort((a, b) => b.people - a.people)[0]
  const impactedPeople = monthlyPeople || sum(items, 'ImpactadasPersonas')
  if (impactedPeople > 0) {
    const impactPoint = [['En total, los eventos reportados impactaron a ', false], [`${fmt(impactedPeople)} personas`, true]]
    if (topEventMonth?.events > 0 && monthlyEvents > 0) {
      impactPoint.push([`, con mayor frecuencia en el mes de ${topEventMonth.month.toLowerCase()} con el `, false])
      impactPoint.push([pct(topEventMonth.events / monthlyEvents * 100), true])
    }
    if (topPeopleMonth?.people > 0 && monthlyPeople > 0) {
      impactPoint.push([` y en ${topPeopleMonth.month.toLowerCase()} se registró el mayor impacto a la población con `, false])
      impactPoint.push([`${pct(topPeopleMonth.people / monthlyPeople * 100)}.`, true])
    } else {
      impactPoint.push(['.', false])
    }
    points.push(impactPoint)
  }
  const goods = sum(asistenciaItems, 'Total Bienes')
  if (goods > 0) points.push([['La SNGR ha entregado a la población un total de ', false], [`${fmt(goods)} bienes de asistencia humanitaria.`, true]])
  return points
}

function indicatorGroups(items, viasItems) {
  const grouped = new Map(GROUPS.map((group) => [group, []]))
  INDICATORS.forEach((item) => {
    if (item.key === '__Bienes Patrimoniales__') {
      grouped.get(item.group).push({ ...item, value: patrimonyTotal(items) })
      return
    }
    const value = sum(items, item.key)
    if (has(items, item.key) && value !== 0) grouped.get(item.group).push({ ...item, value })
  })
  // Vías: solo primer, segundo y tercer orden (sin "No definido"), en una columna.
  const infrastructureName = 'Afectación a servicios básicos esenciales e infraestructura'
  const roadCategories = aggregateRoadCategories(viasItems, roadKilometersTotal(items))
    .filter((row) => !isUndefinedRoadCategory(row.label))
    .map((row) => ({
      ...row,
      icon: 'metros vias afectados.png',
      decimal: true,
    }))
  // Columna izquierda: primer, segundo, tercer orden y debajo Km Vías Afectadas.
  const infrastructure = grouped.get(infrastructureName)
  const kmIndex = roadCategories.length ? infrastructure.findIndex((item) => item.key === 'AfectadosKilometros') : -1
  const roadColumn = kmIndex >= 0 ? [...roadCategories, infrastructure[kmIndex]] : roadCategories
  const others = kmIndex >= 0 ? infrastructure.filter((_, index) => index !== kmIndex) : infrastructure
  grouped.set(infrastructureName, roadColumnLayout(roadColumn, others))
  return GROUPS.map((name) => ({ name, items: grouped.get(name) })).filter((group) => group.items.some(Boolean))
}

function declarationDate(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const calendarDate = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(raw)
  const parsed = calendarDate ? null : new Date(raw)
  if (!calendarDate && Number.isNaN(parsed.getTime())) return raw
  const year = calendarDate ? calendarDate[1] : String(parsed.getUTCFullYear())
  const month = calendarDate ? Number(calendarDate[2]) : parsed.getUTCMonth() + 1
  const day = calendarDate ? Number(calendarDate[3]) : parsed.getUTCDate()
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `${day} ${months[month - 1]} ${year}`
}

function governmentLevelRank(value) {
  const order = { nacional: 0, regional: 1, provincial: 2, cantonal: 3 }
  return order[String(value ?? '').trim().toLowerCase()] ?? 4
}

function sortDeclarationsByGovernmentLevel(items) {
  return [...items].sort((left, right) => {
    const levelDifference = governmentLevelRank(left?.Ambito) - governmentLevelRank(right?.Ambito)
    if (levelDifference !== 0) return levelDifference
    return String(left?.FechaInicio ?? '').localeCompare(String(right?.FechaInicio ?? ''), 'es')
  })
}

function declarationsByGovernmentLevel(items, level) {
  const normalizedLevel = String(level).toLowerCase()
  return items.filter((item) => String(item?.Ambito ?? item?.Ámbito ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .includes(normalizedLevel))
}

function emergencyStateColor(value) {
  const state = String(value ?? '').trim().toLowerCase()
  if (state.includes('no vigente')) return COLORS.green
  if (state.includes('vigente')) return COLORS.red
  return undefined
}

function alertLevelFill(value) {
  const level = String(value ?? '').trim().toLowerCase()
  if (level.includes('rojo')) return COLORS.red
  if (level.includes('naranja')) return COLORS.orange
  if (level.includes('amarillo')) return COLORS.yellow
  if (level.includes('verde')) return COLORS.green
  if (level.includes('azul')) return COLORS.blue
  return undefined
}

function alertLevelTextColor(value) {
  const level = String(value ?? '').trim().toLowerCase()
  if (!alertLevelFill(value)) return COLORS.black
  return level.includes('amarillo') || level.includes('verde') ? COLORS.black : COLORS.white
}

function reportLines(value) {
  return String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

function affectationText(value) {
  const [label, ...amountParts] = String(value ?? '').split('=')
  return amountParts.length ? `${amountParts.join('=').trim()} ${label.trim()}` : String(value ?? '').trim()
}

function chartImage(rows, title, firstKey, secondKey, firstLabel, secondLabel, options = {}) {
  if (typeof document === 'undefined' || !rows.length) return null
  const emphasizedLabels = Boolean(options.emphasizedLabels)
  const canvas = document.createElement('canvas')
  canvas.width = 1400
  canvas.height = 700
  const context = canvas.getContext('2d')
  const plot = { x: 95, y: 80, width: 1210, height: 390 }
  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#808080'
  context.font = '32px Arial Narrow, Arial, sans-serif'
  context.textAlign = 'center'
  context.fillText(title, canvas.width / 2, 42)
  const maxFirst = Math.max(1, ...rows.map((row) => n(row[firstKey])))
  const maxSecond = Math.max(1, ...rows.map((row) => n(row[secondKey])))
  context.font = `${emphasizedLabels ? 22 : 17}px Arial Narrow, Arial, sans-serif`
  for (let index = 0; index <= 4; index += 1) {
    const y = plot.y + plot.height - plot.height * index / 4
    context.strokeStyle = '#E1E1E1'
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(plot.x, y)
    context.lineTo(plot.x + plot.width, y)
    context.stroke()
    context.fillStyle = '#777777'
    context.textAlign = 'right'
    context.fillText(fmt(Math.round(maxFirst * index / 4)), plot.x - 10, y + 5)
    context.textAlign = 'left'
    context.fillText(fmt(Math.round(maxSecond * index / 4)), plot.x + plot.width + 10, y + 5)
  }
  const slot = plot.width / rows.length
  const points = []
  const barValueBounds = []
  rows.forEach((row, index) => {
    const centerX = plot.x + slot * index + slot / 2
    const barHeight = n(row[firstKey]) / maxFirst * plot.height
    context.fillStyle = '#4572BE'
    context.fillRect(centerX - Math.max(12, slot * 0.36), plot.y + plot.height - barHeight, Math.max(24, slot * 0.72), barHeight)
    context.fillStyle = '#59616B'
    context.font = `bold ${emphasizedLabels ? 24 : 19}px Arial Narrow, Arial, sans-serif`
    context.textAlign = 'center'
    const barLabel = fmt(row[firstKey])
    const barLabelY = Math.max(plot.y + 16, plot.y + plot.height - barHeight - 7)
    const barLabelWidth = context.measureText(barLabel).width
    context.fillText(barLabel, centerX, barLabelY)
    barValueBounds.push({
      left: centerX - barLabelWidth / 2,
      right: centerX + barLabelWidth / 2,
      top: barLabelY - (emphasizedLabels ? 24 : 19),
      bottom: barLabelY + 5,
    })
    points.push([centerX, plot.y + plot.height - n(row[secondKey]) / maxSecond * plot.height])
    if (options.horizontalLabels) {
      context.font = `${emphasizedLabels ? 24 : 18}px Arial Narrow, Arial, sans-serif`
      context.textAlign = 'center'
      context.fillText(String(row.label || ''), centerX, plot.y + plot.height + 34)
    } else {
      context.save()
      context.translate(centerX + 3, plot.y + plot.height + 42)
      context.rotate(-Math.PI / 3)
      context.font = 'bold 15px Arial Narrow, Arial, sans-serif'
      context.textAlign = 'right'
      context.fillText(String(row.label || ''), 0, 0)
      context.restore()
    }
  })
  context.strokeStyle = '#EF7024'
  context.lineWidth = 4
  context.beginPath()
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y))
  context.stroke()
  points.forEach(([x, y], index) => {
    context.fillStyle = '#EF7024'
    context.beginPath()
    context.arc(x, y, 6, 0, Math.PI * 2)
    context.fill()
    context.font = `bold ${emphasizedLabels ? 24 : 19}px Arial Narrow, Arial, sans-serif`
    context.textAlign = 'center'
    const label = fmt(rows[index][secondKey])
    const labelY = Math.min(plot.y + plot.height + 25, y + 28)
    const labelWidth = context.measureText(label).width + (emphasizedLabels ? 26 : 18)
    const labelHeight = emphasizedLabels ? 39 : 29
    const labelTop = labelY - (emphasizedLabels ? 29 : 22)
    const barBounds = barValueBounds[index]
    const overlapsBarValue = emphasizedLabels
      && x + labelWidth / 2 >= barBounds.left
      && x - labelWidth / 2 <= barBounds.right
      && labelTop + labelHeight >= barBounds.top
      && labelTop <= barBounds.bottom
    const labelX = overlapsBarValue
      ? Math.min(plot.x + plot.width - labelWidth / 2, x + labelWidth / 2 + 14)
      : x
    context.fillStyle = '#EF7024'
    context.fillRect(labelX - labelWidth / 2, labelTop, labelWidth, labelHeight)
    context.fillStyle = '#FFFFFF'
    context.fillText(label, labelX, labelY)
  })
  const legendY = emphasizedLabels ? 558 : 661
  const firstLegendX = emphasizedLabels ? 430 : 450
  const firstLegendTextX = emphasizedLabels ? 475 : 490
  const secondLegendX = emphasizedLabels ? 670 : 770
  const secondLegendTextX = emphasizedLabels ? 725 : 825
  context.font = `${emphasizedLabels ? 26 : 18}px Arial Narrow, Arial, sans-serif`
  context.fillStyle = '#4572BE'
  context.fillRect(firstLegendX, legendY - (emphasizedLabels ? 15 : 7), emphasizedLabels ? 32 : 28, emphasizedLabels ? 17 : 13)
  context.fillStyle = '#666666'
  context.textAlign = 'left'
  context.fillText(firstLabel, firstLegendTextX, legendY + (emphasizedLabels ? 6 : 6))
  context.strokeStyle = '#EF7024'
  context.lineWidth = 4
  context.beginPath()
  context.moveTo(secondLegendX, legendY - 1)
  context.lineTo(secondLegendX + 40, legendY - 1)
  context.stroke()
  context.fillText(secondLabel, secondLegendTextX, legendY + (emphasizedLabels ? 6 : 6))
  return canvas.toDataURL('image/png')
}

function provinceMapImage(items) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 900
  const context = canvas.getContext('2d')
  const summary = buildProvinceImpactMap(items)
  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, canvas.width, canvas.height)
  const scale = 1.28
  const offsetX = 35
  const offsetY = 18
  ECUADOR_PROVINCES.forEach((province) => {
    const value = provinceImpactValue(summary, province.name)
    context.fillStyle = impactColor(value, summary.maximum, value !== undefined).hex
    context.strokeStyle = '#5F6B7A'
    context.lineWidth = 1.4
    province.paths.forEach((polygon) => {
      const ring = polygon[0] || []
      if (ring.length < 3) return
      context.beginPath()
      ring.forEach(([x, y], index) => {
        const px = offsetX + x * scale
        const py = offsetY + y * scale
        if (index === 0) context.moveTo(px, py)
        else context.lineTo(px, py)
      })
      context.closePath()
      context.fill()
      context.stroke()
    })
  })
  context.fillStyle = '#263242'
  context.textAlign = 'center'
  ECUADOR_PROVINCES.forEach((province) => {
    const [x, y] = province.label
    context.font = `bold ${province.name === 'Santo Domingo de los Tsáchilas' ? 9 : 12}px Arial Narrow, Arial, sans-serif`
    context.fillText(shortProvinceLabel(province.name), offsetX + x * scale, offsetY + y * scale)
  })
  const legend = impactLegend()
  context.fillStyle = 'rgba(255,255,255,0.94)'
  context.strokeStyle = '#8FB1D8'
  context.fillRect(585, 610, 285, 210)
  context.strokeRect(585, 610, 285, 210)
  context.fillStyle = '#1F3C69'
  context.textAlign = 'left'
  context.font = 'bold 15px Arial Narrow, Arial, sans-serif'
  context.fillText('Escala de afectación', 602, 637)
  legend.forEach((entry, index) => {
    const y = 657 + index * 25
    context.fillStyle = entry.color.hex
    context.fillRect(603, y, 32, 17)
    context.strokeStyle = '#D5DDE8'
    context.strokeRect(603, y, 32, 17)
    context.fillStyle = '#1F3C69'
    context.font = '13px Arial Narrow, Arial, sans-serif'
    context.fillText(entry.label, 644, y + 14)
  })
  return canvas.toDataURL('image/png')
}

function cantonMapImage(items, provinceName) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 1010
  const context = canvas.getContext('2d')
  const cantons = provinceCantons(provinceName)
  const summary = buildCantonImpactMap(items)
  const project = cantonProjection(cantonMapBounds(cantons), 900, 900, 55)
  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.lineJoin = 'round'
  context.lineCap = 'round'
  cantons.forEach((canton) => {
    const value = cantonImpactValue(summary, canton.name)
    const fill = impactColor(value, summary.maximum, value !== undefined).hex
    context.fillStyle = fill
    context.strokeStyle = fill
    context.lineWidth = 5
    projectedCantonPolygons(canton, project).forEach((polygon) => {
      context.beginPath()
      polygon.forEach((ring) => ring.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      }))
      context.fill('evenodd')
      context.stroke()
    })
  })
  context.strokeStyle = '#526174'
  context.lineWidth = 1.35
  cantons.forEach((canton) => projectedCantonPolygons(canton, project).forEach((polygon) => {
    context.beginPath()
    polygon.forEach((ring) => ring.forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }))
    context.stroke()
  }))
  context.fillStyle = '#263242'
  context.textAlign = 'center'
  context.font = 'bold 10px Arial Narrow, Arial, sans-serif'
  cantons.forEach((canton) => {
    const [x, y] = cantonLabelPoint(canton, project)
    context.fillText(canton.name.toUpperCase(), x, y, 105)
  })
  // Escala de afectación como en el HTML: franja horizontal debajo del mapa.
  const legend = impactLegend()
  const stripX = 20, stripY = 912, stripWidth = 860, stripHeight = 86
  context.fillStyle = '#FFFFFF'
  context.strokeStyle = '#8FB1D8'
  context.lineWidth = 1.5
  context.fillRect(stripX, stripY, stripWidth, stripHeight)
  context.strokeRect(stripX, stripY, stripWidth, stripHeight)
  context.fillStyle = '#1F3C69'
  context.textAlign = 'left'
  context.font = 'bold 16px Arial Narrow, Arial, sans-serif'
  context.fillText('Escala de afectación (Población impactada)', stripX + 16, stripY + 28)
  const columnWidth = (stripWidth - 32) / legend.length
  legend.forEach((entry, index) => {
    const x = stripX + 16 + index * columnWidth
    const y = stripY + 44
    context.fillStyle = entry.color.hex
    context.fillRect(x, y, 34, 24)
    context.strokeStyle = '#D5DDE8'
    context.lineWidth = 1
    context.strokeRect(x, y, 34, 24)
    context.fillStyle = '#1F3C69'
    context.font = '13px Arial Narrow, Arial, sans-serif'
    context.fillText(entry.label, x + 42, y + 17, columnWidth - 48)
  })
  return canvas.toDataURL('image/png')
}

function addGenericTable(children, items, priority = [], total = false, options = {}) {
  if (!items.length) return
  const columns = (options.columns || detectColumns(items, priority))
    .filter((column) => !options.excludeKeys?.includes(column.key))
    .filter((column) => !options.excludePattern?.test(`${column.key} ${column.label ?? ''}`))
    .map((column) => ({
      ...column,
      ...(options.columnLabels?.[column.key] ? { label: options.columnLabels[column.key] } : {}),
      ...(options.horizontalKeys?.includes(column.key) ? { horizontal: true } : {}),
    }))
    .map((column) => options.shortHeaders ? { ...column, label: shortHeaderLabel(column.label) } : column)
  const rows = [...items]
  const totalKeys = new Set(options.totalKeys || [])
  if (total) {
    rows.push(Object.fromEntries(columns.map((column, index) => {
      const shouldTotal = column.type === 'number' && (!totalKeys.size || totalKeys.has(column.key))
      return [column.key, shouldTotal ? sum(items, column.key) : index === 0 ? 'Total general' : '']
    })))
  }
  addTable(children, dataTable(columns, rows, {
    ...options,
    widths: typeof options.widths === 'function' ? options.widths(columns) : options.widths,
    totalRowIndex: total ? rows.length - 1 : -1,
    fontSize: columns.length > 10 ? 10 : 13,
  }))
}

function buildHeader(assets, publishedAt) {
  const publication = publishedAt.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = publishedAt.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  const left = new Paragraph({ children: [new ImageRun({ type: 'png', data: assets.headerLogo, transformation: { width: 136, height: 69 } })] })
  const title = (text) => new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [textRun(text, true, { size: 18, color: '273191' })] })
  const dateRun = (text) => new TextRun({ text, font: FONT, size: 13 })
  const right = [
    title('Secretaría Nacional De Gestión de Riesgos'),
    title('Dirección de Monitoreo de Eventos Adversos'),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [
        dateRun(`Fecha y hora de publicación: ${publication} - ${time} / página `),
        new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 13 }), dateRun(' de '),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 13 }),
      ],
    }),
  ]
  // Franja azul pegada al borde superior y derecho de la hoja (flotante, detrás del texto).
  const mmToEmu = (mm) => Math.round(mm * 36000)
  const band = new Paragraph({ spacing: { before: 0, after: 0 }, children: [new ImageRun({
    type: 'png', data: assets.headerBand,
    transformation: { width: Math.round(131 * 96 / 25.4), height: Math.round(131 * 74 / 1275 * 96 / 25.4) },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: mmToEmu(79) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
      wrap: { type: TextWrappingType.NONE }, behindDocument: true, allowOverlap: true,
    },
  })] })
  return new Header({ children: [band, new Table({
    rows: [new TableRow({ children: [tableCell([left], { width: 3200 }), tableCell(right, { width: 6550 })] })],
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA }, columnWidths: [3200, 6550], layout: TableLayoutType.FIXED,
    borders: Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical'].map((side) => [side, { style: BorderStyle.NONE, size: 0, color: COLORS.white }])),
  })] })
}

function buildFooter(assets) {
  return new Footer({ children: [new Paragraph({
    alignment: AlignmentType.CENTER,
    indent: { left: -PAGE_MARGIN_LEFT_DXA, right: -PAGE_MARGIN_RIGHT_DXA },
    spacing: { before: 0, after: 0 },
    children: [new ImageRun({ type: 'png', data: assets.footer, transformation: { width: 793, height: 103 } })],
  })] })
}

function fittedImageSize(aspectRatio, maxWidth, maxHeight) {
  const safeAspectRatio = Number(aspectRatio) > 0 ? Number(aspectRatio) : 1
  let width = maxWidth
  let height = Math.round(width / safeAspectRatio)
  if (height > maxHeight) {
    height = maxHeight
    width = Math.round(height * safeAspectRatio)
  }
  return { width: Math.max(1, width), height: Math.max(1, height) }
}

function roundedRectPath(context, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + safeRadius, y)
  context.lineTo(x + width - safeRadius, y)
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius)
  context.lineTo(x + width, y + height - safeRadius)
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height)
  context.lineTo(x + safeRadius, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius)
  context.lineTo(x, y + safeRadius)
  context.quadraticCurveTo(x, y, x + safeRadius, y)
  context.closePath()
}

function affectationLevelImage(level) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 420
  canvas.height = 360
  const context = canvas.getContext('2d')
  roundedRectPath(context, 9, 9, 402, 342, 34)
  context.fillStyle = '#F4DDDA'
  context.fill()
  context.strokeStyle = '#B23E35'
  context.lineWidth = 7
  context.stroke()

  context.fillStyle = '#141414'
  context.textAlign = 'center'
  context.font = '700 34px "Arial Narrow", Arial, sans-serif'
  context.fillText('NIVEL DE AFECTACIÓN', 210, 62)
  context.font = '700 124px "Arial Narrow", Arial, sans-serif'
  context.fillText(String(level), 210, 210)
  context.font = '19px "Arial Narrow", Arial, sans-serif'
  context.fillText('Calificación realizada con base al', 210, 294)
  context.fillText('Manual del COE 2017', 210, 319)
  return canvas.toDataURL('image/png')
}

function affectationLevelFallback(level) {
  return new Table({
    rows: [new TableRow({ children: [tableCell([
      new Paragraph({ children: [textRun('NIVEL DE AFECTACIÓN', true, { size: 15 })], alignment: AlignmentType.CENTER, spacing: { after: 20 } }),
      new Paragraph({ children: [textRun(String(level), true, { size: 48 })], alignment: AlignmentType.CENTER, spacing: { after: 20 } }),
      new Paragraph({ children: [textRun('Calificación realizada con base al\nManual del COE 2017', false, { size: 9 })], alignment: AlignmentType.CENTER }),
    ], { width: 1800, fill: 'F4DDDA' })] })],
    width: { size: 1800, type: WidthType.DXA },
    columnWidths: [1800],
    layout: TableLayoutType.FIXED,
    borders: Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']
      .map((side) => [side, { style: BorderStyle.SINGLE, size: 10, color: 'B23E35' }])),
  })
}

function importantPointsLead(level) {
  const noBorders = Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']
    .map((side) => [side, { style: BorderStyle.NONE, size: 0, color: COLORS.white }]))
  const levelImage = affectationLevelImage(level)
  const levelContent = levelImage
    ? [new Paragraph({
      children: [new ImageRun({ type: 'png', data: levelImage, transformation: { width: 118, height: 101 } })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0 },
    })]
    : [affectationLevelFallback(level)]

  return new Table({
    rows: [new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          children: REQUIRED_POINTS.map((point) => paragraphFromSegments(point, { bullet: true })),
          width: { size: 7850, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 0, bottom: 0, left: 0, right: 150 },
          borders: noBorders,
        }),
        new TableCell({
          children: levelContent,
          width: { size: 1900, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 0, bottom: 0, left: 70, right: 0 },
          borders: noBorders,
        }),
      ],
    })],
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [7850, 1900],
    layout: TableLayoutType.FIXED,
    borders: noBorders,
  })
}

// Boletín del INAMHI libre (editor tipo Word): párrafos e imágenes en el orden ingresado.
const FREE_ALIGNMENT = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }

function freeHydrometeorologyContent(blocks) {
  if (!blocks.length) return []
  const size = 17
  const contentWidthPx = CONTENT_WIDTH_DXA / 15
  const maxHeightPx = 860
  const gapPx = 6
  const children = blocks.map((block) => {
    const alignment = FREE_ALIGNMENT[block.align] || AlignmentType.LEFT
    if (block.type === 'images') {
      let sizes = block.images.map((image) => {
        const width = contentWidthPx * image.width / 100
        return { image, width, height: width / (image.aspectRatio || 1) }
      })
      const gaps = gapPx * (sizes.length - 1)
      const total = sizes.reduce((sum, item) => sum + item.width, 0)
      const scale = Math.min(1, (contentWidthPx - gaps) / total, maxHeightPx / Math.max(...sizes.map((item) => item.height)))
      sizes = sizes.map((item) => ({ ...item, width: Math.max(1, Math.round(item.width * scale)), height: Math.max(1, Math.round(item.height * scale)) }))
      return new Paragraph({
        children: sizes.flatMap((item, index) => [
          ...(index ? [textRun(' ', false, { size })] : []),
          new ImageRun({ type: bulletinImageFormat(item.image.src), data: item.image.src, transformation: { width: item.width, height: item.height } }),
        ]),
        alignment: alignment === AlignmentType.JUSTIFIED ? AlignmentType.CENTER : alignment,
        spacing: { before: 40, after: 80 },
      })
    }
    if (!block.runs.length) return new Paragraph({ children: [textRun('', false, { size })], spacing: { before: 0, after: 0, line: 240 } })
    return new Paragraph({
      children: block.runs.map((run) => textRun(run.text, run.bold, { size, italics: run.italic })),
      alignment,
      spacing: { before: 0, after: block.bullet ? 40 : 90, line: 240 },
      bullet: block.bullet ? { level: 0 } : undefined,
    })
  })
  return [sectionTitle('2', 'Situación Hidrometeorológica actual'), ...children]
}

// Boletín del INAMHI ingresado a mano: diagramación "boletín para SITREP 2026-2027".
function manualHydrometeorologyContent(data) {
  const manual = data.manual
  const size = 17
  const header = manualHeaderLines(manual).map((line, index) => new Paragraph({
    children: [
      ...(index === 0 ? [new TextRun({ text: '● ', font: FONT, size: 26, color: manual.alertHex.slice(1) })] : []),
      textRun(line, false, { size: 18 }),
    ],
    spacing: { before: 0, after: 90 },
    keepNext: true,
  }))
  const right = [
    ...manual.paragraphs.map((paragraph) => paragraphFromSegments([{ text: paragraph, bold: false, size }], { after: 90, line: 240 })),
  ]
  if (manual.zones.length) {
    right.push(paragraphFromSegments([{ text: 'ZONAS AFECTADAS:', bold: false, size }], { alignment: AlignmentType.LEFT, after: 70, line: 240 }))
    manual.zones.forEach((zone) => right.push(paragraphFromSegments([{ text: zone, bold: false, size }], { bullet: true, after: 40, line: 240 })))
  }
  // Cuadro "Cantidad estimada de precipitación diaria": imagen pegada.
  if (data.tableImage) {
    right.push(new Paragraph({
      children: [new ImageRun({ type: 'png', data: data.tableImage, transformation: fittedImageSize(data.tableAspectRatio, 300, 220) })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 0 },
    }))
  }
  const mapWidthDxa = 4550
  const mapSize = fittedImageSize(data.mapAspectRatio, 290, 430)
  const left = data.mapImage
    ? [new Paragraph({ children: [new ImageRun({ type: 'png', data: data.mapImage, transformation: mapSize })], alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 } })]
    : [new Paragraph({ children: [] })]
  const layout = new Table({
    rows: [new TableRow({
      cantSplit: true,
      children: [
        new TableCell({ children: left, width: { size: mapWidthDxa, type: WidthType.DXA }, verticalAlign: VerticalAlign.TOP, margins: { top: 0, bottom: 0, left: 0, right: 120 }, borders: BORDERLESS }),
        new TableCell({ children: right, width: { size: CONTENT_WIDTH_DXA - mapWidthDxa, type: WidthType.DXA }, verticalAlign: VerticalAlign.TOP, margins: { top: 0, bottom: 0, left: 120, right: 0 }, borders: BORDERLESS }),
      ],
    })],
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [mapWidthDxa, CONTENT_WIDTH_DXA - mapWidthDxa],
    layout: TableLayoutType.FIXED,
    borders: BORDERLESS,
  })
  return [sectionTitle('2', 'Situación Hidrometeorológica actual'), ...header, layout]
}

function hydrometeorologyContent(data) {
  if (data?.format === 'manual' && Array.isArray(data.blocks)) return freeHydrometeorologyContent(data.blocks)
  if (!data?.text && !data?.detailImage) return []
  if (data.format === 'manual' && data.manual) return manualHydrometeorologyContent(data)
  const title = sectionTitle('2', 'Situación Hidrometeorológica actual')

  if (data.type === 'forecast') {
    const regionOrder = ['COSTA Y GALÁPAGOS', 'SIERRA', 'AMAZONÍA', 'LITORAL', 'INTERANDINA', 'AMAZÓNICA', 'INSULAR']
    const maps = regionOrder.map((region) => (data.maps || []).find((map) => (
      String(map.region || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      === region.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    ))).filter(Boolean)
    const visuals = [
      ...maps.map((map) => ({ label: map.region, image: map.image, aspectRatio: map.aspectRatio })),
      ...(data.legendImage ? [{ label: 'ESCALA DE LLUVIAS', image: data.legendImage, aspectRatio: data.legendAspectRatio }] : []),
    ]
    if (!visuals.length) return [title, paragraphFromSegments([[data.text, false]])]

    const cellWidth = Math.floor(CONTENT_WIDTH_DXA / visuals.length)
    const remainder = CONTENT_WIDTH_DXA - cellWidth * visuals.length
    const mapRow = new TableRow({
      cantSplit: true,
      children: visuals.map((visual, index) => {
        const width = cellWidth + (index === visuals.length - 1 ? remainder : 0)
        const size = fittedImageSize(visual.aspectRatio, 150, 245)
        return new TableCell({
          children: [
            new Paragraph({
              children: [textRun(visual.label, true, { size: 16, color: COLORS.navy })],
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 45 },
              keepNext: true,
            }),
            new Paragraph({
              children: [new ImageRun({ type: 'png', data: visual.image, transformation: size })],
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 0 },
            }),
          ],
          width: { size: width, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 25, bottom: 25, left: 20, right: 20 },
          borders: BORDERLESS,
        })
      }),
    })
    const mapGrid = new Table({
      rows: [mapRow],
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      columnWidths: visuals.map((_visual, index) => cellWidth + (index === visuals.length - 1 ? remainder : 0)),
      layout: TableLayoutType.FIXED,
      alignment: AlignmentType.CENTER,
      borders: BORDERLESS,
    })
    return [title, paragraphFromSegments([[data.text, false]], { keepNext: true }), mapGrid]
  }

  const textParagraphs = String(data.text)
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => new Paragraph({
      children: [textRun(line, false, { size: 16 })],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { before: 0, after: 55, line: 225 },
    }))
  if (data.title) {
    textParagraphs.unshift(new Paragraph({
      children: [textRun(data.title, true, { size: 17, color: COLORS.navy })],
      spacing: { before: 0, after: 70 },
    }))
  }

  const mapSize = fittedImageSize(data.mapAspectRatio, data.detailImage ? 185 : 235, data.detailImage ? 207 : 370)
  const temperatureTableSize = fittedImageSize(data.tableAspectRatio, data.detailImage ? 170 : 360, data.detailImage ? 85 : 175)
  const detailImageSize = fittedImageSize(data.detailAspectRatio, 360, 270)
  const noBorders = Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']
    .map((side) => [side, { style: BorderStyle.NONE, size: 0, color: COLORS.white }]))
  const mapBorders = Object.fromEntries(['top', 'bottom', 'left', 'right']
    .map((side) => [side, { style: BorderStyle.SINGLE, size: 4, color: 'A6A6A6' }]))

  const mapCellChildren = data.mapImage
    ? [new Paragraph({
      children: [new ImageRun({ type: 'png', data: data.mapImage, transformation: mapSize })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0 },
    })]
    : [new Paragraph({ children: [textRun('Mapa no disponible', false, { size: 14, color: COLORS.gray })], alignment: AlignmentType.CENTER })]
  if (data.detailImage && data.tableImage) {
    mapCellChildren.push(new Paragraph({
      children: [new ImageRun({ type: 'png', data: data.tableImage, transformation: temperatureTableSize })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 50, after: 0 },
    }))
  }

  const rightCellChildren = data.detailImage
    ? [new Paragraph({
        children: [new ImageRun({ type: 'png', data: data.detailImage, transformation: detailImageSize })],
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 50 },
      })]
    : [...textParagraphs]
  if (data.tableImage && !data.detailImage) {
    rightCellChildren.push(new Paragraph({
      children: [new ImageRun({ type: 'png', data: data.tableImage, transformation: temperatureTableSize })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 50, after: 0 },
    }))
  }

  const layout = new Table({
    rows: [new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          children: mapCellChildren,
          width: { size: 3350, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 30, bottom: 30, left: 30, right: 30 },
          borders: mapBorders,
        }),
        new TableCell({
          children: rightCellChildren,
          width: { size: 6400, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 0, bottom: 0, left: 180, right: 0 },
          borders: noBorders,
        }),
      ],
    })],
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [3350, 6400],
    layout: TableLayoutType.FIXED,
    borders: noBorders,
  })

  return [title, layout, new Paragraph({ spacing: { after: 90 } })]
}

function sitrepSignoffs(analystName, analystEmail, reportName = 'SitRep') {
  const boxes = [
    {
      title: `${reportName} elaborado por:`,
      lines: [
        `Nombre: ${String(analystName || '').trim() || 'Pendiente de ingresar'}`,
        `Correo electrónico: ${String(analystEmail || '').trim() || 'Pendiente de ingresar'}`,
        'Teléfono: 04 2593500 ext. 1602',
      ],
    },
    {
      title: `${reportName} aprobado por:`,
      lines: [
        'Nombre: Stalin Jiménez - Director de Monitoreo de Eventos Adversos',
        'Correo electrónico: director.monitoreo@gestionderiesgos.gob.ec',
        'Teléfono: 04 2593500 ext. 1602',
      ],
    },
  ]
  const gap = 900
  const boxWidth = Math.floor((CONTENT_WIDTH_DXA - gap) / 2)
  const box = (item) => new TableCell({
    width: { size: boxWidth, type: WidthType.DXA },
    borders: BORDERLESS,
    margins: { top: 0, bottom: 0, left: 80, right: 80 },
    children: [
      new Paragraph({
        children: [textRun(item.title, false, { italics: true, size: 15 })],
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        keepNext: true,
      }),
      ...item.lines.map((line, index) => new Paragraph({
        children: [textRun(line, false, { size: 14 })],
        // La primera línea va sobre la franja gris, como en el PDF.
        shading: index === 0 ? { fill: 'D9D9D9', type: ShadingType.CLEAR, color: 'auto' } : undefined,
        spacing: { before: 0, after: 20 },
        keepNext: index < item.lines.length - 1,
      })),
    ],
  })
  const spacer = new TableCell({ width: { size: gap, type: WidthType.DXA }, borders: BORDERLESS, children: [new Paragraph({ children: [] })] })
  return [
    new Paragraph({
      children: [textRun('SitRep generado por la Dirección de Monitoreo de Eventos Adversos de la Secretaría Nacional de Gestión de Riesgos.', true, { size: 15 })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 160 },
      keepNext: true,
    }),
    new Table({
      rows: [new TableRow({ cantSplit: true, children: [box(boxes[0]), spacer, box(boxes[1])] })],
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      columnWidths: [boxWidth, gap, boxWidth],
      layout: TableLayoutType.FIXED,
      borders: BORDERLESS,
    }),
  ]
}

export async function buildCantonalSitrepWord({
  items = [], tipoLluviasItems = [], asistenciaItems = [], asistenciaSNDGIRDItems = [], alojamientosItems = [], alojamientosCerradosItems = [], alojamientosImplementadosItems = [],
  eventosMesItems = [], viasCategoriaItems = [], dpaTotals = null, sitrepNumber = null, affectationLevel = null,
  hydrometeorology = null, waterBodiesOverflowed = [], waterBodiesRising = [], alertDeclarations = [], emergencyDeclarations = [],
  nationalCoeItems = [], provincialCoeItems = [], municipalCoeItems = [], parishCoeItems = [], highImpactEvents = [],
  personasFallecidasItems = [],
  asistenciaOtrosDetalle = '', asistenciaSNDGIRDOtrosDetalle = '',
  bonosItems = [], bonosDetalle = '',
  analystName = '', analystEmail = '', publishedAt = new Date(), startDate = null, endDate = null, assetBaseUrl = null,
  report24h = false,
  reportScope = 'national',
  provinceName = '',
  cantonName = '',
  importantPointLines = null,
} = {}) {
  asistenciaItems = withoutBonos(asistenciaItems)
  asistenciaSNDGIRDItems = withoutBonos(asistenciaSNDGIRDItems)
  const entityKey = reportScope === 'cantonal' ? 'Parroquia' : 'Provincia'
  const entityLabel = reportScope === 'cantonal' ? 'Parroquia' : 'Provincia'
  const groups = indicatorGroups(items, viasCategoriaItems)
  const iconNames = [...new Set(groups.flatMap((group) => group.items.map((item) => item?.icon)).filter(Boolean))]
  const [headerLogo, headerBand, footer, ...iconData] = await Promise.all([
    imageData(assetUrl('sitrep-template', 'republica-ecuador.png', assetBaseUrl)),
    imageData(assetUrl('sitrep-template', 'franja-superior.png', assetBaseUrl)),
    imageData(assetUrl('sitrep-template', 'footer-institucional.png', assetBaseUrl)),
    ...iconNames.map((icon) => imageData(assetUrl('iconos%20SITREP', icon, assetBaseUrl), 96)),
  ])
  const assets = { headerLogo, headerBand, footer, icons: Object.fromEntries(iconNames.map((icon, index) => [icon, iconData[index]])) }
  const baseMetadata = periodMetadata(publishedAt, sitrepNumber, startDate, endDate)
  const metadata = report24h
    ? { ...baseMetadata, title: `Reporte de lluvias con incidencia del Evento El Niño, del ${baseMetadata.startLong} al ${baseMetadata.endLong}` }
    : baseMetadata
  const children = []

  children.push(new Paragraph({ children: [textRun(metadata.title, false, { size: 30, color: COLORS.orange })], alignment: AlignmentType.RIGHT, spacing: { after: 30 } }))
  children.push(new Paragraph({ children: [textRun(reportScope === 'cantonal' ? `INFORME DE SITUACIÓN CANTONAL - ${cantonName.toUpperCase()} (${provinceName.toUpperCase()})` : 'INFORME DE SITUACIÓN NACIONAL', false, { size: 18 })], alignment: AlignmentType.RIGHT, spacing: { after: 20 } }))
  children.push(new Paragraph({ children: [textRun(metadata.coverage, false, { size: 13 })], alignment: AlignmentType.RIGHT, spacing: { after: 160 } }))

  children.push(sectionTitle('1', 'Puntos importantes'))
  const exactImportantPoints = Array.isArray(importantPointLines)
    ? importantPointLines.map((line) => String(line || '').trim()).filter(Boolean)
    : []
  if (exactImportantPoints.length) {
    exactImportantPoints.forEach((line) => children.push(paragraphFromSegments([[line, false]], { bullet: true })))
  } else {
    const hasAffectationLevel = affectationLevel !== null && affectationLevel !== undefined && String(affectationLevel) !== ''
    if (hasAffectationLevel) {
      children.push(importantPointsLead(affectationLevel), new Paragraph({ spacing: { after: 20 } }))
    } else {
      REQUIRED_POINTS.forEach((point) => children.push(paragraphFromSegments(point, { bullet: true })))
    }
    importantPoints({ items, tipoLluviasItems, asistenciaItems, eventosMesItems, dpaTotals, metadata, reportScope }).forEach((point) => children.push(paragraphFromSegments(point, { bullet: true })))
  }

  if (!report24h) children.push(...hydrometeorologyContent(hydrometeorology))

  if (!report24h && (waterBodiesOverflowed.length || waterBodiesRising.length)) {
    children.push(subsectionTitle('ESTADO DE CUERPOS DE AGUA.', COLORS.blue))
    children.push(paragraphFromSegments([
      ['Al cierre de este informe, las Unidades de Monitoreo de la SNGR han identificado: ', false],
      [`${fmt(waterBodiesRising.length)} cuerpos hídricos con tendencia a subir de nivel`, true], [' y ', false],
      [`${fmt(waterBodiesOverflowed.length)} cuerpos hídricos desbordados.`, true],
    ], { keepNext: true }))
    const waterColumns = [
      { key: '__no__', label: 'No.', format: (_value, _row, index) => index + 1 },
      { key: 'Provincia', label: 'Provincia', type: 'text' }, { key: 'Canton', label: 'Cantón', type: 'text' },
      { key: 'Parroquia', label: 'Parroquia', type: 'text' }, { key: 'Sector', label: 'Sector', type: 'text' },
      { key: 'CuerpoHidrico', label: 'Nombre del cuerpo hídrico', type: 'text' }, { key: 'FechaNovedad', label: 'Fecha de incremento del nivel', format: reportDateOnly },
    ]
    if (waterBodiesOverflowed.length) {
      children.push(subsectionTitle(`${fmt(waterBodiesOverflowed.length)} CUERPOS HÍDRICOS DESBORDADOS`, COLORS.red))
      addTable(children, dataTable(waterColumns, waterBodiesOverflowed, {
        headerFill: COLORS.red,
        fontSize: 12,
        widths: waterBodiesTableWidths(waterColumns),
      }))
    }
    if (waterBodiesRising.length) {
      children.push(subsectionTitle(`${fmt(waterBodiesRising.length)} CUERPOS HÍDRICOS CON TENDENCIA A SUBIR DE NIVEL`, COLORS.orange))
      addTable(children, dataTable(waterColumns, waterBodiesRising, {
        headerFill: COLORS.orange,
        fontSize: 12,
        widths: waterBodiesTableWidths(waterColumns),
      }))
    }
    children.push(sourceLine(metadata))
  }

  const eventTypeColumns = EVENT_TYPES
    .filter((type) => has(tipoLluviasItems, type.key) && sum(tipoLluviasItems, type.key) !== 0)
    .sort((left, right) => sum(tipoLluviasItems, right.key) - sum(tipoLluviasItems, left.key))
  const totalEventCount = sum(tipoLluviasItems, 'NumeroEventos')
  const maxProvinceEventCount = Math.max(1, ...tipoLluviasItems.map((row) => n(row?.NumeroEventos)))
  const maxEventTypeTotal = Math.max(1, ...eventTypeColumns.map((type) => sum(tipoLluviasItems, type.key)))
  const maxEventTypePercentage = totalEventCount ? maxEventTypeTotal / totalEventCount * 100 : 0
  const percentageEdgeFill = (_value, row) => row?.__isPercentage__ ? COLORS.navy : undefined
  const percentageEdgeColor = (_value, row) => row?.__isPercentage__ ? COLORS.white : undefined
  const eventColumns = [
    {
      key: '__no__', label: 'No.', horizontal: true,
      format: (_value, row, index) => row?.__isTotal__ || row?.__isPercentage__ ? '' : index + 1,
      fill: percentageEdgeFill, color: percentageEdgeColor,
    },
    { key: entityKey, label: entityLabel, type: 'text', fill: percentageEdgeFill, color: percentageEdgeColor },
    ...eventTypeColumns.map((type) => ({
      ...type,
      type: 'number',
      format: (value, row) => row?.__isPercentage__ ? pct(value) : fmtInteger(value),
      fill: (value, row) => row?.__isPercentage__ ? percentageHeatColor(value, maxEventTypePercentage) : undefined,
    })),
    {
      key: '__total__', label: 'Total', type: 'number', horizontal: true,
      format: (value, row) => row?.__isPercentage__ ? pct(value) : fmtInteger(value),
      fill: (value, row) => row?.__isPercentage__ ? COLORS.navy : percentageHeatColor(value, maxProvinceEventCount),
      color: percentageEdgeColor,
    },
  ]
  if (tipoLluviasItems.length && sum(tipoLluviasItems, 'NumeroEventos')) {
    children.push(sectionTitle('3', 'Eventos Adversos y Afectaciones - Resumen'))
    children.push(paragraphFromSegments([
      [`Desde el ${metadata.startDateOnly} hasta el ${metadata.endDateOnly}, por lluvias se registraron un total de `, false],
      [`${fmt(sum(tipoLluviasItems, 'NumeroEventos'))} eventos adversos, `, true], ['distribuidos de la siguiente manera:', false],
    ]))
    const eventRows = [...tipoLluviasItems]
      .sort((a, b) => n(b?.NumeroEventos) - n(a?.NumeroEventos))
      .map((row) => ({ ...row, __total__: n(row?.NumeroEventos) }))
    const totalRow = { __isTotal__: true, [entityKey]: 'Total general', __total__: totalEventCount }
    const percentageRow = { __isPercentage__: true, [entityKey]: 'Porcentaje', __total__: 100 }
    eventTypeColumns.forEach((type) => {
      const eventTypeTotal = sum(tipoLluviasItems, type.key)
      totalRow[type.key] = eventTypeTotal
      percentageRow[type.key] = totalEventCount ? eventTypeTotal / totalEventCount * 100 : 0
    })
    eventRows.push(totalRow, percentageRow)
    addTable(children, dataTable(eventColumns, eventRows, {
      tableWidth: Math.round(CONTENT_WIDTH_DXA * 0.85),
      alignment: AlignmentType.CENTER,
      totalRowIndex: eventRows.length - 2,
      fontSize: eventColumns.length > 12 ? 12: 11,
      headerFontSize: eventColumns.length > 12 ? 9 : 11,
      verticalHeaders: verticalDataHeader,
      headerMargins: { top: 35, bottom: 35, left: 25, right: 25 },
    }))
    children.push(sourceLine(metadata))
  }

  if (!report24h && groups.length) {
    children.push(paragraphFromSegments([['Por los eventos detallados en la tabla anterior, se han registrado las siguientes afectaciones:', false]]))
    groups.forEach((group) => {
      children.push(indicatorBand(group.name))
      const rows = []
      for (let index = 0; index < group.items.length; index += 2) rows.push([group.items[index], group.items[index + 1]])
      const indicatorRows = rows.map((pair) => new TableRow({
        cantSplit: true,
        children: pair.map((item) => indicatorCell(item, assets)),
      }))
      children.push(new Table({
        rows: indicatorRows,
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        columnWidths: [4875, 4875],
        layout: TableLayoutType.FIXED,
        borders: BORDERLESS,
      }), new Paragraph({ spacing: { after: 55 } }))
    })
    children.push(sourceLine(metadata))
  }

  const maxDetailEvents = Math.max(1, ...items.map((row) => n(row?.NumeroEventos)))
  const maxDetailPeople = Math.max(1, ...items.map((row) => n(row?.ImpactadasPersonas)))
  const detailColumns = [{ key: '__no__', label: 'No.', format: (_value, _row, index) => index + 1 },
    ...DETAIL_COLUMNS.map((column) => column.key === 'Provincia' ? { ...column, key: entityKey, label: entityLabel } : column)
      .filter((column) => column.key === entityKey || (has(items, column.key) && sum(items, column.key) !== 0))
      .map((column) => ({
        ...column,
        format: column.type === 'text' ? undefined : (value) => fmt(value, column.type === 'decimal'),
        fill: column.key === 'NumeroEventos'
          ? (value) => percentageHeatColor(value, maxDetailEvents)
          : column.key === 'ImpactadasPersonas'
            ? (value) => percentageHeatColor(value, maxDetailPeople)
            : undefined,
      }))]
  if (items.length && detailColumns.length > 2) {
    children.push(sectionTitle(report24h ? '4.2' : '4', `Detalle de afectaciones por ${reportScope === 'cantonal' ? 'parroquias' : 'provincias'}`))
    const sorted = [...items].sort((a, b) => n(b?.ImpactadasPersonas) - n(a?.ImpactadasPersonas) || n(b?.NumeroEventos) - n(a?.NumeroEventos))
    const top = sorted.filter((row) => n(row?.ImpactadasPersonas) > 0).slice(0, 4)
    if (top.length) children.push(paragraphFromSegments([
      [`Los ${reportScope === 'cantonal' ? 'parroquias' : 'territorios'} con mayor impacto a la población son: `, false],
      [top.map((row) => `${row?.[entityKey]} con ${fmt(row.ImpactadasPersonas)} personas impactadas en ${fmt(row.NumeroEventos)} eventos`).join('; ') + '.', true],
    ]))
    sorted.push(Object.fromEntries(detailColumns.map((column, index) => [column.key, index === 1 ? 'Total general' : index > 1 ? sum(items, column.key) : ''])))
    addTable(children, dataTable(detailColumns, sorted, {
      widths: detailTableWidths(detailColumns, sorted),
      totalRowIndex: sorted.length - 1,
      fontSize: 11,
      headerFontSize: 12,
      verticalHeaders: verticalDataHeader,
      headerMargins: { top: 35, bottom: 35, left: 25, right: 25 },
      cellMargins: { top: 10, bottom: 10, left: 25, right: 25 },
    }))
    children.push(sourceLine(metadata, '. Nota: Personas impactadas incluye personas afectadas y damnificadas.'))

    if (!report24h) {
      const provinceChartRows = [...items]
        .map((row) => ({ label: reportScope === 'cantonal' ? String(row?.Parroquia || '').trim() : provinceChartLabel(row?.Provincia), events: n(row?.NumeroEventos), people: n(row?.ImpactadasPersonas) }))
        .filter((row) => row.label && (row.events || row.people))
        .sort((a, b) => b.people - a.people || b.events - a.events)
      const provinceChart = chartImage(provinceChartRows, `Número de eventos vs Personas Impactadas por ${reportScope === 'cantonal' ? 'parroquia' : 'provincia'}`, 'events', 'people', 'Nro. de eventos', 'Personas Impactadas')
      if (provinceChart) children.push(new Paragraph({
        children: [new ImageRun({ type: 'png', data: provinceChart, transformation: { width: 650, height: 325 } })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
      }))
      children.push(sourceLine(metadata))
    }
  }

  if (!report24h && eventosMesItems.length) {
    const monthRows = eventosMesItems.map((row) => ({
      month: row?.mes,
      events: Math.round(n(row?.eventos)),
      people: Math.round(n(row?.personas_impactadas)),
    }))
    const totalEvents = monthRows.reduce((acc, row) => acc + row.events, 0)
    const totalPeople = monthRows.reduce((acc, row) => acc + row.people, 0)
    const maxMonthlyEvents = Math.max(0, ...monthRows.map((row) => totalEvents ? row.events / totalEvents * 100 : 0))
    const maxMonthlyPeople = Math.max(0, ...monthRows.map((row) => totalPeople ? row.people / totalPeople * 100 : 0))
    children.push(subsectionTitle('Recurrencia de eventos vs personas impactadas por mes', COLORS.gray))
    const monthlyChart = chartImage(monthRows.map((row) => ({ ...row, label: row.month })), 'Recurrencia de eventos vs personas impactadas por mes', 'events', 'people', 'Nro. de eventos', 'Personas Impactadas', {
      horizontalLabels: true,
      emphasizedLabels: true,
    })
    const columns = [
      { key: 'month', label: 'Mes', type: 'text' }, { key: 'events', label: 'Número de eventos', type: 'number', integer: true },
      { key: 'people', label: 'Personas impactadas', type: 'number', integer: true },
      {
        key: 'eventPct', label: '% recurrencia eventos',
        format: (_v, row) => pct(totalEvents ? row.events / totalEvents * 100 : 0),
        fill: (_v, row) => percentageHeatColor(totalEvents ? row.events / totalEvents * 100 : 0, maxMonthlyEvents),
      },
      {
        key: 'peoplePct', label: '% personas impactadas',
        format: (_v, row) => pct(totalPeople ? row.people / totalPeople * 100 : 0),
        fill: (_v, row) => percentageHeatColor(totalPeople ? row.people / totalPeople * 100 : 0, maxMonthlyPeople),
      },
    ]
    monthRows.push({ month: 'Total', events: totalEvents, people: totalPeople, eventPct: '100%', peoplePct: '100%' })
    const tableWidth = 4400
    const gapWidth = 200
    const chartWidth = CONTENT_WIDTH_DXA - tableWidth - gapWidth
    const monthlyTable = dataTable(columns, monthRows, {
      tableWidth,
      totalRowIndex: monthRows.length - 1,
      fontSize: 12,
      headerFontSize: 12,
      headerMargins: { top: 35, bottom: 35, left: 20, right: 20 },
      cellMargins: { top: 10, bottom: 10, left: 20, right: 20 },
    })
    const monthlyChartContent = monthlyChart
      ? [new Paragraph({
          children: [new ImageRun({ type: 'png', data: monthlyChart, transformation: { width: 335, height: 168 } })],
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
        })]
      : [new Paragraph({ children: [textRun('Gráfica no disponible', false, { size: 12, color: COLORS.gray })], alignment: AlignmentType.CENTER })]
    children.push(new Table({
      rows: [new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            children: [monthlyTable],
            width: { size: tableWidth, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: BORDERLESS,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
          }),
          new TableCell({
            children: [new Paragraph({ spacing: { before: 0, after: 0 } })],
            width: { size: gapWidth, type: WidthType.DXA },
            borders: BORDERLESS,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
          }),
          new TableCell({
            children: monthlyChartContent,
            width: { size: chartWidth, type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            borders: BORDERLESS,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
          }),
        ],
      })],
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      columnWidths: [tableWidth, gapWidth, chartWidth],
      layout: TableLayoutType.FIXED,
      borders: BORDERLESS,
    }))
    children.push(sourceLine(metadata))
  }

  const addShelter = (number, title, shelterItems, priority, action, totalKeys = [], options = {}) => {
    if (!shelterItems.length) return
    children.push(sectionTitle(number, title))
    children.push(paragraphFromSegments(options.introSegments || [['Desde el ', false], [`${metadata.startTitle}, `, true], [`se han ${action} `, false], [`${fmt(shelterItems.length)} alojamientos temporales.`, true]], { keepNext: true }))
    const numberedItems = shelterItems.map((row, index) => ({ __no__: index + 1, ...row }))
    addGenericTable(children, numberedItems, ['__no__', ...priority], totalKeys.length > 0, {
      totalKeys,
      columns: options.columns,
      excludePattern: options.excludePattern,
      widths: shelterTableWidths,
    })
    children.push(sourceLine(metadata))
  }
  // 4.5 Personas fallecidas: misma tabla que el HTML (sin columnas de ID), antes de la 5.1.
  if (!report24h && personasFallecidasItems.length) {
    const deceasedKeys = [...new Set(personasFallecidasItems.flatMap((row) => Object.keys(row || {})))]
    const deceasedCountKey = deceasedKeys.filter((key) => !/fecha|id$/i.test(key)).find((key) => /fallecid/i.test(key))
      || deceasedKeys.filter((key) => !/fecha|id$/i.test(key)).find((key) => /^(n[uú]mero|cantidad|total)/i.test(key))
      || null
    const deceasedTotal = deceasedCountKey ? sum(personasFallecidasItems, deceasedCountKey) : personasFallecidasItems.length
    children.push(sectionTitle('4.5', 'Personas Fallecidas'))
    children.push(paragraphFromSegments([
      ['Desde el ', false], [`${metadata.startTitle}, `, true],
      ['los eventos por lluvias han dejado ', false],
      [`${fmt(deceasedTotal)} ${deceasedTotal === 1 ? 'persona fallecida' : 'personas fallecidas'}:`, true],
    ], { keepNext: true }))
    addGenericTable(
      children,
      personasFallecidasItems.map((row, index) => ({ __no__: index + 1, ...row })),
      ['__no__', 'Provincia', 'Canton', 'Parroquia'],
      true,
      {
        excludeKeys: deceasedKeys.filter((key) => /id$/i.test(key)),
        columnLabels: { Canton: 'Cantón' },
        totalKeys: deceasedCountKey ? [deceasedCountKey] : [],
        widths: (columns) => deceasedTableWidths(columns, personasFallecidasItems),
      },
    )
    children.push(sourceLine(metadata))
  }
  if (!report24h) {
    addShelter('5.1','Alojamientos Temporales Abiertos', alojamientosItems, ['Provincia', 'Canton', 'Parroquia', 'Tipo', 'Nombre', 'Apertura', 'Familias', 'Personas'], 'activado', ['Familias', 'Personas'], { excludePattern: /^(lat|lon|lng)/i })
    addShelter('5.2', 'Alojamientos Temporales Cerrados', alojamientosCerradosItems, ['Provincia', 'Canton', 'Parroquia', 'Tipo', 'Nombre', 'Apertura', 'Cierre'], 'cerrado')
    addShelter(
      '5.3',
      'Alojamientos Temporales Implementados',
      alojamientosImplementadosItems,
      ['Provincia', 'Canton', 'Parroquia', 'Alojamiento', 'fechaImplementacion'],
      'implementado',
      [],
      {
        introSegments: [['Adicional, se encuentran implementados ', false], [`${fmt(alojamientosImplementadosItems.length)} alojamientos temporales:`, true]],
        columns: [
          { key: '__no__', label: 'No.', type: 'number' },
          { key: 'Provincia', label: 'Provincia', type: 'text' },
          { key: 'Canton', label: 'Cantón', type: 'text' },
          { key: 'Parroquia', label: 'Parroquia', type: 'text' },
          { key: 'Alojamiento', label: 'Alojamiento temporal', type: 'text' },
          { key: 'fechaImplementacion', label: 'Fecha de implementación', type: 'text', format: reportDateOnly },
        ],
      },
    )
  }

  const bonos = buildBonosTable(bonosItems, reportScope === 'cantonal')
  if (!report24h && ((asistenciaItems.length && sum(asistenciaItems, 'Total Bienes')) || (asistenciaSNDGIRDItems.length && sum(asistenciaSNDGIRDItems, 'Total Bienes')) || bonos.visible)) {
    children.push(sectionTitle('6', 'Asistencia Humanitaria'))
    if (asistenciaItems.length && sum(asistenciaItems, 'Total Bienes')) {
      children.push(paragraphFromSegments([['Por eventos producidos por lluvias desde el ', false], [metadata.startLong, true], [' hasta el ', false], [`${metadata.endLong}, `, true], ['la SNGR ha entregado a la población un total de ', false], [`${fmt(sum(asistenciaItems, 'Total Bienes'))} bienes de asistencia:`, true]]))
      addGenericTable(children, asistenciaItems, reportScope === 'cantonal'
        ? ['Parroquia', 'Familias Beneficiadas', 'Personas Beneficiadas', 'Total Bienes']
        : ['Provincias', 'Provincia', 'Familias Beneficiadas', 'Personas Beneficiadas', 'Total Bienes'], true, {
        verticalHeaders: verticalDataHeader,
        excludeKeys: reportScope === 'cantonal'
          ? ['ProvinciaID', 'Provincia', 'Provincias', 'CantonID', 'Canton', 'ParroquiaID']
          : ['ProvinciaID', 'CantonID'],
        columnLabels: reportScope === 'cantonal' ? { Parroquia: 'Parroquia' } : undefined,
        horizontalKeys: reportScope === 'cantonal' ? ['Parroquia'] : undefined,
        excludePattern: /bono/i,
        shortHeaders: true,
      })
      children.push(sourceLine(metadata))
      // Detalle de la categoría Otros (campo detalleOtros del servicio), tal cual.
      if (otrosNote(asistenciaOtrosDetalle)) children.push(paragraphFromSegments([{ text: otrosNote(asistenciaOtrosDetalle), bold: false, size: 16 }], { alignment: AlignmentType.LEFT, after: 160 }))
    }
    if (asistenciaSNDGIRDItems.length && sum(asistenciaSNDGIRDItems, 'Total Bienes')) {
      children.push(paragraphFromSegments([['El resto del SNDGIRD ha entregado a la población un total de ', false], [`${fmt(sum(asistenciaSNDGIRDItems, 'Total Bienes'))} bienes de asistencia:`, true]]))
      addGenericTable(children, asistenciaSNDGIRDItems, reportScope === 'cantonal'
        ? ['Parroquia', 'Familias Beneficiadas', 'Personas Beneficiadas', 'Total Bienes']
        : ['Provincias', 'Provincia', 'Familias Beneficiadas', 'Personas Beneficiadas', 'Total Bienes'], true, {
        verticalHeaders: verticalDataHeader,
        excludeKeys: reportScope === 'cantonal'
          ? ['ProvinciaID', 'Provincia', 'Provincias', 'CantonID', 'Canton', 'ParroquiaID']
          : ['ProvinciaID', 'CantonID'],
        columnLabels: reportScope === 'cantonal' ? { Parroquia: 'Parroquia' } : undefined,
        horizontalKeys: reportScope === 'cantonal' ? ['Parroquia'] : undefined,
        excludePattern: /bono/i,
        shortHeaders: true,
      })
      children.push(sourceLine(metadata))
      // Detalle de la categoría Otros (campo detalleOtros del servicio), tal cual.
      if (otrosNote(asistenciaSNDGIRDOtrosDetalle)) children.push(paragraphFromSegments([{ text: otrosNote(asistenciaSNDGIRDOtrosDetalle), bold: false, size: 16 }], { alignment: AlignmentType.LEFT, after: 160 }))
    }
    // Tabla de bonos del MTDH con su "Detalle Bonos" debajo.
    if (bonos.visible) {
      children.push(paragraphFromSegments([['El MTDH registra ', false], [fmt(bonos.total), true], [` ${bonos.bonosText}, conforme al siguiente detalle:`, false]]))
      // Ancho según las columnas (no toda la página) y centrada.
      const bonosWidths = bonos.columns.map((column, index) => (index === 0 ? 2270 : 1475))
      addGenericTable(children, bonos.rows, [], true, {
        columns: bonos.columns.map((column) => (column.type === 'number' ? { ...column, integer: true } : column)),
        widths: bonosWidths,
        tableWidth: bonosWidths.reduce((total, width) => total + width, 0),
        alignment: AlignmentType.CENTER,
      })
      children.push(sourceLine(metadata))
      if (bonosDetail(bonosDetalle)) children.push(paragraphFromSegments([{ text: bonosDetail(bonosDetalle), bold: false, size: 16 }], { alignment: AlignmentType.LEFT, after: 160 }))
    }
  }

  if (!report24h && (alertDeclarations.length || emergencyDeclarations.length || nationalCoeItems.length || provincialCoeItems.length || municipalCoeItems.length || parishCoeItems.length)) {
    children.push(sectionTitle('7', 'Declaratorias emitidas y COE activados'))
    const alertColumns = [
      { key: 'Ambito', label: 'Nivel de gobierno', type: 'text' }, { key: 'Provincia', label: 'Provincia', type: 'text' },
      { key: 'Canton', label: 'Cantón', type: 'text' }, { key: 'Parroquia', label: 'Parroquia', type: 'text' },
      { key: 'FechaInicio', label: 'Fecha declaratoria', format: declarationDate },
      {
        key: 'NivelAlerta', label: 'Nivel de alerta', bold: true,
        fill: alertLevelFill,
        color: alertLevelTextColor,
      },
      { key: 'Observacion', label: 'Descripción', type: 'text' },
    ]
    const emergencyColumns = [
      { key: '__no__', label: 'No.', format: (_value, _row, index) => index + 1 },
      { key: 'Ambito', label: 'Nivel de gobierno', type: 'text' }, { key: 'Provincia', label: 'Provincia', type: 'text' },
      { key: 'Canton', label: 'Cantón', type: 'text' }, { key: 'Parroquia', label: 'Parroquia', type: 'text' },
      { key: 'FechaInicio', label: 'Fecha declaratoria', format: declarationDate },
      { key: 'FechaFinal', label: 'Fecha de cierre', format: declarationDate },
      { key: 'Estado', label: 'Estado', type: 'text', bold: true, color: emergencyStateColor },
      { key: 'Observacion', label: 'Descripción', type: 'text' },
    ]
    if (alertDeclarations.length) {
      children.push(subsectionTitle('Declaratorias de niveles de alertas en todo el país:'))
      addTable(children, dataTable(alertColumns, sortDeclarationsByGovernmentLevel(alertDeclarations), {
        fontSize: 10,
        widths: [600, 750, 650, 650, 800, 600, 5700],
      }))
    }
    const emergencyDeclarationGroups = [
      [
        'Declaratoria de emergencia provincial:',
        declarationsByGovernmentLevel(emergencyDeclarations, 'provinc'),
        emergencyColumns.filter((column) => !['Canton', 'Parroquia'].includes(column.key)),
        [350, 600, 850, 900, 900, 650, 5500],
      ],
      [
        'Declaratoria de emergencia cantonal:',
        declarationsByGovernmentLevel(emergencyDeclarations, 'canton'),
        emergencyColumns.filter((column) => column.key !== 'Parroquia'),
        [350, 550, 750, 750, 850, 850, 600, 5050],
      ],
    ]
    emergencyDeclarationGroups.forEach(([title, rows, columns, widths]) => {
      if (!rows.length) return
      children.push(subsectionTitle(title))
      addTable(children, dataTable(columns, rows, {
        fontSize: 10,
        widths,
      }))
    })
    children.push(paragraphFromSegments([['Además, mediante ', false], ['Decreto ejecutivo Nro. 485, firmado el 31 de agosto de 2026, por el presidente del Ecuador Daniel Noboa Azin, se declara ', true], ['como prioridad nacional la continuidad y el fortalecimiento de las acciones de prevención, preparación, respuesta y recuperación frente a los posibles efectos del fenómeno El Niño.', false]]))
    const national = uniqueActiveCoeRows(nationalCoeItems, ['TipoCOE'])[0]
    const provincial = uniqueActiveCoeRows(provincialCoeItems, ['Provincia'])
    const parish = uniqueActiveCoeRows(parishCoeItems, ['Provincia', 'Canton', 'Parroquia'])
    const nationalMunicipal = buildMunicipalCoeSummary(municipalCoeItems)
    const provincialMunicipalRow = nationalMunicipal.rows.find((row) => String(row.Provincia).localeCompare(provinceName, 'es', { sensitivity: 'base' }) === 0)
    const municipal = reportScope === 'cantonal' && provincialMunicipalRow ? {
      rows: [provincialMunicipalRow],
      totalCantons: provincialMunicipalRow.TotalCantones,
      totalActive: provincialMunicipalRow.CantonesActivos,
      globalPercentage: provincialMunicipalRow.PorcentajeActivacion,
    } : nationalMunicipal
    children.push(subsectionTitle('Comités de Operaciones de Emergencias (COE) activados:'))
    if (national) children.push(paragraphFromSegments([[`COE Nacional activo desde el ${declarationDate(national.FechaInicial)}.`, true]], { bullet: true }))
    if (provincial.length) {
      children.push(paragraphFromSegments([[`${fmt(provincial.length)} ${provincial.length === 1 ? 'COE provincial' : 'COE provinciales'}:`, true]], { bullet: true }))
      addTable(children, dataTable([
        { key: '__no__', label: 'Nro.', format: (_value, _row, index) => index + 1 },
        { key: 'Provincia', label: 'Provincia', type: 'text' },
        { key: 'FechaInicial', label: 'Fecha de activación', format: declarationDate },
        { key: 'Estado', label: 'Estado', type: 'text' },
      ], provincial, {
        widths: [500, 1900, 1600, 1200], tableWidth: 5200, alignment: AlignmentType.CENTER, fontSize: 11,
      }))
    }
    if (municipal.totalActive) {
      children.push(paragraphFromSegments([[`${reportScope === 'cantonal' ? `En el cantón ${cantonName}` : 'A nivel nacional'} se registran ${fmt(municipal.totalActive)} COE cantonales activos de ${fmt(municipal.totalCantons)} cantones (${municipal.globalPercentage}%).`, true]], { bullet: true }))
      const municipalRows = [...municipal.rows, { Provincia: 'Total general', TotalCantones: municipal.totalCantons, CantonesActivos: municipal.totalActive, PorcentajeActivacion: municipal.globalPercentage }]
      addTable(children, dataTable([
        { key: 'Provincia', label: 'Provincia', type: 'text' },
        { key: 'TotalCantones', label: 'Total de Cantones', type: 'number', format: fmtInteger },
        { key: 'CantonesActivos', label: 'Nro. de COE Cantonales Activos', type: 'number', format: fmtInteger },
        { key: 'PorcentajeActivacion', label: '% de COE cantonales activos', format: (value) => `${fmtInteger(value)}%` },
      ], municipalRows, {
        widths: [1500, 1300, 1900, 1700], tableWidth: 6400, alignment: AlignmentType.CENTER,
        totalRowIndex: municipalRows.length - 1, fontSize: 11,
      }))
      if (reportScope === 'cantonal') {
        const cantonalDetail = uniqueActiveCoeRows(municipalCoeItems, ['Provincia', 'Canton'])
          .sort((left, right) => String(left?.Canton || '').localeCompare(String(right?.Canton || ''), 'es'))
        children.push(paragraphFromSegments([[`Detalle de ${fmt(cantonalDetail.length)} COE cantonales activos:`, true]], { bullet: true }))
        addTable(children, dataTable([
          { key: '__no__', label: 'Nro.', format: (_value, _row, index) => index + 1 },
          { key: 'Canton', label: 'Cantón', type: 'text' },
          { key: 'FechaInicial', label: 'Fecha de activación', format: declarationDate },
          { key: 'FechaCierre', label: 'Fecha de cierre', format: declarationDate },
          { key: 'Estado', label: 'Estado', type: 'text' },
        ], cantonalDetail, {
          widths: [500, 2100, 1500, 1400, 1100], tableWidth: 6600,
          alignment: AlignmentType.CENTER, fontSize: 11,
        }))
      }
    }
    if (parish.length) {
      children.push(paragraphFromSegments([[`Se registran ${fmt(parish.length)} COE parroquiales:`, true]], { bullet: true }))
      addTable(children, dataTable([
        { key: '__no__', label: 'Nro.', format: (_value, _row, index) => index + 1 },
        { key: 'Provincia', label: 'Provincia', type: 'text' },
        { key: 'Canton', label: 'Cantón', type: 'text' },
        { key: 'Parroquia', label: 'Parroquia', type: 'text' },
        { key: 'FechaInicial', label: 'Fecha de activación', format: declarationDate },
        { key: 'Estado', label: 'Estado', type: 'text' },
      ], parish, {
        widths: [450, 1200, 1200, 1400, 1500, 1100], tableWidth: 6850,
        alignment: AlignmentType.CENTER, fontSize: 11,
      }))
    }
    children.push(sourceLine(metadata))
  }

  if (highImpactEvents.length || report24h) {
    children.push(sectionTitle('8', 'Eventos adversos de alto impacto'))
    children.push(paragraphFromSegments([[highImpactEvents.length
      ? 'A continuación, se detallan los eventos adversos relevantes de este periodo:'
      : 'No se registraron eventos adversos de alto impacto para el período consultado.', false]], {
      after: 35,
      line: 230,
    }))
    let activeZone = null
    sortHighImpactEventsByZone(highImpactEvents).forEach((item) => {
      const zone = normalizeHighImpactZone(item?.Zona)
      if (zone !== activeZone) {
        children.push(highImpactZoneTitle(zone))
        activeZone = zone
      }
      const location = sentence(item?.Ubicacion || 'Ubicación no registrada')
      const narrative = [item?.Antecedentes, item?.SituacionActual].map(sentence).filter(Boolean)
      const narrativeSegments = [
        { text: '•', bold: true, size: 18, color: COLORS.darkNavy },
        { text: '   ' },
        { text: location, bold: true, italics: true, size: 18, color: COLORS.darkNavy },
      ]
      narrative.forEach((text) => narrativeSegments.push({ text: ` ${text}`, size: 18, color: COLORS.black }))
      children.push(paragraphFromSegments(narrativeSegments, {
        after: 18,
        line: 235,
        keepNext: true,
        indent: { left: 680, hanging: 300 },
      }))
      const eventMeta = highImpactEventMetaText(item)
      if (eventMeta) children.push(paragraphFromSegments([{
        text: eventMeta,
        bold: true,
        size: 14,
        color: COLORS.darkNavy,
      }], {
        before: 0,
        after: 20,
        line: 205,
        keepNext: true,
        indent: { left: 680 },
        alignment: AlignmentType.LEFT,
      }))
      const affectations = reportLines(item?.Afectaciones)
      affectations.forEach((line, index) => children.push(paragraphFromSegments([
        { text: '-', size: 18 },
        { text: `   ${affectationText(line)}.`, size: 18 },
      ], {
        after: index === affectations.length - 1 ? 25 : 0,
        line: 220,
        indent: { left: 980, hanging: 300 },
        alignment: AlignmentType.LEFT,
      })))
      const responseActionGroups = highImpactResponseActionGroups(item)
      if (responseActionGroups.length) children.push(paragraphFromSegments([['Acciones de respuesta:', true]], {
        before: 15,
        after: 5,
        line: 220,
        keepNext: true,
        indent: { left: 680 },
        alignment: AlignmentType.LEFT,
      }))
      responseActionGroups.forEach((group, groupIndex) => {
        const segments = []
        group.actions.forEach((action, actionIndex) => {
          if (actionIndex === 0 && group.date) segments.push([`${group.date}: `, true])
          if (action.institution) segments.push([`${action.institution} `, true])
          if (action.description) segments.push([action.description, false])
          if (action.finalized) {
            segments.push({ text: ' (', color: COLORS.black })
            segments.push({ text: 'finalizado', color: COLORS.green })
            segments.push({ text: ').', color: COLORS.black })
          }
          if (actionIndex < group.actions.length - 1) segments.push([' ', false])
        })
        children.push(paragraphFromSegments(segments, {
          after: groupIndex === responseActionGroups.length - 1 ? 45 : 5,
          line: 230,
          indent: { left: 680 },
          alignment: AlignmentType.JUSTIFIED,
        }))
      })
    })
    children.push(sourceLine(metadata))
  }

  if (!report24h && items.length && has(items, 'ImpactadasPersonas')) {
    children.push(new Paragraph({ children: [new PageBreak()] }))
    children.push(sectionTitle('9', reportScope === 'cantonal'
      ? `Mapa de Personas Impactadas por lluvias en el cantón ${cantonName}, provincia de ${provinceName}`
      : 'Mapa de Personas Impactadas por lluvias a Nivel Nacional'))
    const mapImage = reportScope === 'cantonal'
      ? cantonMapImage(items, provinceName)
      : provinceMapImage(items)
    if (mapImage) children.push(new Paragraph({
      // El mapa provincial lleva la escala debajo (lienzo de 900x1010).
      children: [new ImageRun({ type: 'png', data: mapImage, transformation: reportScope === 'cantonal' ? { width: 590, height: 662 } : { width: 590, height: 590 } })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 90 },
    }))
  }

  // Firma final (igual que el PDF): elaborado por / aprobado por.
  if (!report24h) children.push(...sitrepSignoffs(analystName, analystEmail))

  return new Document({
    creator: 'Secretaría Nacional de Gestión de Riesgos',
    title: metadata.title,
    description: report24h ? 'Reporte de 24 horas editable' : `Informe de Situación ${reportScope === 'cantonal' ? 'Cantonal' : 'Nacional'} editable`,
    styles: {
      default: { document: { run: { font: FONT, size: 18, color: COLORS.black }, paragraph: { spacing: { after: 100, line: 250 } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 26, color: COLORS.blue }, paragraph: { spacing: { before: 160, after: 100 }, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 20, bold: true, color: COLORS.darkNavy }, paragraph: { spacing: { before: 130, after: 70 }, outlineLevel: 1 } },
      ],
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH_DXA, height: 16838 },
          margin: { top: 1550, right: PAGE_MARGIN_RIGHT_DXA, bottom: 1550, left: PAGE_MARGIN_LEFT_DXA, header: 320, footer: 260, gutter: 0 },
        },
      },
      headers: { default: buildHeader(assets, publishedAt) },
      footers: { default: buildFooter(assets) },
      children,
    }],
  })
}

export async function exportCantonalSitrepWord(options = {}) {
  options = { ...options, report24h: false, reportScope: 'cantonal' }
  const document = await buildCantonalSitrepWord(options)
  const blob = await Packer.toBlob(document)
  const url = URL.createObjectURL(blob)
  const anchor = window.document.createElement('a')
  anchor.href = url
  anchor.download = options?.report24h
    ? sitrepFileName(options, 'docx', { prefix: 'Reporte_24h' })
    : sitrepFileName(options, 'docx', { territory: options.cantonName || '' })
  window.document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
