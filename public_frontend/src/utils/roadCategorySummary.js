function numericValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const raw = String(value ?? '').trim()
  const normalized = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

const hasValue = (value) => value !== undefined && value !== null && String(value).trim() !== ''

// Reparte un total (en centésimas) entre partes con el método del mayor residuo:
// cada parte queda a menos de 0,01 de su valor exacto y la suma es exactamente el total.
function apportion(exactValues, targetTotal) {
  const target = Math.round(targetTotal * 100)
  const floors = exactValues.map((value) => Math.floor(value * 100 + 1e-9))
  let remaining = target - floors.reduce((total, value) => total + value, 0)
  const parts = exactValues.map((value, index) => ({ index, value, remainder: value * 100 - floors[index] }))
  const result = [...floors]
  if (!parts.length) return result
  // Sube primero las de mayor residuo; si sobra, baja las de menor residuo.
  // En empate se ajusta la parte más grande (menor distorsión relativa).
  const up = [...parts].sort((a, b) => b.remainder - a.remainder || b.value - a.value)
  const down = [...parts].sort((a, b) => a.remainder - b.remainder || b.value - a.value)
  for (let i = 0; remaining > 0; i = (i + 1) % up.length, remaining -= 1) result[up[i].index] += 1
  for (let i = 0, guard = 0; remaining < 0 && guard < down.length * 100; i = (i + 1) % down.length, guard += 1) {
    if (result[down[i].index] > 0) { result[down[i].index] -= 1; remaining += 1 }
  }
  return result.map((value) => value / 100)
}

// Total oficial de km de vías afectadas del SITREP. Los metros son el dato
// exacto (59.940 m = 59,94 km); los km por provincia llegan ya redondeados y
// su suma acumula error (p. ej. 59,97 km).
export function roadKilometersTotal(items = []) {
  const withMeters = items.some((row) => hasValue(row?.AfectadosMetros))
  const exact = withMeters
    ? items.reduce((total, row) => total + numericValue(row?.AfectadosMetros), 0) / 1000
    : items.reduce((total, row) => total + numericValue(row?.AfectadosKilometros), 0)
  return Math.round(exact * 100) / 100
}

// Unifica los km por fila con los metros para que filas, totales, tarjetas e
// infografía cuadren. Solo corrige diferencias de redondeo; si los km y los
// metros difieren más que eso, se respetan los datos tal como llegan.
export function reconcileRoadKilometers(items = []) {
  if (!Array.isArray(items) || !items.some((row) => hasValue(row?.AfectadosMetros))) return items
  const reported = items.reduce((total, row) => total + numericValue(row?.AfectadosKilometros), 0)
  const total = roadKilometersTotal(items)
  if (Math.abs(reported - total) > 0.005 * items.length + 0.01) return items
  const exact = items.map((row) => numericValue(row?.AfectadosMetros) / 1000)
  const apportioned = apportion(exact, total)
  return items.map((row, index) => (
    hasValue(row?.AfectadosKilometros) || exact[index]
      ? { ...row, AfectadosKilometros: apportioned[index] }
      : row
  ))
}

export function normalizeRoadCategory(value) {
  const original = String(value || '').trim()
  const normalized = original.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (normalized.includes('primer')) return 'Primer orden'
  if (normalized.includes('segundo')) return 'Segundo orden'
  if (normalized.includes('tercer')) return 'Tercer orden'
  return original || 'Sin categoría'
}

// Categorías que no son primer, segundo ni tercer orden ("No definido", etc.):
// no se muestran como indicador en el SITREP.
export function isUndefinedRoadCategory(label) {
  return !['Primer orden', 'Segundo orden', 'Tercer orden'].includes(normalizeRoadCategory(label))
}

// targetTotal: total oficial de km del SITREP. Si las categorías solo difieren
// por redondeo, se ajustan para que su suma sea exactamente ese total.
export function aggregateRoadCategories(rows = [], targetTotal = null) {
  const totals = new Map()
  rows.forEach((row) => {
    const label = normalizeRoadCategory(row?.['Categoria de Vía'] || row?.Categoria || row?.categoria)
    const value = numericValue(row?.Kilometros ?? row?.kilometros)
    totals.set(label, (totals.get(label) || 0) + value)
  })

  const preferredOrder = ['Primer orden', 'Segundo orden', 'Tercer orden']
  const labels = [
    ...preferredOrder.filter((label) => totals.has(label)),
    ...[...totals.keys()].filter((label) => !preferredOrder.includes(label)).sort((a, b) => a.localeCompare(b, 'es')),
  ]
  let result = labels.map((label) => ({ label, value: totals.get(label) || 0 })).filter((row) => row.value !== 0)
  if (Number.isFinite(targetTotal) && targetTotal > 0 && result.length) {
    const current = result.reduce((total, row) => total + row.value, 0)
    if (Math.abs(current - targetTotal) <= 0.005 * rows.length + 0.01) {
      const apportioned = apportion(result.map((row) => row.value), targetTotal)
      result = result.map((row, index) => ({ ...row, value: apportioned[index] }))
    }
  }
  return result
}

// Ubica primer, segundo y tercer orden en la columna izquierda de los
// indicadores (lado a lado con los demás indicadores del grupo). Devuelve una
// lista plana para pintar de dos en dos; null es una celda vacía.
export function roadColumnLayout(roads = [], others = []) {
  if (!roads.length) return others
  const layout = []
  roads.forEach((road, index) => layout.push(road, others[index] ?? null))
  return [...layout, ...others.slice(roads.length)]
}
