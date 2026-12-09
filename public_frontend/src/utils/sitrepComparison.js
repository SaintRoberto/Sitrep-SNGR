import * as pdfjs from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker'
import { readDocxBlocks } from './docxTables.js'

if (!pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker()

const MAX_FILE_SIZE = 30 * 1024 * 1024

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

// Santo Domingo de los Tsáchilas puede venir con el nombre completo, como
// "Santo Domingo" o abreviado "Sto Domingo": las tres formas son la misma fila.
const SANTO_DOMINGO_KEY = 'santo domingo de los tsachilas'
const SANTO_DOMINGO_TEXT = /^(?:santo|sto\.?)\s+domingo(?:\s+de\s+los\s+tsachilas)?$/
const SANTO_DOMINGO_EXPRESSION = '(?:santo\\s+domingo\\s+de\\s+los\\s+tsachilas|santo\\s+domingo|sto\\.?\\s+domingo)'

// Clave de fila para comparar (sin tildes ni mayúsculas, con las variantes unificadas).
export function comparisonLabelKey(value) {
  const text = normalizeText(value)
  return SANTO_DOMINGO_TEXT.test(text) ? SANTO_DOMINGO_KEY : text
}

function rowTextKey(value) {
  return textKey(comparisonLabelKey(value))
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function labelExpression(value) {
  return escapeRegExp(normalizeText(value)).replace(/\\ /g, '\\s+')
}

// Algunos PDF (p. ej. exportados desde Word) parten un número en varios
// fragmentos de texto: "50.412" llega como "50", "." y "412". Se unen los
// fragmentos contiguos de la misma línea para que la celda tenga su valor completo.
const NUMBER_PIECE = /^[\d.,%-]+$/
const NUMBER_VALUE = /^-?\d[\d.,]*%?$/

function mergeSplitNumbers(items) {
  const result = []
  items.forEach((item) => {
    const previous = result[result.length - 1]
    const gap = previous ? item.x - (previous.x + previous.width) : Infinity
    const combined = previous ? `${previous.raw}${item.raw}` : ''
    if (previous && !previous.rotated && !item.rotated
      && Math.abs(previous.y - item.y) <= 0.6
      && gap >= -0.6 && gap <= Math.max(0.6, (item.size || 4) * 0.15)
      && NUMBER_PIECE.test(previous.raw) && NUMBER_PIECE.test(item.raw)
      && (NUMBER_VALUE.test(combined) || /^-?\d[\d.,]*[.,]$/.test(combined))) {
      const width = item.x + item.width - previous.x
      result[result.length - 1] = {
        ...previous,
        raw: combined,
        text: normalizeText(combined),
        width,
        cx: previous.x + width / 2,
      }
      return
    }
    result.push(item)
  })
  return result
}

function parsePdfNumber(value) {
  const raw = String(value ?? '').trim()
  if (!raw || raw === '-') return 0
  const clean = raw.replace(/%$/, '')
  if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(clean)) {
    return Number(clean.replace(/\./g, '').replace(',', '.'))
  }
  if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(clean)) {
    return Number(clean.replace(/,/g, ''))
  }
  if (/^-?\d+,\d+$/.test(clean)) return Number(clean.replace(',', '.'))
  return Number(clean)
}

function comparableTokens(value) {
  return (String(value).match(/(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}\s+(?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\s+\d{4}|(?<!\S)(?:-|\d[\d.,]*%?)(?!\S))/gi) || [])
    .map((token) => token.trim())
}

function normalizeDateValue(value) {
  const raw = normalizeText(value)
  let match = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/)
  if (match) return `${match[1]}-${match[2]}-${match[3]}`
  match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (match) return `${match[3]}-${String(match[2]).padStart(2, '0')}-${String(match[1]).padStart(2, '0')}`
  match = raw.match(/^(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\s+(\d{4})$/)
  if (!match) return raw
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `${match[3]}-${String(months.indexOf(match[2]) + 1).padStart(2, '0')}-${String(match[1]).padStart(2, '0')}`
}

function parseComparableValue(value, column) {
  if (column.type === 'date') return normalizeDateValue(value)
  if (column.type === 'text') return normalizeText(value)
  return parsePdfNumber(value)
}

// Clave flexible para comparar textos de cabeceras/etiquetas: ignora tildes,
// mayúsculas, espacios y signos (p. ej. "Kit de Limpieza)" == "Kit de Limpieza").
function textKey(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, '')
}

// Las cabeceras del PDF no siempre son idénticas a las del HTML. Se comparan por
// palabras normalizadas: sin tildes ni signos, sin conectores ni "general", con
// abreviaturas equivalentes (Ha. = Hectáreas, Km = Kilómetros, No/Nro = Número)
// y por raíz, así singular/plural y género coinciden ("Afectados" = "Afectadas").
const HEADER_STOPWORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'por', 'para', 'con', 'general', 'a', 'al'])
const HEADER_SYNONYMS = {
  hectarea: ['ha', 'has', 'hect', 'hectarea', 'hectareas'],
  kilometro: ['km', 'kms', 'kilometro', 'kilometros'],
  numero: ['n', 'no', 'nro', 'num', 'numero', 'numeros'],
  establecimiento: ['est', 'establecimiento', 'establecimientos'],
}
const HEADER_SYNONYM_OF = new Map(Object.entries(HEADER_SYNONYMS)
  .flatMap(([canonical, words]) => words.map((word) => [word, canonical])))
const STEM_LENGTH = 6

export const HIGH_INCREASE_THRESHOLD = 300

// Errores de escritura conocidos en los nombres de columna del SP: el servicio
// trae "KCA (15 día4 personas)" y el SITREP dice "KCA (15 días, 4 personas)".
const HEADER_TYPOS = [
  [/\bdia(\d)/g, 'dias $1'],
]

function headerWords(value) {
  return HEADER_TYPOS.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), normalizeText(value))
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !HEADER_STOPWORDS.has(word))
}

function headerStem(word) {
  return (HEADER_SYNONYM_OF.get(word) || word).slice(0, STEM_LENGTH)
}

function headerStems(value) {
  return headerWords(value).map(headerStem)
}

function headerKey(value) {
  return headerStems(value).join('|')
}

// Expresión de una palabra de cabecera dentro del texto del PDF.
function headerWordExpression(word) {
  const canonical = HEADER_SYNONYM_OF.get(word)
  if (canonical) return `(?:${HEADER_SYNONYMS[canonical].map(escapeRegExp).join('|')})`
  return `${escapeRegExp(headerStem(word))}[a-z0-9]*`
}

