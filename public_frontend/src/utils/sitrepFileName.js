// Nombre de los archivos del SITREP (PDF y Word):
//   SitRep_No_125_Lluvias_29082026_al_04122026_15h00.pdf
// Número del formulario, fecha "Desde", fecha "Hasta" y hora de "Hasta".
// prefix cambia el inicio (p. ej. Infografia_SitRep, Reporte_24h) y territory
// agrega la provincia. En el SITREP provincial (reportScope 'provincial') se usa
// la provincia elegida: SitRep_No_125_Lluvias_El_Oro_29082026_al_04122026_15h00.pdf

function parts(value, fallback) {
  const raw = String(value ?? '').trim()
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/)
  if (match) return { year: match[1], month: match[2], day: match[3], hour: match[4] ?? '00', minute: match[5] ?? '00' }
  const date = value instanceof Date && !Number.isNaN(value.getTime()) ? value : fallback
  const pad = (number) => String(number).padStart(2, '0')
  return {
    year: String(date.getFullYear()), month: pad(date.getMonth() + 1), day: pad(date.getDate()),
    hour: pad(date.getHours()), minute: pad(date.getMinutes()),
  }
}

const clean = (value) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '')

// Nombres de provincia muy largos se abrevian en el archivo.
const shortPlace = (value) => (/^santo_domingo/i.test(value) ? 'Sto_Domingo' : value)

export function sitrepFileName({ sitrepNumber, startDate, endDate, reportScope, provinceName } = {}, extension = 'pdf', { prefix = 'SitRep', territory = '' } = {}) {
  const place = shortPlace(clean(territory || (reportScope === 'provincial' ? provinceName : '')))
  const now = new Date()
  const start = parts(startDate, now)
  const end = parts(endDate, now)
  const number = String(sitrepNumber ?? '').trim().replace(/[^\w-]+/g, '')
  return [
    prefix,
    ...(number ? ['No', number] : []),
    'Lluvias',
    ...(place ? [place] : []),
    `${start.day}${start.month}${start.year}`,
    'al',
    `${end.day}${end.month}${end.year}`,
    `${end.hour}h${end.minute}`,
  ].join('_') + `.${extension}`
}
