function numericValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const raw = String(value ?? '').trim()
  const normalized = raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

export function normalizeRoadCategory(value) {
  const original = String(value || '').trim()
  const normalized = original.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (normalized.includes('primer')) return 'Primer orden'
  if (normalized.includes('segundo')) return 'Segundo orden'
  if (normalized.includes('tercer')) return 'Tercer orden'
  return original || 'Sin categoría'
}

export function aggregateRoadCategories(rows = []) {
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
  return labels.map((label) => ({ label, value: totals.get(label) || 0 })).filter((row) => row.value !== 0)
}
