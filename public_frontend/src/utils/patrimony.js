// Indicador de Bienes Patrimoniales del SITREP (PDF, Word y HTML). Toma la primera columna
// del servicio cuyo nombre contenga "Bienes Patrimoniales"; si el servicio aún no la
// envía, el indicador se muestra igual con valor 0.

export const PATRIMONY_LABEL = 'Bienes Patrimoniales'
export const PATRIMONY_ICON = 'Infraestructura pública afectada.png'

export function patrimonyKey(items = []) {
  for (const row of items) {
    const key = Object.keys(row || {}).find((name) => /patrimon/i.test(name))
    if (key) return key
  }
  return null
}

export function patrimonyTotal(items = []) {
  const key = patrimonyKey(items)
  if (!key) return 0
  return items.reduce((total, row) => {
    const value = Number(String(row?.[key] ?? '').replace(',', '.'))
    return total + (Number.isFinite(value) ? value : 0)
  }, 0)
}
