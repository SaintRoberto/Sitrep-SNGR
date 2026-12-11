// SITREP CANTONAL: copia independiente de App.jsx. Selecciona provincia, cantón y
// parroquias; consume los SP spSitRepCant-Lluvias-* (/api/public/sitrep-cantonal).
// No modifica el SITREP nacional ni el provincial.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { exportEventosLluviasPdf } from './utils/pdfReport'
import { exportEventosLluviasWord } from './utils/wordReport.js'
import { exportInfographicPdf } from './utils/infographicPdf.js'
import { exportInfographicWord } from './utils/infographicWord.js'
import { exportCantonalSitrepPdf } from './utils/cantonalPdfReport.js'
import { exportCantonalSitrepWord } from './utils/cantonalWordReport.js'
import { exportCantonalInfographicPdf } from './utils/cantonalInfographicPdf.js'
import { exportCantonalInfographicWord } from './utils/cantonalInfographicWord.js'
import { exportReport24InfographicPdf } from './utils/report24InfographicPdf.js'
import { exportWaterBodiesPdf } from './utils/waterBodiesPdf.js'
import { processHydrometeorologyPdf } from './utils/hydrometeorologyPdf.js'
import { buildManualHydrometeorology, MANUAL_BULLETIN_STORAGE_KEY, normalizeManualBulletin } from './utils/manualHydroBulletin.js'
import ManualBulletinPreview from './ManualBulletinPreview.jsx'
import { AUTH_TOKEN_KEY, authRequest } from './authApi.js'
import { otrosNote } from './utils/assistanceOtros.js'
import { buildCantonalBonosTable, cantonalBonosDetail } from './utils/cantonalBonosTable.js'
import { comparisonLabelKey, compareSitrepTables, extractSitrepFile, HIGH_INCREASE_THRESHOLD, summarizeComparisonChanges } from './utils/sitrepComparison.js'
import { shortHeaderLabel } from './utils/shortLabel.js'
import { aggregateRoadCategories, isUndefinedRoadCategory, reconcileRoadKilometers, roadKilometersTotal } from './utils/roadCategorySummary.js'
import { patrimonyTotal } from './utils/patrimony.js'
import { buildMunicipalCoeSummary, coeActivationClass, uniqueActiveCoeRows } from './utils/coeConfig.js'
import { groupHighImpactEventsByZone, highImpactEventMetaText, highImpactResponseActionGroups } from './utils/highImpactEvents.js'
import {
  buildProvinceImpactMap,
  ECUADOR_PROVINCES,
  impactCellClass,
  impactColor,
  impactLegend,
  impactLevelNumber,
  normalizeProvinceName,
  provinceImpactValue,
  provinceChartLabel,
  provincePathData,
  shortProvinceLabel,
} from './utils/impactMap.js'
import {
  buildCantonImpactMap,
  cantonImpactValue,
  cantonLabelPoint,
  cantonMapBounds,
  cantonPathData,
  cantonProjection,
  normalizeTerritory as normalizeCantonName,
  provinceCantons,
} from './utils/cantonImpactMap.js'

const API_ENV = import.meta.env.VITE_API_ENV || 'local'
const API_LOCAL_URL = import.meta.env.VITE_API_LOCAL_URL || 'http://localhost:5000'
const API_PROD_URL = import.meta.env.VITE_API_PROD_URL || ''
const PUBLIC_API_KEY = import.meta.env.VITE_PUBLIC_API_KEY || ''
const DEBUG = import.meta.env.DEBUG === 'true' || false
const activacion = false

const API_BASE_URL = API_ENV === 'prod' ? API_PROD_URL : API_LOCAL_URL

const CANTONAL_API = '/api/public/sitrep-cantonal'
// Mismas claves que App.jsx, pero todas apuntan a los SP spSitRepCant-Lluvias-*.
const ENDPOINTS = {
  lluvias: `${CANTONAL_API}/eventos-por-lluvias`,
  lluviasProvincial: `${CANTONAL_API}/eventos-por-lluvias`,
  noLluvias: '/api/public/eventos-no-por-lluvias',
  incendios: '/api/public/eventos-por-incendios-forestales',
  tipoLluvias: `${CANTONAL_API}/eventos-por-tipo-lluvias`,
  tipoLluviasProvincial: `${CANTONAL_API}/eventos-por-tipo-lluvias`,
  lluviasTotalPorDpa: `${CANTONAL_API}/total-por-dpa`,
  asistenciaHumanitariaLluvias: `${CANTONAL_API}/asistencia-humanitaria-sngr`,
  alojamientosTemporalesLluvias: `${CANTONAL_API}/alojamientos-abiertos`,
  alojamientosTemporalesCerradosLluvias: `${CANTONAL_API}/alojamientos-cerrados`,
  alojamientosTemporalesImplementadosLluvias: `${CANTONAL_API}/alojamientos-implementados`,
  asistenciaHumanitariaLluviasSNDGIRD: `${CANTONAL_API}/asistencia-humanitaria-sndgird`,
  bonosLluvias: `${CANTONAL_API}/bonos`,
  bonosLluviasProvincial: `${CANTONAL_API}/bonos`,
  personasFallecidasLluvias: `${CANTONAL_API}/personas-fallecidas`,
  getEventosporLluviasCategoria: `${CANTONAL_API}/km-vias-por-categoria`,
  eventosLluviasTotalPorMes: `${CANTONAL_API}/total-por-mes`,
  cuerposHidricosDesbordados: `${CANTONAL_API}/cuerpos-hidricos-desbordados`,
  cuerposHidricosTendencia: `${CANTONAL_API}/cuerpos-hidricos-tendencia`,
  nivelesAlertaLluvias: `${CANTONAL_API}/niveles-alerta`,
  declaratoriasEmergenciaLluvias: `${CANTONAL_API}/declaratorias-emergencia`,
  coesActivadosLluvias: `${CANTONAL_API}/coes`,
  eventosAltoImpactoLluvias: `${CANTONAL_API}/eventos-alto-impacto`,
  actividadesEventoAltoImpactoLluvias: `${CANTONAL_API}/eventos-alto-impacto`,
  detalle2SitrepProvincialLluvias: `${CANTONAL_API}/detalle2`,
  asistenciaEventoSitrepProvincialLluvias: `${CANTONAL_API}/asistencia-evento`,
  cantonesCantonal: `${CANTONAL_API}/cantones`,
  parroquiasCantonal: `${CANTONAL_API}/parroquias`,
}


const WATER_BODY_COLS = [
  ['__no__', 'No.'],
  ['Provincia', 'Provincia'],
  ['Canton', 'Cantón'],
  ['Parroquia', 'Parroquia'],
  ['Sector', 'Sector'],
  ['CuerpoHidrico', 'Nombre del cuerpo hídrico'],
  ['FechaNovedad', 'Fecha de incremento del nivel'],
]

const ALERT_DECLARATION_COLS = [
  ['Ambito', 'Nivel de gobierno'],
  ['Provincia', 'Provincia'],
  ['Canton', 'Cantón'],
  ['Parroquia', 'Parroquia'],
  ['FechaInicio', 'Fecha declaratoria'],
  ['NivelAlerta', 'Nivel de alerta'],
  ['Observacion', 'Descripción'],
]

const EMERGENCY_DECLARATION_COLS = [
  ['__no__', 'No.'],
  ['Ambito', 'Nivel de gobierno'],
  ['Provincia', 'Provincia'],
  ['Canton', 'Cantón'],
  ['Parroquia', 'Parroquia'],
  ['FechaInicio', 'Fecha declaratoria'],
  ['FechaFinal', 'Fecha de cierre'],
  ['Estado', 'Estado'],
  ['Observacion', 'Descripción'],
]

const PROVINCIAL_EMERGENCY_DECLARATION_COLS = EMERGENCY_DECLARATION_COLS
  .filter(([key]) => !['Canton', 'Parroquia'].includes(key))

const CANTONAL_EMERGENCY_DECLARATION_COLS = EMERGENCY_DECLARATION_COLS
  .filter(([key]) => key !== 'Parroquia')

const COE_PROVINCIAL_COLS = [
  ['__no__', 'Nro.'], ['Provincia', 'Provincia'], ['FechaInicial', 'Fecha de activación'], ['Estado', 'Estado'],
]

const COE_CANTONAL_DETAIL_COLS = [
  ['__no__', 'Nro.'], ['Canton', 'Cantón'], ['FechaInicial', 'Fecha de activación'],
  ['FechaCierre', 'Fecha de cierre'], ['Estado', 'Estado'],
]

const COPAE_COLS = [
  ['__no__', 'Nro.'], ['Provincia', 'Provincia'], ['Canton', 'Cantón'], ['Parroquia', 'Parroquia'],
  ['FechaInicial', 'Fecha de activación'], ['Estado', 'Estado'],
]

const TIPO_LABELS = {
  lluvias: 'lluvias',
  noLluvias: 'eventos no por lluvias',
  incendios: 'incendios forestales',
}

const DETAIL_COLS = [
  ['__no__', 'No.'],
  ['Provincia', 'Provincia'],
  ['NumeroEventos', 'Nro. Eventos'],
  ['Fallecidos', 'Personas Fallecidas'],
  ['Heridos', 'Personas Heridas'],
  ['ImpactadasPersonas', 'Personas Impactadas'],
  ['AfectadosPersonas', 'Personas Afectadas'],
  ['DamnificadosPersonas', 'Personas Damnificadas'],
  ['AfectadosFamilias', 'Familias Afectadas'],
  ['DamnificadosFamilias', 'Familias Damnificadas'],
  ['AfectadosViviendas', 'Viviendas Afectadas'],
  ['DestruidosViviendas', 'Viviendas Destruidas'],
  ['AfectadosPuentes', 'Puentes Afectados'],
  ['DestruidosPuentes', 'Puentes Destruidos'],
  ['AfectadosPrivados', 'Bienes Privados Afectados'],
  ['DestruidosPrivados', 'Bienes Privados Destruidos'],
  ['AfectadosPublicos', 'Bienes Publicos Afectados'],
  ['DestruidosPublicos', 'Bienes Publicos Destruidos'],
  ['DestruidosEducativos', 'Centros Educativos Destruidos'],
  ['AfectadosSalud', 'Centros Salud Afectados'],
  ['DestruidosSalud', 'Centros Salud Destruidos'],
  ['AfectadosKilometros', 'Km Vias Afectadas'],
  ['AfectadosHectareas', 'Hectareas Afectadas'],
  ['PerdidosHectareas', 'Hectareas Perdidas'],
  ['QuemadasHectareas', 'Hectareas Quemadas'],
  ['AfectadosAnimales', 'Animales Afectados'],
  ['MuertosAnimales', 'Animales Muertos'],
]

// Indicadores del resumen 4.1 (mismos que el PDF y Word del SITREP): sin
// impactadas, estimaciones, extraviados, evacuados ni metros de vías.
const SECTION4_INDICATOR_COLS = [
  ['Fallecidos', 'Personas Fallecidas'],
  ['Heridos', 'Personas Heridas'],
  ['AfectadosPersonas', 'Personas Afectadas'],
  ['DamnificadosPersonas', 'Personas Damnificadas'],
  ['AfectadosFamilias', 'Familias Afectadas'],
  ['DamnificadosFamilias', 'Familias Damnificadas'],
  ['AfectadosViviendas', 'Viviendas Afectadas'],
  ['DestruidosViviendas', 'Viviendas Destruidas'],
  ['AfectadosKilometros', 'Km Vias Afectadas'],
  ['AfectadosPuentes', 'Puentes Afectados'],
  ['DestruidosPuentes', 'Puentes Destruidos'],
  ['AfectadosPrivados', 'Bienes Privados Afectados'],
  ['DestruidosPrivados', 'Bienes Privados Destruidos'],
  ['AfectadosPublicos', 'Bienes Publicos Afectados'],
  ['DestruidosPublicos', 'Bienes Publicos Destruidos'],
  ['__Bienes Patrimoniales__', 'Bienes Patrimoniales'],
  ['AfectadosEducativos', 'Centros Educativos Afectados a la Infraestructura'],
  ['DestruidosEducativos', 'Centros Educativos Destruidos'],
  ['FuncionalEducativos', 'Centros Educativos Afectados Funcionalmente'],
  ['AfectadosSalud', 'Centros Salud Afectados'],
  ['DestruidosSalud', 'Centros Salud Destruidos'],
  ['AfectadosHectareas', 'Hectareas Afectadas'],
  ['PerdidosHectareas', 'Hectareas Perdidas'],
  ['QuemadasHectareas', 'Hectareas Quemadas'],
  ['AfectadosAnimales', 'Animales Afectados'],
  ['MuertosAnimales', 'Animales Muertos'],
]

const INDICATOR_ICON_FILES = {
  ImpactadasPersonas: 'total personas.png',
  EstimadasPersonas: 'total personas.png',
  EstimadasFamilias: '05 familias afectadas.png',
  EstimadasViviendas: 'vivienda afectada.png',
  Extraviados: '03 personas desaparecidas2.png',
  Fallecidos: '01 persona fallecida.png',
  Heridos: '02 personas heridas.png',
  AfectadosPersonas: '04 personas afectadas.png',
  DamnificadosPersonas: '06 personas damnificadas.png',
  AfectadosFamilias: '05 familias afectadas.png',
  DamnificadosFamilias: '07 familias damnificadas.png',
  AfectadosViviendas: 'vivienda afectada.png',
  DestruidosViviendas: 'vivienda destruida.png',
  AfectadosPuentes: 'puente afectado.png',
  DestruidosPuentes: 'puente destruido.png',
  AfectadosPrivados: 'bienes privados afectados3.png',
  DestruidosPrivados: 'bienes privados destruidos.png',
  AfectadosPublicos: 'Infraestructura pública afectada.png',
  DestruidosPublicos: 'Infraestructura pública destruida.png',
  AfectadosEducativos: 'establecimiento educativo afectado.png',
  DestruidosEducativos: 'establecimiento educativo destruido.png',
  FuncionalEducativos: 'educacion_mtt5.png',
  AfectadosSalud: 'establecimiento de salud afectados.png',
  DestruidosSalud: 'establecimiento de salud destruidos.png',
  Evacuados: 'personas evacuadas.png',
  AfectadosKilometros: 'metros vias afectados.png',
  AfectadosMetros: 'metros vias afectados.png',
  AfectadosHectareas: 'hectareas cob vegetal afectadas2.png',
  PerdidosHectareas: 'hectareas cob vegetal destruidas 2.png',
  QuemadasHectareas: 'hectareas cob vegetal afectadas2 2.png',
  AfectadosAnimales: 'animales afectados.png',
  MuertosAnimales: 'animales muertos.png',
  '__Bienes Patrimoniales__': 'Infraestructura pública afectada.png',
}

function getIndicatorIcon(key) {
  const fileName = INDICATOR_ICON_FILES[key]
  return fileName
    ? `${import.meta.env.BASE_URL}assets/iconos%20SITREP/${encodeURIComponent(fileName)}`
    : null
}

const TIPO_LLUVIAS_COLS = [
  ['Provincia', 'Provincia'],
  ['NumeroEventos', 'Nro. Eventos'],
  ['Inundacion', 'Inundacion'],
  ['Deslizamiento', 'Deslizamiento'],
  ['Lluvias_Intensas', 'Lluvias Intensas'],
  ['Erosion_Hidrica', 'Erosion Hidrica'],
  ['Hundimiento', 'Hundimiento'],
  ['Aluvion', 'Aluvion'],
  ['Vendaval', 'Vendaval'],
  ['Caidas_Colapso', 'Caidas Colapso'],
  ['Tormenta_Electrica', 'Tormenta Electrica'],
  ['Granizada', 'Granizada'],
  ['Reptacion', 'Reptacion'],
  ['Avalancha', 'Avalancha'],
  ['Nevada', 'Nevada'],
  ['Exceso_Humedad', 'Exceso Humedad'],
  ['Torbellino', 'Torbellino'],
  ['Colapso_Infraestructura', 'Colapso Infraestructura'],
]

// Nombres con los que cada columna aparece en el PDF del SITREP cuando difieren
// de la etiqueta del HTML.
const COMPARISON_PDF_ALIASES = {
  NumeroEventos: ['Nro. de eventos', 'Número de eventos', 'No de Evento', 'No. de Eventos'],
  AfectadosKilometros: ['Km. Lineales De Vías Afectadas', 'Km Lineales Vías Afectadas', 'Kilómetros Vías Afectadas'],
  AfectadosMetros: ['Metros Lineales De Vías Afectadas', 'Metros Lineales Afectados'],
  AfectadosHectareas: ['Ha. Cultivo Afectados', 'Ha. Cultivo con afectación parcial'],
  PerdidosHectareas: ['Ha. Cultivo Perdidos', 'Ha. Cultivos afectación total o pérdida'],
  QuemadasHectareas: ['Ha. Quemadas', 'Ha. Cobertura Vegetal Quemada'],
  AfectadosSalud: ['Centros De Salud Afectados'],
  DestruidosSalud: ['Centros De Salud Destruidos'],
  AfectadosEducativos: ['Est. Educativos Afectados', 'Establecimientos Educativos Afectados'],
  DestruidosEducativos: ['Est. Educativos Destruidos', 'Establecimientos Educativos Destruidos'],
  FuncionalEducativos: ['Est. Educativos con afectación funcional'],
  Extraviados: ['Personas Desaparecidas'],
  Evacuados: ['Personas Evacuadas'],
}

function comparisonColumn(key, label, aliases = [], type = 'number') {
  return { key, label, aliases: [label, ...aliases], type }
}

function comparisonRows(rows, rowKey) {
  const counters = new Map()
  return rows.filter((row) => !row?.__isTotal__).map((row) => {
    const label = String(row?.[rowKey] || '').trim()
    const normalized = comparisonLabelKey(label)
    const ordinal = (counters.get(normalized) || 0) + 1
    counters.set(normalized, ordinal)
    return { ...row, __rowPresent: 1, __comparisonKey: `${normalized}#${ordinal}` }
  })
}

function comparisonNumericColumns(columns, rows) {
  return columns.filter(([key, label]) => {
    if (key === '__no__' || key === 'Provincias' || /id$/i.test(key)) return false
    const values = rows.map((row) => row?.[key]).filter((value) => value !== '' && value !== null && value !== undefined)
    if (values.length && values.every((value) => Number.isFinite(Number(String(value).replace(',', '.'))))) return true
    return /(personas|familias|bienes|eventos|afectad|damnificad|fallecid|herid|destruid|evacuad|kil[oó]metros|metros|hect[aá]reas|animales|total|cantidad|fecha|apertura|cierre)/i.test(label)
  }).map(([key, label]) => comparisonColumn(
    key,
    label,
    // En el PDF/Word los encabezados largos de asistencia salen abreviados.
    [...(COMPARISON_PDF_ALIASES[key] || []), shortHeaderLabel(label)],
    /(fecha|apertura|cierre)/i.test(`${key} ${label}`) ? 'date' : 'number',
  ))
}

// Tabla de fallecidos: cada fila es un evento. Se compara por registro
// (provincia/cantón/parroquia/fecha) y no por la posición de la fila.
function fallecidosComparisonTable(columns, rows) {
  const findColumn = (test) => columns.find(([key, label]) => key !== '__no__' && !/id$/i.test(key) && test(`${key} ${label}`))
  const provincia = findColumn((text) => /^provincia\b/i.test(text))
  const canton = findColumn((text) => /^cant[oó]n\b/i.test(text))
  const parroquia = findColumn((text) => /^parroquia\b/i.test(text))
  const fecha = findColumn((text) => /fecha/i.test(text))
  const evento = findColumn((text) => /evento/i.test(text) && !/fecha|descrip/i.test(text))
  const fallecidos = findColumn((text) => /fallecid|n[uú]mero|cantidad/i.test(text) && !/fecha/i.test(text))
  const compareColumn = (column, field, type) => (column
    ? { key: column[0], label: column[1], aliases: [column[1]], type, field }
    : null)
  return {
    id: 'personas-fallecidas',
    number: '4.5',
    title: 'Personas Fallecidas',
    mode: 'records',
    sectionAliases: ['los eventos por lluvias han dejado', '4.5 Personas Fallecidas', 'personas fallecidas:'],
    rowKey: provincia?.[0] || 'Provincia',
    rowLabels: [],
    recordFields: {
      provincia: provincia?.[0],
      canton: canton?.[0],
      parroquia: parroquia?.[0],
      fecha: fecha?.[0],
      evento: evento?.[0],
      fallecidos: fallecidos?.[0],
    },
    displayColumns: columns.map(([key, label]) => ({ key, label })),
    columns: [
      compareColumn(fecha, 'fecha', 'date'),
      compareColumn(evento, 'evento', 'text'),
      compareColumn(fallecidos, 'fallecidos', 'number'),
      { ...comparisonColumn('__rowPresent', 'Registro'), field: '__rowPresent' },
    ].filter(Boolean),
    rows: comparisonRows(rows, provincia?.[0] || 'Provincia'),
  }
}

// Columnas fijas en las tablas de comparación: "No." (si existe) y la columna
// siguiente (provincia/cantón), para no perder de vista la fila al desplazar.
function comparisonStickyClass(columns, index) {
  const hasNumber = columns[0]?.key === '__no__'
  if (hasNumber && index === 0) return 'comparison-sticky comparison-sticky-no'
  if (index === (hasNumber ? 1 : 0)) {
    return `comparison-sticky comparison-sticky-entity${hasNumber ? ' after-no' : ''}`
  }
  return ''
}

function formatComparisonValue(value, numeric = true) {
  return numeric ? formatInt(value) : String(value || 'Sin dato')
}

// Mismo criterio de color para celdas y totales de todas las tablas:
// sin cambio (blanco), aumentó (verde), mucho incremento (> 300, naranja), se redujo (rojo).
function comparisonCellClass(comparison) {
  if (!comparison) return ''
  if (['same', 'unavailable'].includes(comparison.status)) return 'comparison-cell-same'
  return `comparison-cell-changed comparison-cell-${comparison.status}${comparison.highIncrease ? ' comparison-cell-high-increase' : ''}`
}

function comparisonNote(comparison) {
  if (comparison.status === 'unavailable') return 'Anterior: No identificado'
  const previous = `Anterior: ${formatComparisonValue(comparison.previous, comparison.numeric)}`
  if (comparison.status === 'same') return `${previous} · Coincide`
  if (!comparison.numeric) return `${previous} · Cambió`
  const delta = `${comparison.delta > 0 ? '+' : ''}${formatInt(comparison.delta)}`
  return `${previous} · ${delta}${comparison.highIncrease ? ' · Mucho incremento' : ''}`
}

const EVENT_TYPES = [
  ['Inundacion', 'inundaciones'],
  ['Deslizamiento', 'deslizamientos'],
  ['Lluvias_Intensas', 'lluvias intensas'],
  ['Erosion_Hidrica', 'erosion hidrica'],
  ['Hundimiento', 'hundimientos'],
  ['Aluvion', 'aluviones'],
  ['Vendaval', 'vendavales'],
  ['Caidas_Colapso', 'caidas (colapsos)'],
  ['Tormenta_Electrica', 'tormentas electricas'],
  ['Granizada', 'granizadas'],
]

const EVENTOS_MES_COLS = [
  ['mes', 'Mes'],
  ['eventos', 'Numero de Eventos'],
  ['personas_impactadas', 'Personas Impactadas'],
  ['pct_eventos', '% de recurrencia Eventos'],
  ['pct_personas_impactadas', '% de Personas Impactadas'],
]

const MESES_ORDENADOS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const MES_RANK = new Map(MESES_ORDENADOS.map((mes, idx) => [mes.toLowerCase(), idx]))
const ASSISTANCE_HIDDEN_KEYS = new Set(['ProvinciaID', 'CantonID'])

const PROVINCE_FIELD_KEYS = ['Provincia', 'Provincias', 'provincia', 'provincias']

function rowProvince(row) {
  if (!row || typeof row !== 'object') return ''
  for (const key of PROVINCE_FIELD_KEYS) {
    const value = String(row[key] ?? '').trim()
    if (value) return value
  }
  // Los eventos de alto impacto no incluyen Provincia como campo separado:
  // la primera parte de Ubicacion corresponde a la provincia.
  const location = String(row.Ubicacion ?? row.ubicacion ?? '').trim()
  if (location.includes('/')) return location.split('/')[0].trim()
  return ''
}

function selectedProvinceKeys(selectedProvinces) {
  return new Set((Array.isArray(selectedProvinces) ? selectedProvinces : [selectedProvinces])
    .map((province) => normalizeProvinceName(province))
    .filter(Boolean))
}

function filterRowsByProvinces(rows, selectedProvinces) {
  const sourceRows = Array.isArray(rows) ? rows : []
  const selectedKeys = selectedProvinceKeys(selectedProvinces)
  if (!selectedKeys.size) return sourceRows
  return sourceRows.filter((row) => {
    const value = rowProvince(row)
    if (!value) return false
    return value
      .split(/[,;/|]+/)
      .some((province) => selectedKeys.has(normalizeProvinceName(province)))
  })
}

function filterApiDataByProvinces(data, selectedProvinces) {
  if (!data || typeof data !== 'object') return data
  return { ...data, items: filterRowsByProvinces(data.items, selectedProvinces) }
}

function selectedProvinceId(selectedProvinces) {
  const selectedKey = normalizeProvinceName(selectedProvinces?.[0])
  return ECUADOR_PROVINCES.find((province) => normalizeProvinceName(province.name) === selectedKey)?.id || ''
}

// Inicio de la emergencia (evento El Niño): desde aquí se cuentan los totales acumulados.
const EMERGENCY_START = '2026-08-29T00:00'

function filterRowsForScope(rows, selectedProvinces, provincialScope) {
  const sourceRows = Array.isArray(rows) ? rows : []
  if (!provincialScope) return filterRowsByProvinces(sourceRows, selectedProvinces)
  // Los SP provinciales ya vienen filtrados y omiten el campo Provincia. Los
  // endpoints nacionales auxiliares sí lo incluyen y todavía requieren filtro.
  return sourceRows.some((row) => rowProvince(row))
    ? filterRowsByProvinces(sourceRows, selectedProvinces)
    : sourceRows
}

