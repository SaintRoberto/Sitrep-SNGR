import { API_BASE_URL, authRequest } from '../authApi.js'
import { impactLevelNumber } from './impactMap.js'
import { reconcileRoadKilometers } from './roadCategorySummary.js'
import { buildEventosLluviasPdf } from './pdfReport.js'
import { sitrepFileName } from './sitrepFileName.js'

const PUBLIC_API_KEY = import.meta.env.VITE_PUBLIC_API_KEY || ''

const ENDPOINTS = {
  mainNational: '/api/public/eventos-por-lluvias',
  mainProvincial: '/api/public/sitrep-provincial/eventos-por-lluvias',
  typeNational: '/api/public/eventos-por-tipo-lluvias',
  typeProvincial: '/api/public/sitrep-provincial/eventos-por-tipo-lluvias',
  dpa: '/api/public/eventos-por-lluvias-total-por-dpa',
  assistanceSngr: '/api/public/asistencia-humanitaria-por-sngr-por-lluvias',
  assistanceSndgird: '/api/public/asistencia-humanitaria-por-sndgird-por-lluvias',
  sheltersOpen: '/api/public/alojamientos-temporales-abiertos-por-lluvias',
  sheltersClosed: '/api/public/alojamientos-temporales-cerrados-por-lluvias',
  sheltersImplemented: '/api/public/alojamientos-temporales-implementados-por-lluvias',
  deceased: '/api/public/personas-fallecidas-por-lluvias',
  monthly: '/api/public/eventos-lluvias-total-por-mes',
  roads: '/api/public/eventos-por-lluvias-km-vias-por-categoria',
  waterOverflowed: '/api/public/cuerpos-hidricos-desbordados-por-lluvias',
  waterRising: '/api/public/cuerpos-hidricos-tendencia-a-aumentar-por-lluvias',
  alerts: '/api/public/niveles-alerta-por-lluvias',
  emergencies: '/api/public/declaratorias-emergencia-por-lluvias',
  coe: '/api/public/coes-activados-por-lluvias',
  highImpact: '/api/public/eventos-alto-impacto-por-lluvias',
  detail2: '/api/public/sitrep-provincial-lluvias/detalle2',
  eventAssistance: '/api/public/sitrep-provincial-lluvias/asistencia-evento',
  bonosNational: '/api/public/bonos-por-lluvias',
  bonosProvincial: '/api/public/sitrep-provincial-lluvias/bonos',
}

function buildPublicUrl(path, { desde, hasta, provinceId, extra = {} }) {
  const params = new URLSearchParams({ api_key: PUBLIC_API_KEY })
  if (desde) params.set('desde', desde)
  if (hasta) params.set('hasta', hasta)
  if (provinceId) params.set('ProvinciaID', String(provinceId))
  Object.entries(extra).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  return `${API_BASE_URL}${path}?${params}`
}

