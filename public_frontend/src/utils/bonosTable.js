// Tabla de bonos del MTDH (SP spSitRepNac/Prov-Lluvias-Bonos), común a HTML,
// PDF y Word: columnas por provincia (nacional) o cantón (provincial), cada tipo
// de bono, personas y familias beneficiadas. Las columnas cuyo total es 0 no se
// muestran. Debajo va el "Detalle Bonos" (2do conjunto de resultados) tal cual.

const num = (value) => {
  const number = Number(String(value ?? '').trim())
  return Number.isFinite(number) ? number : 0
}

const bonoLabel = (key) => {
  if (/contingencia/i.test(key)) return 'Número de Bonos de Contingencia HABILITADOS'
  if (/^bono de emergencia$/i.test(key)) return 'Número de Bonos de Emergencia HABILITADOS'
  const match = /^bono de (.+)$/i.exec(key)
  return match ? `Número de Bonos de ${match[1]} HABILITADOS` : key
}

export function buildBonosTable(items = [], provincial = false) {
  const rows = Array.isArray(items) ? items : []
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row || {})))]
  const total = (key) => rows.reduce((acc, row) => acc + num(row?.[key]), 0)
  const locationKey = provincial
    ? 'Canton'
    : keys.includes('Provincias') ? 'Provincias' : 'Provincia'
  const bonoKeys = keys.filter((key) => /bono/i.test(key) && !/^total bonos$/i.test(key) && total(key) !== 0)
  const totalBonos = keys.includes('Total Bonos') ? total('Total Bonos') : bonoKeys.reduce((acc, key) => acc + total(key), 0)
  const columns = [
    { key: locationKey, label: provincial ? 'CANTÓN' : 'PROVINCIA', type: 'text' },
    ...bonoKeys.map((key) => ({ key, label: bonoLabel(key), type: 'number' })),
    ...(bonoKeys.length > 1 && keys.includes('Total Bonos') ? [{ key: 'Total Bonos', label: 'Total Bonos', type: 'number' }] : []),
    ...['Personas Beneficiadas', 'Familias Beneficiadas']
      .filter((key) => keys.includes(key) && total(key) !== 0)
      .map((key) => ({ key, label: key === 'Personas Beneficiadas' ? 'Personas beneficiadas' : 'Familias beneficiadas', type: 'number' })),
  ]
  const onlyContingencia = bonoKeys.length === 1 && /contingencia/i.test(bonoKeys[0])
  // El SP devuelve los valores como texto: se pasan a número para formatearlos.
  const numberKeys = columns.filter((column) => column.type === 'number').map((column) => column.key)
  return {
    rows: rows.map((row) => ({ ...row, ...Object.fromEntries(numberKeys.map((key) => [key, num(row?.[key])])) })),
    columns,
    total: totalBonos,
    totals: Object.fromEntries(columns.filter((column) => column.type === 'number').map((column) => [column.key, total(column.key)])),
    // "El MTDH registra 32.157 bonos de contingencia habilitados, conforme al siguiente detalle:"
    bonosText: `${totalBonos === 1 ? 'bono' : 'bonos'}${onlyContingencia ? ' de contingencia' : ''} ${totalBonos === 1 ? 'habilitado' : 'habilitados'}`,
    visible: rows.length > 0 && totalBonos > 0,
  }
}

export function bonosDetail(detail) {
  return String(detail ?? '').trim()
}