// Cabecera del PDF parecida a la del HTML: contiene todas sus palabras y, como
// mucho, dos más ("Km Vías Afectadas" ~ "Km. Lineales De Vías Afectadas").
function headerExtraWords(aliasStems, candidateStems) {
  const remaining = [...candidateStems]
  for (const stem of aliasStems) {
    const index = remaining.indexOf(stem)
    if (index < 0) return -1
    remaining.splice(index, 1)
  }
  return remaining.length <= 2 ? remaining.length : -1
}

const VALUE_PATTERN = /^(?:-|-?\d[\d.,]*%?)$/

function isSourceLine(item) {
  return /^fuente\b/.test(item.text)
}

function inWindow(item, window) {
  return item.y > window.lower && item.y < window.upper
}

// Une cabeceras partidas en varias líneas ("Número" + "fallecidos", o texto
// rotado 90° como "Agua Distribuida en Tanqueros (gal)" + "Potable").
function continuesLine(previous, next) {
  if (previous.rotated !== next.rotated) return false
  const size = Math.max(previous.size, next.size, 1)
  if (previous.rotated) {
    const dx = next.x - previous.x
    return dx > 0 && dx <= size * 1.9 && Math.abs(previous.y - next.y) <= Math.max(previous.width, next.width, 40)
  }
  const dy = previous.y - next.y
  return dy > 0 && dy <= size * 1.8
    && Math.abs(previous.cx - next.cx) <= Math.max(previous.width, next.width) / 2 + 2
}

function lineChains(items, maxLines = 3) {
  const textual = items.filter((item) => /[a-z]/.test(item.text))
  const chains = []
  textual.forEach((item) => {
    let chain = [item]
    chains.push(chain)
    for (let depth = 1; depth < maxLines; depth += 1) {
      const last = chain[chain.length - 1]
      const next = textual
        .filter((candidate) => !chain.includes(candidate) && continuesLine(last, candidate))
        .sort((left, right) => (last.rotated
          ? (left.x - last.x) - (right.x - last.x)
          : (last.y - left.y) - (last.y - right.y)))[0]
      if (!next) break
      chain = [...chain, next]
      chains.push(chain)
    }
  })
  return chains.map((chain) => ({
    key: textKey(chain.map((item) => item.raw).join(' ')),
    headerKey: headerKey(chain.map((item) => item.raw).join(' ')),
    headerStems: headerStems(chain.map((item) => item.raw).join(' ')),
    cx: chain.reduce((total, item) => total + item.cx, 0) / chain.length,
    top: Math.max(...chain.map((item) => item.y)),
    bottom: Math.min(...chain.map((item) => item.y)),
    items: chain,
  }))
}

function withTolerances(headers) {
  return headers.map((header, index) => {
    const gaps = [headers[index - 1], headers[index + 1]]
      .filter(Boolean)
      .map((neighbor) => Math.abs(neighbor.cx - header.cx))
    const tolerance = gaps.length ? Math.max(3, Math.min(...gaps) * 0.55) : 20
    return { ...header, tolerance }
  })
}

function nearestHeader(item, headers) {
  let best = null
  headers.forEach((header) => {
    const distance = Math.abs(item.cx - header.cx)
    if (distance <= header.tolerance && (!best || distance < best.distance)) best = { header, distance }
  })
  return best
}

function firstRowOccurrences(section, table) {
  const occurrences = []
  table.rowLabels.forEach((label) => {
    const body = comparisonLabelKey(label) === SANTO_DOMINGO_KEY ? SANTO_DOMINGO_EXPRESSION : labelExpression(label)
    const expression = new RegExp(`(?:^|\\s)(\\d+)\\s+${body}(?=\\s)`, 'gi')
    let match
    while ((match = expression.exec(section))) {
      occurrences.push({
        label,
        start: match.index + (match[0].startsWith(' ') ? 1 : 0),
        valuesStart: expression.lastIndex,
      })
    }
  })
  const counters = new Map()
  return occurrences.sort((left, right) => left.start - right.start).map((occurrence) => {
    const normalizedLabel = comparisonLabelKey(occurrence.label)
    const ordinal = (counters.get(normalizedLabel) || 0) + 1
    counters.set(normalizedLabel, ordinal)
    return { ...occurrence, rowKeyId: `${normalizedLabel}#${ordinal}` }
  })
}

// Busca la cabecera en el texto tolerando signos y conectores entre palabras
// ("Caídas (Colapso)", "Exceso de humedad", "Total general").
function findAliasPosition(header, aliases) {
  const separator = `(?:[^a-z0-9]+(?:${[...HEADER_STOPWORDS].join('|')})(?=[^a-z0-9]))*[^a-z0-9]+`
  let best = -1
  aliases.forEach((alias) => {
    const words = headerWords(alias)
    if (!words.length) return
    const body = words.map(headerWordExpression).join(separator)
    const expression = new RegExp(`(?:^|[^a-z0-9])(${body})(?=[^a-z0-9]|$)`, 'gi')
    let match
    while ((match = expression.exec(header))) {
      best = Math.max(best, match.index + match[0].indexOf(match[1]))
      expression.lastIndex = match.index + 1
    }
  })
  return best
}

function extractSection(documentText, table) {
  const starts = table.sectionAliases
    .map((alias) => documentText.indexOf(normalizeText(alias)))
    .filter((position) => position >= 0)
  if (!starts.length) return null
  const start = Math.min(...starts)
  const source = documentText.indexOf(' fuente:', start)
  const end = source >= 0 ? source : documentText.length
  return documentText.slice(start, end)
}

