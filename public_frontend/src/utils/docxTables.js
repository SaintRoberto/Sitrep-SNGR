// Lectura de un .docx en el navegador, sin librerías: se abre el ZIP, se toma
// word/document.xml y se devuelve el documento como una lista ordenada de
// párrafos y tablas (filas y celdas con su texto completo).

const INVISIBLE_CHARACTERS = /[\u00ad\u200b-\u200d\u2060\ufeff]/g

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

// Busca un archivo dentro del ZIP leyendo el directorio central.
async function readZipEntry(bytes, entryName) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) { end = index; break }
  }
  if (end < 0) throw new Error('El archivo Word no tiene una estructura válida.')
  const entries = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  const decoder = new TextDecoder()
  for (let entry = 0; entry < entries; entry += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    if (name === entryName) {
      const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true)
      const data = bytes.subarray(dataStart, dataStart + compressedSize)
      if (method === 0) return data
      if (method === 8) return inflateRaw(data)
      throw new Error('El archivo Word usa una compresión no soportada.')
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  return null
}

function decodeXml(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
}

const TOKEN = /<w:tbl[ >]|<\/w:tbl>|<w:tr[ >]|<\/w:tr>|<w:tc[ >]|<\/w:tc>|<w:p[ >]|<\/w:p>|<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>|<w:gridSpan w:val="(\d+)"\/>/g

// Párrafos (fuera de tablas) y tablas, en el orden del documento. Las tablas
// anidadas también se devuelven, cada una como un bloque propio.
export function parseDocumentXml(xml) {
  const blocks = []
  const tables = []
  let paragraph = null
  let match
  TOKEN.lastIndex = 0
  while ((match = TOKEN.exec(xml))) {
    const token = match[0]
    const table = tables[tables.length - 1]
    const row = table?.rows[table.rows.length - 1]
    const cell = row?.[row.length - 1]
    if (token.startsWith('<w:tbl')) {
      const block = { type: 'table', rows: [], depth: tables.length }
      tables.push(block)
      blocks.push(block)
    } else if (token === '</w:tbl>') {
      tables.pop()
    } else if (token.startsWith('<w:tr')) {
      table?.rows.push([])
    } else if (token.startsWith('<w:tc')) {
      row?.push({ text: '', span: 1 })
    } else if (token.startsWith('<w:p')) {
      paragraph = { text: '' }
    } else if (token === '</w:p>') {
      if (paragraph) {
        const text = paragraph.text.replace(INVISIBLE_CHARACTERS, '').replace(/\s+/g, ' ').trim()
        if (cell) cell.text = cell.text ? `${cell.text} ${text}`.trim() : text
        else if (!tables.length && text) blocks.push({ type: 'paragraph', text })
      }
      paragraph = null
    } else if (match[1] !== undefined) {
      if (paragraph) paragraph.text += decodeXml(match[1])
    } else if (match[2]) {
      if (cell) cell.span = Number(match[2])
    } else if (paragraph) {
      paragraph.text += ' '
    }
  }
  // Cada celda ocupa su posición en la cuadrícula (las celdas combinadas ocupan varias).
  blocks.filter((block) => block.type === 'table').forEach((block) => {
    block.rows = block.rows.map((cells) => {
      const grid = []
      cells.forEach((item) => {
        grid.push(item.text)
        for (let extra = 1; extra < item.span; extra += 1) grid.push('')
      })
      return grid
    })
  })
  return blocks
}

export async function readDocxBlocks(bytes) {
  const documentXml = await readZipEntry(bytes, 'word/document.xml')
  if (!documentXml) throw new Error('El archivo no es un documento Word válido.')
  return parseDocumentXml(new TextDecoder().decode(documentXml))
}