// SITREP cantonal: parroquias de una fila (Parroquia o 3er segmento de "Ubicacion").
function rowParishNames(row) {
  const direct = String(row?.Parroquia ?? row?.ParroquiaNombre ?? '').trim()
  if (direct) return direct.split(/[,;|]+/).map((value) => value.trim()).filter(Boolean)
  const locationParts = String(row?.Ubicacion ?? row?.ubicacion ?? '').split('/').map((part) => part.trim())
  return locationParts[2] ? [locationParts[2]] : []
}

// Filtro de parroquias del SITREP cantonal. parishKeys es null cuando están todas
// seleccionadas (no se filtra). Se compara por ParroquiaID y, si la fila no lo
// trae, por nombre. Las filas sin parroquia (nivel cantonal) se conservan.
function filterRowsByParishes(rows, parishKeys) {
  const sourceRows = Array.isArray(rows) ? rows : []
  if (!parishKeys) return sourceRows
  return sourceRows.filter((row) => {
    if (Number(row?.ParroquiaID) > 0) return parishKeys.ids.has(String(Number(row.ParroquiaID)))
    const names = rowParishNames(row)
    if (!names.length) return true
    return names.some((name) => parishKeys.names.has(normalizeCantonName(name)))
  })
}

// Totales DPA recalculados para las parroquias elegidas.
function parishSubsetDpaTotals(mainItems) {
  const parishes = new Set()
  mainItems.forEach((row) => {
    if (!n(row?.NumeroEventos) && !n(row?.ImpactadasPersonas)) return
    const key = Number(row?.ParroquiaID) > 0 ? String(Number(row.ParroquiaID)) : normalizeCantonName(rowParishNames(row)[0])
    if (key) parishes.add(key)
  })
  return {
    TotalProvincias: parishes.size ? 1 : 0,
    TotalCantones: parishes.size ? 1 : 0,
    TotalParroquias: parishes.size,
  }
}

function rowTerritory(row, keys, locationIndex) {
  for (const key of keys) {
    const value = String(row?.[key] ?? '').trim()
    if (value) return value
  }
  const locationParts = String(row?.Ubicacion ?? row?.ubicacion ?? '')
    .split('/')
    .map((part) => part.trim())
  return locationParts[locationIndex] || ''
}

function provincialDpaTotals(selectedProvinces, filteredMainItems, filteredEventItems = []) {
  const selectedKeys = selectedProvinceKeys(selectedProvinces)
  if (!selectedKeys.size) return null
  const provincesWithEvents = new Set()
  const cantonsWithEvents = new Set()
  const parishesWithEvents = new Set()
  const dpaSourceItems = [...filteredMainItems, ...filteredEventItems]
  dpaSourceItems.forEach((row) => {
    rowProvince(row).split(/[,;/|]+/).forEach((province) => {
      const provinceKey = normalizeProvinceName(province)
      if (!selectedKeys.has(provinceKey)) return

      provincesWithEvents.add(provinceKey)
      const cantonKey = normalizeProvinceName(rowTerritory(row, ['Canton', 'CantonNombre'], 1))
      const parishKey = normalizeProvinceName(rowTerritory(row, ['Parroquia', 'ParroquiaNombre'], 2))
      if (cantonKey) cantonsWithEvents.add(`${provinceKey}|${cantonKey}`)
      if (parishKey) parishesWithEvents.add(`${provinceKey}|${cantonKey}|${parishKey}`)
    })
  })
  return {
    TotalProvincias: provincesWithEvents.size,
    TotalCantones: cantonsWithEvents.size,
    TotalParroquias: parishesWithEvents.size,
  }
}

function n(v) {
  const x = Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(x) ? x : 0
}

function sortByNumeroEventosDesc(rows) {
  return [...rows].sort((a, b) => n(b?.NumeroEventos) - n(a?.NumeroEventos))
}

function sortByPersonasImpactadasDesc(rows) {
  return [...rows].sort((a, b) => (
    n(b?.ImpactadasPersonas) - n(a?.ImpactadasPersonas)
    || n(b?.NumeroEventos) - n(a?.NumeroEventos)
  ))
}

function withTotalsRow(columns, rows) {
  const totalRow = { __isTotal__: true }

  columns.forEach(([key]) => {
    if (key === '__no__') {
      totalRow[key] = ''
      return
    }

    if (['Provincia', 'Provincias', 'Canton', 'Parroquia'].includes(key)) {
      totalRow[key] = 'Total'
      return
    }

    const values = rows
      .map((row) => row?.[key])
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')

    const isNumeric = values.length > 0 && values.every((v) => Number.isFinite(Number(String(v).replace(',', '.'))))
    if (!isNumeric) {
      totalRow[key] = ''
      return
    }

    const total = rows.reduce((acc, row) => acc + n(row?.[key]), 0)
    totalRow[key] = key === 'AfectadosKilometros' ? Number(total.toFixed(2)) : total
  })

  return [...rows, totalRow]
}

function withSelectedTotalsRow(columns, rows, totalKeys) {
  if (!rows.length) return rows
  const selectedKeys = new Set(totalKeys)
  const totalRow = { __isTotal__: true }
  columns.forEach(([key]) => { totalRow[key] = '' })
  const labelKey = columns.find(([key]) => key === 'Provincia')?.[0]
    || columns.find(([key]) => key !== '__no__')?.[0]
  if (labelKey) totalRow[labelKey] = 'Total'
  selectedKeys.forEach((key) => {
    if (columns.some(([columnKey]) => columnKey === key)) {
      totalRow[key] = rows.reduce((total, row) => total + n(row?.[key]), 0)
    }
  })
  return [...rows, totalRow]
}

function formatInt(v) {
  return Math.round(v).toLocaleString('es-EC')
}

function formatPct(v) {
  return Number(v).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatPctText(v) {
  return `${formatPct(v)}%`
}

function getPctClass(v, maximum) {
  const value = n(v)
  if (maximum > 0 && value === maximum) return 'pct-very-high'
  const percentageOfMaximum = maximum > 0 ? (value / maximum) * 100 : 0
  if (percentageOfMaximum < 3) return 'pct-low'
  if (percentageOfMaximum < 10) return 'pct-mid'
  if (percentageOfMaximum < 30) return 'pct-yellow'
  return 'pct-high'
}

function section3CellClass(row, key, maxProvinceEvents, maxEventTypePercentage) {
  if (row.__isTotal__) return ''
  if (row.__isPercentage__) {
    if (['__no__', 'Provincia', 'Canton', 'Parroquia', '__total__'].includes(key)) return 'section3-percentage-edge'
    return getPctClass(row[key], maxEventTypePercentage)
  }
  return key === '__total__' ? getPctClass(row[key], maxProvinceEvents) : ''
}

function section3CellValue(row, key) {
  const value = row?.[key]
  if (row.__isPercentage__ && !['__no__', 'Provincia', 'Canton', 'Parroquia'].includes(key)) return formatPctText(value)
  if (!['__no__', 'Provincia', 'Canton', 'Parroquia'].includes(key)) return n(value) === 0 ? '-' : formatInt(value)
  return value ?? ''
}

function prettifyLabel(key) {
  return String(key || '')
    .replaceAll('_', ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
}

function getTopNumericColumns(items, limit = 8, excludeKeys = []) {
  if (!items.length) return []

  const excluded = new Set(excludeKeys)
  const sums = new Map()

  items.forEach((row) => {
    Object.entries(row || {}).forEach(([key, value]) => {
      if (excluded.has(key)) return
      const valueNum = n(value)
      if (!Number.isFinite(valueNum)) return
      sums.set(key, (sums.get(key) || 0) + valueNum)
    })
  })

  return [...sums.entries()]
    .filter(([, total]) => total > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, total]) => ({ key, label: prettifyLabel(key), total }))
}

function buildDynamicCols(items, priority = ['Provincia', 'NumeroEventos', 'ProvinciaID']) {
  const first = items[0] || {}
  const keys = Object.keys(first)
  const ordered = [
    ...priority.filter((key) => keys.includes(key)),
    ...keys.filter((key) => !priority.includes(key)),
  ]

  return [
    ['__no__', 'No.'],
    ...ordered.map((key) => [key, prettifyLabel(key)]),
  ]
}

function shelterColumnWeights(columns) {
  const weights = columns.map(([key]) => {
    if (key === '__no__') return 0.35
    if (key === 'Provincia') return 0.75
    if (['Parroquia', 'Nombre', 'Alojamiento'].includes(key)) return 2.1
    return 1
  })
  const total = weights.reduce((sumValue, weight) => sumValue + weight, 0)
  return weights.map((weight) => `${(weight / total * 100).toFixed(3)}%`)
}

function shelterExcelColumnWidths(columns) {
  return columns.map(([key]) => {
    if (key === '__no__') return 32
    if (key === 'Provincia') return 78
    if (['Parroquia', 'Nombre', 'Alojamiento'].includes(key)) return 165
    return 92
  })
}

function buildPuntosImportantes(items, analysisRows, tipo, dpaTotals = null, desde = '', hasta = '', entityKey = 'Provincia') {
  const totalEventosAnalysis = analysisRows.reduce((acc, row) => acc + n(row.NumeroEventos), 0)
  const totalEventosItems = items.reduce((acc, row) => acc + n(row.NumeroEventos), 0)
  const totalEventos = totalEventosAnalysis > 0 ? totalEventosAnalysis : totalEventosItems
  const provincias = Number.isFinite(Number(dpaTotals?.TotalProvincias))
    ? Number(dpaTotals.TotalProvincias)
    : new Set(items.map((row) => String(row.Provincia || '').trim()).filter(Boolean)).size
  const cantones = Number.isFinite(Number(dpaTotals?.TotalCantones))
    ? Number(dpaTotals.TotalCantones)
    : new Set(items.map((row) => String(row.Canton || row.CantonNombre || '').trim()).filter(Boolean)).size
  const parroquias = Number.isFinite(Number(dpaTotals?.TotalParroquias))
    ? Number(dpaTotals.TotalParroquias)
    : new Set(items.map((row) => String(row.Parroquia || row.ParroquiaNombre || '').trim()).filter(Boolean)).size

  let rankedTypes = []

  if (tipo === 'lluvias') {
    rankedTypes = EVENT_TYPES
      .map(([key, label]) => {
        const total = analysisRows.reduce((acc, row) => acc + n(row[key]), 0)
        const pct = totalEventos > 0 ? (total / totalEventos) * 100 : 0
        return { label, total, pct }
      })
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
  } else {
    rankedTypes = getTopNumericColumns(analysisRows, 8, ['NumeroEventos', 'ProvinciaID'])
      .map((x) => ({
        label: x.label,
        total: x.total,
        pct: totalEventos > 0 ? (x.total / totalEventos) * 100 : 0,
      }))
  }

  const typesText = rankedTypes.length
    ? rankedTypes.map((x) => `${x.label} (${formatPct(x.pct)}%)`).join(', ')
    : 'sin datos suficientes'

  const entityLabel = entityKey === 'Canton' ? 'cantones' : 'provincias'
  const byProvincia = new Map()
  items.forEach((row) => {
    const provincia = String(row?.[entityKey] || '').trim()
    if (!provincia) return
    const base = n(row.ImpactadasPersonas)
    byProvincia.set(provincia, (byProvincia.get(provincia) || 0) + base)
  })

  const topProvincias = [...byProvincia.entries()].filter(([, impactadas]) => impactadas > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([provincia]) => provincia)

  return {
    line1: entityKey === 'Canton'
      ? `Desde el ${formatDateLong(desde)} hasta el ${formatDateLong(hasta)} se han registrado ${formatInt(totalEventos)} eventos por ${TIPO_LABELS[tipo] || 'evento'} afectando a ${formatInt(cantones)} cantones y ${formatInt(parroquias)} parroquias. Los eventos mas recurrentes corresponden a: ${typesText} entre los principales.`
      : `Desde el ${formatDateLong(desde)} hasta el ${formatDateLong(hasta)} se han registrado ${formatInt(totalEventos)} eventos por ${TIPO_LABELS[tipo] || 'evento'} afectando a ${formatInt(provincias)} provincias, ${formatInt(cantones)} cantones y ${formatInt(parroquias)} parroquias. Los eventos mas recurrentes corresponden a: ${typesText} entre los principales.`,
    line2: topProvincias.length
      ? `Durante el período seleccionado, los ${entityLabel} con mayor impacto a la población son: ${topProvincias.join(', ')}.`
      : `Durante el período seleccionado no hay datos suficientes para identificar ${entityLabel} con mayor impacto a la población.`,
  }
}

function buildSection4(columns, rows, { onlyNonZero = false } = {}) {
  const cards = columns
    .filter(([key]) => key !== '__no__')
    .map(([key, label]) => {
      if (key === '__Bienes Patrimoniales__') return { key, label, value: patrimonyTotal(rows), icon: getIndicatorIcon(key) }
      const values = rows
        .map((row) => row?.[key])
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')

      const isNumeric = values.length > 0 && values.every((v) => Number.isFinite(Number(String(v).replace(',', '.'))))
      if (!isNumeric) return null

      const total = rows.reduce((acc, row) => acc + n(row?.[key]), 0)
      const roundedTotal = key === 'AfectadosKilometros' ? Number(total.toFixed(2)) : total
      return { key, label, value: roundedTotal, icon: getIndicatorIcon(key) }
    })
    .filter(Boolean)
    .filter((card) => !onlyNonZero || card.key === '__Bienes Patrimoniales__' || card.value !== 0)

  const nonZero = cards.filter((x) => x.value > 0).sort((a, b) => b.value - a.value)
  const normalizedCards = cards.length ? cards : [{ key: 'sin_datos', label: 'Sin datos', value: 0 }]

  const lead = nonZero[0]
  const second = nonZero[1]
  const paragraph = lead && second
    ? `Por los eventos detallados en la tabla, se han registrado las siguitentes afectaciones:`
    : lead
      ? `El principal impacto reportado es ${lead.label.toLowerCase()} (${formatInt(lead.value)}).`
      : 'No hay datos suficientes para generar el resumen de afectaciones.'

  return { cards: normalizedCards, paragraph }
}