function parsePreviousRows(documentText, table) {
  const section = extractSection(documentText, table)
  if (!section) return { found: false, rows: new Map(), activeColumns: [] }

  const occurrences = firstRowOccurrences(section, table)
  if (!occurrences.length) return { found: true, rows: new Map(), activeColumns: [] }

  const header = section.slice(0, occurrences[0].start)
  const columnKeys = new Set(table.columns.map((column) => headerKey(column.label)))
  // Cabeceras que pueden estar en el PDF aunque no estén en la tabla actual
  // (p. ej. un tipo de evento que hoy suma 0): ocupan su posición pero no se comparan.
  const placeholderColumns = (table.knownHeaders || [])
    .filter((label) => !columnKeys.has(headerKey(label)))
    .map((label) => ({ key: null, label, aliases: [label] }))
  // "Registro" (__rowPresent) es interno: nunca es una cabecera del PDF.
  const located = [...table.columns.filter((column) => column.key !== '__rowPresent'), ...placeholderColumns]
    .map((column) => ({ ...column, position: findAliasPosition(header, column.aliases || [column.label]) }))
    .filter((column) => column.position >= 0)
    .sort((left, right) => left.position - right.position)
  const headerColumns = located.filter((column, index) => !located.slice(0, index).some((other) => other.position === column.position))
  const activeColumns = headerColumns.filter((column) => column.key)

  const rows = new Map()
  occurrences.forEach((occurrence, index) => {
    const end = occurrences[index + 1]?.start ?? section.length
    const segment = section.slice(occurrence.valuesStart, end).split(/(?:^|\s)total(?:\s+general)?\b/)[0]
    const values = comparableTokens(segment)
    const parsed = { __rowPresent: 1 }
    // Si la fila trae más/menos valores que cabeceras reconocidas, el orden no
    // es fiable: se deja la celda como "no disponible" en vez de desplazarla.
    if (values.length !== headerColumns.length) {
      rows.set(occurrence.rowKeyId, { label: occurrence.label, values: parsed })
      return
    }
    headerColumns.forEach((column, columnIndex) => {
      if (column.key) parsed[column.key] = parseComparableValue(values[columnIndex], column)
    })
    rows.set(occurrence.rowKeyId, { label: occurrence.label, values: parsed })
  })
  return { found: true, rows, activeColumns }
}

function findSectionStart(pdfData, table) {
  // Los alias se prueban en orden de prioridad: el primero que aparezca manda.
  const alias = table.sectionAliases.map(normalizeText)
    .find((candidate) => pdfData.pages.some((page) => page.text.includes(candidate)))
  if (!alias) return null
  const matchingPageIndexes = pdfData.pages
    .map((page, index) => page.text.includes(alias) ? index : -1)
    .filter((index) => index >= 0)
  const pageIndex = table.sectionPageOccurrence === 'last'
    ? matchingPageIndexes.at(-1)
    : matchingPageIndexes[0]

  const page = pdfData.pages[pageIndex]
  // El título puede venir partido en varias líneas (PDF exportado desde Word):
  // si no hay un fragmento con la frase completa, se usa la línea con la que empieza.
  const titleItem = page.items.find((item) => item.text.includes(alias))
    || page.items
      .filter((item) => item.text.length >= 12 && alias.startsWith(item.text))
      .sort((left, right) => right.text.length - left.text.length || right.y - left.y)[0]
  const anchorItems = table.anchorToken
    ? page.items.filter((item) => item.text === normalizeText(table.anchorToken))
    : []
  const anchorItem = anchorItems.sort((left, right) => (
    table.anchorOccurrence === 'last' ? left.y - right.y : right.y - left.y
  ))[0]
  return { pageIndex, anchorY: anchorItem?.y ?? titleItem?.y ?? Number.POSITIVE_INFINITY }
}

// Ventana vertical de la tabla en una página: debajo del título (solo en la
// primera página) y por encima de la primera línea "Fuente:" que la cierra.
// Así no se mezclan otras tablas de la misma página (p. ej. bonos MTDH).
function tableWindow(page, upper) {
  const lower = page.items
    .filter((item) => item.y < upper - 2 && isSourceLine(item))
    .reduce((highest, item) => Math.max(highest, item.y), Number.NEGATIVE_INFINITY)
  return { upper, lower }
}

function matchRowLabels(items, normalizedRowLabels) {
  const used = new Set()
  const labels = []
  const chains = lineChains(items.filter((item) => !item.rotated))
    .map((chain) => ({ ...chain, key: rowTextKey(chain.items.map((item) => item.raw).join(' ')) }))
    .filter((chain) => normalizedRowLabels.has(chain.key))
    // Prioriza la etiqueta más completa (varias líneas) antes que fragmentos.
    .sort((left, right) => right.items.length - left.items.length || right.top - left.top)
  chains.forEach((chain) => {
    if (chain.items.some((item) => used.has(item))) return
    chain.items.forEach((item) => used.add(item))
    labels.push({ label: normalizedRowLabels.get(chain.key), top: chain.top, bottom: chain.bottom, size: chain.items[0].size })
  })
  return labels.sort((left, right) => right.top - left.top)
}

// Cuando la celda es angosta, el número se parte en dos líneas de la misma
// celda ("30.24" arriba y "6" abajo = 30.246). Se unen si la primera parte
// queda incompleta (punto de miles con menos de 3 dígitos) y el resultado es
// un número bien formado.
function stackedNumber(items) {
  if (!items || items.length < 2) return null
  const ordered = [...items].sort((left, right) => right.y - left.y || left.x - right.x)
  if (ordered.some((item) => !/^[\d.,]+$/.test(item.raw))) return null
  if (!/(?:\.\d{0,2}|,)$/.test(ordered[0].raw)) return null
  const combined = ordered.map((item) => item.raw).join('')
  return /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(combined) ? combined : null
}

