// Boletín libre del INAMHI (editor tipo Word) dibujado con jsPDF.
// Lo usan el SITREP (con saltos de página) y la infografía (recuadro fijo:
// todo el contenido se reduce en la misma proporción hasta que entra).

const PT_TO_MM = 0.3528

function runStyle(run) {
  if (run.bold && run.italic) return 'bolditalic'
  return run.bold ? 'bold' : run.italic ? 'italic' : 'normal'
}

// Reparte las palabras de un párrafo (con su estilo) en líneas del ancho dado.
// setFont(style, size) fija la fuente del documento que llama.
export function layoutFreeRuns(doc, runs, width, size, setFont) {
  const lines = [[]]
  let lineWidth = 0
  // El espacio entre palabras puede quedar al final de un tramo (ej. "con " + negrita).
  let spaceBefore = false
  runs.forEach((run) => {
    const style = runStyle(run)
    setFont(style, size)
    const spaceWidth = doc.getTextWidth(' ')
    run.text.split(/(\s+)/).forEach((piece) => {
      if (!piece) return
      if (/^\s+$/.test(piece)) { spaceBefore = true; return }
      const wordWidth = doc.getTextWidth(piece)
      let line = lines[lines.length - 1]
      const gap = line.length && spaceBefore ? spaceWidth : 0
      if (line.length && lineWidth + gap + wordWidth > width) {
        line = []
        lines.push(line)
        lineWidth = 0
      }
      const space = line.length && spaceBefore ? spaceWidth : 0
      line.push({ text: piece, style, width: wordWidth, space })
      lineWidth += space + wordWidth
      spaceBefore = false
    })
  })
  return lines.filter((line) => line.length)
}

export function drawFreeLine(doc, line, left, y, width, align, isLast, size, setFont) {
  const natural = line.reduce((total, word) => total + word.space + word.width, 0)
  const gaps = line.filter((word) => word.space).length
  const justify = align === 'justify' && !isLast && gaps > 0
  const extra = justify ? (width - natural) / gaps : 0
  let x = align === 'center' ? left + (width - natural) / 2 : align === 'right' ? left + width - natural : left
  line.forEach((word) => {
    x += word.space ? word.space + extra : 0
    setFont(word.style, size)
    doc.text(word.text, x, y)
    x += word.width
  })
}

// Tamaños (mm) de una fila de imágenes: el ancho elegido en el editor (porcentaje
// de "width"), sin pasar del ancho disponible ni de "maxHeight".
export function freeImageSizes(block, width, gap, maxHeight, scale = 1) {
  let sizes = block.images.map((image) => {
    const imageWidth = width * image.width / 100 * scale
    return { image, width: imageWidth, height: imageWidth / (image.aspectRatio || 1) }
  })
  const gaps = gap * (sizes.length - 1)
  const total = sizes.reduce((sum, item) => sum + item.width, 0)
  const tallest = Math.max(...sizes.map((item) => item.height))
  const fit = Math.min(1, (width - gaps) / total, maxHeight / tallest)
  if (fit < 1) sizes = sizes.map((item) => ({ ...item, width: item.width * fit, height: item.height * fit }))
  return sizes
}

export function drawFreeImages(doc, sizes, left, top, width, align, gap) {
  const rowWidth = sizes.reduce((sum, item) => sum + item.width, 0) + gap * (sizes.length - 1)
  let x = align === 'center' || align === 'justify' ? left + (width - rowWidth) / 2
    : align === 'right' ? left + width - rowWidth : left
  sizes.forEach((item) => {
    doc.addImage(item.image.src, /^data:image\/jpe?g/i.test(item.image.src) ? 'JPEG' : 'PNG', x, top, item.width, item.height)
    x += item.width + gap
  })
  return Math.max(...sizes.map((item) => item.height))
}

// Mide (y opcionalmente dibuja) los bloques dentro de un recuadro con la escala dada.
// textScale: tamaño del texto; imageScale: tamaño de las imágenes.
function flowBlocks(doc, blocks, box, textScale, imageScale, options, draw) {
  const scale = textScale
  const size = options.baseSize * textScale
  const lineHeight = size * PT_TO_MM * 1.22
  const ascent = size * PT_TO_MM * 0.78
  const gap = 1.6 * scale
  const bulletIndent = size * PT_TO_MM * 1.6
  let y = box.y
  blocks.forEach((block, index) => {
    if (block.type === 'images') {
      const sizes = freeImageSizes(block, box.width, gap, box.height, imageScale)
      const height = draw
        ? drawFreeImages(doc, sizes, box.x, y, box.width, block.align, gap)
        : Math.max(...sizes.map((item) => item.height))
      y += height + (index < blocks.length - 1 ? gap : 0)
      return
    }
    if (!block.runs.length) {
      y += lineHeight * 0.7
      return
    }
    const indent = block.bullet ? bulletIndent : 0
    const width = box.width - indent
    const lines = layoutFreeRuns(doc, block.runs, width, size, options.setFont)
    lines.forEach((line, lineIndex) => {
      if (draw) {
        if (lineIndex === 0 && block.bullet) {
          options.setFont('bold', size)
          doc.text('•', box.x + indent * 0.3, y + ascent)
        }
        drawFreeLine(doc, line, box.x + indent, y + ascent, width, block.align, lineIndex === lines.length - 1, size, options.setFont)
      }
      y += lineHeight
    })
    y += block.bullet ? lineHeight * 0.15 : lineHeight * 0.3
  })
  return y - box.y
}

// El texto no baja de esta proporción mientras se puedan achicar las imágenes.
const MIN_TEXT_SCALE = 0.6

// Mayor valor en [low, 1] con el que fits(valor) se cumple (búsqueda binaria).
function largestFitting(fits, low = 0.02) {
  if (fits(1)) return 1
  let high = 1
  for (let step = 0; step < 18; step += 1) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return low
}

// Escalas de texto e imágenes con las que todo entra en el recuadro: primero se
// reduce todo por igual; si el texto quedaría muy chico, se achican solo las imágenes.
function fittedScales(doc, blocks, box, options) {
  const height = (textScale, imageScale) => flowBlocks(doc, blocks, box, textScale, imageScale, options, false)
  const uniform = largestFitting((scale) => height(scale, scale) <= box.height)
  if (uniform >= MIN_TEXT_SCALE) return { text: uniform, image: uniform }
  if (height(MIN_TEXT_SCALE, 0.02) > box.height) return { text: uniform, image: uniform }
  return { text: MIN_TEXT_SCALE, image: largestFitting((scale) => height(MIN_TEXT_SCALE, scale) <= box.height) }
}

// Dibuja los bloques dentro de "box" (mm) reducidos lo necesario para que entren.
export function renderFittedFreeBlocks(doc, blocks, box, options) {
  if (!blocks.length) return
  const scales = fittedScales(doc, blocks, box, options)
  flowBlocks(doc, blocks, box, scales.text, scales.image, options, true)
}

// Estimación sin jsPDF (para Word): escalas con las que el contenido entra en el recuadro.
// El ancho de cada letra se aproxima al promedio de Barlow Condensed.
export function estimateFreeBlocksScale(blocks, box, baseSize) {
  const fake = {
    getTextWidth: (text) => String(text).length * fake.size * PT_TO_MM * 0.43,
    size: baseSize,
  }
  return fittedScales(fake, blocks, box, { baseSize, setFont: (_style, size) => { fake.size = size } })
}