function buildDetalleAnalisis(rows, entityKey = 'Provincia') {
  const byProvincia = new Map()
  rows.forEach((row) => {
    const provincia = String(row?.[entityKey] || '').trim()
    if (!provincia) return
    const current = byProvincia.get(provincia) || { eventos: 0, impactadas: 0 }
    current.eventos += n(row.NumeroEventos)
    current.impactadas += n(row.ImpactadasPersonas)
    byProvincia.set(provincia, current)
  })

  const ranking = [...byProvincia.entries()]
    .map(([provincia, agg]) => ({ provincia, ...agg }))
    .sort((a, b) => b.impactadas - a.impactadas || b.eventos - a.eventos)
    .slice(0, 8)

  if (!ranking.length) {
    return `No hay datos suficientes para generar el analisis del detalle de afectaciones por ${entityKey === 'Canton' ? 'cantón' : 'provincia'}.`
  }

  const first = ranking[0]
  const rest = ranking.slice(1)
  const restText = rest.length ? `; seguido de ${rest.map((x) => `${x.provincia} (${formatInt(x.impactadas)} impactadas en ${formatInt(x.eventos)} eventos)`).join('; ')}.` : '.'
  return `El ${entityKey === 'Canton' ? 'cantón' : 'territorio'} con mayor impacto es ${first.provincia} (${formatInt(first.impactadas)} personas impactadas en ${formatInt(first.eventos)} eventos)${restText}`
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function downloadExcelXml(filename, sheetName, columns, rows, options = {}) {
  const headerCells = columns
    .map(([, label]) => `<Cell ss:StyleID="sHeader"><Data ss:Type="String">${escapeXml(label)}</Data></Cell>`)
    .join('')

  const bodyRows = rows
    .map((row) => {
      const cells = columns
        .map(([key]) => {
          const raw = row[key]
          const asNum = Number(String(raw ?? '').replace(',', '.'))
          const isNumber = Number.isFinite(asNum) && String(raw ?? '').trim() !== ''
          const type = isNumber ? 'Number' : 'String'
          const value = isNumber ? String(asNum) : escapeXml(raw ?? '')
          const heatMaximum = options.heatMaximums?.[key]
          const heatValue = n(row?.[key])
          const heatStyle = !row.__isTotal__ && isNumber && heatMaximum
            ? {
                'pct-low': 'sHeatLow',
                'pct-mid': 'sHeatYellowGreen',
                'pct-yellow': 'sHeatMedium',
                'pct-high': 'sHeatHigh',
                'pct-very-high': 'sHeatMaximum',
              }[getPctClass(heatValue, heatMaximum)]
            : null
          const style = heatStyle || (isNumber ? 'sNumber' : 'sCell')
          return `<Cell ss:StyleID="${style}"><Data ss:Type="${type}">${value}</Data></Cell>`
        })
        .join('')
      return `<Row>${cells}</Row>`
    })
    .join('')

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Center"/>
   <Borders/>
   <Font ss:FontName="Calibri" ss:Size="11"/>
   <Interior/>
   <NumberFormat/>
   <Protection/>
  </Style>
  <Style ss:ID="sHeader">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0A2A6E" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
   </Borders>
  </Style>
  <Style ss:ID="sCell">
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
   </Borders>
  </Style>
  <Style ss:ID="sNumber">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
   </Borders>
  </Style>
  <Style ss:ID="sHeatLow" ss:Parent="sNumber"><Font ss:Bold="1"/><Interior ss:Color="#42BA3C" ss:Pattern="Solid"/></Style>
  <Style ss:ID="sHeatYellowGreen" ss:Parent="sNumber"><Font ss:Bold="1"/><Interior ss:Color="#B8EC8A" ss:Pattern="Solid"/></Style>
  <Style ss:ID="sHeatMedium" ss:Parent="sNumber"><Font ss:Bold="1"/><Interior ss:Color="#FFE063" ss:Pattern="Solid"/></Style>
  <Style ss:ID="sHeatHigh" ss:Parent="sNumber"><Font ss:Bold="1"/><Interior ss:Color="#FFA05A" ss:Pattern="Solid"/></Style>
  <Style ss:ID="sHeatMaximum" ss:Parent="sNumber"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#FF3150" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="${escapeXml(sheetName)}">
  <Table>
   ${(options.columnWidths || []).map((width) => `<Column ss:AutoFitWidth="0" ss:Width="${width}"/>`).join('')}
   <Row>${headerCells}</Row>
   ${bodyRows}
  </Table>
 </Worksheet>
</Workbook>`

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function formatCardValue(key, value) {
  if (key === 'AfectadosKilometros') {
    return Number(value || 0).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  return formatInt(value)
}

function formatDateYmd(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const calendarDate = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw)
  if (calendarDate) {
    const date = `${calendarDate[1]}-${calendarDate[2]}-${calendarDate[3]}`
    return calendarDate[4]
      ? `${date} ${calendarDate[4]}:${calendarDate[5]}:${calendarDate[6] || '00'}`
      : date
  }
  const parsed = value instanceof Date ? value : new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  const y = parsed.getUTCFullYear()
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0')
  const d = String(parsed.getUTCDate()).padStart(2, '0')
  const date = `${y}-${m}-${d}`
  if (!(value instanceof Date) && !/\d{1,2}:\d{2}/.test(raw)) return date
  const hours = String(parsed.getUTCHours()).padStart(2, '0')
  const minutes = String(parsed.getUTCMinutes()).padStart(2, '0')
  const seconds = String(parsed.getUTCSeconds()).padStart(2, '0')
  return `${date} ${hours}:${minutes}:${seconds}`
}

function formatDateOnlyYmd(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const calendarDate = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(raw)
  if (calendarDate) return `${calendarDate[1]}-${calendarDate[2]}-${calendarDate[3]}`
  const parsed = value instanceof Date ? value : new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}-${String(parsed.getUTCDate()).padStart(2, '0')}`
}

function formatDateSpanishLong(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const calendarDate = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(raw)
  const parsed = calendarDate ? null : new Date(raw)
  if (!calendarDate && Number.isNaN(parsed.getTime())) return raw
  const year = calendarDate ? calendarDate[1] : String(parsed.getUTCFullYear())
  const month = calendarDate ? Number(calendarDate[2]) : parsed.getUTCMonth() + 1
  const day = calendarDate ? calendarDate[3] : String(parsed.getUTCDate()).padStart(2, '0')
  const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${day} de ${months[month - 1]} de ${year}`
}

function formatTableCellValue(key, value) {
  if (/^(fecha|apertura|cierre)$/i.test(String(key))) return formatDateOnlyYmd(value)
  if (/fecha|apertura|cierre/i.test(String(key))) return formatDateYmd(value)
  return value
}

function formatDeclarationDate(value) {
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

function alertLevelClass(value) {
  const level = String(value ?? '').trim().toLowerCase()
  if (level.includes('rojo')) return 'alert-level-red'
  if (level.includes('naranja')) return 'alert-level-orange'
  if (level.includes('amarillo')) return 'alert-level-yellow'
  if (level.includes('verde')) return 'alert-level-green'
  if (level.includes('azul')) return 'alert-level-blue'
  return ''
}

function emergencyStateClass(value) {
  const state = String(value ?? '').trim().toLowerCase()
  if (state.includes('no vigente')) return 'emergency-state-not-current'
  if (state.includes('vigente')) return 'emergency-state-current'
  return ''
}

function splitReportLines(value) {
  return String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

function formatAffectationLine(value) {
  const [label, ...amountParts] = String(value ?? '').split('=')
  if (!amountParts.length) return String(value ?? '').trim()
  const amount = amountParts.join('=').trim()
  return `${amount} ${label.trim()}`
}

const GOVERNMENT_LEVEL_ORDER = new Map([
  ['nacional', 0],
  ['regional', 1],
  ['provincial', 2],
  ['cantonal', 3],
])

function sortByGovernmentLevel(rows) {
  return [...rows].sort((left, right) => {
    const leftLevel = String(left?.Ambito ?? '').trim().toLowerCase()
    const rightLevel = String(right?.Ambito ?? '').trim().toLowerCase()
    const levelDifference = (GOVERNMENT_LEVEL_ORDER.get(leftLevel) ?? 4) - (GOVERNMENT_LEVEL_ORDER.get(rightLevel) ?? 4)
    if (levelDifference !== 0) return levelDifference
    return String(left?.FechaInicio ?? '').localeCompare(String(right?.FechaInicio ?? ''), 'es')
  })
}

function declarationsByGovernmentLevel(rows, level) {
  const normalizedLevel = String(level).toLowerCase()
  return rows.filter((row) => String(row?.Ambito ?? row?.Ámbito ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .includes(normalizedLevel))
}

function toDateTimeInputValue(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

function subtractDaysFromDateTimeInput(value, days) {
  const date = parseDateInput(value)
  if (!date) return ''
  date.setDate(date.getDate() - days)
  return toDateTimeInputValue(date)
}

function parseDateInput(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(value || ''))
  if (!match) return null
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0))
}

function formatDateLong(value) {
  const date = parseDateInput(value)
  return date ? date.toLocaleString('es-EC', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }) : String(value || '')
}

function formatDateNumeric(value) {
  const date = parseDateInput(value)
  return date ? date.toLocaleString('es-EC', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }) : String(value || '')
}

function EventsPeopleChart({ title, rows, horizontalLabels = false }) {
  if (!rows.length) return null

  const width = Math.max(920, rows.length * 54 + 170)
  const height = horizontalLabels ? 525 : 590
  const plot = { left: 66, top: 66, right: width - 82, bottom: 420 }
  const plotWidth = plot.right - plot.left
  const plotHeight = plot.bottom - plot.top
  const maxEvents = Math.max(1, ...rows.map((row) => n(row.events)))
  const maxPeople = Math.max(1, ...rows.map((row) => n(row.people)))
  const slot = plotWidth / rows.length
  const barWidth = Math.min(84, Math.max(22, slot * 0.72))
  const points = rows.map((row, index) => ({
    x: plot.left + slot * index + slot / 2,
    y: plot.bottom - n(row.people) / maxPeople * plotHeight,
  }))
  const linePoints = points.map((point) => `${point.x},${point.y}`).join(' ')
  const ticks = [0, 1, 2, 3, 4]

  return (
    <div className="events-people-chart-wrap">
      <svg
        className="events-people-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
      >
        <title>{title}</title>
        <text className="chart-main-title" x={width / 2} y="30" textAnchor="middle">{title}</text>

        {ticks.map((tick) => {
          const y = plot.bottom - plotHeight * tick / 4
          return (
            <g key={`tick-${tick}`}>
              <line className="chart-grid-line" x1={plot.left} y1={y} x2={plot.right} y2={y} />
              <text className="chart-axis-label" x={plot.left - 10} y={y + 4} textAnchor="end">
                {formatInt(maxEvents * tick / 4)}
              </text>
              <text className="chart-axis-label" x={plot.right + 10} y={y + 4} textAnchor="start">
                {formatInt(maxPeople * tick / 4)}
              </text>
            </g>
          )
        })}

        {rows.map((row, index) => {
          const x = plot.left + slot * index + slot / 2
          const barHeight = n(row.events) / maxEvents * plotHeight
          return (
            <g key={`bar-${row.label}-${index}`}>
              <rect className="chart-event-bar" x={x - barWidth / 2} y={plot.bottom - barHeight} width={barWidth} height={barHeight} />
              <text className="chart-bar-value" x={x} y={Math.max(plot.top + 12, plot.bottom - barHeight - 7)} textAnchor="middle">
                {formatInt(row.events)}
              </text>
              {horizontalLabels ? (
                <text className="chart-category-label chart-category-label-horizontal" x={x} y={plot.bottom + 34} textAnchor="middle">
                  {row.label}
                </text>
              ) : (
                <text
                  className="chart-category-label"
                  transform={`translate(${x + 3} ${plot.bottom + 43}) rotate(-58)`}
                  textAnchor="end"
                >
                  {row.label}
                </text>
              )}
            </g>
          )
        })}

        <polyline className="chart-people-line" points={linePoints} />
        {points.map((point, index) => {
          const label = formatInt(rows[index].people)
          const labelWidth = Math.max(26, label.length * 8.5 + 16)
          const eventBarHeight = n(rows[index].events) / maxEvents * plotHeight
          const eventValueY = Math.max(plot.top + 12, plot.bottom - eventBarHeight - 7)
          let labelX = point.x
          let labelY = Math.min(plot.bottom + 28, point.y + 28)
          const labelsMayOverlap = Math.abs(labelY - eventValueY) < 40
          if (labelsMayOverlap) {
            const sideGap = 9
            const rightLabelX = point.x + sideGap + labelWidth / 2
            const leftLabelX = point.x - sideGap - labelWidth / 2
            labelX = rightLabelX + labelWidth / 2 <= plot.right ? rightLabelX : leftLabelX
            labelY = Math.min(plot.bottom + 5, Math.max(plot.top + 20, point.y + 5))
          }
          return (
            <g key={`point-${rows[index].label}-${index}`}>
              <circle className="chart-people-point" cx={point.x} cy={point.y} r="5" />
              <rect className="chart-people-label-bg" x={labelX - labelWidth / 2} y={labelY - 20} width={labelWidth} height="28" rx="2" />
              <text className="chart-people-value" x={labelX} y={labelY} textAnchor="middle">{label}</text>
            </g>
          )
        })}

        <g className="chart-legend" transform={`translate(${width / 2 - 175} ${horizontalLabels ? 500 : 558})`}>
          <rect className="chart-event-bar" x="0" y="-11" width="26" height="12" />
          <text x="36" y="0">Nro. de eventos</text>
          <line className="chart-people-line" x1="205" y1="-5" x2="245" y2="-5" />
          <text x="255" y="0">Personas Impactadas</text>
        </g>
      </svg>
    </div>
  )
}

function WaterBodiesContent({ overflowedRows, risingRows }) {
  const renderTable = (rows, kind, title) => (
    rows.length > 0 && (
      <div className={`water-table-block ${kind}`}>
        <div className="water-table-actions">
          <button
            type="button"
            className="excel-export-button water-table-excel-button"
            onClick={() => downloadExcelXml(
              kind === 'overflowed' ? 'cuerpos_hidricos_desbordados.xml' : 'cuerpos_hidricos_tendencia_subir.xml',
              kind === 'overflowed' ? 'CuerposDesbordados' : 'CuerposTendencia',
              WATER_BODY_COLS,
              rows.map((row) => ({ ...row, FechaNovedad: formatDateSpanishLong(row.FechaNovedad) }))
            )}
          >
            Descargar Excel
          </button>
        </div>
        <div className="water-table-title">{formatInt(rows.length)} {title}</div>
        <div className="table-wrap">
          <table>
            <thead><tr>{WATER_BODY_COLS.map(([, label]) => <th key={`${kind}-${label}`}>{label}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => (
              <tr key={`${kind}-${rowIndex}`}>
                {WATER_BODY_COLS.map(([key]) => <td key={`${kind}-${rowIndex}-${key}`}>{key === 'FechaNovedad' ? formatDateSpanishLong(row[key]) : (formatTableCellValue(key, row[key]) ?? '')}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    )
  )

  return (
    <div className="water-bodies-section">
      <h3>ESTADO DE CUERPOS DE AGUA</h3>
      <p>
        Al cierre de este informe, las Unidades de Monitoreo de la SNGR han identificado:{' '}
        <strong>{formatInt(overflowedRows.length)} cuerpos hídricos desbordados</strong> y{' '}
        <strong>{formatInt(risingRows.length)} cuerpos hídricos con tendencia a subir de nivel.</strong>
      </p>
      {renderTable(overflowedRows, 'overflowed', 'CUERPOS HÍDRICOS DESBORDADOS')}
      {renderTable(risingRows, 'rising', 'CUERPOS HÍDRICOS CON TENDENCIA A SUBIR DE NIVEL')}
    </div>
  )
}

function WaterBodiesHtmlReport({ overflowedRows, risingRows }) {
  return (
    <section className="preview water-bodies-preview">
      <WaterBodiesContent overflowedRows={overflowedRows} risingRows={risingRows} />
    </section>
  )
}

function formatWhatsAppCutoff(value) {
  const raw = String(value || '').trim()
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (!match) return raw
  const [, year, month, day, hours, minutes] = match
  return `${day}/${month}/${year} – ${hours}h${minutes}`
}

function whatsappWaterSection(rows, emoji, title) {
  const grouped = new Map()
  rows.forEach((row) => {
    const province = String(row?.Provincia || 'Sin provincia').trim()
    if (!grouped.has(province)) grouped.set(province, [])
    grouped.get(province).push(row)
  })

  const lines = [`${emoji} *${String(rows.length).padStart(2, '0')} ${title}*`]
  grouped.forEach((provinceRows, province) => {
    lines.push('', `*${province}*`)
    provinceRows.forEach((row) => {
      const location = [row?.Canton, row?.Parroquia, row?.Sector]
        .map((part) => String(part || '').trim())
        .filter(Boolean)
        .join('/')
      const waterBody = String(row?.CuerpoHidrico || 'Sin nombre registrado').trim()
      lines.push(`• ${location} - *${waterBody}*`)
    })
  })
  return lines.join('\n')
}

function buildWaterBodiesWhatsAppMessage(overflowedRows, risingRows, cutoff, author) {
  return [
    '*MONITOREO DE AMENAZAS – CUERPOS HÍDRICOS*',
    '*LOCALIZACIÓN: Nacional*',
    `FECHA Y HORA DE MONITOREO (CORTE): *${formatWhatsAppCutoff(cutoff)}*`,
    '',
    whatsappWaterSection(overflowedRows, '🔴', 'CUERPOS HÍDRICOS DESBORDADOS'),
    '',
    whatsappWaterSection(risingRows, '🟠', 'CUERPOS HÍDRICOS CON TENDENCIA A AUMENTAR DE NIVEL'),
    '',
    `ELABORADO POR: ${String(author || '').trim() || 'Pendiente de ingresar'} - SNGR /Dirección de Monitoreo`,
  ].join('\n')
}

function ProvinceMultiSelect({ value, onChange, disabled = false }) {
  const detailsRef = useRef(null)
  const selected = Array.isArray(value) ? value : []
  const selectedSet = new Set(selected)
  const summary = selected.length === 0
    ? 'Todas las provincias'
    : selected.length <= 2
      ? selected.join(', ')
      : `${selected.length} provincias seleccionadas`

  const toggleProvince = (province) => {
    onChange(selectedSet.has(province)
      ? selected.filter((item) => item !== province)
      : [...selected, province])
  }

  useEffect(() => {
    const closeOnOutsideClick = (event) => {
      if (!detailsRef.current?.contains(event.target)) detailsRef.current?.removeAttribute('open')
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') detailsRef.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  return (
    <div className="province-multiselect-field">
      <span className="province-multiselect-label">Provincias</span>
      <details
        ref={detailsRef}
        className={`province-multiselect${disabled ? ' disabled' : ''}`}
        onClick={(event) => {
          if (disabled) event.preventDefault()
        }}
      >
        <summary aria-label={`Provincias: ${summary}`}>
          <span className="province-multiselect-summary">{summary}</span>
          {selected.length > 0 && <span className="province-multiselect-count">{selected.length}</span>}
          <span className="province-multiselect-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div className="province-multiselect-menu" role="group" aria-label="Seleccionar provincias">
          <label className="province-checkbox-option all-provinces-option">
            <input
              type="checkbox"
              checked={selected.length === 0}
              onChange={() => onChange([])}
            />
            <span>Todas las provincias</span>
          </label>
          <div className="province-multiselect-divider" />
          {[...ECUADOR_PROVINCES]
            .sort((left, right) => left.name.localeCompare(right.name, 'es'))
            .map((province) => (
              <label className="province-checkbox-option" key={province.name}>
                <input
                  type="checkbox"
                  checked={selectedSet.has(province.name)}
                  onChange={() => toggleProvince(province.name)}
                />
                <span>{province.name}</span>
              </label>
            ))}
        </div>
      </details>
    </div>
  )
}

// Multiselector de parroquias del SITREP cantonal. options = [{ ParroquiaID, Parroquia }],
// value = IDs elegidos (texto); por defecto vienen todas las del cantón.
function ParishMultiSelect({ options, value, onChange, disabled = false }) {
  const detailsRef = useRef(null)
  const selected = Array.isArray(value) ? value : []
  const selectedSet = new Set(selected)
  const allIds = options.map((parish) => String(parish.ParroquiaID))
  const allSelected = options.length > 0 && selected.length >= options.length
  const selectedNames = options.filter((parish) => selectedSet.has(String(parish.ParroquiaID))).map((parish) => parish.Parroquia)
  const summary = !options.length
    ? 'Seleccione un cantón'
    : allSelected
      ? 'Todas las parroquias'
      : selected.length === 0
        ? 'Ninguna parroquia seleccionada'
        : selected.length <= 2
          ? selectedNames.join(', ')
          : `${selected.length} de ${options.length} parroquias`

  const toggleParish = (parishId) => {
    onChange(selectedSet.has(parishId)
      ? selected.filter((item) => item !== parishId)
      : allIds.filter((item) => item === parishId || selectedSet.has(item)))
  }

  useEffect(() => {
    const closeOnOutsideClick = (event) => {
      if (!detailsRef.current?.contains(event.target)) detailsRef.current?.removeAttribute('open')
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') detailsRef.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  const isDisabled = disabled || !options.length
  return (
    <div className="province-multiselect-field">
      <span className="province-multiselect-label">Parroquias</span>
      <details
        ref={detailsRef}
        className={`province-multiselect${isDisabled ? ' disabled' : ''}`}
        onClick={(event) => {
          if (isDisabled) event.preventDefault()
        }}
      >
        <summary aria-label={`Parroquias: ${summary}`}>
          <span className="province-multiselect-summary">{summary}</span>
          {options.length > 0 && !allSelected && <span className="province-multiselect-count">{selected.length}</span>}
          <span className="province-multiselect-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div className="province-multiselect-menu" role="group" aria-label="Seleccionar parroquias">
          <label className="province-checkbox-option all-provinces-option">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => onChange(allSelected ? [] : allIds)}
            />
            <span>Todas las parroquias</span>
          </label>
          <div className="province-multiselect-divider" />
          {options.map((parish) => (
            <label className="province-checkbox-option" key={parish.ParroquiaID}>
              <input
                type="checkbox"
                checked={selectedSet.has(String(parish.ParroquiaID))}
                onChange={() => toggleParish(String(parish.ParroquiaID))}
              />
              <span>{parish.Parroquia}</span>
            </label>
          ))}
        </div>
      </details>
    </div>
  )
}

// El "Reporte por horas" no está disponible para el rol usuario; sí para
// administradores y las cuentas admin / administrador.
function canGenerateReport24h(user) {
  if (!user) return true
  const username = String(user.nombre_usuario ?? '').trim().toLowerCase()
  return user.rol === 'administrador' || ['admin', 'administrador'].includes(username)
}

// Carga del boletín PDF del INAMHI en la Consulta de Eventos (oculta por ahora).
const SHOW_HYDRO_PDF_UPLOAD = false

// Tipo de usuario: el nacional (y el administrador) genera el SITREP nacional y
// el provincial; el usuario provincial solo genera el provincial.
// Los bonos no se muestran en las tablas de asistencia humanitaria, así que
// "Total Bienes" (que en la base los incluye) se recalcula sin ellos.
function withoutBonos(items) {
  return (items || []).map((row) => {
    const bonos = Object.keys(row || {}).filter((key) => /bono/i.test(key)).reduce((total, key) => total + n(row[key]), 0)
    return bonos && row?.['Total Bienes'] !== undefined ? { ...row, 'Total Bienes': n(row['Total Bienes']) - bonos } : row
  })
}
const EMPTY_OTROS_DETALLE = { sngr: '', sndgird: '' }
const EMPTY_BONOS = { items: [], detalle: '' }
const EMPTY_LIST = []

function sitrepScopes(user) {
  if (!user || user.rol === 'administrador') return { national: true, provincial: true }
  return { national: user.tipo_usuario !== 'provincial', provincial: true }
}

function SitrepCantonalApp({ user = null, bulletinSelection = null, bulletinsVersion = 0, onReportTypeChange = () => {} }) {
  const allowReport24h = canGenerateReport24h(user)
  const allowedScopes = sitrepScopes(user)
  const maxSelectableDateTime = useMemo(() => toDateTimeInputValue(new Date()), [])
  const [tipo, setTipo] = useState('lluvias')
  const [selectedProvinces, setSelectedProvinces] = useState([])
  // Esta vista siempre es el SITREP cantonal; elegir otro reporte vuelve a App.jsx.
  const reportOutputType = 'sitrep-cantonal'
  const setReportOutputType = onReportTypeChange
  const [comparisonScope, setComparisonScope] = useState(allowedScopes.national ? 'national' : 'provincial')
  const isReport24h = reportOutputType === 'report-24h'
  const isComparison = reportOutputType === 'sitrep-comparison'
  const isCantonalSitrep = reportOutputType === 'sitrep-cantonal'
  const isSitrep = reportOutputType === 'sitrep-cantonal'
  // SITREP cantonal: provincia (select), cantón (select con el catálogo del backend)
  // y parroquias (multiselector; por defecto todas las del cantón).
  const [cantonCatalog, setCantonCatalog] = useState({ provinceId: '', items: [] })
  const [selectedCantonId, setSelectedCantonId] = useState('')
  const [parishCatalog, setParishCatalog] = useState({ key: '', items: [] })
  const selectedProvinceIdValue = selectedProvinceId(selectedProvinces)
  const cantonItems = cantonCatalog.provinceId === selectedProvinceIdValue ? cantonCatalog.items : EMPTY_LIST
  const selectedCanton = cantonItems.find((canton) => String(canton.CantonID) === String(selectedCantonId)) || null
  const selectedCantonName = selectedCanton?.Canton || ''
  const parishCatalogKey = selectedCanton ? `${selectedProvinceIdValue}:${selectedCanton.CantonID}` : ''
  const parishOptions = parishCatalog.key === parishCatalogKey ? parishCatalog.items : EMPTY_LIST
  // La selección queda ligada a la lista de parroquias; al cambiar de cantón
  // vuelve a "todas" sin necesidad de un efecto.
  const [parishSelection, setParishSelection] = useState({ options: null, ids: [] })
  const allParishIds = useMemo(() => parishOptions.map((parish) => String(parish.ParroquiaID)), [parishOptions])
  const selectedParishIds = parishSelection.options === parishOptions ? parishSelection.ids : allParishIds
  const setSelectedParishIds = useCallback((ids) => setParishSelection({ options: parishOptions, ids }), [parishOptions])
  // null = todas las parroquias (sin filtro).
  const selectedParishKeys = useMemo(() => {
    if (!parishOptions.length || selectedParishIds.length >= parishOptions.length) return null
    const chosen = parishOptions.filter((parish) => selectedParishIds.includes(String(parish.ParroquiaID)))
    return {
      size: chosen.length,
      ids: new Set(chosen.map((parish) => String(Number(parish.ParroquiaID)))),
      names: new Set(chosen.map((parish) => normalizeCantonName(parish.Parroquia))),
    }
  }, [parishOptions, selectedParishIds])
  // El resumen de COE cantonales se calcula sobre el único cantón del reporte.
  const cantonTotalOverride = { __cantonTotal: 1 }
  const [thematicReportType, setThematicReportType] = useState('water-bodies')
  const [sitrepNumber, setSitrepNumber] = useState('')
  const [highImpactEventCount, setHighImpactEventCount] = useState('')
  const [waterReportNumber, setWaterReportNumber] = useState('')
  const [waterReportAuthor, setWaterReportAuthor] = useState('')
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false)
  const [whatsAppCopyStatus, setWhatsAppCopyStatus] = useState('')
  // Nivel de afectación escrito por el analista; si queda vacío se calcula con la fórmula.
  const [affectationLevel, setAffectationLevel] = useState('')
  const [analystName, setAnalystName] = useState('')
  const [analystEmail, setAnalystEmail] = useState('')
  // Inicio del evento El Niño: fecha de inicio por defecto de los SITREP.
  const [desde, setDesde] = useState(EMERGENCY_START)
  const [hasta, setHasta] = useState(() => toDateTimeInputValue(new Date()))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [responseData, setResponseData] = useState(null)
  const [tipoLluviasItems, setTipoLluviasItems] = useState([])
  const [asistenciaItems, setAsistenciaItems] = useState([])
  const [dpaTotals, setDpaTotals] = useState(null)
  const [showRawJson, setShowRawJson] = useState(false)
  const [alojamientosItems, setAlojamientosItems] = useState([])
  const [alojamientosCerradosItems, setAlojamientosCerradosItems] = useState([])
  const [alojamientosImplementadosItems, setAlojamientosImplementadosItems] = useState([])
  const [asistenciaSNDGIRDItems, setAsistenciaSNDGIRDItems] = useState([])
  // Detalle de la categoría "Otros" (2do conjunto de los SP de asistencia humanitaria).
  const [asistenciaOtrosDetalle, setAsistenciaOtrosDetalle] = useState(EMPTY_OTROS_DETALLE)
  const [bonosData, setBonosData] = useState(EMPTY_BONOS)
  const [personasFalleciasItems, setpersonasFalleciasItems] = useState([])
  const [eventosMesItems, setEventosMesItems] = useState([])
  const [viasCategoriaItems, setViasCategoriaItems] = useState([])
  const [cuerposHidricosDesbordadosItems, setCuerposHidricosDesbordadosItems] = useState([])
  const [cuerposHidricosTendenciaItems, setCuerposHidricosTendenciaItems] = useState([])
  const [nivelesAlertaItems, setNivelesAlertaItems] = useState([])
  const [declaratoriasEmergenciaItems, setDeclaratoriasEmergenciaItems] = useState([])
  const [coeNacionalItems, setCoeNacionalItems] = useState([])
  const [coeProvincialItems, setCoeProvincialItems] = useState([])
  const [coeMunicipalItems, setCoeMunicipalItems] = useState([])
  const [copaeItems, setCopaeItems] = useState([])
  const [eventosAltoImpactoItems, setEventosAltoImpactoItems] = useState([])
  const [eventosDetalle2ProvincialItems, setEventosDetalle2ProvincialItems] = useState([])
  const [asistenciaEventoProvincialItems, setAsistenciaEventoProvincialItems] = useState([])
  const [hydrometeorology, setHydrometeorology] = useState(null)
  const [hydrometeorologyFile, setHydrometeorologyFile] = useState('')
  const [hydrometeorologyLoading, setHydrometeorologyLoading] = useState(false)
  const hydrometeorologyRequest = useRef(0)
  const [savedBulletins, setSavedBulletins] = useState([])
  const [savedBulletinId, setSavedBulletinId] = useState('')
  const [savedBulletinsStatus, setSavedBulletinsStatus] = useState('')
  const [comparisonPdf, setComparisonPdf] = useState(null)
  const [comparisonFileName, setComparisonFileName] = useState('')
  const [comparisonPdfLoading, setComparisonPdfLoading] = useState(false)
  const [comparisonPdfError, setComparisonPdfError] = useState('')
  const comparisonRequest = useRef(0)

  const buildApiUrl = useCallback((endpointPath, desdeOverride = null) => {
    const base = `${API_BASE_URL}${endpointPath}`
    const params = new URLSearchParams()
    if (PUBLIC_API_KEY) params.set('api_key', PUBLIC_API_KEY)
    const effectiveDesde = desdeOverride ?? desde
    if (effectiveDesde) params.set('desde', effectiveDesde)
    if (hasta) params.set('hasta', hasta)
    if (isCantonalSitrep) {
      const provinceId = selectedProvinceId(selectedProvinces)
      if (provinceId) params.set('ProvinciaID', String(Number(provinceId)))
      if (selectedCantonId) params.set('CantonID', String(selectedCantonId))
    }
    const query = params.toString()
    return query ? `${base}?${query}` : base
  }, [desde, hasta, isCantonalSitrep, selectedCantonId, selectedProvinces])
  const requestUrl = useMemo(() => buildApiUrl(
    isCantonalSitrep && tipo === 'lluvias' ? ENDPOINTS.lluviasProvincial : ENDPOINTS[tipo]
  ), [buildApiUrl, isCantonalSitrep, tipo])
  const buildHighImpactEventsUrl = useCallback(() => {
    const highImpactDesde = isSitrep
      ? subtractDaysFromDateTimeInput(hasta, 15)
      : null
    const url = buildApiUrl(ENDPOINTS.eventosAltoImpactoLluvias, highImpactDesde)
    const count = isCantonalSitrep
      ? (highImpactEventCount.trim() || '15')
      : selectedProvinces.length ? '' : (highImpactEventCount.trim() || (isReport24h ? '' : '15'))
    if (!count) return url
    const separator = url.includes('?') ? '&' : '?'
    return `${url}${separator}cantidad=${encodeURIComponent(count)}`
  }, [buildApiUrl, highImpactEventCount, hasta, isCantonalSitrep, isReport24h, isSitrep, selectedProvinces])
  const buildProvincialDetail2Url = useCallback(() => {
    const url = buildApiUrl(ENDPOINTS.detalle2SitrepProvincialLluvias)
    const separator = url.includes('?') ? '&' : '?'
    return `${url}${separator}cantidad=${encodeURIComponent(highImpactEventCount.trim() || '15')}`
  }, [buildApiUrl, highImpactEventCount])
  const buildProvincialAssistanceEventUrl = useCallback(() => {
    const url = buildApiUrl(ENDPOINTS.asistenciaEventoSitrepProvincialLluvias)
    const separator = url.includes('?') ? '&' : '?'
    return `${url}${separator}donante=SNGR`
  }, [buildApiUrl])
  const buildMonthlyEventsUrl = useCallback(() => {
    const url = buildApiUrl(ENDPOINTS.eventosLluviasTotalPorMes)
    if (isCantonalSitrep || selectedProvinces.length !== 1) return url
    const provinceId = selectedProvinceId(selectedProvinces)
    if (!provinceId) return url
    const separator = url.includes('?') ? '&' : '?'
    return `${url}${separator}ProvinciaID=${encodeURIComponent(provinceId)}`
  }, [buildApiUrl, isCantonalSitrep, selectedProvinces])
  const loadHighImpactActivities = useCallback(async (events) => {
    const eventIds = [...new Set(events.map((item) => item?.EventoAdversoID).filter((id) => Number(id) > 0))]
    const activitiesByEvent = new Map(await Promise.all(eventIds.map(async (eventId) => {
      const params = new URLSearchParams()
      if (PUBLIC_API_KEY) params.set('api_key', PUBLIC_API_KEY)
      if (isCantonalSitrep) {
        const provinceId = selectedProvinceId(selectedProvinces)
        if (provinceId) params.set('ProvinciaID', String(Number(provinceId)))
        if (selectedCantonId) params.set('CantonID', String(selectedCantonId))
      }
      const query = params.toString()
      const url = `${API_BASE_URL}${ENDPOINTS.actividadesEventoAltoImpactoLluvias}/${encodeURIComponent(eventId)}/actividades${query ? `?${query}` : ''}`
      const response = await fetch(url)
      const data = await response.json()
      if (!response.ok) throw new Error(data?.error || `Error consultando acciones de respuesta del evento ${eventId}`)
      return [String(eventId), Array.isArray(data?.items) ? data.items : []]
    })))
    return events.map((item) => ({
      ...item,
      Actividades: activitiesByEvent.get(String(item?.EventoAdversoID)) || [],
    }))
  }, [isCantonalSitrep, selectedCantonId, selectedProvinces])
  // Bonos del MTDH: SP nacional (por provincia) o provincial (por cantón).
  const loadBonos = useCallback(async () => {
    const response = await fetch(buildApiUrl(isCantonalSitrep ? ENDPOINTS.bonosLluviasProvincial : ENDPOINTS.bonosLluvias))
    const data = await response.json()
    if (!response.ok) throw new Error(data?.error || 'Error consultando bonos del MTDH')
    return {
      items: isCantonalSitrep
        ? filterRowsByParishes(data?.items || [], selectedParishKeys)
        : filterRowsForScope(data?.items, selectedProvinces, false),
      detalle: data?.detalleBonos || '',
    }
  }, [buildApiUrl, isCantonalSitrep, selectedParishKeys, selectedProvinces])
  const loadProvincialExtras = useCallback(async () => {
    if (!isCantonalSitrep) {
      return { detalle2Items: [], asistenciaEventoItems: [] }
    }
    const [detalle2Response, asistenciaEventoResponse] = await Promise.all([
      fetch(buildProvincialDetail2Url()),
      fetch(buildProvincialAssistanceEventUrl()),
    ])
    const [detalle2Data, asistenciaEventoData] = await Promise.all([
      detalle2Response.json(),
      asistenciaEventoResponse.json(),
    ])
    if (!detalle2Response.ok) {
      throw new Error(detalle2Data?.error || 'Error consultando Detalle2 del SITREP cantonal')
    }
    if (!asistenciaEventoResponse.ok) {
      throw new Error(asistenciaEventoData?.error || 'Error consultando asistencia por evento del SITREP cantonal')
    }
    return {
      detalle2Items: filterRowsByParishes(detalle2Data?.items, selectedParishKeys),
      asistenciaEventoItems: filterRowsByParishes(asistenciaEventoData?.items, selectedParishKeys),
    }
  }, [buildProvincialAssistanceEventUrl, buildProvincialDetail2Url, isCantonalSitrep, selectedParishKeys])
  const dateRangeValid = Boolean(desde && hasta && desde <= hasta)
  // Catálogos del SITREP cantonal: cantones de la provincia y parroquias del cantón.
  useEffect(() => {
    if (!selectedProvinceIdValue) return undefined
    let cancelled = false
    const params = new URLSearchParams({ ProvinciaID: String(Number(selectedProvinceIdValue)) })
    if (PUBLIC_API_KEY) params.set('api_key', PUBLIC_API_KEY)
    fetch(`${API_BASE_URL}${ENDPOINTS.cantonesCantonal}?${params}`)
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data?.error || 'Error consultando los cantones')
        if (!cancelled) setCantonCatalog({ provinceId: selectedProvinceIdValue, items: Array.isArray(data?.items) ? data.items : [] })
      })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [selectedProvinceIdValue])
  useEffect(() => {
    if (!parishCatalogKey) return undefined
    let cancelled = false
    const [provinceId, cantonId] = parishCatalogKey.split(':')
    const params = new URLSearchParams({ ProvinciaID: String(Number(provinceId)), CantonID: cantonId })
    if (PUBLIC_API_KEY) params.set('api_key', PUBLIC_API_KEY)
    fetch(`${API_BASE_URL}${ENDPOINTS.parroquiasCantonal}?${params}`)
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data?.error || 'Error consultando las parroquias')
        if (!cancelled) setParishCatalog({ key: parishCatalogKey, items: Array.isArray(data?.items) ? data.items : [] })
      })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [parishCatalogKey])

  const validateCantonalSelection = () => {
    if (!selectedCanton) throw new Error('Selecciona un cantón para generar el SITREP cantonal.')
    if (selectedParishKeys && !selectedParishKeys.size) {
      throw new Error('Selecciona al menos una parroquia para generar el SITREP cantonal.')
    }
  }

  const validateDateRange = () => {
    if (!desde || !hasta) throw new Error('Selecciona las fechas Desde y Hasta.')
    if (desde > hasta) throw new Error('La fecha Desde no puede ser posterior a la fecha Hasta.')
  }

  const validateHighImpactEventCount = () => {
    const count = highImpactEventCount.trim()
    if (count && (!/^\d+$/.test(count) || Number(count) < 1)) {
      throw new Error('Ingresa una cantidad de eventos de alto impacto mayor que cero.')
    }
  }

  const validateAnalystName = () => {
    if (!analystName.trim()) throw new Error('Ingresa el nombre y cargo del analista que elabora el SitRep.')
  }

  const onHydrometeorologyFile = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0] || null
    const requestId = hydrometeorologyRequest.current + 1
    hydrometeorologyRequest.current = requestId
    setHydrometeorology(null)
    setSavedBulletinId('')
    setHydrometeorologyFile(file?.name || '')
    setError('')
    if (!file) return
    setHydrometeorologyLoading(true)
    try {
      const result = await processHydrometeorologyPdf(file)
      if (hydrometeorologyRequest.current === requestId) setHydrometeorology(result)
    } catch (err) {
      if (hydrometeorologyRequest.current === requestId) {
        setHydrometeorologyFile('')
        setError(err.message)
        input.value = ''
      }
    } finally {
      if (hydrometeorologyRequest.current === requestId) setHydrometeorologyLoading(false)
    }
  }

  // Boletines del INAMHI ingresados a mano y guardados en la base de datos.
  // Todos los usuarios pueden elegirlos; solo el administrador los crea, edita o elimina.
  const bulletinRequest = (path, options = {}) => authRequest(path, { ...options, token: localStorage.getItem(AUTH_TOKEN_KEY) || '' })

  const loadSavedBulletins = useCallback(() => {
    return authRequest('/api/hydro-bulletins', { token: localStorage.getItem(AUTH_TOKEN_KEY) || '' })
      .then((data) => { setSavedBulletins(data.items || []); setSavedBulletinsStatus('') })
      .catch((err) => setSavedBulletinsStatus(`No se pudieron cargar los boletines guardados: ${err.message}`))
  }, [])

  useEffect(() => { loadSavedBulletins() }, [loadSavedBulletins])

  const applyManualBulletin = (draft, id) => {
    hydrometeorologyRequest.current += 1
    const normalized = normalizeManualBulletin(draft)
    try {
      localStorage.setItem(MANUAL_BULLETIN_STORAGE_KEY, JSON.stringify(normalized))
    } catch {
      // Si el navegador no tiene espacio, el boletín se usa igual en esta sesión.
    }
    setHydrometeorologyLoading(false)
    setHydrometeorologyFile('')
    setHydrometeorology(buildManualHydrometeorology(normalized, { filename: `Boletín guardado #${id}` }))
    setSavedBulletinId(String(id))
    setError('')
  }

  const onSelectSavedBulletin = async (id) => {
    if (!id) {
      setSavedBulletinId('')
      if (hydrometeorology?.format === 'manual') setHydrometeorology(null)
      return
    }
    setSavedBulletinsStatus('Cargando boletín...')
    try {
      const data = await bulletinRequest(`/api/hydro-bulletins/${id}`)
      applyManualBulletin(data.item.datos, id)
      setSavedBulletinsStatus('')
    } catch (err) {
      setSavedBulletinsStatus(`No se pudo cargar el boletín: ${err.message}`)
    }
  }

  // Si en "Boletines INAMHI" se edita o elimina un boletín, se actualiza la lista y,
  // si era el elegido, se vuelve a cargar (o se quita si ya no existe).
  useEffect(() => {
    if (!bulletinsVersion) return
    loadSavedBulletins()
    if (!savedBulletinId) return
    bulletinRequest(`/api/hydro-bulletins/${savedBulletinId}`)
      .then((data) => applyManualBulletin(data.item.datos, savedBulletinId))
      .catch(() => {
        setSavedBulletinId('')
        if (hydrometeorology?.format === 'manual') setHydrometeorology(null)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulletinsVersion])

  // Con "Usar en SITREP" en la página "Boletines INAMHI" se vuelve aquí con ese boletín elegido.
  useEffect(() => {
    if (!bulletinSelection?.id) return
    loadSavedBulletins().then(() => onSelectSavedBulletin(String(bulletinSelection.id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulletinSelection])

  const onComparisonPdfFile = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0] || null
    const requestId = comparisonRequest.current + 1
    comparisonRequest.current = requestId
    setComparisonPdf(null)
    setComparisonFileName(file?.name || '')
    setComparisonPdfError('')
    if (!file) return
    // Solo Word: la carga de PDF en el comparador está deshabilitada.
    if (!/\.docx$/i.test(file.name)) {
      setComparisonFileName('')
      setComparisonPdfError('Carga el SITREP anterior en Word (.docx).')
      input.value = ''
      return
    }
    setComparisonPdfLoading(true)
    try {
      const result = await extractSitrepFile(file)
      if (comparisonRequest.current === requestId) setComparisonPdf(result)
    } catch (err) {
      if (comparisonRequest.current === requestId) {
        setComparisonFileName('')
        setComparisonPdfError(err.message)
        input.value = ''
      }
    } finally {
      if (comparisonRequest.current === requestId) setComparisonPdfLoading(false)
    }
  }

  const items = useMemo(() => reconcileRoadKilometers(responseData?.items ?? []), [responseData])
  const reportEntityKey = isCantonalSitrep ? 'Parroquia' : 'Provincia'
  const reportEntityLabel = isCantonalSitrep ? 'Parroquia' : 'Provincia'
  const selectedProvinceName = selectedProvinces[0] || ''
  const analysisRows = tipo === 'lluvias' ? tipoLluviasItems : items
  const currentDetailCols = useMemo(() => {
    if (tipo !== 'lluvias') return buildDynamicCols(items)
    return DETAIL_COLS
      .map(([key, label]) => key === 'Provincia' ? [reportEntityKey, reportEntityLabel] : [key, label])
      .filter(([key]) => (
      ['__no__', reportEntityKey, 'NumeroEventos'].includes(key)
      || items.reduce((total, row) => total + n(row?.[key]), 0) !== 0
    ))
  }, [tipo, items, reportEntityKey, reportEntityLabel])
  const detailRows = useMemo(() => {
    const ordered = sortByPersonasImpactadasDesc(items)
    return ordered.map((row, idx) => ({ __no__: idx + 1, ...row }))
  }, [items])
  const provinceChartRows = useMemo(() => items
    .map((row) => ({
      label: isCantonalSitrep ? String(row?.Parroquia || '').trim() : provinceChartLabel(row?.Provincia),
      events: n(row?.NumeroEventos),
      people: n(row?.ImpactadasPersonas),
    }))
    .filter((row) => row.label && (row.events || row.people))
    .sort((a, b) => b.people - a.people || b.events - a.events), [items, isCantonalSitrep])
  const provinceImpactSummary = useMemo(() => buildProvinceImpactMap(isCantonalSitrep
    ? [{ Provincia: selectedProvinceName, ImpactadasPersonas: items.reduce((total, row) => total + n(row?.ImpactadasPersonas), 0) }]
    : items), [items, isCantonalSitrep, selectedProvinceName])
  const provincialCantonMap = useMemo(() => {
    if (!isCantonalSitrep || !selectedProvinceName) return null
    const cantons = provinceCantons(selectedProvinceName)
    const summary = buildCantonImpactMap(items)
    const project = cantonProjection(cantonMapBounds(cantons))
    return { cantons, summary, project }
  }, [isCantonalSitrep, items, selectedProvinceName])
  const detailMaxEvents = useMemo(() => Math.max(0, ...items.map((row) => n(row?.NumeroEventos))), [items])
  const tipoLluviasRowsOrdered = useMemo(() => sortByNumeroEventosDesc(tipoLluviasItems), [tipoLluviasItems])
  const section3Cols = useMemo(() => {
    if (tipo !== 'lluvias') return currentDetailCols
    const eventTypeColumns = TIPO_LLUVIAS_COLS
      .filter(([key]) => (
        ![reportEntityKey, 'NumeroEventos'].includes(key)
        && tipoLluviasRowsOrdered.reduce((total, row) => total + n(row?.[key]), 0) !== 0
      ))
      .sort(([leftKey], [rightKey]) => (
        tipoLluviasRowsOrdered.reduce((total, row) => total + n(row?.[rightKey]), 0)
        - tipoLluviasRowsOrdered.reduce((total, row) => total + n(row?.[leftKey]), 0)
      ))
    return [['__no__', 'No.'], [reportEntityKey, reportEntityLabel], ...eventTypeColumns, ['__total__', 'Total']]
  }, [tipo, currentDetailCols, tipoLluviasRowsOrdered, reportEntityKey, reportEntityLabel])
  const section3BaseRows = useMemo(() => (tipo === 'lluvias'
    ? tipoLluviasRowsOrdered.map((row, index) => ({ ...row, __no__: index + 1, __total__: n(row?.NumeroEventos) }))
    : detailRows), [tipo, tipoLluviasRowsOrdered, detailRows])
  const section3RowsWithTotals = useMemo(() => {
    if (tipo !== 'lluvias') return withTotalsRow(section3Cols, section3BaseRows)
    const totalEvents = section3BaseRows.reduce((total, row) => total + n(row?.NumeroEventos), 0)
    const totalRow = { __isTotal__: true, __no__: '', [reportEntityKey]: 'Total', __total__: totalEvents }
    const percentageRow = { __isPercentage__: true, __no__: '', [reportEntityKey]: 'Porcentaje', __total__: 100 }
    section3Cols.slice(2, -1).forEach(([key]) => {
      const eventTypeTotal = section3BaseRows.reduce((total, row) => total + n(row?.[key]), 0)
      totalRow[key] = eventTypeTotal
      percentageRow[key] = totalEvents ? eventTypeTotal / totalEvents * 100 : 0
    })
    return [...section3BaseRows, totalRow, percentageRow]
  }, [tipo, section3Cols, section3BaseRows, reportEntityKey])
  const section3MaxProvinceEvents = useMemo(() => Math.max(1, ...section3BaseRows.map((row) => n(row?.NumeroEventos))), [section3BaseRows])
  const section3MaxEventTypePercentage = useMemo(() => {
    const totalEvents = section3BaseRows.reduce((total, row) => total + n(row?.NumeroEventos), 0)
    const maximum = Math.max(0, ...section3Cols.slice(2, -1).map(([key]) => (
      section3BaseRows.reduce((total, row) => total + n(row?.[key]), 0)
    )))
    return totalEvents ? maximum / totalEvents * 100 : 0
  }, [section3Cols, section3BaseRows])
  const totalEventosAdversos = useMemo(
    () => {
      const fromSection3 = section3BaseRows.reduce((acc, row) => acc + n(row?.NumeroEventos), 0)
      if (fromSection3 > 0) return fromSection3
      return items.reduce((acc, row) => acc + n(row?.NumeroEventos), 0)
    },
    [section3BaseRows, items]
  )
  const section5RowsWithTotals = useMemo(() => withTotalsRow(currentDetailCols, detailRows), [currentDetailCols, detailRows])
  const puntosImportantes = useMemo(
    () => buildPuntosImportantes(items, analysisRows, tipo, dpaTotals, desde, hasta, reportEntityKey),
    [items, analysisRows, tipo, dpaTotals, desde, hasta, reportEntityKey]
  )
  const section4 = useMemo(
    () => tipo === 'lluvias'
      ? buildSection4(SECTION4_INDICATOR_COLS, detailRows, { onlyNonZero: true })
      : buildSection4(currentDetailCols, detailRows),
    [tipo, currentDetailCols, detailRows]
  )
  const section41ViasCategoria = useMemo(() => {
    // Sin "No definido": solo primer, segundo y tercer orden. El total es el km del SITREP.
    const kmTotal = roadKilometersTotal(items)
    const ordered = aggregateRoadCategories(viasCategoriaItems, kmTotal)
      .filter((row) => !isUndefinedRoadCategory(row.label))
      .map((row) => ({ categoria: row.label, kilometros: row.value }))

    const total = kmTotal
    return { rows: ordered, total }
  }, [viasCategoriaItems, items])
  const detalleAnalisis = useMemo(() => buildDetalleAnalisis(detailRows, reportEntityKey), [detailRows, reportEntityKey])
  const section43Rows = useMemo(() => {
    const sorted = [...eventosMesItems].sort((a, b) => {
      const rankA = MES_RANK.get(String(a?.mes || '').toLowerCase()) ?? Number.MAX_SAFE_INTEGER
      const rankB = MES_RANK.get(String(b?.mes || '').toLowerCase()) ?? Number.MAX_SAFE_INTEGER
      if (rankA !== rankB) return rankA - rankB
      return String(a?.mes || '').localeCompare(String(b?.mes || ''), 'es')
    })

    const totalEventos = sorted.reduce((acc, row) => acc + n(row?.eventos), 0)
    const totalImpactadas = sorted.reduce((acc, row) => acc + n(row?.personas_impactadas), 0)

    const rows = sorted.map((row) => {
      const eventos = n(row?.eventos)
      const personasImpactadas = n(row?.personas_impactadas)
      const pctEventos = totalEventos > 0 ? (eventos / totalEventos) * 100 : 0
      const pctPersonas = totalImpactadas > 0 ? (personasImpactadas / totalImpactadas) * 100 : 0

      return {
        mes: String(row?.mes || '').trim(),
        eventos,
        personas_impactadas: personasImpactadas,
        pct_eventos: pctEventos,
        pct_personas_impactadas: pctPersonas,
      }
    })

    return [
      ...rows,
      {
        __isTotal__: true,
        mes: 'Total',
        eventos: totalEventos,
        personas_impactadas: totalImpactadas,
        pct_eventos: rows.length ? 100 : 0,
        pct_personas_impactadas: rows.length ? 100 : 0,
      },
    ]
  }, [eventosMesItems])
  const monthlyChartRows = useMemo(() => section43Rows
    .filter((row) => !row.__isTotal__)
    .map((row) => ({ label: row.mes, events: row.eventos, people: row.personas_impactadas })), [section43Rows])
  const section43ColorMaximums = useMemo(() => {
    const rows = section43Rows.filter((row) => !row.__isTotal__)
    return {
      eventos: Math.max(0, ...rows.map((row) => n(row.pct_eventos))),
      personas: Math.max(0, ...rows.map((row) => n(row.pct_personas_impactadas))),
    }
  }, [section43Rows])
  const section43RowsForExport = useMemo(
    () =>
      section43Rows.map((row) => ({
        ...row,
        pct_eventos: formatPctText(row.pct_eventos),
        pct_personas_impactadas: formatPctText(row.pct_personas_impactadas),
      })),
    [section43Rows]
  )
  const section43Analisis = useMemo(() => {
    const baseRows = section43Rows.filter((row) => !row.__isTotal__)
    if (!baseRows.length) return 'No hay datos suficientes para la seccion mensual de eventos por lluvias.'

    const top = [...baseRows].sort((a, b) => b.pct_personas_impactadas - a.pct_personas_impactadas)[0]
    const pct = formatPctText(top.pct_personas_impactadas)
    return `Desde el ${formatDateNumeric(desde)} hasta el ${formatDateNumeric(hasta)}, el mayor impacto de personas se observa en ${top.mes} con ${pct}.`
  }, [section43Rows, desde, hasta])
  const section6Cols = useMemo(
    () =>
      buildDynamicCols(asistenciaItems, [
        ...(isCantonalSitrep ? ['Parroquia'] : ['Provincias', 'Provincia']),
        'Familias Beneficiadas',
        'Personas Beneficiadas',
        'Total Bienes',
      ])
        .filter(([key]) => !isCantonalSitrep || !['Provincias', 'Provincia', 'Canton', 'CantonID', 'ParroquiaID'].includes(key)),
    [asistenciaItems, isCantonalSitrep]
  )
  const section6Rows = useMemo(() => {
    const sorted = withoutBonos(asistenciaItems).sort((a, b) => n(b?.['Total Bienes']) - n(a?.['Total Bienes']))
    return sorted.map((row, idx) => ({ __no__: idx + 1, ...row }))
  }, [asistenciaItems])
  const section6ColsFiltered = useMemo(
    () =>
      section6Cols.filter(([key]) => {
        if (ASSISTANCE_HIDDEN_KEYS.has(key) || /bono/i.test(key)) return false
        if (key === '__no__') return true

        const values = section6Rows
          .map((row) => row?.[key])
          .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        const isNumeric = values.length > 0 && values.every((v) => Number.isFinite(Number(String(v).replace(',', '.'))))
        if (!isNumeric) return true

        const total = section6Rows.reduce((acc, row) => acc + n(row?.[key]), 0)
        return total !== 0
      }),
    [section6Cols, section6Rows]
  )
  const section6RowsWithTotals = useMemo(() => withTotalsRow(section6ColsFiltered, section6Rows), [section6ColsFiltered, section6Rows])
  const section6TotalGeneral = useMemo(
    () => section6Rows.reduce((acc, row) => acc + n(row?.['Total Bienes']), 0),
    [section6Rows]
  )
  const shouldShowSection6 = useMemo(() => section6Rows.length > 0 && section6TotalGeneral > 0, [section6Rows.length, section6TotalGeneral])
  const section5Rows = useMemo(() => {
    return alojamientosItems.map((row, idx) => ({
      __no__: idx + 1,
      ...row,
      ...(row?.Apertura !== undefined ? { Apertura: formatDateOnlyYmd(row.Apertura) } : {}),
    }))
  }, [alojamientosItems])
  const section5OrderedCols = useMemo(
    () =>
      buildDynamicCols(alojamientosItems, [
        'Provincia',
        'Canton',
        'Parroquia',
        'Tipo',
        'Nombre',
        'Apertura',
        'Familias',
        'Personas',
      ]).filter(([key]) => !/^(lat|lon|lng)/i.test(key)),
    [alojamientosItems]
  )
  const section5AlojRowsWithTotals = useMemo(
    () => withSelectedTotalsRow(section5OrderedCols, section5Rows, ['Familias', 'Personas']),
    [section5OrderedCols, section5Rows]
  )
  const shouldShowSection5 = useMemo(() => section5Rows.length > 0, [section5Rows.length])


  const section5RowsCerrados = useMemo(() => {
    return alojamientosCerradosItems.map((row, idx) => ({
      __no__: idx + 1,
      ...row,
      ...(row?.Apertura !== undefined ? { Apertura: formatDateOnlyYmd(row.Apertura) } : {}),
      ...(row?.Cierre !== undefined ? { Cierre: formatDateOnlyYmd(row.Cierre) } : {}),
    }))
  }, [alojamientosCerradosItems])


  const section5OrderedColsCerrados = useMemo(
    () =>
      buildDynamicCols(alojamientosCerradosItems, [
        'Provincia',
        'Canton',
        'Parroquia',
        'Tipo',
        'Nombre',
        'Apertura',
        'Cierre',
      ]),
    [alojamientosCerradosItems]
  )

  const section5AlojamientosCerradosRows = useMemo(() => withTotalsRow(section5OrderedColsCerrados, section5RowsCerrados), [section5OrderedColsCerrados, section5RowsCerrados])
  const shouldShowSection5Closed = useMemo(() => section5RowsCerrados.length > 0, [section5RowsCerrados.length])
  const section5RowsImplementados = useMemo(() => {
    return alojamientosImplementadosItems.map((row, idx) => ({
      __no__: idx + 1,
      ...row,
      ...(row?.fechaImplementacion !== undefined
        ? { fechaImplementacion: formatDateOnlyYmd(row.fechaImplementacion) }
        : {}),
    }))
  }, [alojamientosImplementadosItems])
  const section5OrderedColsImplementados = useMemo(
    () => buildDynamicCols(alojamientosImplementadosItems, [
      'Provincia',
      'Canton',
      'Parroquia',
      'Alojamiento',
      'fechaImplementacion',
    ]).map(([key, label]) => [key, {
      Canton: 'Cantón',
      Alojamiento: 'Alojamiento temporal',
      fechaImplementacion: 'Fecha de implementación',
    }[key] || label]),
    [alojamientosImplementadosItems]
  )
  const shouldShowSection5Implemented = section5RowsImplementados.length > 0
  const alojamientosAnalisis = useMemo(() => {
    const anioActual = new Date().getFullYear()
    const totalAbiertos = alojamientosItems.length
    const totalCerrados = alojamientosCerradosItems.length
    const totalActivados = totalAbiertos + totalCerrados
    return `En lo que va del ${anioActual} por lluvias se han activado ${formatInt(totalActivados)}, de los cuales ${formatInt(totalAbiertos)} se encuentra abiertos y ${formatInt(totalCerrados)} se encuentran cerrados.`
  }, [alojamientosItems, alojamientosCerradosItems])


  const sectionFallecidosRows = useMemo(() => {
    return personasFalleciasItems.map((row, idx) => ({
      __no__: idx + 1,
      ...Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [
        key,
        /fecha|apertura|cierre/i.test(key) ? formatDateOnlyYmd(value) : value,
      ])),
    }))
  }, [personasFalleciasItems])

  const sectionFallecidosOrderedCols = useMemo(
    () =>
      buildDynamicCols(personasFalleciasItems, [
        'Provincia',
        'Canton',
        'Parroquia',
        'Tipo',
        'Nombre',
        'Apertura',
        'Familias',
        'Personas',
      ]),
    [personasFalleciasItems]
  )
  const sectionFallecidosRowsWithTotals = useMemo(() => withTotalsRow(sectionFallecidosOrderedCols, sectionFallecidosRows), [sectionFallecidosOrderedCols, sectionFallecidosRows])
  const shouldShowSectionFallecidos = useMemo(() => sectionFallecidosRows.length > 0, [sectionFallecidosRows.length])


  const sectionFallecidosRowsCerrados = useMemo(() => {
    return alojamientosCerradosItems.map((row, idx) => ({ __no__: idx + 1, ...row }))
  }, [alojamientosCerradosItems])


  const sectionFallecidosOrderedColsCerrados = useMemo(
    () =>
      buildDynamicCols(alojamientosCerradosItems, [
        'Provincia',
        'Canton',
        'Parroquia',
        'Tipo',
        'Nombre',
        'Apertura',
        'Cierre',
      ]),
    [alojamientosCerradosItems]
  )

  const sectionFallecidosAlojamientosCerradosRows = useMemo(() => withTotalsRow(sectionFallecidosOrderedColsCerrados, sectionFallecidosRowsCerrados), [sectionFallecidosOrderedColsCerrados, sectionFallecidosRowsCerrados])
  const personasFalleciasAnalisis = useMemo(() => {
    const anioActual = new Date().getFullYear()
    const totalAbiertos = alojamientosItems.length
    const totalCerrados = alojamientosCerradosItems.length
    const totalActivados = totalAbiertos + totalCerrados
    return `En lo que va del ${anioActual} por lluvias se han activado ${formatInt(totalActivados)}, de los cuales ${formatInt(totalAbiertos)} se encuentra abiertos y ${formatInt(totalCerrados)} se encuentran cerrados.`
  }, [alojamientosItems, alojamientosCerradosItems])



  const section6SNDGIRDCols = useMemo(
    () =>
      buildDynamicCols(asistenciaSNDGIRDItems, [
        ...(isCantonalSitrep ? ['Parroquia'] : ['Provincias', 'Provincia']),
        'Familias Beneficiadas',
        'Personas Beneficiadas',
        'Total Bienes',
      ])
        .filter(([key]) => !isCantonalSitrep || !['Provincias', 'Provincia', 'Canton', 'CantonID', 'ParroquiaID'].includes(key)),
    [asistenciaSNDGIRDItems, isCantonalSitrep]
  )
  const section6SNDGIRDRows = useMemo(() => {
    const sorted = withoutBonos(asistenciaSNDGIRDItems).sort((a, b) => n(b?.['Total Bienes']) - n(a?.['Total Bienes']))
    return sorted.map((row, idx) => ({ __no__: idx + 1, ...row }))
  }, [asistenciaSNDGIRDItems])
  const section6SNDGIRDColsFiltered = useMemo(
    () =>
      section6SNDGIRDCols.filter(([key]) => {
        if (ASSISTANCE_HIDDEN_KEYS.has(key) || /bono/i.test(key)) return false
        if (key === '__no__') return true

        const values = section6SNDGIRDRows
          .map((row) => row?.[key])
          .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        const isNumeric = values.length > 0 && values.every((v) => Number.isFinite(Number(String(v).replace(',', '.'))))
        if (!isNumeric) return true

        const total = section6SNDGIRDRows.reduce((acc, row) => acc + n(row?.[key]), 0)
        return total !== 0
      }),
    [section6SNDGIRDCols, section6SNDGIRDRows]
  )
  const section6SNDGIRDRowsWithTotals = useMemo(() => withTotalsRow(section6SNDGIRDColsFiltered, section6SNDGIRDRows), [section6SNDGIRDColsFiltered, section6SNDGIRDRows])
  const section6SNDGIRDTotalGeneral = useMemo(
    () => section6SNDGIRDRows.reduce((acc, row) => acc + n(row?.['Total Bienes']), 0),
    [section6SNDGIRDRows]
  )
  const section6OtrosNote = otrosNote(asistenciaOtrosDetalle.sngr)
  const section6SNDGIRDOtrosNote = otrosNote(asistenciaOtrosDetalle.sndgird)
  const bonosTable = useMemo(() => buildCantonalBonosTable(bonosData.items), [bonosData.items])
  const bonosDetalleNote = cantonalBonosDetail(bonosData.detalle)
  const shouldShowSection6SNDGIRD = useMemo(() => section6SNDGIRDRows.length > 0 && section6SNDGIRDTotalGeneral > 0, [section6SNDGIRDRows.length, section6SNDGIRDTotalGeneral])
  const comparisonTables = useMemo(() => {
    const geographicLabels = isCantonalSitrep && selectedProvinceName
      ? provinceCantons(selectedProvinceName).map((canton) => canton.name)
      : ECUADOR_PROVINCES.map((province) => province.name)
    const normalizedLocations = new Set(geographicLabels.map((label) => String(label)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()))
    const assistanceLocation = (row) => {
      const candidates = isCantonalSitrep
        ? [row?.Canton]
        : [row?.Provincias, row?.Provincia]
      const matched = candidates.find((value) => normalizedLocations.has(String(value || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()))
      return String(matched || candidates.find((value) => String(value || '').trim()) || '').trim()
    }
    const sngrComparisonRows = section6Rows.map((row) => ({
      ...row,
      __comparisonLocation: assistanceLocation(row),
    }))
    const sndgirdComparisonRows = section6SNDGIRDRows.map((row) => ({
      ...row,
      __comparisonLocation: assistanceLocation(row),
    }))
    const makeTable = ({ id, number, title, aliases, columns, rows, rowKey = reportEntityKey, mode, headerOccurrence, sectionPageOccurrence, anchorToken, anchorOccurrence, supplementarySources, knownHeaders }) => ({
      id,
      knownHeaders,
      supplementarySources,
      number,
      title,
      mode,
      headerOccurrence,
      sectionPageOccurrence,
      anchorToken,
      anchorOccurrence,
      sectionAliases: aliases,
      rowKey,
      rowLabels: geographicLabels,
      displayColumns: columns.map(([key, label]) => ({ key, label })),
      columns: [...comparisonNumericColumns(columns, rows), comparisonColumn('__rowPresent', 'Registro')],
      rows: comparisonRows(rows, rowKey),
    })
    return [
      makeTable({
        id: 'eventos-adversos-resumen', number: '3', title: 'Eventos Adversos y Afectaciones - Resumen',
        aliases: ['Eventos Adversos y Afectaciones - Resumen'], columns: section3Cols, rows: section3BaseRows,
        // Todos los tipos de evento posibles: el PDF puede traer columnas que hoy no están.
        knownHeaders: tipo === 'lluvias'
          ? TIPO_LLUVIAS_COLS.filter(([key]) => !['Provincia', 'NumeroEventos'].includes(key)).map(([, label]) => label)
          : undefined,
      }),
      makeTable({
        id: 'detalle-afectaciones', number: '4.2', title: `Detalle de afectaciones por ${reportEntityLabel}`,
        aliases: ['Detalle de afectaciones por'], columns: currentDetailCols, rows: detailRows, mode: 'positioned',
      }),
      fallecidosComparisonTable(sectionFallecidosOrderedCols, sectionFallecidosRows),
      makeTable({
        id: 'asistencia-sngr', number: '6.1', title: 'Asistencia Humanitaria SNGR',
        aliases: ['la SNGR ha entregado a la población un total de'], columns: section6ColsFiltered, rows: sngrComparisonRows,
        rowKey: '__comparisonLocation',
        mode: 'positioned', sectionPageOccurrence: 'last',
        anchorToken: 'SNGR', anchorOccurrence: 'first',
      }),
      makeTable({
        id: 'asistencia-sndgird', number: '6.2', title: 'Asistencia Humanitaria SNDGIRD',
        aliases: ['El resto del SNDGIRD ha entregado a la población un total de'], columns: section6SNDGIRDColsFiltered, rows: sndgirdComparisonRows,
        rowKey: '__comparisonLocation',
        mode: 'positioned', headerOccurrence: 'last', sectionPageOccurrence: 'last',
        anchorToken: 'SNDGIRD', anchorOccurrence: 'last',
        // Los bonos de contingencia no están en la tabla SNDGIRD del PDF sino en la del MTDH.
        supplementarySources: [{
          sectionAliases: ['El MTDH ha entregado a la población un total de'],
          columnKeys: section6SNDGIRDColsFiltered
            .filter(([key, label]) => /bono/i.test(`${key} ${label}`))
            .map(([key]) => key),
        }],
      }),
    ]
  }, [
    currentDetailCols, detailRows, isCantonalSitrep, reportEntityKey, reportEntityLabel,
    section3BaseRows, section3Cols, section6ColsFiltered, section6Rows,
    section6SNDGIRDColsFiltered, section6SNDGIRDRows, sectionFallecidosOrderedCols,
    sectionFallecidosRows, selectedProvinceName, tipo,
  ])
  const comparisonResult = useMemo(
    () => (isComparison && comparisonPdf && responseData !== null
      ? compareSitrepTables(comparisonPdf, comparisonTables)
      : null),
    [comparisonPdf, comparisonTables, isComparison, responseData]
  )
  const comparisonCellMap = useMemo(() => new Map(
    (comparisonResult?.rows || []).map((row) => [`${row.tableId}|${row.rowKeyId}|${row.field}`, row])
  ), [comparisonResult])
  const cuerposHidricosDesbordadosRows = useMemo(
    () => cuerposHidricosDesbordadosItems.map((row, index) => ({
      __no__: index + 1,
      Provincia: row?.Provincia ?? '',
      Canton: row?.Canton ?? '',
      Parroquia: row?.Parroquia ?? '',
      Sector: row?.Sector ?? '',
      CuerpoHidrico: row?.CuerpoHidrico ?? '',
      FechaNovedad: row?.FechaNovedad ?? '',
    })),
    [cuerposHidricosDesbordadosItems]
  )
  const cuerposHidricosTendenciaRows = useMemo(
    () => cuerposHidricosTendenciaItems.map((row, index) => ({
      __no__: index + 1,
      Provincia: row?.Provincia ?? '',
      Canton: row?.Canton ?? '',
      Parroquia: row?.Parroquia ?? '',
      Sector: row?.Sector ?? '',
      CuerpoHidrico: row?.CuerpoHidrico ?? '',
      FechaNovedad: row?.FechaNovedad ?? '',
    })),
    [cuerposHidricosTendenciaItems]
  )
  const whatsAppWaterMessage = useMemo(
    () => buildWaterBodiesWhatsAppMessage(cuerposHidricosDesbordadosRows, cuerposHidricosTendenciaRows, hasta, waterReportAuthor),
    [cuerposHidricosDesbordadosRows, cuerposHidricosTendenciaRows, hasta, waterReportAuthor]
  )
  const shouldShowWaterBodies = cuerposHidricosDesbordadosItems.length > 0 || cuerposHidricosTendenciaItems.length > 0
  const orderedNivelesAlertaItems = useMemo(() => sortByGovernmentLevel(nivelesAlertaItems), [nivelesAlertaItems])
  const declaratoriasEmergenciaProvinciales = useMemo(
    () => declarationsByGovernmentLevel(declaratoriasEmergenciaItems, 'provinc'),
    [declaratoriasEmergenciaItems]
  )
  const declaratoriasEmergenciaCantonales = useMemo(
    () => declarationsByGovernmentLevel(declaratoriasEmergenciaItems, 'canton'),
    [declaratoriasEmergenciaItems]
  )
  const coeNacionalActivo = useMemo(() => uniqueActiveCoeRows(coeNacionalItems, ['TipoCOE'])[0] || null, [coeNacionalItems])
  const coeProvincialesActivos = useMemo(
    () => uniqueActiveCoeRows(coeProvincialItems, ['Provincia']).sort((left, right) => String(left?.Provincia || '').localeCompare(String(right?.Provincia || ''), 'es')),
    [coeProvincialItems]
  )
  const coeMunicipalesResumen = useMemo(() => {
    const summary = buildMunicipalCoeSummary(coeMunicipalItems)
    if (!isCantonalSitrep) return summary
    const row = summary.rows.find((item) => normalizeProvinceName(item.Provincia) === normalizeProvinceName(selectedProvinceName))
    return row ? {
      rows: [row],
      totalCantons: row.TotalCantones,
      totalActive: row.CantonesActivos,
      globalPercentage: row.PorcentajeActivacion,
    } : { rows: [], totalCantons: 0, totalActive: 0, globalPercentage: 0 }
  }, [coeMunicipalItems, isCantonalSitrep, selectedProvinceName])
  const coeCantonalesActivosDetalle = useMemo(
    () => uniqueActiveCoeRows(coeMunicipalItems, ['Provincia', 'Canton'])
      .sort((left, right) => String(left?.Canton || '').localeCompare(String(right?.Canton || ''), 'es')),
    [coeMunicipalItems]
  )
  const copaeActivos = useMemo(
    () => uniqueActiveCoeRows(copaeItems, ['Provincia', 'Canton', 'Parroquia']).sort((left, right) => String(left?.Provincia || '').localeCompare(String(right?.Provincia || ''), 'es')),
    [copaeItems]
  )
  const shouldShowCoeSection = Boolean(coeNacionalActivo || coeProvincialesActivos.length || coeMunicipalesResumen.totalActive || copaeActivos.length)
  const eventosAltoImpactoPorZona = useMemo(
    () => groupHighImpactEventsByZone(eventosAltoImpactoItems),
    [eventosAltoImpactoItems]
  )

  useEffect(() => {
    setResponseData(null)
    setTipoLluviasItems([])
    setAsistenciaItems([])
    setAsistenciaOtrosDetalle(EMPTY_OTROS_DETALLE)
    setBonosData(EMPTY_BONOS)
    setDpaTotals(null)
    setError('')
    setShowRawJson(false)
    setEventosMesItems([])
    setViasCategoriaItems([])
    setCuerposHidricosDesbordadosItems([])
    setCuerposHidricosTendenciaItems([])
    setNivelesAlertaItems([])
    setDeclaratoriasEmergenciaItems([])
    setCoeNacionalItems([])
    setCoeProvincialItems([])
    setCoeMunicipalItems([])
    setCopaeItems([])
    setEventosAltoImpactoItems([])
    setEventosDetalle2ProvincialItems([])
    setAsistenciaEventoProvincialItems([])
  }, [tipo, selectedProvinces, selectedCantonId, selectedParishKeys, reportOutputType, desde, hasta])

  const onConsultar = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError('')

    try {
      if (!PUBLIC_API_KEY) throw new Error('Falta VITE_PUBLIC_API_KEY en el frontend.')
      validateDateRange()
      if (isCantonalSitrep && selectedProvinces.length !== 1) {
        throw new Error('Selecciona una provincia para generar el SITREP cantonal.')
      }
      validateCantonalSelection()
      if (tipo === 'lluvias' && reportOutputType !== 'water-bodies') validateHighImpactEventCount()

      if (tipo === 'lluvias' && reportOutputType === 'water-bodies') {
        const cuerposHidricosDesbordadosUrl = buildApiUrl(ENDPOINTS.cuerposHidricosDesbordados)
        const cuerposHidricosTendenciaUrl = buildApiUrl(ENDPOINTS.cuerposHidricosTendencia)
        const [responseCuerposDesbordados, responseCuerposTendencia] = await Promise.all([
          fetch(cuerposHidricosDesbordadosUrl),
          fetch(cuerposHidricosTendenciaUrl),
        ])
        const [dataCuerposDesbordados, dataCuerposTendencia] = await Promise.all([
          responseCuerposDesbordados.json(),
          responseCuerposTendencia.json(),
        ])
        if (!responseCuerposDesbordados.ok) throw new Error(dataCuerposDesbordados?.error || 'Error consultando cuerpos hídricos desbordados')
        if (!responseCuerposTendencia.ok) throw new Error(dataCuerposTendencia?.error || 'Error consultando cuerpos hídricos con tendencia a aumentar')

        setResponseData(null)
        setTipoLluviasItems([])
        setAsistenciaItems([])
        setAsistenciaOtrosDetalle(EMPTY_OTROS_DETALLE)
        setBonosData(EMPTY_BONOS)
        setDpaTotals(null)
        setAlojamientosItems([])
        setAlojamientosCerradosItems([])
        setAlojamientosImplementadosItems([])
        setAsistenciaSNDGIRDItems([])
        setpersonasFalleciasItems([])
        setEventosMesItems([])
        setViasCategoriaItems([])
        setCuerposHidricosDesbordadosItems(filterRowsByProvinces(dataCuerposDesbordados?.items, selectedProvinces))
        setCuerposHidricosTendenciaItems(filterRowsByProvinces(dataCuerposTendencia?.items, selectedProvinces))
        setNivelesAlertaItems([])
        setDeclaratoriasEmergenciaItems([])
        setCoeNacionalItems([])
        setCoeProvincialItems([])
        setCoeMunicipalItems([])
        setCopaeItems([])
        setEventosAltoImpactoItems([])
      } else if (tipo === 'lluvias' && isReport24h) {
        const tipoLluviasUrl = buildApiUrl(ENDPOINTS.tipoLluvias)
        const dpaTotalsUrl = buildApiUrl(ENDPOINTS.lluviasTotalPorDpa)
        const eventosAltoImpactoUrl = buildHighImpactEventsUrl()
        const [responseMain, responseTipos, responseDpa, responseEventosAltoImpacto] = await Promise.all([
          fetch(requestUrl),
          fetch(tipoLluviasUrl),
          fetch(dpaTotalsUrl),
          fetch(eventosAltoImpactoUrl),
        ])
        const [dataMain, dataTipos, dataDpa, dataEventosAltoImpacto] = await Promise.all([
          responseMain.json(),
          responseTipos.json(),
          responseDpa.json(),
          responseEventosAltoImpacto.json(),
        ])
        if (!responseMain.ok) throw new Error(dataMain?.error || 'Error consultando eventos por lluvias')
        if (!responseTipos.ok) throw new Error(dataTipos?.error || 'Error consultando eventos por tipo de lluvias')
        if (!responseDpa.ok) throw new Error(dataDpa?.error || 'Error consultando totales DPA')
        if (!responseEventosAltoImpacto.ok) throw new Error(dataEventosAltoImpacto?.error || 'Error consultando eventos adversos de alto impacto')

        const scopedRows = (rows) => filterRowsForScope(rows, selectedProvinces, isCantonalSitrep)
        const filteredMainItems = scopedRows(dataMain?.items)
        const filteredHighImpactItems = scopedRows(dataEventosAltoImpacto?.items)
        const localHighImpactLimit = Number(highImpactEventCount.trim() || 0)
        const limitedHighImpactItems = localHighImpactLimit > 0
          ? filteredHighImpactItems.slice(0, localHighImpactLimit)
          : filteredHighImpactItems
        setResponseData(filterApiDataByProvinces(dataMain, selectedProvinces))
        setTipoLluviasItems(filterRowsByProvinces(dataTipos?.items, selectedProvinces))
        setAsistenciaItems([])
        setAsistenciaOtrosDetalle(EMPTY_OTROS_DETALLE)
        setBonosData(EMPTY_BONOS)
        setDpaTotals(selectedProvinces.length
          ? provincialDpaTotals(selectedProvinces, filteredMainItems, filteredHighImpactItems)
          : (dataDpa?.items || [])[0] || null)
        setAlojamientosItems([])
        setAlojamientosCerradosItems([])
        setAlojamientosImplementadosItems([])
        setAsistenciaSNDGIRDItems([])
        setpersonasFalleciasItems([])
        setEventosMesItems([])
        setViasCategoriaItems([])
        setCuerposHidricosDesbordadosItems([])
        setCuerposHidricosTendenciaItems([])
        setNivelesAlertaItems([])
        setDeclaratoriasEmergenciaItems([])
        setCoeNacionalItems([])
        setCoeProvincialItems([])
        setCoeMunicipalItems([])
        setCopaeItems([])
        setEventosAltoImpactoItems(await loadHighImpactActivities(limitedHighImpactItems))
      } else if (tipo === 'lluvias') {
        const tipoLluviasUrl = buildApiUrl(isCantonalSitrep
          ? ENDPOINTS.tipoLluviasProvincial
          : ENDPOINTS.tipoLluvias)
        const dpaTotalsUrl = buildApiUrl(ENDPOINTS.lluviasTotalPorDpa)
        const asistenciaUrl = buildApiUrl(ENDPOINTS.asistenciaHumanitariaLluvias)
        const alojamientosUrl = buildApiUrl(ENDPOINTS.alojamientosTemporalesLluvias)
        const alojamientosCerradosUrl = buildApiUrl(ENDPOINTS.alojamientosTemporalesCerradosLluvias)
        const alojamientosImplementadosUrl = buildApiUrl(ENDPOINTS.alojamientosTemporalesImplementadosLluvias)
        const asistenciaSNDGIRDUrl = buildApiUrl(ENDPOINTS.asistenciaHumanitariaLluviasSNDGIRD)
        const personasFallecidasUrl = buildApiUrl(ENDPOINTS.personasFallecidasLluvias)
        const eventosMesUrl = buildMonthlyEventsUrl()
        const viasCategoriaUrl = buildApiUrl(ENDPOINTS.getEventosporLluviasCategoria)
        const cuerposHidricosDesbordadosUrl = buildApiUrl(ENDPOINTS.cuerposHidricosDesbordados)
        const cuerposHidricosTendenciaUrl = buildApiUrl(ENDPOINTS.cuerposHidricosTendencia)
        const nivelesAlertaUrl = buildApiUrl(ENDPOINTS.nivelesAlertaLluvias)
        const declaratoriasEmergenciaUrl = buildApiUrl(ENDPOINTS.declaratoriasEmergenciaLluvias)
        const coeUrl = (tipoCoe) => `${buildApiUrl(ENDPOINTS.coesActivadosLluvias)}&tipo=${encodeURIComponent(tipoCoe)}`
        const eventosAltoImpactoUrl = buildHighImpactEventsUrl()

        const [responseMain, responseTipos, responseDpa, responseAsistencia, responseAlojamientos, responseAlojamientosCerrados, responseAlojamientosImplementados, responseAsistenciaSNDGIRD, responsePersonasFallecidas, responseEventosMes, responseViasCategoria, responseCuerposDesbordados, responseCuerposTendencia, responseNivelesAlerta, responseDeclaratoriasEmergencia, responseCoeNacional, responseCoeProvincial, responseCoeMunicipal, responseCopae, responseEventosAltoImpacto] = await Promise.all([
          fetch(requestUrl),
          fetch(tipoLluviasUrl),
          fetch(dpaTotalsUrl),
          fetch(asistenciaUrl),
          fetch(alojamientosUrl),
          fetch(alojamientosCerradosUrl),
          fetch(alojamientosImplementadosUrl),
          fetch(asistenciaSNDGIRDUrl),
          fetch(personasFallecidasUrl),
          fetch(eventosMesUrl),
          fetch(viasCategoriaUrl),
          fetch(cuerposHidricosDesbordadosUrl),
          fetch(cuerposHidricosTendenciaUrl),
          fetch(nivelesAlertaUrl),
          fetch(declaratoriasEmergenciaUrl),
          fetch(coeUrl('COE-N')),
          fetch(coeUrl('COE-P')),
          fetch(coeUrl('COE-M')),
          fetch(coeUrl('COE Parroquial')),
          fetch(eventosAltoImpactoUrl)

        ])
        const [dataMain, dataTipos, dataDpa, dataAsistencia, dataAlojamientos, dataAlojamientosCerrados, dataAlojamientosImplementados, dataAsistenciaSNDGIRD, dataPersonasFallecidas, dataEventosMes, dataViasCategoria, dataCuerposDesbordados, dataCuerposTendencia, dataNivelesAlerta, dataDeclaratoriasEmergencia, dataCoeNacional, dataCoeProvincial, dataCoeMunicipal, dataCopae, dataEventosAltoImpacto] = await Promise.all([
          responseMain.json(),
          responseTipos.json(),
          responseDpa.json(),
          responseAsistencia.json(),
          responseAlojamientos.json(),
          responseAlojamientosCerrados.json(),
          responseAlojamientosImplementados.json(),
          responseAsistenciaSNDGIRD.json(),
          responsePersonasFallecidas.json(),
          responseEventosMes.json(),
          responseViasCategoria.json(),
          responseCuerposDesbordados.json(),
          responseCuerposTendencia.json(),
          responseNivelesAlerta.json(),
          responseDeclaratoriasEmergencia.json(),
          responseCoeNacional.json(),
          responseCoeProvincial.json(),
          responseCoeMunicipal.json(),
          responseCopae.json(),
          responseEventosAltoImpacto.json()
        ])

        if (!responseMain.ok) throw new Error(dataMain?.error || 'Error consultando API')
        if (!responseTipos.ok) throw new Error(dataTipos?.error || 'Error consultando eventos por tipo de lluvias')
        if (!responseDpa.ok) throw new Error(dataDpa?.error || 'Error consultando totales DPA')
        if (!responseAsistencia.ok) throw new Error(dataAsistencia?.error || 'Error consultando asistencia humanitaria SNGR')
        if (!responseAlojamientos.ok) throw new Error(dataAlojamientos?.error || 'Error consultando alojamientos temporales')
        if (!responseAlojamientosCerrados.ok) throw new Error(dataAlojamientosCerrados?.error || 'Error consultando alojamientos temporales cerrados')
        if (!responseAlojamientosImplementados.ok) throw new Error(dataAlojamientosImplementados?.error || 'Error consultando alojamientos temporales implementados')
        if (!responseAsistenciaSNDGIRD.ok) throw new Error(dataAsistenciaSNDGIRD?.error || 'Error consultando asistencia humanitaria SNDGIRD')
        if (!responsePersonasFallecidas.ok) throw new Error(dataPersonasFallecidas?.error || 'Error consultando personas fallecidas por lluvias')
        if (!responseEventosMes.ok) throw new Error(dataEventosMes?.error || 'Error consultando eventos por lluvias total por mes')
        if (!responseViasCategoria.ok) throw new Error(dataViasCategoria?.error || 'Error consultando km de vias por categoria')
        if (!responseCuerposDesbordados.ok) throw new Error(dataCuerposDesbordados?.error || 'Error consultando cuerpos hidricos desbordados')
        if (!responseCuerposTendencia.ok) throw new Error(dataCuerposTendencia?.error || 'Error consultando cuerpos hidricos con tendencia a aumentar')
        if (!responseNivelesAlerta.ok) throw new Error(dataNivelesAlerta?.error || 'Error consultando declaratorias de niveles de alerta')
        if (!responseDeclaratoriasEmergencia.ok) throw new Error(dataDeclaratoriasEmergencia?.error || 'Error consultando declaratorias de emergencia')
        if (!responseCoeNacional.ok) throw new Error(dataCoeNacional?.error || 'Error consultando COE nacional')
        if (!responseCoeProvincial.ok) throw new Error(dataCoeProvincial?.error || 'Error consultando COE provinciales')
        if (!responseCoeMunicipal.ok) throw new Error(dataCoeMunicipal?.error || 'Error consultando COE cantonales')
        if (!responseCopae.ok) throw new Error(dataCopae?.error || 'Error consultando COE parroquiales')
        if (!responseEventosAltoImpacto.ok) throw new Error(dataEventosAltoImpacto?.error || 'Error consultando eventos adversos de alto impacto')

        const provincialExtras = await loadProvincialExtras()

        const scopedRows = (rows) => filterRowsByParishes(
          filterRowsForScope(rows, selectedProvinces, isCantonalSitrep),
          isCantonalSitrep ? selectedParishKeys : null
        )
        const filteredMainItems = scopedRows(dataMain?.items)
        const filteredHighImpactItems = scopedRows(dataEventosAltoImpacto?.items)
        const localHighImpactLimit = Number(highImpactEventCount.trim() || (isReport24h ? 0 : 15))
        setResponseData({ ...dataMain, items: filteredMainItems })
        setTipoLluviasItems(scopedRows(dataTipos?.items))
        setAsistenciaItems(scopedRows(dataAsistencia?.items))
        setDpaTotals(isCantonalSitrep
          ? (selectedParishKeys
            ? parishSubsetDpaTotals(filteredMainItems, filteredHighImpactItems)
            : (dataDpa?.items || [])[0] || null)
          : selectedProvinces.length
          ? provincialDpaTotals(selectedProvinces, filteredMainItems, filteredHighImpactItems)
          : (dataDpa?.items || [])[0] || null)
        setAlojamientosItems(scopedRows(dataAlojamientos?.items))
        setAlojamientosCerradosItems(scopedRows(dataAlojamientosCerrados?.items))
        setAlojamientosImplementadosItems(scopedRows(dataAlojamientosImplementados?.items))
        setAsistenciaSNDGIRDItems(scopedRows(dataAsistenciaSNDGIRD?.items))
        setAsistenciaOtrosDetalle({ sngr: dataAsistencia?.detalleOtros || '', sndgird: dataAsistenciaSNDGIRD?.detalleOtros || '' })
        setBonosData(await loadBonos())
        setpersonasFalleciasItems(scopedRows(dataPersonasFallecidas?.items))
        setEventosMesItems(selectedProvinces.length === 1
          ? (dataEventosMes?.items || [])
          : scopedRows(dataEventosMes?.items))
        setViasCategoriaItems(scopedRows(dataViasCategoria?.items))
        setCuerposHidricosDesbordadosItems(scopedRows(dataCuerposDesbordados?.items))
        setCuerposHidricosTendenciaItems(scopedRows(dataCuerposTendencia?.items))
        setNivelesAlertaItems(scopedRows(dataNivelesAlerta?.items))
        setDeclaratoriasEmergenciaItems(scopedRows(dataDeclaratoriasEmergencia?.items))
        setCoeNacionalItems(isCantonalSitrep ? [] : scopedRows(dataCoeNacional?.items))
        // En el SITREP provincial solo se muestra el COE de la provincia elegida.
        setCoeProvincialItems(scopedRows(dataCoeProvincial?.items).map((row) => (
          isCantonalSitrep ? { Provincia: selectedProvinceName, ...row } : row
        )))
        setCoeMunicipalItems(scopedRows(dataCoeMunicipal?.items).map((row) => (
          isCantonalSitrep ? { Provincia: selectedProvinceName, ...row, ...cantonTotalOverride } : row
        )))
        setCopaeItems(scopedRows(dataCopae?.items).map((row) => (
          isCantonalSitrep ? { Provincia: selectedProvinceName, ...row } : row
        )))
        const limitedHighImpactItems = localHighImpactLimit > 0
          ? filteredHighImpactItems.slice(0, localHighImpactLimit)
          : filteredHighImpactItems
        setEventosAltoImpactoItems(await loadHighImpactActivities(limitedHighImpactItems))
        setEventosDetalle2ProvincialItems(await loadHighImpactActivities(provincialExtras.detalle2Items))
        setAsistenciaEventoProvincialItems(provincialExtras.asistenciaEventoItems)
      } else {
        const response = await fetch(requestUrl)
        const data = await response.json()
        if (!response.ok) throw new Error(data?.error || 'Error consultando API')
        setResponseData(filterApiDataByProvinces(data, selectedProvinces))
        setTipoLluviasItems([])
        setAsistenciaItems([])
        setAsistenciaOtrosDetalle(EMPTY_OTROS_DETALLE)
        setBonosData(EMPTY_BONOS)
        setDpaTotals(null)
        setAlojamientosItems([])
        setAlojamientosCerradosItems([])
        setAlojamientosImplementadosItems([])
        setAsistenciaSNDGIRDItems([])
        setpersonasFalleciasItems([])
        setEventosMesItems([])
        setViasCategoriaItems([])
        setCuerposHidricosDesbordadosItems([])
        setCuerposHidricosTendenciaItems([])
        setNivelesAlertaItems([])
        setDeclaratoriasEmergenciaItems([])
        setCoeNacionalItems([])
        setCoeProvincialItems([])
        setCoeMunicipalItems([])
        setCopaeItems([])
        setEventosAltoImpactoItems([])
      }
    } catch (err) {
      setResponseData(null)
      setTipoLluviasItems([])
      setAsistenciaItems([])
      setAsistenciaOtrosDetalle(EMPTY_OTROS_DETALLE)
      setBonosData(EMPTY_BONOS)
      setDpaTotals(null)
      setAlojamientosItems([])
      setAlojamientosCerradosItems([])
      setAlojamientosImplementadosItems([])
      setAsistenciaSNDGIRDItems([])
      setpersonasFalleciasItems([])
      setEventosMesItems([])
      setViasCategoriaItems([])
      setCuerposHidricosDesbordadosItems([])
      setCuerposHidricosTendenciaItems([])
      setNivelesAlertaItems([])
      setDeclaratoriasEmergenciaItems([])
      setCoeNacionalItems([])
      setCoeProvincialItems([])
      setCoeMunicipalItems([])
      setCopaeItems([])
      setEventosAltoImpactoItems([])
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const onDescargarPrincipal = async (format = 'pdf') => {
    if (!items.length) {
      setError('Primero consulta datos para generar la descarga.')
      return
    }

    if (tipo !== 'lluvias') {
      downloadExcelXml(`detalle_${tipo}.xml`, 'DetalleConsulta', currentDetailCols, section5RowsWithTotals)
      return
    }

    if (format !== 'word' && !isReport24h && !hydrometeorology) {
      setError('Carga el boletín PDF del INAMHI o ingrésalo manualmente antes de generar el SITREP.')
      return
    }

    setLoading(true)
    setError('')
    try {
      if (!PUBLIC_API_KEY) throw new Error('Falta VITE_PUBLIC_API_KEY en el frontend.')
      validateDateRange()
      if (isCantonalSitrep && selectedProvinces.length !== 1) {
        throw new Error('Selecciona una provincia para generar el SITREP cantonal.')
      }
      validateCantonalSelection()
      validateHighImpactEventCount()
      if (!isReport24h) validateAnalystName()

      if (isReport24h) {
        const report24ImportantPoints = buildPuntosImportantes(
          items,
          tipoLluviasItems,
          'lluvias',
          dpaTotals,
          desde,
          hasta
        )
        const reportOptions = {
          items,
          tipoLluviasItems,
          dpaTotals,
          highImpactEvents: eventosAltoImpactoItems,
          startDate: desde,
          endDate: hasta,
          report24h: true,
          importantPointLines: [report24ImportantPoints.line1, report24ImportantPoints.line2],
        }
        if (format === 'word') await exportEventosLluviasWord(reportOptions)
        else await exportEventosLluviasPdf(reportOptions)
        return
      }

      const mainUrl = buildApiUrl(isCantonalSitrep
        ? ENDPOINTS.lluviasProvincial
        : ENDPOINTS.lluvias)
      const tipoLluviasUrl = buildApiUrl(isCantonalSitrep
        ? ENDPOINTS.tipoLluviasProvincial
        : ENDPOINTS.tipoLluvias)
      const dpaTotalsUrl = buildApiUrl(ENDPOINTS.lluviasTotalPorDpa)
      const asistenciaUrl = buildApiUrl(ENDPOINTS.asistenciaHumanitariaLluvias)
      const asistenciaSNDGIRDUrl = buildApiUrl(ENDPOINTS.asistenciaHumanitariaLluviasSNDGIRD)
      const alojamientosUrl = buildApiUrl(ENDPOINTS.alojamientosTemporalesLluvias)
      const alojamientosCerradosUrl = buildApiUrl(ENDPOINTS.alojamientosTemporalesCerradosLluvias)
      const alojamientosImplementadosUrl = buildApiUrl(ENDPOINTS.alojamientosTemporalesImplementadosLluvias)
      const personasFallecidasUrl = buildApiUrl(ENDPOINTS.personasFallecidasLluvias)
      const eventosMesUrl = buildMonthlyEventsUrl()
      const viasCategoriaUrl = buildApiUrl(ENDPOINTS.getEventosporLluviasCategoria)
      const cuerposHidricosDesbordadosUrl = buildApiUrl(ENDPOINTS.cuerposHidricosDesbordados)
      const cuerposHidricosTendenciaUrl = buildApiUrl(ENDPOINTS.cuerposHidricosTendencia)
      const nivelesAlertaUrl = buildApiUrl(ENDPOINTS.nivelesAlertaLluvias)
      const declaratoriasEmergenciaUrl = buildApiUrl(ENDPOINTS.declaratoriasEmergenciaLluvias)
      const coeUrl = (tipoCoe) => `${buildApiUrl(ENDPOINTS.coesActivadosLluvias)}&tipo=${encodeURIComponent(tipoCoe)}`
      const eventosAltoImpactoUrl = buildHighImpactEventsUrl()

      const [responseMain, responseTipos, responseDpa, responseAsistencia, responseAsistenciaSNDGIRD, responseAlojamientos, responseAlojamientosCerrados, responseAlojamientosImplementados, responsePersonasFallecidas, responseEventosMes, responseViasCategoria, responseCuerposDesbordados, responseCuerposTendencia, responseNivelesAlerta, responseDeclaratoriasEmergencia, responseCoeNacional, responseCoeProvincial, responseCoeMunicipal, responseCopae, responseEventosAltoImpacto] = await Promise.all([
        fetch(mainUrl),
        fetch(tipoLluviasUrl),
        fetch(dpaTotalsUrl),
        fetch(asistenciaUrl),
        fetch(asistenciaSNDGIRDUrl),
        fetch(alojamientosUrl),
        fetch(alojamientosCerradosUrl),
        fetch(alojamientosImplementadosUrl),
        fetch(personasFallecidasUrl),
        fetch(eventosMesUrl),
        fetch(viasCategoriaUrl),
        fetch(cuerposHidricosDesbordadosUrl),
        fetch(cuerposHidricosTendenciaUrl),
        fetch(nivelesAlertaUrl),
        fetch(declaratoriasEmergenciaUrl),
        fetch(coeUrl('COE-N')),
        fetch(coeUrl('COE-P')),
        fetch(coeUrl('COE-M')),
        fetch(coeUrl('COE Parroquial')),
        fetch(eventosAltoImpactoUrl)
      ])
      const [dataMain, dataTipos, dataDpa, dataAsistencia, dataAsistenciaSNDGIRD, dataAlojamientos, dataAlojamientosCerrados, dataAlojamientosImplementados, dataPersonasFallecidas, dataEventosMes, dataViasCategoria, dataCuerposDesbordados, dataCuerposTendencia, dataNivelesAlerta, dataDeclaratoriasEmergencia, dataCoeNacional, dataCoeProvincial, dataCoeMunicipal, dataCopae, dataEventosAltoImpacto] = await Promise.all([
        responseMain.json(),
        responseTipos.json(),
        responseDpa.json(),
        responseAsistencia.json(),
        responseAsistenciaSNDGIRD.json(),
        responseAlojamientos.json(),
        responseAlojamientosCerrados.json(),
        responseAlojamientosImplementados.json(),
        responsePersonasFallecidas.json(),
        responseEventosMes.json(),
        responseViasCategoria.json(),
        responseCuerposDesbordados.json(),
        responseCuerposTendencia.json(),
        responseNivelesAlerta.json(),
        responseDeclaratoriasEmergencia.json(),
        responseCoeNacional.json(),
        responseCoeProvincial.json(),
        responseCoeMunicipal.json(),
        responseCopae.json(),
        responseEventosAltoImpacto.json()
      ])
      if (!responseMain.ok) throw new Error(dataMain?.error || 'Error consultando eventos por lluvias')
      if (!responseTipos.ok) throw new Error(dataTipos?.error || 'Error consultando eventos por tipo de lluvias')
      if (!responseDpa.ok) throw new Error(dataDpa?.error || 'Error consultando totales DPA')
      if (!responseAsistencia.ok) throw new Error(dataAsistencia?.error || 'Error consultando asistencia humanitaria')
      if (!responseAsistenciaSNDGIRD.ok) throw new Error(dataAsistenciaSNDGIRD?.error || 'Error consultando asistencia humanitaria SNGR')
      if (!responseAlojamientos.ok) throw new Error(dataAlojamientos?.error || 'Error consultando alojamientos temporales')
      if (!responseAlojamientosCerrados.ok) throw new Error(dataAlojamientosCerrados?.error || 'Error consultando alojamientos temporales cerrados')
      if (!responseAlojamientosImplementados.ok) throw new Error(dataAlojamientosImplementados?.error || 'Error consultando alojamientos temporales implementados')
      if (!responsePersonasFallecidas.ok) throw new Error(dataPersonasFallecidas?.error || 'Error consultando personas fallecidas por lluvias')
      if (!responseEventosMes.ok) throw new Error(dataEventosMes?.error || 'Error consultando eventos por lluvias total por mes')
      if (!responseViasCategoria.ok) throw new Error(dataViasCategoria?.error || 'Error consultando km de vías por categoría')

      if (!responseCuerposDesbordados.ok) throw new Error(dataCuerposDesbordados?.error || 'Error consultando cuerpos hidricos desbordados')
      if (!responseCuerposTendencia.ok) throw new Error(dataCuerposTendencia?.error || 'Error consultando cuerpos hidricos con tendencia a aumentar')
      if (!responseNivelesAlerta.ok) throw new Error(dataNivelesAlerta?.error || 'Error consultando declaratorias de niveles de alerta')
      if (!responseDeclaratoriasEmergencia.ok) throw new Error(dataDeclaratoriasEmergencia?.error || 'Error consultando declaratorias de emergencia')
      if (!responseCoeNacional.ok) throw new Error(dataCoeNacional?.error || 'Error consultando COE nacional')
      if (!responseCoeProvincial.ok) throw new Error(dataCoeProvincial?.error || 'Error consultando COE provinciales')
      if (!responseCoeMunicipal.ok) throw new Error(dataCoeMunicipal?.error || 'Error consultando COE cantonales')
      if (!responseCopae.ok) throw new Error(dataCopae?.error || 'Error consultando COE parroquiales')
      if (!responseEventosAltoImpacto.ok) throw new Error(dataEventosAltoImpacto?.error || 'Error consultando eventos adversos de alto impacto')

      const provincialExtras = await loadProvincialExtras()

      const filteredItems = (data) => filterRowsByParishes(
        filterRowsForScope(data?.items, selectedProvinces, isCantonalSitrep),
        isCantonalSitrep ? selectedParishKeys : null
      )
      const reportMainItems = reconcileRoadKilometers(filteredItems(dataMain))
      const reportTipoItems = filteredItems(dataTipos)
      const reportHighImpactItems = filteredItems(dataEventosAltoImpacto)
      const localHighImpactLimit = Number(highImpactEventCount.trim() || (isReport24h ? 0 : 15))
      const limitedHighImpactItems = localHighImpactLimit > 0
        ? reportHighImpactItems.slice(0, localHighImpactLimit)
        : reportHighImpactItems
      const enrichedHighImpactItems = await loadHighImpactActivities(limitedHighImpactItems)
      const enrichedDetalle2Items = await loadHighImpactActivities(provincialExtras.detalle2Items)
      const reportDpaTotals = isCantonalSitrep
        ? (selectedParishKeys
          ? parishSubsetDpaTotals(reportMainItems, reportHighImpactItems)
          : (dataDpa?.items || [])[0] || null)
        : selectedProvinces.length
        ? provincialDpaTotals(selectedProvinces, reportMainItems, reportHighImpactItems)
        : (dataDpa?.items || [])[0] || null
      const reportBonos = isReport24h ? EMPTY_BONOS : await loadBonos()
      const report24ImportantPoints = isReport24h
        ? buildPuntosImportantes(
          reportMainItems,
          reportTipoItems,
          'lluvias',
          reportDpaTotals,
          desde,
          hasta
        )
        : null
      // Manda el nivel escrito por el analista; la fórmula solo aplica si el campo está vacío.
      const typedAffectationLevel = String(affectationLevel ?? '').trim()
      if (!isReport24h && typedAffectationLevel && !/^[1-5]$/.test(typedAffectationLevel)) {
        throw new Error('El nivel de afectación debe ser un número entre 1 y 5, o dejarse vacío para calcularlo automáticamente.')
      }
      const calculatedAffectationLevel = typedAffectationLevel
        ? Number(typedAffectationLevel)
        : impactLevelNumber(reportMainItems.reduce((total, row) => total + n(row?.ImpactadasPersonas), 0))
      const reportOptions = {
        items: reportMainItems,
        tipoLluviasItems: reportTipoItems,
        asistenciaItems: filteredItems(dataAsistencia),
        asistenciaSNDGIRDItems: filteredItems(dataAsistenciaSNDGIRD),
        asistenciaOtrosDetalle: dataAsistencia?.detalleOtros || '',
        asistenciaSNDGIRDOtrosDetalle: dataAsistenciaSNDGIRD?.detalleOtros || '',
        bonosItems: reportBonos.items,
        bonosDetalle: reportBonos.detalle,
        alojamientosItems: filteredItems(dataAlojamientos),
        alojamientosCerradosItems: filteredItems(dataAlojamientosCerrados),
        alojamientosImplementadosItems: filteredItems(dataAlojamientosImplementados),
        eventosMesItems: selectedProvinces.length === 1
          ? (dataEventosMes?.items || [])
          : filteredItems(dataEventosMes),
        viasCategoriaItems: filteredItems(dataViasCategoria),
        waterBodiesOverflowed: filteredItems(dataCuerposDesbordados),
        waterBodiesRising: filteredItems(dataCuerposTendencia),
        alertDeclarations: filteredItems(dataNivelesAlerta),
        emergencyDeclarations: filteredItems(dataDeclaratoriasEmergencia),
        nationalCoeItems: isCantonalSitrep ? [] : filteredItems(dataCoeNacional),
        provincialCoeItems: filteredItems(dataCoeProvincial).map((row) => (
          isCantonalSitrep ? { Provincia: selectedProvinceName, ...row } : row
        )),
        municipalCoeItems: filteredItems(dataCoeMunicipal).map((row) => (
          isCantonalSitrep ? { Provincia: selectedProvinceName, ...row, ...cantonTotalOverride } : row
        )),
        parishCoeItems: filteredItems(dataCopae).map((row) => (
          isCantonalSitrep ? { Provincia: selectedProvinceName, ...row } : row
        )),
        highImpactEvents: enrichedHighImpactItems,
        provincialDetail2Items: enrichedDetalle2Items,
        provincialEventAssistanceItems: provincialExtras.asistenciaEventoItems,
        analystName: isReport24h ? '' : analystName.trim(),
        analystEmail: isReport24h ? '' : analystEmail.trim(),
        dpaTotals: reportDpaTotals,
        provinciaId: isReport24h ? null : selectedProvinces.join('-') || null,
        sitrepNumber: isReport24h ? null : sitrepNumber.trim() || null,
        affectationLevel: isReport24h ? null : calculatedAffectationLevel,
        personasFallecidasItems: filteredItems(dataPersonasFallecidas),
        startDate: desde,
        endDate: hasta,
        hydrometeorology: isReport24h ? null : hydrometeorology,
        report24h: isReport24h,
        reportScope: isCantonalSitrep ? 'cantonal' : 'national',
        provinceName: isCantonalSitrep ? selectedProvinceName : '',
        cantonName: selectedCantonName,
        importantPointLines: report24ImportantPoints
          ? [report24ImportantPoints.line1, report24ImportantPoints.line2]
          : null,
      }
      if (isCantonalSitrep) {
        if (format === 'word') await exportCantonalSitrepWord(reportOptions)
        else await exportCantonalSitrepPdf(reportOptions)
      } else if (format === 'word') await exportEventosLluviasWord(reportOptions)
      else await exportEventosLluviasPdf(reportOptions)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const onDescargarInfografia = async (format = 'pdf') => {
    if (tipo !== 'lluvias') {
      setError('La infografía está disponible para la consulta de eventos por lluvias.')
      return
    }
    if (!items.length) {
      setError('Primero consulta datos para generar la infografía.')
      return
    }
    if (!isReport24h && !hydrometeorology) {
      setError('Carga el boletín PDF del INAMHI o ingrésalo manualmente antes de generar la infografía.')
      return
    }

    setLoading(true)
    setError('')
    try {
      validateDateRange()
      const reportOptions = {
        items,
        tipoLluviasItems,
        asistenciaItems,
        asistenciaSNDGIRDItems,
        alojamientosItems,
        alojamientosImplementadosItems,
        dpaTotals,
        alertDeclarations: nivelesAlertaItems,
        emergencyDeclarations: declaratoriasEmergenciaItems,
        nationalCoeItems: coeNacionalItems,
        provincialCoeItems: coeProvincialItems,
        municipalCoeItems: coeMunicipalItems,
        parishCoeItems: copaeItems,
        highImpactEvents: eventosAltoImpactoItems,
        provincialDetail2Items: eventosDetalle2ProvincialItems,
        provincialEventAssistanceItems: asistenciaEventoProvincialItems,
        provinciaId: selectedProvinces.join('-') || null,
        sitrepNumber: sitrepNumber.trim() || null,
        startDate: desde,
        endDate: hasta,
        hydrometeorology: isReport24h ? null : hydrometeorology,
        report24h: isReport24h,
        reportScope: isCantonalSitrep ? 'cantonal' : 'national',
        provinceName: isCantonalSitrep ? selectedProvinceName : '',
        cantonName: selectedCantonName,
      }
      if (isReport24h) {
        // Cifras generales: acumulado desde el inicio de la emergencia hasta la fecha
        // "Hasta", igual que el SITREP nacional (o provincial si hay provincias elegidas).
        const responseFigures = await fetch(buildApiUrl(ENDPOINTS.lluvias, EMERGENCY_START))
        const dataFigures = await responseFigures.json()
        if (!responseFigures.ok) throw new Error(dataFigures?.error || 'Error consultando las cifras generales de la emergencia')
        await exportReport24InfographicPdf({
          ...reportOptions,
          generalFigureItems: filterRowsForScope(dataFigures?.items, selectedProvinces, isCantonalSitrep),
        })
      }
      else if (isCantonalSitrep && format === 'word') await exportCantonalInfographicWord(reportOptions)
      else if (isCantonalSitrep) await exportCantonalInfographicPdf(reportOptions)
      else if (format === 'word') await exportInfographicWord(reportOptions)
      else await exportInfographicPdf(reportOptions)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const onDescargarCuerposHidricos = async () => {
    if (reportOutputType !== 'water-bodies') {
      setError('Selecciona “Cuerpos hídricos” como tipo de reporte.')
      return
    }
    if (tipo !== 'lluvias') {
      setError('El reporte de cuerpos hídricos está disponible para la consulta de eventos por lluvias.')
      return
    }
    if (!waterReportNumber.trim()) {
      setError('Ingresa el número del reporte de cuerpos hídricos.')
      return
    }
    if (!shouldShowWaterBodies) {
      setError('Primero consulta los datos de cuerpos hídricos para generar el reporte.')
      return
    }

    setLoading(true)
    setError('')
    try {
      validateDateRange()
      await exportWaterBodiesPdf({
        waterBodiesOverflowed: cuerposHidricosDesbordadosItems,
        waterBodiesRising: cuerposHidricosTendenciaItems,
        sitrepNumber: waterReportNumber.trim(),
        endDate: hasta,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const onCopyWhatsAppMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsAppWaterMessage)
      setWhatsAppCopyStatus('Mensaje copiado al portapapeles.')
    } catch {
      setWhatsAppCopyStatus('No se pudo copiar automáticamente. Selecciona el texto y cópialo manualmente.')
    }
  }

  return (
    <main className="app-shell">
      <section className="card">
        <h1>Consulta de Eventos </h1>
        <form onSubmit={onConsultar} className="form-grid">
          {tipo === 'lluvias' && (
            <fieldset className="report-type-selector">
              <legend>¿Qué reporte desea generar?</legend>
              {allowedScopes.national && (
              <label className={reportOutputType === 'sitrep' ? 'report-type-option selected' : 'report-type-option'}>
                <input
                  type="radio"
                  name="report-output-type"
                  value="sitrep"
                  checked={reportOutputType === 'sitrep'}
                  onChange={(event) => setReportOutputType(event.target.value)}
                />
                <span>SITREP nacional</span>
              </label>
              )}
              {allowedScopes.provincial && (
              <label className={reportOutputType === 'sitrep-provincial' ? 'report-type-option selected' : 'report-type-option'}>
                <input
                  type="radio"
                  name="report-output-type"
                  value="sitrep-provincial"
                  checked={reportOutputType === 'sitrep-provincial'}
                  onChange={(event) => {
                    setReportOutputType(event.target.value)
                    setTipo('lluvias')
                    setSelectedProvinces([])
                  }}
                />
                <span>SITREP provincial</span>
              </label>
              )}
              {allowedScopes.provincial && (
              <label className={reportOutputType === 'sitrep-cantonal' ? 'report-type-option selected' : 'report-type-option'}>
                <input
                  type="radio"
                  name="report-output-type"
                  value="sitrep-cantonal"
                  checked={reportOutputType === 'sitrep-cantonal'}
                  onChange={(event) => setReportOutputType(event.target.value)}
                />
                <span>SITREP cantonal</span>
              </label>
              )}
              <label className={isComparison ? 'report-type-option selected' : 'report-type-option'}>
                <input
                  type="radio"
                  name="report-output-type"
                  value="sitrep-comparison"
                  checked={isComparison}
                  onChange={(event) => {
                    setReportOutputType(event.target.value)
                    setTipo('lluvias')
                    setSelectedProvinces([])
                  }}
                />
                <span>Comparar SITREP</span>
              </label>
              <label className={reportOutputType === 'water-bodies' ? 'report-type-option selected' : 'report-type-option'}>
                <input
                  type="radio"
                  name="report-output-type"
                  value="water-bodies"
                  checked={reportOutputType === 'water-bodies'}
                  onChange={(event) => {
                    setReportOutputType(event.target.value)
                    setSelectedProvinces([])
                  }}
                />
                <span>Cuerpos hídricos</span>
              </label>
              {allowReport24h && (
                <label className={isReport24h ? 'report-type-option selected' : 'report-type-option'}>
                  <input
                    type="radio"
                    name="report-output-type"
                    value="report-24h"
                    checked={isReport24h}
                    onChange={(event) => {
                      setReportOutputType(event.target.value)
                      setTipo('lluvias')
                    }}
                  />
                  <span>Reporte por horas</span>
                </label>
              )}
            </fieldset>
          )}

          {reportOutputType === 'water-bodies' ? (
            <>
              <div className="water-report-heading-fields">
                <label>
                  Tipo de reporte
                  <select value={thematicReportType} onChange={(event) => setThematicReportType(event.target.value)}>
                    <option value="water-bodies">Estado de cuerpos hídricos</option>
                    <option value="forest-fires">Estado de incendios forestales</option>
                  </select>
                </label>
                {thematicReportType === 'water-bodies' && (
                  <label>
                    Reporte No. de cuerpos hídricos
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder="Ej: 178"
                      value={waterReportNumber}
                      onChange={(event) => setWaterReportNumber(event.target.value.replace(/\D/g, ''))}
                    />
                  </label>
                )}
              </div>

              <div className="water-report-fields">
                <label>
                  Desde
                  <input type="datetime-local" step="60" required max={hasta || maxSelectableDateTime} value={desde} onChange={(e) => setDesde(e.target.value)} />
                </label>
                <label>
                  Hasta
                  <input type="datetime-local" step="60" required value={hasta} onChange={(e) => setHasta(e.target.value)} />
                </label>
              </div>
              {thematicReportType === 'water-bodies' && (
                <label className="water-report-author-field">
                  Elaborado por
                  <input
                    type="text"
                    required
                    placeholder="Ej: Joao Aspiazu"
                    value={waterReportAuthor}
                    onChange={(event) => setWaterReportAuthor(event.target.value)}
                  />
                </label>
              )}
            </>
          ) : (
            <>
              {isComparison && (
                <div className="comparison-intro">
                  <div>
                    <strong>Comparación de SITREP</strong>
                    <span>Carga el PDF o el Word (.docx) del SITREP anterior y consulta el período actual. Las diferencias se mostrarán únicamente en HTML.</span>
                  </div>
                  <label>
                    Alcance
                    <select
                      value={comparisonScope}
                      onChange={(event) => {
                        setComparisonScope(event.target.value)
                        setSelectedProvinces([])
                      }}
                    >
                      {allowedScopes.national && <option value="national">Nacional</option>}
                      {allowedScopes.provincial && <option value="provincial">Provincial</option>}
                    </select>
                  </label>
                </div>
              )}
              {isReport24h ? (
                <>
                  <div className="report24-date-row">
                    <label>
                      Desde
                      <input type="datetime-local" step="60" required max={hasta || maxSelectableDateTime} value={desde} onChange={(e) => setDesde(e.target.value)} />
                    </label>
                    <label>
                      Hasta
                      <input type="datetime-local" step="60" required min={desde} max={maxSelectableDateTime} value={hasta} onChange={(e) => setHasta(e.target.value)} />
                    </label>
                  </div>
                  <div className="report24-controls-grid">
                    <ProvinceMultiSelect
                      value={selectedProvinces}
                      onChange={setSelectedProvinces}
                      disabled={loading}
                    />
                    <label>
                      Cantidad de eventos de alto impacto
                      <input
                        type="number"
                        min="1"
                        step="1"
                        placeholder="Todos"
                        value={highImpactEventCount}
                        onChange={(e) => setHighImpactEventCount(e.target.value)}
                      />
                    </label>
                  </div>
                </>
              ) : (
                <>
                  {isComparison ? (
                    <label>
                      Tipo de evento
                      <select value="lluvias" disabled>
                        <option value="lluvias">Eventos por lluvias</option>
                      </select>
                    </label>
                  ) : (
                    <label>
                      Tipo de evento
                      <select value={tipo} onChange={(event) => {
                        const nextType = event.target.value
                        setTipo(nextType)
                        if (nextType !== 'lluvias') setReportOutputType('sitrep')
                      }}>
                        <option value="lluvias">Eventos por lluvias</option>
                        {allowedScopes.national && <option value="noLluvias">Eventos no por lluvias</option>}
                        {allowedScopes.national && <option value="incendios">Eventos por incendios forestales</option>}
                      </select>
                    </label>
                  )}
                  {isCantonalSitrep ? (
                    <label>
                      Provincia
                      <select
                        required
                        value={selectedProvinceName}
                        onChange={(event) => {
                          setSelectedProvinces(event.target.value ? [event.target.value] : [])
                          setSelectedCantonId('')
                        }}
                        disabled={loading}
                      >
                        <option value="">Seleccione una provincia</option>
                        {[...ECUADOR_PROVINCES]
                          .sort((left, right) => left.name.localeCompare(right.name, 'es'))
                          .map((province) => <option key={province.id} value={province.name}>{province.name}</option>)}
                      </select>
                    </label>
                  ) : (
                    <ProvinceMultiSelect
                      value={selectedProvinces}
                      onChange={setSelectedProvinces}
                      disabled={loading}
                    />
                  )}
                  {isCantonalSitrep && (
                    <label>
                      Cantón
                      <select
                        required
                        value={selectedCanton ? String(selectedCanton.CantonID) : ''}
                        onChange={(event) => setSelectedCantonId(event.target.value)}
                        disabled={loading || !cantonItems.length}
                      >
                        <option value="">{selectedProvinceName ? 'Seleccione un cantón' : 'Seleccione una provincia'}</option>
                        {cantonItems.map((canton) => <option key={canton.CantonID} value={String(canton.CantonID)}>{canton.Canton}</option>)}
                      </select>
                    </label>
                  )}
                  {isCantonalSitrep && (
                    <ParishMultiSelect
                      options={parishOptions}
                      value={selectedParishIds}
                      onChange={setSelectedParishIds}
                      disabled={loading}
                    />
                  )}
                  <label>
                    Desde
                    <input type="datetime-local" step="60" required max={hasta || maxSelectableDateTime} value={desde} onChange={(e) => setDesde(e.target.value)} />
                  </label>
                  <label>
                    Hasta
                    <input type="datetime-local" step="60" required min={desde} max={maxSelectableDateTime} value={hasta} onChange={(e) => setHasta(e.target.value)} />
                  </label>
                </>
              )}
            </>
          )}

          {isSitrep && (
            <>
              <label>
                Nombre y cargo del analista
                <input
                  type="text"
                  required
                  placeholder="Ej: Cristian Mazorra Olmedo - Analista de Monitoreo"
                  value={analystName}
                  onChange={(e) => setAnalystName(e.target.value)}
                />
              </label>

              <label>
                Correo electrónico del analista
                <input
                  type="email"
                  placeholder="Ej: analista@gestionderiesgos.gob.ec"
                  value={analystEmail}
                  onChange={(e) => setAnalystEmail(e.target.value)}
                />
              </label>
            </>
          )}

          {tipo === 'lluvias' && isSitrep && (
            <div className="sitrep-settings-row">
              <label>
                Nro. de SITREP / Infografía (opcional)
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Ej: 34"
                  value={sitrepNumber}
                  onChange={(e) => setSitrepNumber(e.target.value)}
                />
              </label>

              <label>
                Cantidad de eventos de alto impacto
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="15 por defecto"
                  value={highImpactEventCount}
                  onChange={(e) => setHighImpactEventCount(e.target.value)}
                />
              </label>

              <label>
                Nivel de afectación (opcional)
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="1"
                  placeholder="Vacío: se calcula automáticamente"
                  value={affectationLevel}
                  onChange={(e) => setAffectationLevel(e.target.value)}
                />
              </label>

            </div>
          )}

          {/* Carga del PDF del INAMHI: oculta mientras se usa el boletín ingresado a mano.
              Para volver a mostrarla, poner SHOW_HYDRO_PDF_UPLOAD en true. */}
          {SHOW_HYDRO_PDF_UPLOAD && tipo === 'lluvias' && isSitrep && (
            <label className="hydrometeorology-upload">
              Boletín hidrometeorológico del INAMHI
              <input type="file" accept="application/pdf,.pdf" onChange={onHydrometeorologyFile} disabled={hydrometeorologyLoading} />
              <span className="file-status" aria-live="polite">
                {hydrometeorologyLoading
                  ? 'Procesando PDF...'
                  : hydrometeorology
                    ? `${hydrometeorology.filename} - ${hydrometeorology.label}`
                    : hydrometeorologyFile || 'Ningún archivo seleccionado'}
              </span>
            </label>
          )}

          {tipo === 'lluvias' && isSitrep && (
            <div className="saved-bulletin-picker">
              <label>
                Boletín hidrometeorológico del INAMHI
                <select value={savedBulletinId} onChange={(event) => onSelectSavedBulletin(event.target.value)}>
                  <option value="">— No usar un boletín guardado —</option>
                  {savedBulletins.map((item) => (
                    <option key={item.id} value={String(item.id)}>
                      {[item.titulo, item.amenaza, item.vigencia].filter(Boolean).join(' · ')} ({new Date(item.creado_en).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })})
                    </option>
                  ))}
                </select>
              </label>
              {savedBulletinsStatus && <small className="file-status">{savedBulletinsStatus}</small>}
            </div>
          )}

          {isComparison && (
            <label className="comparison-upload">
              SITREP anterior (Word .docx)
              <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={onComparisonPdfFile} disabled={comparisonPdfLoading} />
              <span className="file-status" aria-live="polite">
                {comparisonPdfLoading
                  ? 'Leyendo tablas del archivo...'
                  : comparisonPdf
                    ? comparisonPdf.kind === 'docx'
                      ? `${comparisonPdf.filename} - Word, ${comparisonPdf.tableCount} tabla${comparisonPdf.tableCount === 1 ? '' : 's'}`
                      : `${comparisonPdf.filename} - ${comparisonPdf.pageCount} página${comparisonPdf.pageCount === 1 ? '' : 's'}`
                    : comparisonFileName || 'Ningún archivo seleccionado'}
              </span>
              {comparisonPdfError && <span className="comparison-file-error">{comparisonPdfError}</span>}
            </label>
          )}

          <button type="submit" disabled={loading || !API_BASE_URL || !dateRangeValid || (isComparison && !comparisonPdf)}>
            {loading ? 'Consultando...' : isComparison ? 'Consultar y comparar' : 'Consultar'}
          </button>
          {(isSitrep || isReport24h) && (
            <div className="sitrep-download-row">
              <button type="button" onClick={() => onDescargarPrincipal('pdf')} disabled={loading || hydrometeorologyLoading || !dateRangeValid}>
                {isReport24h ? 'Descargar Reporte 24hr PDF' : isCantonalSitrep ? 'Descargar SITREP Cantonal PDF' : 'Descargar SITREP PDF'}
              </button>
              <button type="button" onClick={() => onDescargarPrincipal('word')} disabled={loading || hydrometeorologyLoading || !dateRangeValid}>
                {isReport24h ? 'Descargar Reporte 24hr Word' : isCantonalSitrep ? 'Descargar SITREP Cantonal Word' : 'Descargar SITREP Word'}
              </button>
            </div>
          )}
          {tipo === 'lluvias' && (isSitrep || isReport24h) && (
            <div className="infographic-download-row">
              <button type="button" className="infographic-button" onClick={() => onDescargarInfografia('pdf')} disabled={loading || hydrometeorologyLoading || !dateRangeValid}>
                {isReport24h ? 'Descargar Infografía 24hr PDF' : isCantonalSitrep ? 'Descargar Infografía SITREP Cantonal PDF' : 'Descargar Infografía PDF'}
              </button>
              {!isReport24h && (
                <button type="button" className="infographic-button" onClick={() => onDescargarInfografia('word')} disabled={loading || hydrometeorologyLoading || !dateRangeValid}>
                  {isCantonalSitrep ? 'Descargar Infografía SITREP Cantonal Word' : 'Descargar Infografía Word'}
                </button>
              )}
            </div>
          )}
          {tipo === 'lluvias' && reportOutputType === 'water-bodies' && (
            <button type="button" className="water-report-button" onClick={onDescargarCuerposHidricos} disabled={!waterReportNumber.trim() || loading || !dateRangeValid || !shouldShowWaterBodies}>
              {'Descargar Reporte de estado de cuerpos hídricos'}
            </button>
          )}
          {tipo === 'lluvias' && reportOutputType === 'water-bodies' && thematicReportType === 'water-bodies' && (
            <button
              type="button"
              className="whatsapp-message-button"
              disabled={!shouldShowWaterBodies || !waterReportAuthor.trim()}
              onClick={() => {
                setWhatsAppCopyStatus('')
                setShowWhatsAppModal(true)
              }}
            >
              Generar mensaje para WhatsApp
            </button>
          )}
        
        </form>

        {DEBUG && <p className="request-url">GET {requestUrl}</p>}
        {error && <p className="error">{error}</p>}

        {reportOutputType === 'water-bodies' && thematicReportType === 'water-bodies' && shouldShowWaterBodies && (
          <WaterBodiesHtmlReport
            overflowedRows={cuerposHidricosDesbordadosRows}
            risingRows={cuerposHidricosTendenciaRows}
          />
        )}

        {isComparison && comparisonResult && (
          <section className="comparison-results" aria-labelledby="comparison-results-title">
            <div className="comparison-results-heading">
              <div>
                <span className="comparison-eyebrow">SITREP anterior vs datos actuales</span>
                <h2 id="comparison-results-title">Validación tabla por tabla</h2>
                <p>
                  Archivo anterior: <strong>{comparisonResult.filename}</strong> ·{' '}
                  {comparisonResult.inconsistencies.length} diferencia{comparisonResult.inconsistencies.length === 1 ? '' : 's'} detectada{comparisonResult.inconsistencies.length === 1 ? '' : 's'}
                </p>
              </div>
              <div className="comparison-legend" aria-label="Leyenda de comparación">
                <span><i className="comparison-legend-same" /> Sin modificación</span>
                <span><i className="comparison-legend-increased" /> Aumentó</span>
                <span><i className="comparison-legend-high-increase" /> Mucho incremento (más de {formatInt(HIGH_INCREASE_THRESHOLD)})</span>
                <span><i className="comparison-legend-decreased" /> Se redujo</span>
              </div>
            </div>

            <div className="comparison-sections">
              {comparisonTables.map((section) => {
                const sectionResults = comparisonResult.rows.filter((row) => row.tableId === section.id)
                const sectionSummary = summarizeComparisonChanges(sectionResults)
                const sectionBadges = (
                  <span className="comparison-badges">
                    {sectionSummary.increased > 0 && (
                      <small className="has-increases" title="Celdas que aumentaron respecto al SITREP anterior">
                        ▲ {formatInt(sectionSummary.increased)} aumento{sectionSummary.increased === 1 ? '' : 's'}
                      </small>
                    )}
                    {sectionSummary.highIncrease > 0 && (
                      <small className="has-high-increases" title={`Celdas que aumentaron más de ${HIGH_INCREASE_THRESHOLD}`}>
                        ▲▲ {formatInt(sectionSummary.highIncrease)} con mucho incremento
                      </small>
                    )}
                    {sectionSummary.decreased > 0 && (
                      <small className="has-reductions" title="Celdas que disminuyeron respecto al SITREP anterior">
                        ▼ {formatInt(sectionSummary.decreased)} disminuci{sectionSummary.decreased === 1 ? 'ón' : 'ones'}
                      </small>
                    )}
                    {sectionSummary.changed > 0 && (
                      <small title="Celdas de texto o fecha que cambiaron">
                        {formatInt(sectionSummary.changed)} cambio{sectionSummary.changed === 1 ? '' : 's'}
                      </small>
                    )}
                    {!sectionSummary.increased && !sectionSummary.decreased && !sectionSummary.changed && (
                      <small>Sin diferencias</small>
                    )}
                  </span>
                )
                const sectionWarning = comparisonResult.warnings.find((warning) => warning.includes(`“${section.title}”`))
                const currentRowKeys = new Set(section.rows.map((row) => row.__comparisonKey))
                const removedRowCount = new Set(sectionResults
                  .filter((row) => row.status === 'removed' && !currentRowKeys.has(row.rowKeyId))
                  .map((row) => row.rowKeyId)).size

                if (section.mode === 'summary') {
                  const visibleCards = section.rows.filter((row) => {
                    const comparison = comparisonCellMap.get(`${section.id}|${row.__comparisonKey}|Valor`)
                    return n(row.value) !== 0 || n(comparison?.previous) !== 0
                  })
                  return (
                    <article className="comparison-section" key={section.id}>
                      <div className="block-title comparison-section-title">
                        <span>{section.number}. {section.title}</span>
                        {sectionBadges}
                      </div>
                      {sectionWarning && <p className="comparison-section-warning">{sectionWarning}</p>}
                      {visibleCards.length ? (
                        <div className="summary-grid comparison-summary-grid">
                          {visibleCards.map((row) => {
                            const comparison = comparisonCellMap.get(`${section.id}|${row.__comparisonKey}|Valor`)
                            return (
                              <div className={comparison ? `comparison-card-${comparison.status}${comparison.highIncrease ? ' comparison-card-high-increase' : ''}` : 'comparison-card-same'} key={row.__comparisonKey}>
                                <span>{row.label}</span>
                                <strong>{formatInt(row.value)}</strong>
                                {comparison && <small>{comparisonNote(comparison)}</small>}
                              </div>
                            )
                          })}
                        </div>
                      ) : <p className="comparison-no-data">Sin afectaciones registradas en esta sección.</p>}
                    </article>
                  )
                }

                return (
                  <article className="comparison-section" key={section.id}>
                    <div className="block-title comparison-section-title">
                      <span>{section.number}. {section.title}</span>
                      {sectionBadges}
                    </div>
                    {sectionWarning && <p className="comparison-section-warning">{sectionWarning}</p>}
                    {removedRowCount > 0 && <p className="comparison-removed-rows">{removedRowCount} fila{removedRowCount === 1 ? '' : 's'} del SITREP anterior ya no consta{removedRowCount === 1 ? '' : 'n'} en los datos actuales.</p>}
                    {section.rows.length ? (
                      <div className="table-wrap comparison-section-table-wrap">
                        <table className="comparison-section-table">
                          <thead>
                            <tr>{section.displayColumns.map((column, columnIndex) => (
                              <th className={comparisonStickyClass(section.displayColumns, columnIndex)} key={`${section.id}-${column.key}`}>{column.label}</th>
                            ))}</tr>
                          </thead>
                          <tbody>
                            {section.rows.map((row) => {
                              const rowPresence = comparisonCellMap.get(`${section.id}|${row.__comparisonKey}|Registro`)
                              return (
                              <tr className={rowPresence && rowPresence.status !== 'same' ? 'comparison-row-new-record' : ''} key={`${section.id}-${row.__comparisonKey}`}>
                                {section.displayColumns.map((column, columnIndex) => {
                                  const comparison = comparisonCellMap.get(`${section.id}|${row.__comparisonKey}|${column.label}`)
                                  return (
                                    <td className={`${comparisonCellClass(comparison)} ${comparisonStickyClass(section.displayColumns, columnIndex)}`.trim()} key={`${row.__comparisonKey}-${column.key}`}>
                                      <span>{formatTableCellValue(column.key, row[column.key]) ?? '0'}</span>
                                      {comparison && <small>{comparisonNote(comparison)}</small>}
                                    </td>
                                  )
                                })}
                              </tr>
                              )
                            })}
                          </tbody>
                          {sectionResults.some((result) => result.isTotal) && (
                            <tfoot>
                              <tr className="comparison-total-row">
                                {section.displayColumns.map((column, columnIndex) => {
                                  const sticky = comparisonStickyClass(section.displayColumns, columnIndex)
                                  const isEntityColumn = sticky.includes('comparison-sticky-entity')
                                  const total = comparisonCellMap.get(`${section.id}|__total__|${column.label}`)
                                  return (
                                    <td className={`${comparisonCellClass(total)} ${sticky}`.trim()} key={`${section.id}-total-${column.key}`}>
                                      {isEntityColumn && <span>Total</span>}
                                      {total && (
                                        <>
                                          <span>{formatTableCellValue(column.key, total.current) ?? '0'}</span>
                                          <small>{comparisonNote(total)}</small>
                                        </>
                                      )}
                                    </td>
                                  )
                                })}
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    ) : <p className="comparison-no-data">Sin registros actuales para esta tabla.</p>}
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {(isSitrep || isReport24h) && items.length > 0 && (
          <section className="preview">
            <h2>{isReport24h
              ? 'Vista Previa Reporte 24hr'
              : sitrepNumber.trim()
                ? `Vista Previa SITREP ${isCantonalSitrep ? 'Cantonal ' : ''}No. ${sitrepNumber.trim()}`
                : `Vista Previa SITREP${isCantonalSitrep ? ` Cantonal - ${selectedCantonName} (${selectedProvinceName})` : ''}`}</h2>

            <div className="block-title">1. Puntos importantes</div>
            <ul className="important-list">
              <li>{puntosImportantes.line1}</li>
              <li>{puntosImportantes.line2}</li>
            </ul>

            {tipo === 'lluvias' && !isReport24h && (
              <>
                {hydrometeorology && (
                  <>
                    <div className="block-title pt-4">2. Situación Hidrometeorológica actual</div>
                    {hydrometeorology.format === 'manual' && (hydrometeorology.manual || hydrometeorology.blocks) ? (
                      <ManualBulletinPreview data={hydrometeorology} />
                    ) : hydrometeorology.type === 'warning' ? (
                      <div className="hydrometeorology-layout warning-layout">
                        <div className="hydrometeorology-map">
                          <img src={hydrometeorology.mapImage} alt="Mapa de amenaza meteorológica extraído del boletín" />
                          {hydrometeorology.detailImage && hydrometeorology.tableImage && (
                            <img className="hydrometeorology-map-table" src={hydrometeorology.tableImage} alt="Tabla de estimación meteorológica extraída del boletín" />
                          )}
                        </div>
                        <div className="hydrometeorology-warning-content">
                          {hydrometeorology.detailImage ? (
                            <img className="hydrometeorology-detail" src={hydrometeorology.detailImage} alt="Posibles afectaciones y zonas afectadas extraídas de la advertencia" />
                          ) : (
                            <div className="hydrometeorology-text">
                              {hydrometeorology.text.split(/\n\s*\n/).map((paragraph, index) => <p key={`hydro-${index}`}>{paragraph}</p>)}
                            </div>
                          )}
                          {!hydrometeorology.detailImage && hydrometeorology.tableImage && (
                            <img src={hydrometeorology.tableImage} alt="Tabla de estimación meteorológica extraída del boletín" />
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="forecast-layout">
                        <p className="forecast-summary">{hydrometeorology.text}</p>
                        <div className="forecast-maps">
                          {hydrometeorology.maps.map((map) => (
                            <figure key={map.region}>
                              <figcaption>{map.region}</figcaption>
                              <img src={map.image} alt={`Mapa meteorológico de la región ${map.region.toLowerCase()}`} />
                            </figure>
                          ))}
                          {hydrometeorology.legendImage && (
                            <figure key="forecast-legend">
                              <figcaption>ESCALA DE LLUVIAS</figcaption>
                              <img src={hydrometeorology.legendImage} alt="Escala de intensidad de lluvias" />
                            </figure>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {shouldShowWaterBodies && (
                  <WaterBodiesContent
                    overflowedRows={cuerposHidricosDesbordadosRows}
                    risingRows={cuerposHidricosTendenciaRows}
                  />
                )}
              </>
            )}

            <div className="block-title pt-4">3. Eventos Adversos y Afectaciones por {reportEntityLabel}</div>
            {tipo === 'lluvias' ? (
              <>
                <button
                  type="button"
                  className="excel-export-button"
                  onClick={() => downloadExcelXml('eventos_adversos_resumen.xml', 'EventosAdversos', section3Cols, section3RowsWithTotals)}
                  disabled={!section3BaseRows.length}
                >
                  Descargar Excel - Seccion 3
                </button>
                <div className="table-wrap">
                  <p>Desde el {formatDateLong(desde)} hasta el {formatDateLong(hasta)} se registraron un total de {formatInt(totalEventosAdversos)} eventos
                    adversos, distribuidos de la siguiente manera:
                  </p>
                  <table>
                    <thead>
                      <tr>{section3Cols.map(([, label]) => <th key={label}>{label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {section3RowsWithTotals.map((row, idx) => (
                        <tr key={`tipo-${idx}`} className={row.__isTotal__ ? 'total-row' : row.__isPercentage__ ? 'section3-percentage-row' : ''}>
                          {section3Cols.map(([key]) => (
                            <td
                              key={`tipo-${idx}-${key}`}
                              className={section3CellClass(row, key, section3MaxProvinceEvents, section3MaxEventTypePercentage)}
                            >
                              {section3CellValue(row, key)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="excel-export-button"
                  onClick={() => downloadExcelXml(`eventos_adversos_${tipo}.xml`, 'EventosAdversos', section3Cols, section3RowsWithTotals)}
                  disabled={!section3BaseRows.length}
                >
                  Descargar Excel - Seccion 3
                </button>
                <div className="table-wrap">
                  <p>Desde el {formatDateLong(desde)} hasta el {formatDateLong(hasta)} se registraron un total de {formatInt(totalEventosAdversos)} eventos
                    adversos, distribuidos de la siguiente manera:
                  </p>
                  <table>
                    <thead>
                      <tr>{section3Cols.map(([, label]) => <th key={`s3-${label}`}>{label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {section3RowsWithTotals.map((row, idx) => (
                        <tr key={`s3-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                          {section3Cols.map(([key]) => <td key={`s3-${idx}-${key}`}>{row[key] ?? '0'}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {!isReport24h && (
              <>
                <div className="block-title pt-4">4.1 Eventos Peligrosos y Afectaciones - Resumen</div>
                <p className="muted">{section4.paragraph}</p>
                <div className="summary-grid">
                  {section4.cards.map((card) => (
                    <div key={card.key}>
                      <span className="summary-card-label">
                        {card.icon && <img src={card.icon} alt="" aria-hidden="true" />}
                        <span>{card.label}</span>
                      </span>
                      <strong>{formatCardValue(card.key, card.value)}</strong>
                    </div>
                  ))}
                </div>
                {tipo === 'lluvias' && section41ViasCategoria.rows.length > 0 && (
                  <div className="vias-categoria-card">
                    <h3>Vias afectadas (kilometros)</h3>
                    {section41ViasCategoria.rows.map((row) => (
                      <div key={`via-cat-${row.categoria}`} className="vias-categoria-row">
                        <span>{row.categoria}:</span>
                        <strong>{Number(row.kilometros).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                      </div>
                    ))}
                    <div className="vias-categoria-total">
                      <span>Total Vias afectadas (kilometros):</span>
                      <strong>{Number(section41ViasCategoria.total).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="block-title pt-4">4.2 Detalle de afectaciones por {reportEntityLabel} ({formatDateNumeric(desde)} al {formatDateNumeric(hasta)})</div>
            <p className="muted">{detalleAnalisis}</p>
            <button
              type="button"
              className="excel-export-button"
              onClick={() => downloadExcelXml(
                `detalle_${tipo}.xml`,
                'DetalleAfectaciones',
                currentDetailCols,
                section5RowsWithTotals,
                {
                  heatMaximums: {
                    NumeroEventos: provinceImpactSummary.maximum,
                    ImpactadasPersonas: provinceImpactSummary.maximum,
                  },
                }
              )}
              disabled={!items.length}
            >
              Descargar Excel - Seccion 4.2
            </button>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>{currentDetailCols.map(([, label]) => <th key={label}>{label}</th>)}</tr>
                </thead>
                <tbody>
                  {section5RowsWithTotals.map((row, idx) => (
                    <tr key={idx} className={row.__isTotal__ ? 'total-row' : ''}>
                      {currentDetailCols.map(([key]) => (
                        <td
                          key={`${idx}-${key}`}
                          className={!row.__isTotal__ && ['NumeroEventos', 'ImpactadasPersonas'].includes(key)
                            ? getPctClass(row[key], key === 'NumeroEventos' ? detailMaxEvents : provinceImpactSummary.maximum)
                            : ''}
                        >
                          {row[key] ?? '0'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!isReport24h && provinceChartRows.length > 0 && (
              <section className="html-chart-section">
                <div className="block-title pt-4">Número de eventos vs Personas Impactadas por {isCantonalSitrep ? 'parroquia' : 'provincia'}</div>
                <EventsPeopleChart
                  title={`Número de eventos vs Personas Impactadas por ${isCantonalSitrep ? 'parroquia' : 'provincia'}`}
                  rows={provinceChartRows}
                />
              </section>
            )}

            {!isReport24h && (
              <>
            <div className="block-title pt-4">4.3 Numero de Eventos vs Personas Impactadas por fecha</div>
            <p className="muted">{section43Analisis}</p>
            <button
              type="button"
              className="excel-export-button"
              onClick={() => downloadExcelXml('eventos_lluvias_total_por_mes.xml', 'EventosLluviasPorMes', EVENTOS_MES_COLS, section43RowsForExport)}
              disabled={!section43Rows.length || section43Rows.every((row) => row.__isTotal__)}
            >
              Descargar Excel - Seccion 4.3
            </button>
            <div className="monthly-summary-scroll">
              <div className="monthly-summary-layout">
                <div className="table-wrap monthly-summary-table-wrap">
                  <table>
                    <thead>
                      <tr>{EVENTOS_MES_COLS.map(([, label]) => <th key={`s43-${label}`}>{label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {section43Rows.map((row, idx) => (
                        <tr key={`s43-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                          <td>{row.mes || '-'}</td>
                          <td>{formatInt(row.eventos)}</td>
                          <td>{formatInt(row.personas_impactadas)}</td>
                          <td className={row.__isTotal__ ? '' : getPctClass(row.pct_eventos, section43ColorMaximums.eventos)}>{formatPctText(row.pct_eventos)}</td>
                          <td className={row.__isTotal__ ? '' : getPctClass(row.pct_personas_impactadas, section43ColorMaximums.personas)}>{formatPctText(row.pct_personas_impactadas)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {monthlyChartRows.length > 0 && (
                  <EventsPeopleChart
                    title="Recurrencia de eventos vs personas impactadas por mes"
                    rows={monthlyChartRows}
                    horizontalLabels
                  />
                )}
              </div>
            </div>

              <div className="block-title pt-4">4.5 Personas Fallecidas</div>
              <button
                type="button"
                className="excel-export-button"
                onClick={() => downloadExcelXml('personas_fallecidas.xml', 'PersonasFallecidas', sectionFallecidosOrderedCols, sectionFallecidosRowsWithTotals)}>
                Descargar Excel - Seccion 4.5
              </button>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>{sectionFallecidosOrderedCols.map(([, label]) => <th key={`s5-${label}`}>{label}</th>)}</tr>
                  </thead>
                  <tbody>
                    {sectionFallecidosRowsWithTotals.map((row, idx) => (
                      <tr key={`s5-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                        {sectionFallecidosOrderedCols.map(([key]) => <td key={`s5-${idx}-${key}`}>{formatTableCellValue(key, row[key]) ?? '0'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}


            {!isReport24h && (
              <>
              <div className="block-title pt-4">5.1 Alojamientos Temporales Abiertos</div>
              <p className="muted">{alojamientosAnalisis}</p>
              {shouldShowSection5 && (
                <>
                  <button
                    type="button"
                    className="excel-export-button"
                    onClick={() => downloadExcelXml('alojamientos_temporales_abiertos.xml', 'AlojamientosTemporales', section5OrderedCols, section5AlojRowsWithTotals, { columnWidths: shelterExcelColumnWidths(section5OrderedCols) })}
                  >
                    Descargar Excel - Seccion 5.1
                  </button>
                  <div className="table-wrap">
                    <table className="shelter-table">
                      <colgroup>{shelterColumnWeights(section5OrderedCols).map((width, index) => <col key={`s51-col-${index}`} style={{ width }} />)}</colgroup>
                      <thead>
                        <tr>{section5OrderedCols.map(([, label]) => <th key={`s5-${label}`}>{label}</th>)}</tr>
                      </thead>
                      <tbody>
                        {section5AlojRowsWithTotals.map((row, idx) => (
                          <tr key={`s5-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                            {section5OrderedCols.map(([key]) => <td key={`s5-${idx}-${key}`}>{formatTableCellValue(key, row[key]) ?? '0'}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              </>
            )}

            {!isReport24h && (
              <>
              <div className="block-title pt-4">5.2 Alojamientos Temporales Cerrados</div>
              {shouldShowSection5Closed && (
                <>
                  <button
                    type="button"
                    className="excel-export-button"
                    onClick={() => downloadExcelXml('alojamientos_temporales_cerrados.xml', 'AlojamientosTemporales', section5OrderedColsCerrados, section5AlojamientosCerradosRows, { columnWidths: shelterExcelColumnWidths(section5OrderedColsCerrados) })}
                  >
                    Descargar Excel - Seccion 5.2
                  </button>
                  <div className="table-wrap">
                    <table className="shelter-table">
                      <colgroup>{shelterColumnWeights(section5OrderedColsCerrados).map((width, index) => <col key={`s52-col-${index}`} style={{ width }} />)}</colgroup>
                      <thead>
                        <tr>{section5OrderedColsCerrados.map(([, label]) => <th key={`s5-${label}`}>{label}</th>)}</tr>
                      </thead>
                      <tbody>
                        {section5AlojamientosCerradosRows.map((row, idx) => (
                          <tr key={`s5-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                            {section5OrderedColsCerrados.map(([key]) => <td key={`s5-${idx}-${key}`}>{formatTableCellValue(key, row[key]) ?? '0'}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              </>
            )}

            {!isReport24h && (
              <>
                <div className="block-title pt-4">5.3 Alojamientos Temporales Implementados</div>
                {shouldShowSection5Implemented && (
                  <>
                    <p className="muted">
                      Adicional, se encuentran implementados <strong>{formatInt(section5RowsImplementados.length)} alojamientos temporales:</strong>
                    </p>
                    <button
                      type="button"
                      className="excel-export-button"
                      onClick={() => downloadExcelXml('alojamientos_temporales_implementados.xml', 'AlojamientosTemporales', section5OrderedColsImplementados, section5RowsImplementados, { columnWidths: shelterExcelColumnWidths(section5OrderedColsImplementados) })}
                    >
                      Descargar Excel - Seccion 5.3
                    </button>
                    <div className="table-wrap">
                      <table className="shelter-table">
                        <colgroup>{shelterColumnWeights(section5OrderedColsImplementados).map((width, index) => <col key={`s53-col-${index}`} style={{ width }} />)}</colgroup>
                        <thead>
                          <tr>{section5OrderedColsImplementados.map(([, label]) => <th key={`s53-${label}`}>{label}</th>)}</tr>
                        </thead>
                        <tbody>
                          {section5RowsImplementados.map((row, idx) => (
                            <tr key={`s53-${idx}`}>
                              {section5OrderedColsImplementados.map(([key]) => <td key={`s53-${idx}-${key}`}>{formatTableCellValue(key, row[key]) ?? '0'}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}


            {!isReport24h && tipo === 'lluvias' && shouldShowSection6 && (
              <>
                <div className="block-title pt-4">6.1 Asistencia Humanitaria SNGR</div>
                <button
                  type="button"
                  className="excel-export-button"
                  onClick={() => downloadExcelXml('asistencia_humanitaria.xml', 'AsistenciaHumanitaria', section6ColsFiltered, section6RowsWithTotals)}
                  disabled={!shouldShowSection6}
                >
                  Descargar Excel - Seccion 6.1
                </button>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>{section6ColsFiltered.map(([, label]) => <th key={`s6-${label}`}>{label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {section6RowsWithTotals.map((row, idx) => (
                        <tr key={`s6-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                          {section6ColsFiltered.map(([key]) => <td key={`s6-${idx}-${key}`}>{row[key] ?? '0'}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {section6OtrosNote && <p className="assistance-otros-note">{section6OtrosNote}</p>}
              </>

            )}

            {!isReport24h && (
              <>
              <div className="block-title pt-4">6.2 Asistencia Humanitaria SNDGIRD</div>
              <button
                type="button"
                className="excel-export-button"
                onClick={() => downloadExcelXml('asistencia_humanitaria.xml', 'AsistenciaHumanitaria', section6SNDGIRDColsFiltered, section6SNDGIRDRowsWithTotals)}
                disabled={!shouldShowSection6SNDGIRD}
              >
                Descargar Excel - Seccion 6.2
              </button>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>{section6SNDGIRDColsFiltered.map(([, label]) => <th key={`s6-${label}`}>{label}</th>)}</tr>
                  </thead>
                  <tbody>
                    {section6SNDGIRDRowsWithTotals.map((row, idx) => (
                      <tr key={`s6-${idx}`} className={row.__isTotal__ ? 'total-row' : ''}>
                        {section6SNDGIRDColsFiltered.map(([key]) => <td key={`s6-${idx}-${key}`}>{row[key] ?? '0'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {section6SNDGIRDOtrosNote && <p className="assistance-otros-note">{section6SNDGIRDOtrosNote}</p>}
              </>
            )}

            {!isReport24h && tipo === 'lluvias' && bonosTable.visible && (
              <>
                <div className="block-title pt-4">6.3 Bonos MTDH</div>
                <p>El MTDH registra <strong>{formatInt(bonosTable.total)}</strong> {bonosTable.bonosText}, conforme al siguiente detalle:</p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>{bonosTable.columns.map((column) => <th key={`bonos-${column.key}`}>{column.label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {bonosTable.rows.map((row, idx) => (
                        <tr key={`bonos-${idx}`}>
                          {bonosTable.columns.map((column) => (
                            <td key={`bonos-${idx}-${column.key}`}>{column.type === 'number' ? formatInt(row?.[column.key]) : row?.[column.key] ?? ''}</td>
                          ))}
                        </tr>
                      ))}
                      <tr className="total-row">
                        {bonosTable.columns.map((column, index) => (
                          <td key={`bonos-total-${column.key}`}>{column.type === 'number' ? formatInt(bonosTable.totals[column.key]) : index === 0 ? 'Total' : ''}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                {bonosDetalleNote && <p className="assistance-otros-note">{bonosDetalleNote}</p>}
              </>
            )}

            {!isReport24h && tipo === 'lluvias' && (nivelesAlertaItems.length > 0 || declaratoriasEmergenciaItems.length > 0 || shouldShowCoeSection) && (
              <>
                <div className="block-title pt-4">7. Declaratorias emitidas y COE activados</div>

                {orderedNivelesAlertaItems.length > 0 && (
                  <div className="declaration-block">
                    <h3>Declaratorias de niveles de alertas en todo el país:</h3>
                    <div className="table-wrap">
                      <table className="declaration-table alert-declaration-table">
                        <thead><tr>{ALERT_DECLARATION_COLS.map(([, label]) => <th key={`alerta-${label}`}>{label}</th>)}</tr></thead>
                        <tbody>{orderedNivelesAlertaItems.map((row, rowIndex) => (
                          <tr key={`alerta-${rowIndex}`}>
                            {ALERT_DECLARATION_COLS.map(([key]) => (
                              <td key={`alerta-${rowIndex}-${key}`} className={key === 'NivelAlerta' ? alertLevelClass(row?.[key]) : ''}>
                                {key === 'FechaInicio' ? formatDeclarationDate(row?.[key]) : (row?.[key] ?? '--')}
                              </td>
                            ))}
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                )}

                {[
                  ['provincial', 'Declaratoria de emergencia provincial:', declaratoriasEmergenciaProvinciales, PROVINCIAL_EMERGENCY_DECLARATION_COLS],
                  ['cantonal', 'Declaratoria de emergencia cantonal:', declaratoriasEmergenciaCantonales, CANTONAL_EMERGENCY_DECLARATION_COLS],
                ].map(([scope, title, rows, columns]) => rows.length > 0 && (
                  <div className="declaration-block" key={`emergencia-${scope}`}>
                    <h3>{title}</h3>
                    <div className="table-wrap">
                      <table className={`declaration-table emergency-declaration-table emergency-declaration-${scope}-table`}>
                        <thead><tr>{columns.map(([, label]) => <th key={`emergencia-${scope}-${label}`}>{label}</th>)}</tr></thead>
                        <tbody>{rows.map((row, rowIndex) => (
                          <tr key={`emergencia-${scope}-${rowIndex}`}>
                            {columns.map(([key]) => (
                              <td
                                key={`emergencia-${scope}-${rowIndex}-${key}`}
                                className={key === 'Estado' ? emergencyStateClass(row?.[key]) : ''}
                              >
                                {key === '__no__'
                                  ? rowIndex + 1
                                  : ['FechaInicio', 'FechaFinal'].includes(key)
                                    ? (formatDeclarationDate(row?.[key]) || '--')
                                    : (row?.[key] ?? '--')}
                              </td>
                            ))}
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                ))}

                <p className="declaration-note">
                  Además, mediante <strong>Decreto ejecutivo Nro. 485, firmado el 31 de agosto de 2026, por el presidente del Ecuador Daniel Noboa Azin, resuelve declarar</strong> como prioridad nacional la continuidad y el fortalecimiento de las acciones de prevención y preparación frente a los posibles efectos del fenómeno El Niño en el territorio nacional, así como la ejecución de las acciones de respuesta y recuperación que correspondan, en función de la evolución del evento y los escenarios de riesgos, en el marco de la Alerta Roja declarada en todo el territorio nacional, mediante Resolución No. SNGR-238-2026, del 29 de agosto de 2026.
                </p>

                {shouldShowCoeSection && (
                  <div className="coe-activated-section">
                    <h3 className="coe-section-title">Comités de Operaciones de Emergencias (COE) activados:</h3>
                    <p className="coe-intro">
                      Desde el {formatDeclarationDate(desde)} hasta el {formatDeclarationDate(hasta)} se han activado los siguientes COE:
                    </p>

                    {coeNacionalActivo && (
                      <p className="coe-block-title">COE Nacional activo desde el {formatDeclarationDate(coeNacionalActivo.FechaInicial)}.</p>
                    )}

                    {coeProvincialesActivos.length > 0 && (
                      <div className="coe-block">
                        <h4>{formatInt(coeProvincialesActivos.length)} {coeProvincialesActivos.length === 1 ? 'COE provincial' : 'COE provinciales'}:</h4>
                        <div className="table-wrap coe-table-wrap coe-provincial-wrap">
                          <table className="coe-table coe-provincial-table">
                            <thead><tr>{COE_PROVINCIAL_COLS.map(([, label]) => <th key={`coe-p-${label}`}>{label}</th>)}</tr></thead>
                            <tbody>{coeProvincialesActivos.map((row, rowIndex) => (
                              <tr key={`coe-p-${rowIndex}`}>
                                {COE_PROVINCIAL_COLS.map(([key]) => (
                                  <td key={`coe-p-${rowIndex}-${key}`} className={key === 'Estado' ? 'coe-status-active' : ''}>
                                    {key === '__no__' ? rowIndex + 1 : key === 'FechaInicial' ? formatDeclarationDate(row?.[key]) : (row?.[key] ?? '--')}
                                  </td>
                                ))}
                              </tr>
                            ))}</tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {coeMunicipalesResumen.totalActive > 0 && (
                      <div className="coe-block">
                        <h4>
                          {isCantonalSitrep ? `En el cantón ${selectedCantonName}` : 'A nivel nacional'}, se registran {formatInt(coeMunicipalesResumen.totalActive)} COE Cantonales activos de un total de {formatInt(coeMunicipalesResumen.totalCantons)} cantones, lo que representa una activación del {coeMunicipalesResumen.globalPercentage}%.
                        </h4>
                        <div className="table-wrap coe-table-wrap coe-municipal-wrap">
                          <table className="coe-table coe-municipal-table">
                            <thead><tr><th>Provincia</th><th>Total de Cantones</th><th>Nro. de COE Cantonales Activos</th><th>% de COE cantonales activos</th></tr></thead>
                            <tbody>
                              {coeMunicipalesResumen.rows.map((row) => (
                                <tr key={`coe-m-${row.Provincia}`}>
                                  <td>{row.Provincia}</td>
                                  <td>{formatInt(row.TotalCantones)}</td>
                                  <td>{formatInt(row.CantonesActivos)}</td>
                                  <td className={coeActivationClass(row.PorcentajeActivacion)}>{row.PorcentajeActivacion}%</td>
                                </tr>
                              ))}
                              <tr className="total-row">
                                <td>Total</td>
                                <td>{formatInt(coeMunicipalesResumen.totalCantons)}</td>
                                <td>{formatInt(coeMunicipalesResumen.totalActive)}</td>
                                <td>{coeMunicipalesResumen.globalPercentage}%</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {isCantonalSitrep && coeCantonalesActivosDetalle.length > 0 && (
                      <div className="coe-block">
                        <h4>Detalle de {formatInt(coeCantonalesActivosDetalle.length)} COE cantonales activos:</h4>
                        <div className="table-wrap coe-table-wrap">
                          <table className="coe-table coe-cantonal-detail-table">
                            <thead><tr>{COE_CANTONAL_DETAIL_COLS.map(([, label]) => <th key={`coe-c-${label}`}>{label}</th>)}</tr></thead>
                            <tbody>{coeCantonalesActivosDetalle.map((row, rowIndex) => (
                              <tr key={`coe-c-${row?.Canton || rowIndex}`}>
                                {COE_CANTONAL_DETAIL_COLS.map(([key]) => (
                                  <td key={`coe-c-${rowIndex}-${key}`} className={key === 'Estado' ? 'coe-status-active' : ''}>
                                    {key === '__no__'
                                      ? rowIndex + 1
                                      : ['FechaInicial', 'FechaCierre'].includes(key)
                                        ? (formatDeclarationDate(row?.[key]) || '--')
                                        : (row?.[key] ?? '--')}
                                  </td>
                                ))}
                              </tr>
                            ))}</tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {copaeActivos.length > 0 && (
                      <div className="coe-block">
                        <h4>Se registran {formatInt(copaeActivos.length)} COE parroquiales:</h4>
                        <div className="table-wrap coe-table-wrap">
                          <table className="coe-table copae-table">
                            <thead><tr>{COPAE_COLS.map(([, label]) => <th key={`copae-${label}`}>{label}</th>)}</tr></thead>
                            <tbody>{copaeActivos.map((row, rowIndex) => (
                              <tr key={`copae-${rowIndex}`}>
                                {COPAE_COLS.map(([key]) => (
                                  <td key={`copae-${rowIndex}-${key}`} className={key === 'Estado' ? 'coe-status-active' : ''}>
                                    {key === '__no__' ? rowIndex + 1 : key === 'FechaInicial' ? formatDeclarationDate(row?.[key]) : (row?.[key] ?? '--')}
                                  </td>
                                ))}
                              </tr>
                            ))}</tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {tipo === 'lluvias' && (eventosAltoImpactoItems.length > 0 || isReport24h) && (
              <div className="high-impact-section">
                <div className="block-title pt-4">8. Eventos adversos de alto impacto</div>
                <p className="high-impact-intro">{eventosAltoImpactoItems.length
                  ? 'A continuación, se detallan los eventos adversos relevantes de este periodo:'
                  : 'No se registraron eventos adversos de alto impacto para el período consultado.'}</p>
                {eventosAltoImpactoPorZona.map(([zone, zoneItems]) => (
                  <div className="high-impact-zone" key={`zona-${zone}`}>
                    <h3>Zona {zone}</h3>
                    <ul className="high-impact-list">
                      {zoneItems.map((item, itemIndex) => {
                        const affectations = splitReportLines(item?.Afectaciones).map(formatAffectationLine)
                        const responseActionGroups = highImpactResponseActionGroups(item)
                        const eventMeta = highImpactEventMetaText(item)
                        return (
                          <li key={`impacto-${item?.EventoAdversoID ?? `${zone}-${itemIndex}`}`}>
                            <p className="high-impact-description">
                              <strong>{item?.Ubicacion || 'Ubicación no registrada'}.</strong>
                            </p>
                            {eventMeta && <p className="high-impact-event-meta">{eventMeta}</p>}
                            {String(item?.Antecedentes ?? '').trim() && <p>{String(item.Antecedentes).trim()}</p>}
                            {String(item?.SituacionActual ?? '').trim() && <p>{String(item.SituacionActual).trim()}</p>}
                            {affectations.length > 0 && (
                              <div className="high-impact-affectations">
                                {affectations.map((line, lineIndex) => <p key={`afectacion-${lineIndex}`}>- {line}.</p>)}
                              </div>
                            )}
                            {responseActionGroups.length > 0 && (
                              <div className="high-impact-response">
                                <strong>Acciones de respuesta:</strong>
                                {responseActionGroups.map((group, groupIndex) => (
                                  <p key={`respuesta-${group.date || groupIndex}`}>
                                    - {group.actions.map((action, actionIndex) => {
                                      return (
                                        <span key={`respuesta-${groupIndex}-${actionIndex}`}>
                                          {actionIndex > 0 && ' '}
                                          {actionIndex === 0 && group.date && <strong>{group.date}:</strong>}
                                          {actionIndex === 0 && group.date && (action.institution || action.description) ? ' ' : ''}
                                          {action.institution && <strong>{action.institution}</strong>}
                                          {action.institution && action.description ? ' ' : ''}{action.description}
                                          {action.finalized && <> (<span className="high-impact-status-finalized">finalizado</span>).</>}
                                        </span>
                                      )
                                    })}
                                  </p>
                                ))}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {!isReport24h && tipo === 'lluvias' && items.length > 0 && (
              <div className="impact-map-section sitrep-final-section">
                <div className="block-title pt-4">9. Mapa de Personas Impactadas por lluvias {isCantonalSitrep ? `en el cantón ${selectedCantonName}, provincia de ${selectedProvinceName}` : 'a Nivel Nacional'}</div>
                <div className="province-impact-section">
                  <div className="province-impact-comparison">
                    <div className="province-impact-map-panel">
                      <svg className="impact-map-svg" viewBox="0 0 600 600" role="img" aria-label={isCantonalSitrep ? `Mapa cantonal de ${selectedProvinceName}` : 'Mapa de personas impactadas por provincia'}>
                        {isCantonalSitrep && provincialCantonMap
                          ? provincialCantonMap.cantons.map((canton) => {
                            const value = cantonImpactValue(provincialCantonMap.summary, canton.name)
                            const fill = impactColor(value, provincialCantonMap.summary.maximum, value !== undefined).hex
                            const [labelX, labelY] = cantonLabelPoint(canton, provincialCantonMap.project)
                            return (
                              <g key={`mapa-canton-${canton.id}`}>
                                <path
                                  d={cantonPathData(canton, provincialCantonMap.project)}
                                  fill={fill}
                                  fillRule="evenodd"
                                  stroke={fill}
                                  strokeWidth="3.2"
                                  strokeLinejoin="round"
                                  strokeLinecap="round"
                                />
                                <path
                                  d={cantonPathData(canton, provincialCantonMap.project)}
                                  fill="none"
                                  stroke="#465568"
                                  strokeWidth="0.9"
                                  strokeLinejoin="round"
                                  strokeLinecap="round"
                                >
                                  <title>{`${canton.name}: ${value === undefined ? 'sin datos' : `${formatInt(value)} personas impactadas`}`}</title>
                                </path>
                                <text className="impact-map-label canton-impact-map-label" x={labelX} y={labelY}>
                                  {canton.name.toUpperCase()}
                                </text>
                              </g>
                            )
                          })
                          : ECUADOR_PROVINCES.map((province) => {
                          const value = provinceImpactValue(provinceImpactSummary, province.name)
                          const fill = impactColor(value, provinceImpactSummary.maximum, value !== undefined).hex
                          return (
                            <g key={`mapa-${province.name}`}>
                              <path
                                d={provincePathData(province)}
                                fill={fill}
                                fillRule="evenodd"
                                stroke="#3f4b3f"
                                strokeWidth="1.1"
                              />
                              <text className="impact-map-label" x={province.label[0]} y={province.label[1]}>
                                {shortProvinceLabel(province.name)}
                              </text>
                            </g>
                          )
                        })}
                      </svg>
                    </div>
                  </div>

                  <div className="province-impact-scale">
                    <strong>Escala de afectación (Población impactada)</strong>
                    <div className="province-impact-scale-items">
                      {impactLegend().map((entry) => (
                        <div key={`escala-${entry.level}`}>
                          <span style={{ background: entry.color.hex }} />
                          <small>{entry.label}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="impact-map-credit">SitRep generado por la Dirección de Monitoreo de Eventos Adversos de la Secretaría Nacional de Gestión de Riesgos.</p>
                <div className="sitrep-signoffs">
                  <div>
                    <h4>SitRep elaborado por:</h4>
                    <p><strong>Nombre:</strong> {analystName.trim() || 'Pendiente de ingresar'}</p>
                    <p><strong>Correo electrónico:</strong> {analystEmail.trim() || 'Pendiente de ingresar'}</p>
                    <p><strong>Teléfono:</strong> 04 2593500 ext. 1602</p>
                  </div>
                  <div>
                    <h4>SitRep aprobado por:</h4>
                    <p><strong>Nombre:</strong> Stalin Jiménez - Director de Monitoreo de Eventos Adversos</p>
                    <p><strong>Correo electrónico:</strong> director.monitoreo@gestionderiesgos.gob.ec</p>
                    <p><strong>Teléfono:</strong> 04 2593500 ext. 1602</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {showWhatsAppModal && (
          <div className="whatsapp-modal-backdrop" role="presentation" onMouseDown={() => setShowWhatsAppModal(false)}>
            <section
              className="whatsapp-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="whatsapp-modal-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="whatsapp-modal-header">
                <h2 id="whatsapp-modal-title">Mensaje para WhatsApp</h2>
                <button type="button" className="whatsapp-modal-close" aria-label="Cerrar" onClick={() => setShowWhatsAppModal(false)}>×</button>
              </div>
              <p>El mensaje está generado con los datos de las tablas de cuerpos hídricos.</p>
              <textarea className="whatsapp-message-text" readOnly value={whatsAppWaterMessage} aria-label="Mensaje de cuerpos hídricos para WhatsApp" />
              <div className="whatsapp-modal-actions">
                <button type="button" onClick={onCopyWhatsAppMessage}>Copiar mensaje</button>
                <button type="button" className="secondary" onClick={() => setShowWhatsAppModal(false)}>Cerrar</button>
              </div>
              {whatsAppCopyStatus && <p className="whatsapp-copy-status" aria-live="polite">{whatsAppCopyStatus}</p>}
            </section>
          </div>
        )}

        {showRawJson && responseData && (
          <div className="result">
            <p>Total: <strong>{responseData.total ?? 0}</strong></p>
            <pre>{JSON.stringify(responseData, null, 2)}</pre>
          </div>
        )}
      </section>
    </main>
  )
}

export default SitrepCantonalApp