function parsePreviousPositioned(pdfData, table) {
  if (!Array.isArray(pdfData?.pages) || !pdfData.pages.length) {
    return parsePreviousRows(pdfData?.text || '', table)
  }
  const start = findSectionStart(pdfData, table)
  if (!start) return { found: false, rows: new Map(), activeColumns: [] }

  const rows = new Map()
  const rowCounters = new Map()
  const activeColumnKeys = new Set()
  const normalizedRowLabels = new Map(table.rowLabels.map((label) => [rowTextKey(label), label]))
  const comparableColumns = table.columns.filter((column) => column.key !== '__rowPresent')
  const columnAliasKeys = comparableColumns.map((column) => ({
    column,
    keys: new Set((column.aliases || [column.label]).map(headerKey)),
    stems: (column.aliases || [column.label]).map(headerStems).filter((stems) => stems.length),
  }))
  const pickHeader = (matches) => matches.sort((left, right) => (
    table.headerOccurrence === 'last' ? left.bottom - right.bottom : right.top - left.top
  ))[0]
  let previousHeaders = null
  const lastPage = Math.min(pdfData.pages.length, start.pageIndex + 4)

  for (let pageIndex = start.pageIndex; pageIndex < lastPage; pageIndex += 1) {
    const page = pdfData.pages[pageIndex]
    const window = tableWindow(page, pageIndex === start.pageIndex ? start.anchorY : Number.POSITIVE_INFINITY)
    const windowItems = page.items.filter((item) => inWindow(item, window))
    const chains = lineChains(windowItems)

    // 1) Cabeceras con el mismo nombre (normalizado).
    const exact = columnAliasKeys.map(({ keys }) => pickHeader(chains.filter((chain) => keys.has(chain.headerKey))))
    const claimedX = exact.filter(Boolean).map((header) => header.cx)
    const isClaimed = (chain) => claimedX.some((cx) => Math.abs(cx - chain.cx) < 2)
    // 2) Si no hay, la cabecera más parecida que no pertenezca a otra columna.
    let headers = columnAliasKeys.map(({ column, stems }, index) => {
      let header = exact[index]
      if (!header) {
        const scored = chains
          .filter((chain) => !isClaimed(chain))
          .map((chain) => ({
            chain,
            extra: Math.min(...stems.map((aliasStems) => {
              const extra = headerExtraWords(aliasStems, chain.headerStems)
              return extra < 0 ? Number.POSITIVE_INFINITY : extra
            })),
          }))
          .filter(({ extra }) => Number.isFinite(extra))
        const fewest = Math.min(...scored.map(({ extra }) => extra))
        const best = scored.filter(({ extra }) => extra === fewest).map(({ chain }) => chain)
        // Solo si todas las candidatas apuntan a la misma columna del PDF.
        if (best.length && best.every((chain) => Math.abs(chain.cx - best[0].cx) < 2)) {
          header = pickHeader(best)
          claimedX.push(header.cx)
        }
      }
      return header ? { column, cx: header.cx, bottom: header.bottom } : null
    }).filter(Boolean)

    // Página de continuación sin cabecera repetida: se reutilizan las posiciones.
    const reusedHeaders = !headers.length && Boolean(previousHeaders) && pageIndex > start.pageIndex
    if (reusedHeaders) headers = previousHeaders
    if (!headers.length) {
      if (pageIndex === start.pageIndex) continue
      break
    }
    if (!reusedHeaders) headers = withTolerances(headers.sort((left, right) => left.cx - right.cx))
    previousHeaders = headers
    headers.forEach((header) => activeColumnKeys.add(header.column.key))

    const headerBottom = reusedHeaders
      ? window.upper
      : Math.min(...headers.map((header) => header.bottom))
    const firstColumnX = headers[0].cx - headers[0].tolerance
    const bodyItems = windowItems.filter((item) => item.y < headerBottom - 1)
    const labels = matchRowLabels(bodyItems.filter((item) => item.x < firstColumnX), normalizedRowLabels)

    labels.forEach((labelRow) => {
      const normalizedLabel = comparisonLabelKey(labelRow.label)
      const ordinal = (rowCounters.get(normalizedLabel) || 0) + 1
      rowCounters.set(normalizedLabel, ordinal)
      const tolerance = Math.max(1.5, (labelRow.size || 4) * 0.6)
      const valueItems = bodyItems.filter((item) => (
        item.y >= labelRow.bottom - tolerance
        && item.y <= labelRow.top + tolerance
        && VALUE_PATTERN.test(item.raw)
      ))
      const assigned = new Map()
      const pieces = new Map()
      valueItems.forEach((item) => {
        const nearest = nearestHeader(item, headers)
        if (!nearest) return
        const key = nearest.header.column.key
        pieces.set(key, [...(pieces.get(key) || []), item])
        const current = assigned.get(key)
        if (!current || nearest.distance < current.distance) {
          assigned.set(key, { item, distance: nearest.distance, column: nearest.header.column })
        }
      })
      const parsed = { __rowPresent: 1 }
      assigned.forEach(({ item, column }, key) => {
        parsed[key] = parseComparableValue(stackedNumber(pieces.get(key)) ?? item.raw, column)
      })
      rows.set(`${normalizedLabel}#${ordinal}`, { label: labelRow.label, values: parsed })
    })

    if (Number.isFinite(window.lower) && labels.length) break
  }

  return {
    found: true,
    rows,
    activeColumns: table.columns.filter((column) => activeColumnKeys.has(column.key)),
  }
}

// Algunas columnas del HTML vienen de otra tabla del PDF (p. ej. los bonos de
// contingencia de la 6.2 están en la tabla del MTDH). Se leen de esa tabla y se
// agregan a las filas de la tabla principal.
function mergeSupplementarySources(pdfData, table, previous) {
  if (!previous.found || !table.supplementarySources?.length) return previous
  const rows = new Map(previous.rows)
  const activeColumns = [...previous.activeColumns]
  table.supplementarySources.forEach((source) => {
    const columnKeys = new Set(source.columnKeys || [])
    const columns = table.columns.filter((column) => columnKeys.has(column.key))
    if (!columns.length) return
    const supplementary = (pdfData.kind === 'docx' ? parsePreviousDocxTable : parsePreviousPositioned)(pdfData, {
      ...source,
      rowLabels: table.rowLabels,
      columns,
    })
    if (!supplementary.found) return
    supplementary.activeColumns.forEach((column) => {
      if (!activeColumns.some((active) => active.key === column.key)) activeColumns.push(column)
    })
    supplementary.rows.forEach((row, rowKey) => {
      const { __rowPresent, ...values } = row.values
      void __rowPresent
      const existing = rows.get(rowKey)
      if (existing) {
        rows.set(rowKey, { ...existing, values: { ...existing.values, ...values } })
      } else {
        // La fila no está en la tabla principal del PDF: sus demás celdas valen 0.
        const zeros = Object.fromEntries(previous.activeColumns.map((column) => [column.key, parseComparableValue('-', column)]))
        rows.set(rowKey, { label: row.label, values: { ...zeros, ...values } })
      }
    })
    // Filas que no figuran en la tabla secundaria: esas columnas valen 0.
    rows.forEach((row, rowKey) => {
      if (supplementary.rows.has(rowKey)) return
      const zeros = Object.fromEntries(supplementary.activeColumns
        .filter((column) => !Object.hasOwn(row.values, column.key))
        .map((column) => [column.key, parseComparableValue('-', column)]))
      rows.set(rowKey, { ...row, values: { ...row.values, ...zeros } })
    })
  })
  return { ...previous, rows, activeColumns }
}

