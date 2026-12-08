// Nota "* Otros" debajo de las tablas de Asistencia Humanitaria (SNGR y SNDGIRD).
// El SP devuelve en un segundo conjunto de resultados qué comprende la categoría
// "Otros" (p. ej. "La categoria Otros comprende: 582 Otro."). La nota solo se
// muestra si la tabla tiene entregas en "Otros"; la columna pasa a llamarse "* Otros".

export const OTROS_KEY = 'Otros'
export const OTROS_LABEL = '* Otros'

function number(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const raw = String(value ?? '').trim()
  const normalized = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

export function otrosNote(items, detail) {
  const total = (items || []).reduce((acc, row) => acc + number(row?.[OTROS_KEY]), 0)
  const text = String(detail ?? '')
    .trim()
    .replace(/^la\s+categor[ií]a\s+otros\s+comprende\s*:\s*/i, '')
  if (total <= 0 || !text) return ''
  return text
}
