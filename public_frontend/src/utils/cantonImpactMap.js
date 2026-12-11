import { ECUADOR_CANTONS } from './ecuadorCantonGeometry.js'
import { normalizeProvinceName } from './impactMap.js'

function n(value) {
  const number = Number(String(value ?? 0).replace(',', '.'))
  return Number.isFinite(number) ? number : 0
}

export function normalizeTerritory(value) {
  const cleaned = String(value || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\bcrnel\.?\b/gi, 'coronel')
    .replace(/\bgnral\.?\b/gi, 'general')
    .replace(/\b(canton|cantón)\b/gi, '')
    .trim()
  return normalizeProvinceName(cleaned)
}

function coordinatePairs(canton) {
  const pairs = []
  const visit = (value) => {
    if (!Array.isArray(value)) return
    if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
      pairs.push(value)
      return
    }
    value.forEach(visit)
  }
  visit(canton?.coordinates)
  return pairs
}

export function provinceCantons(provinceName) {
  const provinceKey = normalizeTerritory(provinceName)
  return ECUADOR_CANTONS.filter((canton) => normalizeTerritory(canton.province) === provinceKey)
}

export function buildCantonImpactMap(items = []) {
  const values = new Map()
  items.forEach((row) => {
    const key = normalizeTerritory(row?.Canton ?? row?.CantonNombre)
    if (!key) return
    values.set(key, (values.get(key) || 0) + n(row?.ImpactadasPersonas))
  })
  return { values, maximum: Math.max(0, ...values.values()) }
}

export function cantonImpactValue(summary, cantonName) {
  return summary?.values?.get(normalizeTerritory(cantonName))
}

export function cantonMapBounds(cantons) {
  const pairs = cantons.flatMap(coordinatePairs)
  if (!pairs.length) return { minX: -81, maxX: -75, minY: -5, maxY: 2 }
  const xs = pairs.map(([x]) => x)
  const ys = pairs.map(([, y]) => y)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

export function cantonProjection(bounds, width = 600, height = 600, padding = 24) {
  const sourceWidth = Math.max(0.0001, bounds.maxX - bounds.minX)
  const sourceHeight = Math.max(0.0001, bounds.maxY - bounds.minY)
  const scale = Math.min((width - padding * 2) / sourceWidth, (height - padding * 2) / sourceHeight)
  const drawnWidth = sourceWidth * scale
  const drawnHeight = sourceHeight * scale
  const offsetX = (width - drawnWidth) / 2
  const offsetY = (height - drawnHeight) / 2
  return ([x, y]) => [
    offsetX + (x - bounds.minX) * scale,
    offsetY + (bounds.maxY - y) * scale,
  ]
}

function smoothClosedRing(ring, iterations = 1) {
  if (!Array.isArray(ring) || ring.length < 6) return ring
  let points = [...ring]
  const first = points[0]
  const last = points.at(-1)
  if (first && last && first[0] === last[0] && first[1] === last[1]) points = points.slice(0, -1)
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    if (points.length < 5) break
    const next = []
    points.forEach((point, index) => {
      const following = points[(index + 1) % points.length]
      next.push([
        point[0] * 0.75 + following[0] * 0.25,
        point[1] * 0.75 + following[1] * 0.25,
      ])
      next.push([
        point[0] * 0.25 + following[0] * 0.75,
        point[1] * 0.25 + following[1] * 0.75,
      ])
    })
    points = next
  }
  return points.length ? [...points, points[0]] : ring
}

export function projectedCantonPolygons(canton, project) {
  const polygons = canton?.type === 'Polygon' ? [canton.coordinates] : canton?.coordinates || []
  return polygons.map((polygon) => polygon.map((ring) => smoothClosedRing(ring.map(project))))
}

export function cantonPathData(canton, project) {
  return projectedCantonPolygons(canton, project)
    .flatMap((polygon) => polygon.map((ring) => ring.length
      ? `M${ring.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`
      : ''))
    .join('')
}

export function cantonLabelPoint(canton, project) {
  return project(canton?.label || [0, 0])
}