// ---------------------------------------------------------------------------
// SitRep anterior en Word (.docx): las tablas vienen con filas y celdas reales,
// así que no hay que adivinar posiciones. Cada tabla se ubica por el párrafo que
// la precede (los mismos alias que en el PDF), las columnas por su encabezado y
// las filas por el nombre de la provincia/cantón.
// ---------------------------------------------------------------------------

function sourceName(data) {
  return data?.kind === 'docx' ? 'el Word' : 'el PDF'
}

// Tablas que siguen al título de la sección, hasta la línea "Fuente:" que la
// cierra. Devuelve null si el título no está en el documento.
function findDocxTables(docData, table) {
  const paragraphs = docData.blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => block.type === 'paragraph')
  for (const alias of table.sectionAliases.map(normalizeText)) {
    const matches = paragraphs.filter(({ block }) => normalizeText(block.text).includes(alias))
    if (!matches.length) continue
    const start = table.sectionPageOccurrence === 'last' ? matches[matches.length - 1] : matches[0]
    const candidates = []
    for (let index = start.index + 1; index < docData.blocks.length; index += 1) {
      const block = docData.blocks[index]
      if (block.type === 'table') candidates.push(block)
      else if (isSourceLine({ text: normalizeText(block.text) })) break
    }
    return candidates
  }
  return null
}

// Empareja cada columna con una celda del encabezado: primero por nombre igual,
// luego por el más parecido (como en el PDF), sin repetir celdas.
function matchDocxColumns(headerCells, columns) {
  const cells = headerCells
    .map((text, index) => ({ index, key: headerKey(text), stems: headerStems(text) }))
    .filter((cell) => cell.stems.length)
  const used = new Set()
  const positions = new Map()
  const pending = []
  columns.forEach((column) => {
    const keys = new Set((column.aliases || [column.label]).map(headerKey))
    const exact = cells.find((cell) => !used.has(cell.index) && keys.has(cell.key))
    if (!exact) {
      pending.push(column)
      return
    }
    used.add(exact.index)
    positions.set(column.key, exact.index)
  })
  pending.forEach((column) => {
    const aliasStems = (column.aliases || [column.label]).map(headerStems).filter((stems) => stems.length)
    const scored = cells
      .filter((cell) => !used.has(cell.index))
      .map((cell) => ({
        cell,
        extra: Math.min(...aliasStems.map((stems) => {
          const extra = headerExtraWords(stems, cell.stems)
          return extra < 0 ? Number.POSITIVE_INFINITY : extra
        })),
      }))
      .filter(({ extra }) => Number.isFinite(extra))
    if (!scored.length) return
    const fewest = Math.min(...scored.map(({ extra }) => extra))
    const best = scored.filter(({ extra }) => extra === fewest)
    if (best.length !== 1) return
    used.add(best[0].cell.index)
    positions.set(column.key, best[0].cell.index)
  })
  return positions
}

function parsePreviousDocxTable(docData, table) {
  const candidates = findDocxTables(docData, table)
  if (!candidates) return { found: false, rows: new Map(), activeColumns: [] }
  const columns = table.columns.filter((column) => column.key !== '__rowPresent')
  let best = null
  candidates.forEach((block) => {
    block.rows.slice(0, 3).forEach((cells, headerIndex) => {
      const positions = matchDocxColumns(cells, columns)
      if (positions.size && (!best || positions.size > best.positions.size)) best = { block, headerIndex, positions }
    })
  })
  if (!best) return { found: false, rows: new Map(), activeColumns: [] }

  const labels = new Map(table.rowLabels.map((label) => [rowTextKey(label), label]))
  const valueCells = new Set(best.positions.values())
  const counters = new Map()
  const rows = new Map()
  best.block.rows.slice(best.headerIndex + 1).forEach((cells) => {
    const labelText = cells.find((text, index) => !valueCells.has(index) && labels.has(rowTextKey(text)))
    if (labelText === undefined) return
    const label = labels.get(rowTextKey(labelText))
    const normalizedLabel = comparisonLabelKey(label)
    const ordinal = (counters.get(normalizedLabel) || 0) + 1
    counters.set(normalizedLabel, ordinal)
    const values = { __rowPresent: 1 }
    columns.forEach((column) => {
      if (best.positions.has(column.key)) values[column.key] = parseComparableValue(cells[best.positions.get(column.key)] ?? '', column)
    })
    rows.set(`${normalizedLabel}#${ordinal}`, { label, values })
  })
  return { found: true, rows, activeColumns: columns.filter((column) => best.positions.has(column.key)) }
}

function parseDocxRecords(docData, table) {
  const candidates = findDocxTables(docData, table)
  if (!candidates) return { found: false, records: [] }
  const aliasKeys = Object.entries(RECORD_PDF_ALIASES)
    .map(([field, aliases]) => [field, new Set(aliases.map(textKey))])
  for (const block of candidates) {
    const fields = (block.rows[0] || []).map((text) => aliasKeys.find(([, keys]) => keys.has(textKey(text)))?.[0] || null)
    if (!fields.includes('no') || !fields.includes('provincia')) continue
    const numberIndex = fields.indexOf('no')
    const records = []
    block.rows.slice(1).forEach((cells) => {
      const number = String(cells[numberIndex] || '').trim()
      if (!/^\d+$/.test(number)) return
      const values = {}
      fields.forEach((field, index) => {
        if (field && field !== 'no' && cells[index]) values[field] = cells[index]
      })
      records.push({ number, values })
    })
    return { found: true, records }
  }
  return { found: true, records: [] }
}

