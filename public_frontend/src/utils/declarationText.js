// Texto de las declaratorias para la infografía (PDF y Word): solo territorios
// con su fecha, sin las observaciones largas de cada registro.
//   Provinciales: "Guayas (04/09/2026). Los Ríos (01/10/2026)."
//   Alertas cantonales: "Guayas: Pedro Carbo, Balzar y Nobol."
//   Emergencias cantonales: "Eloy Alfaro (28/09/2026), Muisne (04/10/2026)."
// Devuelve segmentos { text, bold, name } para que cada formato aplique estilo.

export const NATIONAL_ALERT_TEXT = 'Mediante RESOLUCIÓN Nro. SNGR-238-2026 del 29 de agosto 2026, se declaró en ALERTA ROJA en todo el territorio nacional, y en aplicación del artículo 69 del Reglamento General a la Ley Orgánica para la Gestión Integral del Riesgo de Desastres, considerando que el evento El Niño está en curso.'

const EMPTY = [{ text: 'Sin registros reportados.' }]

const clean = (value) => String(value ?? '').trim()

export function declarationScope(row) {
  return clean(row?.Ambito || row?.Ámbito || row?.Tipo).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function declarationDate(row) {
  const raw = clean(row?.FechaInicio ?? row?.Fecha ?? row?.FechaDeclaratoria ?? row?.FechaResolucion)
  if (!raw) return ''
  const iso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`
  const local = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (local) return `${local[1].padStart(2, '0')}/${local[2].padStart(2, '0')}/${local[3]}`
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return ''
  // En UTC, igual que el SITREP: el servicio manda "... 00:00:00 GMT" y en hora de
  // Ecuador (UTC-5) eso caería en el día anterior.
  return `${String(parsed.getUTCDate()).padStart(2, '0')}/${String(parsed.getUTCMonth() + 1).padStart(2, '0')}/${parsed.getUTCFullYear()}`
}

function spanishList(values) {
  return values.length > 1 ? `${values.slice(0, -1).join(', ')} y ${values.at(-1)}` : values.join('')
}

// Un territorio por nombre (el primero que aparece, con su fecha).
function uniqueBy(rows, key) {
  const seen = new Map()
  rows.forEach((row) => {
    const name = clean(row?.[key])
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), { name, date: declarationDate(row) })
  })
  return [...seen.values()]
}

function namedWithDates(entries, separator) {
  if (!entries.length) return EMPTY
  return entries.flatMap(({ name, date }, index) => [
    { text: name, bold: true, name: true },
    { text: `${date ? ` (${date})` : ''}${index === entries.length - 1 ? '.' : separator}` },
  ])
}

function cantonsByProvince(rows) {
  const provinces = new Map()
  rows.forEach((row) => {
    const province = clean(row?.Provincia) || 'Sin provincia'
    const canton = clean(row?.Canton ?? row?.Cantón)
    if (!canton) return
    if (!provinces.has(province)) provinces.set(province, [])
    const cantons = provinces.get(province)
    if (!cantons.includes(canton)) cantons.push(canton)
  })
  const entries = [...provinces.entries()]
  if (!entries.length) return EMPTY
  return entries.flatMap(([province, cantons], index) => [
    { text: `${province}:`, bold: true, name: true },
    { text: ` ${spanishList(cantons)}.${index === entries.length - 1 ? '' : ' '}` },
  ])
}

export function declarationBlocks(alertRows = [], emergencyRows = []) {
  const byScope = (rows, scope) => rows.filter((row) => declarationScope(row).includes(scope))
  const nationalAlerts = byScope(alertRows, 'nac')
  const provincialAlerts = byScope(alertRows, 'prov')
  const cantonalAlerts = byScope(alertRows, 'cant')
  const provincialEmergencies = byScope(emergencyRows, 'prov')
  const cantonalEmergencies = byScope(emergencyRows, 'cant')
  return [
    { count: nationalAlerts.length, title: 'Declaratoria de alerta roja Nacional:', alert: true, segments: nationalAlerts.length ? [{ text: NATIONAL_ALERT_TEXT }] : EMPTY },
    { count: provincialAlerts.length, title: 'Declaratorias de alerta roja Provinciales:', alert: true, segments: namedWithDates(uniqueBy(provincialAlerts, 'Provincia'), '. ') },
    { count: cantonalAlerts.length, title: 'Declaratorias de alerta roja Cantonales:', alert: true, segments: cantonsByProvince(cantonalAlerts) },
    { count: provincialEmergencies.length, title: 'Declaratorias de Emergencias Provinciales:', alert: false, segments: namedWithDates(uniqueBy(provincialEmergencies, 'Provincia'), '. ') },
    { count: cantonalEmergencies.length, title: 'Declaratorias de Emergencias Cantonales:', alert: false, segments: namedWithDates(uniqueBy(cantonalEmergencies, 'Canton'), ', ') },
  ]
}