async function fetchPayload(path, options, token) {
  const response = await fetch(buildPublicUrl(path, options), {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Error consultando ${path}`)
  return data
}

async function fetchItems(path, options, token) {
  const data = await fetchPayload(path, options, token)
  return Array.isArray(data.items) ? data.items : []
}

// Asistencia humanitaria: además de las filas trae el detalle de la categoría "Otros".
async function fetchAssistance(path, options, token) {
  const data = await fetchPayload(path, options, token)
  return { items: Array.isArray(data.items) ? data.items : [], detalleOtros: data.detalleOtros || '' }
}

function subtractDays(value, days) {
  const date = new Date(value)
  date.setDate(date.getDate() - days)
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function enrichActivities(events, provinceId, token) {
  return Promise.all(events.map(async (event) => {
    const eventId = Number(event?.EventoAdversoID)
    if (!eventId) return { ...event, Actividades: [] }
    const path = `${ENDPOINTS.highImpact}/${encodeURIComponent(eventId)}/actividades`
    const activities = await fetchItems(path, { provinceId }, token)
    return { ...event, Actividades: activities }
  }))
}

async function loadReportData({ desde, hasta, province, token }) {
  if (!PUBLIC_API_KEY) throw new Error('Falta VITE_PUBLIC_API_KEY en el frontend')
  const provincial = Boolean(province)
  const provinceId = province?.id || null
  const common = { desde, hasta, provinceId }
  const highImpactRange = { ...common, desde: subtractDays(hasta, 15), extra: { cantidad: 15 } }

  const requests = {
    items: fetchItems(provincial ? ENDPOINTS.mainProvincial : ENDPOINTS.mainNational, common, token),
    tipoLluviasItems: fetchItems(provincial ? ENDPOINTS.typeProvincial : ENDPOINTS.typeNational, common, token),
    dpa: fetchItems(ENDPOINTS.dpa, common, token),
    asistenciaItems: fetchAssistance(ENDPOINTS.assistanceSngr, common, token),
    asistenciaSNDGIRDItems: fetchAssistance(ENDPOINTS.assistanceSndgird, common, token),
    alojamientosItems: fetchItems(ENDPOINTS.sheltersOpen, common, token),
    alojamientosCerradosItems: fetchItems(ENDPOINTS.sheltersClosed, common, token),
    alojamientosImplementadosItems: fetchItems(ENDPOINTS.sheltersImplemented, common, token),
    personasFallecidasItems: fetchItems(ENDPOINTS.deceased, common, token),
    eventosMesItems: fetchItems(ENDPOINTS.monthly, common, token),
    viasCategoriaItems: fetchItems(ENDPOINTS.roads, common, token),
    waterBodiesOverflowed: fetchItems(ENDPOINTS.waterOverflowed, common, token),
    waterBodiesRising: fetchItems(ENDPOINTS.waterRising, common, token),
    alertDeclarations: fetchItems(ENDPOINTS.alerts, common, token),
    emergencyDeclarations: fetchItems(ENDPOINTS.emergencies, common, token),
    nationalCoeItems: fetchItems(ENDPOINTS.coe, { ...common, extra: { tipo: 'COE-N' } }, token),
    provincialCoeItems: fetchItems(ENDPOINTS.coe, { ...common, extra: { tipo: 'COE-P' } }, token),
    municipalCoeItems: fetchItems(ENDPOINTS.coe, { ...common, extra: { tipo: 'COE-M' } }, token),
    parishCoeItems: fetchItems(ENDPOINTS.coe, { ...common, extra: { tipo: 'COE Parroquial' } }, token),
    highImpactEvents: fetchItems(ENDPOINTS.highImpact, highImpactRange, token),
    bonos: fetchPayload(provincial ? ENDPOINTS.bonosProvincial : ENDPOINTS.bonosNational, common, token),
  }
  if (provincial) {
    requests.provincialDetail2Items = fetchItems(ENDPOINTS.detail2, { ...common, extra: { cantidad: 15 } }, token)
    requests.provincialEventAssistanceItems = fetchItems(ENDPOINTS.eventAssistance, { ...common, extra: { donante: 'SNGR' } }, token)
  }
  const keys = Object.keys(requests)
  const values = await Promise.all(Object.values(requests))
  const data = Object.fromEntries(keys.map((key, index) => [key, values[index]]))
  data.asistenciaOtrosDetalle = data.asistenciaItems.detalleOtros
  data.asistenciaItems = data.asistenciaItems.items
  data.asistenciaSNDGIRDOtrosDetalle = data.asistenciaSNDGIRDItems.detalleOtros
  data.asistenciaSNDGIRDItems = data.asistenciaSNDGIRDItems.items
  data.bonosItems = Array.isArray(data.bonos?.items) ? data.bonos.items : []
  data.bonosDetalle = data.bonos?.detalleBonos || ''
  delete data.bonos
  data.highImpactEvents = await enrichActivities(data.highImpactEvents, provinceId, token)
  if (data.provincialDetail2Items) {
    data.provincialDetail2Items = await enrichActivities(data.provincialDetail2Items, provinceId, token)
  }
  // Km de vías unificados con los metros: mismos valores en SITREP e infografía.
  data.items = reconcileRoadKilometers(data.items)
  data.dpaTotals = data.dpa[0] || null
  delete data.dpa
  if (provincial) {
    data.nationalCoeItems = []
    data.provincialCoeItems = data.provincialCoeItems.map((row) => ({ Provincia: province.name, ...row }))
    data.municipalCoeItems = data.municipalCoeItems.map((row) => ({ Provincia: province.name, ...row }))
    data.parishCoeItems = data.parishCoeItems.map((row) => ({ Provincia: province.name, ...row }))
  }
  return data
}

async function uploadPdf({ blob, filename, reportDate, territory, token }) {
  const form = new FormData()
  form.append('file', blob, filename)
  form.append('filename', filename)
  form.append('report_date', reportDate)
  form.append('territory', territory)
  return authRequest('/api/google-drive/upload-sitrep', { token, method: 'POST', body: form })
}

async function generateOne({ desde, hasta, province, token, analystName, analystEmail }) {
  const data = await loadReportData({ desde, hasta, province, token })
  const reportScope = province ? 'provincial' : 'national'
  const affectationLevel = impactLevelNumber(
    data.items.reduce((total, row) => total + (Number(row?.ImpactadasPersonas) || 0), 0)
  )
  const doc = await buildEventosLluviasPdf({
    ...data,
    startDate: desde,
    endDate: hasta,
    reportScope,
    provinceName: province?.name || '',
    provinciaId: province?.id || null,
    analystName,
    analystEmail,
    affectationLevel,
    report24h: false,
  })
  const reportDate = hasta.slice(0, 10)
  const territory = province?.name || 'Nacional'
  const filename = sitrepFileName({ startDate: desde, endDate: hasta }, 'pdf', { territory: province?.name || '' })
  const uploaded = await uploadPdf({ blob: doc.output('blob'), filename, reportDate, territory, token })
  return { territory, filename, ...uploaded.file }
}

export async function generateAndUploadSitrepBatch({
  provinces,
  includeNational,
  desde,
  hasta,
  token,
  analystName = '',
  analystEmail = '',
  onProgress = () => {},
}) {
  const jobs = [
    ...provinces.map((province) => ({ province, label: province.name })),
    ...(includeNational ? [{ province: null, label: 'Nacional' }] : []),
  ]
  const results = []
  for (let index = 0; index < jobs.length; index += 1) {
    const job = jobs[index]
    onProgress({ current: index + 1, total: jobs.length, label: job.label, phase: 'generating', results })
    const result = await generateOne({ desde, hasta, province: job.province, token, analystName, analystEmail })
    results.push(result)
    onProgress({ current: index + 1, total: jobs.length, label: job.label, phase: 'uploaded', results })
  }
  return results
}