export async function extractSitrepDocx(file) {
  if (!file) throw new Error('Selecciona el SITREP anterior en formato PDF o Word.')
  if (!file.size) throw new Error('El documento Word está vacío.')
  if (file.size > MAX_FILE_SIZE) throw new Error('El documento Word supera el límite de 30 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('El archivo no es un documento Word (.docx) válido.')
  let blocks
  try {
    blocks = await readDocxBlocks(bytes)
  } catch (error) {
    throw new Error(`No se pudo leer el SITREP anterior. ${String(error?.message || '').trim()}`.trim())
  }
  const tableCount = blocks.filter((block) => block.type === 'table').length
  if (!tableCount) throw new Error('El documento Word no contiene tablas.')
  const text = normalizeText(blocks
    .map((block) => (block.type === 'paragraph' ? block.text : block.rows.map((cells) => cells.join(' ')).join(' ')))
    .join(' '))
  return { kind: 'docx', filename: file.name, pageCount: 0, tableCount, text, blocks }
}

// El SitRep anterior puede subirse como PDF o como Word (.docx).
export function extractSitrepFile(file) {
  if (/\.docx$/i.test(file?.name || '')) return extractSitrepDocx(file)
  if (/\.pdf$/i.test(file?.name || '')) return extractSitrepPdf(file)
  throw new Error('El SITREP anterior debe ser un archivo PDF o Word (.docx).')
}

// ---------------------------------------------------------------------------
// Tablas de registros (p. ej. personas fallecidas): cada fila es un evento, no
// una provincia. Se leen por columnas y se emparejan por similitud de
// provincia/cantón/parroquia/fecha, sin depender del orden de filas o columnas.
// ---------------------------------------------------------------------------

const RECORD_PDF_ALIASES = {
  no: ['N°', 'No.', 'Nro.', 'N'],
  provincia: ['Provincia'],
  canton: ['Cantón'],
  parroquia: ['Parroquia'],
  descripcion: ['Descripción'],
  evento: ['Evento', 'Tipo de evento', 'Evento adverso'],
  fecha: ['Fecha evento', 'Fecha', 'Fecha del evento'],
  fallecidos: ['Número fallecidos', 'Número de fallecidos', 'Fallecidos', 'Personas fallecidas'],
}

function recordHeaderColumns(items) {
  const groups = []
  items
    .slice()
    .sort((left, right) => right.y - left.y)
    .forEach((item) => {
      const group = groups.find((candidate) => Math.abs(candidate.cx - item.cx) <= 6)
      if (group) {
        group.items.push(item)
        group.cx = group.items.reduce((total, entry) => total + entry.cx, 0) / group.items.length
      } else {
        groups.push({ cx: item.cx, items: [item] })
      }
    })
  const aliasKeys = Object.entries(RECORD_PDF_ALIASES)
    .map(([field, aliases]) => [field, new Set(aliases.map(textKey))])
  return groups
    .map((group) => {
      const key = textKey(group.items.map((item) => item.raw).join(' '))
      const field = aliasKeys.find(([, keys]) => keys.has(key))?.[0]
      return field ? { field, cx: group.cx, bottom: Math.min(...group.items.map((item) => item.y)) } : null
    })
    .filter(Boolean)
    .sort((left, right) => left.cx - right.cx)
}

function findRecordHeader(page, upper) {
  const candidates = page.items.filter((item) => item.y < upper && textKey(item.raw) === 'provincia')
  const headerItem = candidates
    .filter((candidate) => page.items.some((item) => textKey(item.raw) === 'canton' && Math.abs(item.y - candidate.y) <= 2))
    .sort((left, right) => right.y - left.y)[0]
  if (!headerItem) return null
  const size = headerItem.size || 6
  const headerItems = page.items.filter((item) => Math.abs(item.y - headerItem.y) <= size * 1.3)
  const columns = recordHeaderColumns(headerItems)
  if (!columns.some((column) => column.field === 'no')) return null
  return { columns, bottom: Math.min(...columns.map((column) => column.bottom)) }
}

function parsePreviousRecords(pdfData, table) {
  if (!Array.isArray(pdfData?.pages) || !pdfData.pages.length) return { found: false, records: [] }
  const start = findSectionStart(pdfData, table)
  if (!start) return { found: false, records: [] }

  const records = []
  const lastPage = Math.min(pdfData.pages.length, start.pageIndex + 5)
  for (let pageIndex = start.pageIndex; pageIndex < lastPage; pageIndex += 1) {
    const page = pdfData.pages[pageIndex]
    const upper = pageIndex === start.pageIndex ? start.anchorY : Number.POSITIVE_INFINITY
    const header = findRecordHeader(page, upper)
    if (!header) break
    const columns = header.columns.map((column) => ({ ...column, tolerance: Number.POSITIVE_INFINITY }))
    const body = page.items.filter((item) => item.y < header.bottom - 1)
    const lower = body
      .filter((item) => isSourceLine(item) || ['total', 'totalgeneral'].includes(textKey(item.raw)))
      .reduce((highest, item) => Math.max(highest, item.y), Number.NEGATIVE_INFINITY)
    const rowItems = body.filter((item) => item.y > lower + 0.5)
    const columnOf = (item) => nearestHeader(item, columns)?.header.field
    const anchors = rowItems
      .filter((item) => columnOf(item) === 'no' && /^\d+$/.test(item.raw))
      .sort((left, right) => right.y - left.y)

    anchors.forEach((anchor, index) => {
      const top = index === 0 ? header.bottom : (anchors[index - 1].y + anchor.y) / 2
      const bottom = index === anchors.length - 1 ? lower : (anchor.y + anchors[index + 1].y) / 2
      const cells = {}
      rowItems
        .filter((item) => item.y < top && item.y > bottom && item !== anchor)
        .sort((left, right) => right.y - left.y || left.x - right.x)
        .forEach((item) => {
          const field = columnOf(item)
          if (!field || field === 'no') return
          cells[field] = cells[field] ? `${cells[field]} ${item.raw}` : item.raw
        })
      records.push({ number: anchor.raw, values: cells })
    })

    if (Number.isFinite(lower)) break
  }
  return { found: true, records }
}

const LOCATION_STOPWORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'cab', 'cabecera', 'cantonal', 'parroquia'])

function locationTokens(value) {
  return new Set(normalizeText(value)
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .map((token) => (token === 'sto' ? 'santo' : token))
    .filter((token) => token && !LOCATION_STOPWORDS.has(token)))
}

function locationSimilarity(left, right) {
  const a = locationTokens(left)
  const b = locationTokens(right)
  if (!a.size || !b.size) return 0
  let shared = 0
  a.forEach((token) => { if (b.has(token)) shared += 1 })
  return shared / Math.min(a.size, b.size)
}

function recordLabel(values) {
  return [values.provincia, values.canton, values.parroquia].filter(Boolean).join(' / ')
}

