export function spanishList(values) {
  return values.length > 1 ? `${values.slice(0, -1).join(', ')} y ${values.at(-1)}` : values.join('')
}

// Alojamientos implementados: la misma fuente que la tabla 5.3 del SITREP.
// Si no se recibe esa lista se usa la de alojamientos abiertos.
function implementedRows(options = {}) {
  const implemented = options.alojamientosImplementadosItems
  return Array.isArray(implemented) && implemented.length ? implemented : (options.alojamientosItems || [])
}

export function implementedShelterCount(options = {}) {
  const implemented = options.alojamientosImplementadosItems
  return Array.isArray(implemented) ? implemented.length : 0
}

// Provincias en orden de aparición, con el número de alojamientos entre
// paréntesis cuando hay más de uno: "Orellana, Chimborazo (2), ... y Azuay".
export function shelterProvinces(options = {}) {
  const counts = new Map()
  implementedRows(options).forEach((row) => {
    const province = String(row?.Provincia || '').trim()
    if (province) counts.set(province, (counts.get(province) || 0) + 1)
  })
  return [...counts.entries()].map(([province, count]) => (count > 1 ? `${province} (${count})` : province))
}

export function shelterLocationText(options = {}) {
  const provinces = shelterProvinces(options)
  return provinces.length ? `Provincias de: ${spanishList(provinces)}.` : 'Sin alojamientos implementados reportados.'
}