function matchRecords(previousRecords, currentRecords) {
  const pairs = []
  previousRecords.forEach((previous, previousIndex) => {
    currentRecords.forEach((current, currentIndex) => {
      const province = locationSimilarity(previous.values.provincia, current.values.provincia)
      if (province < 0.8) return
      const canton = locationSimilarity(previous.values.canton, current.values.canton)
      if (canton < 0.5) return
      const parish = locationSimilarity(previous.values.parroquia, current.values.parroquia)
      const sameDate = normalizeDateValue(previous.values.fecha || '') === normalizeDateValue(current.values.fecha || '')
        && Boolean(previous.values.fecha)
      if (!sameDate && parish < 0.5) return
      const sameEvent = normalizeText(previous.values.evento) === normalizeText(current.values.evento)
      const sameCount = parsePdfNumber(previous.values.fallecidos) === parsePdfNumber(current.values.fallecidos)
      const score = (sameDate ? 3 : 0) + parish * 2 + canton * 2 + (sameEvent ? 1 : 0) + (sameCount ? 1 : 0)
      pairs.push({ previousIndex, currentIndex, score })
    })
  })
  const usedPrevious = new Set()
  const usedCurrent = new Set()
  const matches = new Map()
  pairs.sort((left, right) => right.score - left.score).forEach((pair) => {
    if (usedPrevious.has(pair.previousIndex) || usedCurrent.has(pair.currentIndex)) return
    usedPrevious.add(pair.previousIndex)
    usedCurrent.add(pair.currentIndex)
    matches.set(pair.currentIndex, pair.previousIndex)
  })
  return { matches, usedPrevious }
}

function compareRecordTable(pdfData, table, results, warnings) {
  const previous = pdfData.kind === 'docx' ? parseDocxRecords(pdfData, table) : parsePreviousRecords(pdfData, table)
  if (!previous.found) {
    warnings.push(`No se encontró la tabla “${table.title}” en ${sourceName(pdfData)}.`)
    return
  }
  if (!previous.records.length) {
    warnings.push(`Se encontró “${table.title}”, pero no fue posible reconocer sus filas.`)
    return
  }
  const fields = table.recordFields || {}
  const currentRecords = table.rows.map((row) => ({
    rowKeyId: row.__comparisonKey,
    row,
    values: Object.fromEntries(Object.entries(fields).map(([field, key]) => [field, key ? row?.[key] : undefined])),
  }))
  const { matches, usedPrevious } = matchRecords(previous.records, currentRecords)

  const pushPair = (rowKeyId, label, previousRecord, currentRecord) => {
    table.columns.forEach((column) => {
      const numeric = column.type === 'number'
      const rawPrevious = column.key === '__rowPresent'
        ? (previousRecord ? 1 : 0)
        : previousRecord?.values?.[column.field]
      const rawCurrent = column.key === '__rowPresent'
        ? (currentRecord ? 1 : 0)
        : currentRecord?.row?.[column.key]
      const oldValue = comparableValue(rawPrevious, column)
      const newValue = comparableValue(rawCurrent, column)
      const unavailable = previousRecord && currentRecord && column.key !== '__rowPresent'
        && (rawPrevious === undefined || rawPrevious === '')
      results.push({
        id: `${table.id}-${rowKeyId}-${column.key}`,
        rowKeyId,
        tableId: table.id,
        table: table.title,
        row: label,
        field: column.label,
        previous: oldValue,
        current: newValue,
        delta: numeric ? roundValue(newValue - oldValue) : null,
        numeric,
        status: unavailable ? 'unavailable' : changeStatus(oldValue, newValue, numeric),
      })
    })
  }

  currentRecords.forEach((current, currentIndex) => {
    const previousIndex = matches.get(currentIndex)
    const previousRecord = previousIndex === undefined ? null : previous.records[previousIndex]
    pushPair(current.rowKeyId, recordLabel(current.values), previousRecord, current)
  })
  previous.records.forEach((record, index) => {
    if (usedPrevious.has(index)) return
    pushPair(`pdf#${record.number || index + 1}`, recordLabel(record.values), record, null)
  })
}

function parsePreviousSummary(documentText, table) {
  const section = extractSection(documentText, table)
  if (!section) return { found: false, rows: new Map(), activeColumns: table.columns }
  const rows = new Map()
  table.rows.forEach((row) => {
    const label = String(row?.[table.rowKey] || '').trim()
    if (!label) return
    const aliases = row.__aliases || [label]
    let value = null
    aliases.some((alias) => {
      const expression = new RegExp(`${labelExpression(alias)}\\s*:?\\s*(-|\\d[\\d.,]*)`, 'i')
      const match = section.match(expression)
      if (!match) return false
      value = parsePdfNumber(match[1])
      return true
    })
    if (value !== null) rows.set(`${comparisonLabelKey(label)}#1`, { label, values: { value } })
  })
  return { found: true, rows, activeColumns: table.columns }
}

function comparableValue(value, column) {
  if (column.type === 'date') return normalizeDateValue(value ?? '')
  if (column.type === 'text') return normalizeText(value)
  const number = typeof value === 'number' ? value : parsePdfNumber(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

function changeStatus(previous, current, numeric) {
  if (previous === current) return 'same'
  if (!numeric) {
    if (!previous && current) return 'new'
    if (previous && !current) return 'removed'
    return 'changed'
  }
  if (previous === 0 && current !== 0) return 'new'
  if (previous !== 0 && current === 0) return 'removed'
  return current > previous ? 'increased' : 'decreased'
}

export async function extractSitrepPdf(file) {
  if (!file) throw new Error('Selecciona el SITREP anterior en formato PDF.')
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) {
    throw new Error('El archivo anterior debe ser un PDF o un Word (.docx).')
  }
  if (!file.size) throw new Error('El PDF está vacío.')
  if (file.size > MAX_FILE_SIZE) throw new Error('El PDF supera el límite de 30 MB.')

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') {
    throw new Error('El archivo no contiene una estructura PDF válida.')
  }

  let pdf
  try {
    pdf = await pdfjs.getDocument({ data: bytes }).promise
    const pages = []
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const items = content.items
        .map((item) => {
          const transform = item.transform || []
          const rotated = Math.abs(Number(transform[1] || 0)) > Math.abs(Number(transform[0] || 0))
          const size = Math.hypot(Number(transform[2] || 0), Number(transform[3] || 0)) || Number(item.height || 0)
          const x = Number(transform[4] || 0)
          const width = Number(item.width || 0)
          return {
            raw: String(item.str || '').trim(),
            text: normalizeText(item.str),
            x,
            y: Number(transform[5] || 0),
            width,
            height: Number(item.height || 0),
            size,
            rotated,
            // Centro horizontal: el texto rotado 90° crece hacia la izquierda de x.
            cx: rotated ? x - size * 0.35 : x + width / 2,
          }
        })
        .filter((item) => item.raw)
      const merged = mergeSplitNumbers(items)
      items.length = 0
      items.push(...merged)
      pages.push({
        pageNumber,
        text: normalizeText(items.map((item) => item.raw).join(' ')),
        items,
      })
    }
    const text = normalizeText(pages.map((page) => page.text).join(' '))
    if (!text) throw new Error('El PDF no contiene texto seleccionable.')
    return { filename: file.name, pageCount: pdf.numPages, text, pages }
  } catch (error) {
    if (error?.message?.startsWith('El PDF')) throw error
    throw new Error(`No se pudo leer el SITREP anterior. ${String(error?.message || '').trim()}`.trim())
  } finally {
    await pdf?.destroy?.()
  }
}

// Cuenta las celdas visibles que aumentaron, disminuyeron o cambiaron (texto/fecha).
// "new" cuenta como aumento y "removed" como disminución. No incluye la columna
// interna "Registro" (presencia de fila), que no es una celda de la tabla.
// Las filas de total no se cuentan: solo resumen las celdas de la tabla.
export function summarizeComparisonChanges(rows) {
  const summary = { increased: 0, highIncrease: 0, decreased: 0, changed: 0 }
  ;(rows || []).forEach((row) => {
    if (row.field === 'Registro' || row.isTotal) return
    if (row.highIncrease) summary.highIncrease += 1
    if (row.status === 'increased' || row.status === 'new') summary.increased += 1
    else if (row.status === 'decreased' || row.status === 'removed') summary.decreased += 1
    else if (row.status === 'changed') summary.changed += 1
  })
  return summary
}

function roundValue(value) {
  return Math.round(value * 100) / 100
}

// Fila "Total" por tabla: suma, por columna numérica, los valores del PDF
// anterior y los actuales de todas las filas comparadas.
function pushTotals(table, tableResults, results) {
  table.columns
    .filter((column) => column.key !== '__rowPresent' && (!column.type || column.type === 'number'))
    .forEach((column) => {
      const cells = tableResults.filter((result) => result.field === column.label && result.numeric)
      if (!cells.length) return
      const previous = roundValue(cells.reduce((total, cell) => total + cell.previous, 0))
      const current = roundValue(cells.reduce((total, cell) => total + cell.current, 0))
      const delta = roundValue(current - previous)
      results.push({
        id: `${table.id}-__total__-${column.key}`,
        rowKeyId: '__total__',
        tableId: table.id,
        table: table.title,
        row: 'Total',
        field: column.label,
        previous,
        current,
        delta,
        numeric: true,
        isTotal: true,
        // Si alguna celda no se pudo leer del PDF, el total anterior es incompleto.
        status: cells.some((cell) => cell.status === 'unavailable') ? 'unavailable' : changeStatus(previous, current, true),
      })
    })
}

export function compareSitrepTables(pdfData, tables) {
  if (!pdfData?.text) return null
  const allResults = []
  const warnings = []

  tables.forEach((table) => {
    const results = []
    compareTable(pdfData, table, results, warnings)
    allResults.push(...results)
    if (table.mode !== 'summary') pushTotals(table, results, allResults)
  })

  allResults.forEach((result) => {
    result.highIncrease = Boolean(result.numeric && result.status !== 'unavailable' && result.delta > HIGH_INCREASE_THRESHOLD)
  })
  const inconsistencies = allResults.filter((result) => !result.isTotal && !['same', 'unavailable'].includes(result.status))
  return {
    filename: pdfData.filename,
    pageCount: pdfData.pageCount,
    rows: allResults,
    inconsistencies,
    warnings,
    tablesCompared: new Set(allResults.map((row) => row.tableId)).size,
  }
}

function compareTable(pdfData, table, results, warnings) {
  {
    if (table.mode === 'records') {
      compareRecordTable(pdfData, table, results, warnings)
      return
    }
    const previous = table.mode === 'summary'
      ? parsePreviousSummary(pdfData.text, table)
      : pdfData.kind === 'docx'
        ? mergeSupplementarySources(pdfData, table, parsePreviousDocxTable(pdfData, table))
      : table.mode === 'positioned'
        ? mergeSupplementarySources(pdfData, table, parsePreviousPositioned(pdfData, table))
        : parsePreviousRows(pdfData.text, table)
    if (!previous.found) {
      warnings.push(`No se encontró la tabla “${table.title}” en ${sourceName(pdfData)}.`)
      return
    }
    if (!previous.rows.size) {
      warnings.push(`Se encontró “${table.title}”, pero no fue posible reconocer sus filas.`)
      return
    }

    const currentCounters = new Map()
    const currentRows = new Map(table.rows.map((row) => {
      const label = String(row?.[table.rowKey] || '').trim()
      const normalizedLabel = comparisonLabelKey(label)
      const ordinal = (currentCounters.get(normalizedLabel) || 0) + 1
      currentCounters.set(normalizedLabel, ordinal)
      return [`${normalizedLabel}#${ordinal}`, { label, values: row }]
    }).filter(([key]) => key && key !== '#1'))
    const rowKeys = new Set([...previous.rows.keys(), ...currentRows.keys()])

    rowKeys.forEach((rowKey) => {
      const previousRow = previous.rows.get(rowKey)
      const currentRow = currentRows.get(rowKey)
      const label = currentRow?.label || previousRow?.label || rowKey
      table.columns.forEach((column) => {
        const columnExistsInPdf = previous.activeColumns.some((activeColumn) => activeColumn.key === column.key)
        const cellExistsInPdf = previousRow && Object.hasOwn(previousRow.values, column.key)
        const numeric = !column.type || column.type === 'number'
        const oldValue = comparableValue(previousRow?.values?.[column.key], column)
        const newValue = comparableValue(currentRow?.values?.[column.key], column)
        const status = previousRow && columnExistsInPdf && !cellExistsInPdf
          ? 'unavailable'
          : changeStatus(oldValue, newValue, numeric)
        results.push({
          id: `${table.id}-${rowKey}-${column.key}`,
          rowKeyId: rowKey,
          tableId: table.id,
          table: table.title,
          row: label,
          field: column.label,
          previous: oldValue,
          current: newValue,
          delta: numeric ? roundValue(newValue - oldValue) : null,
          numeric,
          status,
        })
      })
    })
  }
}

