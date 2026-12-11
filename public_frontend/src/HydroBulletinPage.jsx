import { useCallback, useEffect, useRef, useState } from 'react'
import { authRequest } from './authApi.js'
import {
  blocksToHtml,
  blockText,
  buildManualHydrometeorology,
  EMPTY_FREE_BULLETIN,
  freeImageHtml,
  htmlToBlocks,
  imageFileToPng,
  normalizeFreeBulletin,
  shrinkBulletinImages,
  toFreeBulletin,
} from './utils/manualHydroBulletin.js'

const formatDate = (value) => (value ? new Date(value).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' }) : '')

// Página "Boletines INAMHI" (solo administradores): primero la lista de boletines
// guardados (editar, eliminar, usar en el SITREP) y, con "Nuevo" o "Editar", el formulario.
export default function HydroBulletinPage({ token, onUse, onChanged, onBack }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // null: lista; { id: null }: nuevo; { id, bulletin }: edición.
  const [editing, setEditing] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const loadItems = useCallback(() => {
    return authRequest('/api/hydro-bulletins', { token })
      .then((data) => { setItems(data.items || []); setError('') })
      .catch((err) => setError(`No se pudieron cargar los boletines: ${err.message}`))
      .finally(() => setLoading(false))
  }, [token])

  useEffect(() => { loadItems() }, [loadItems])

  const openNew = () => { setNotice(''); setError(''); setEditing({ id: null, bulletin: normalizeFreeBulletin(EMPTY_FREE_BULLETIN) }) }

  const openEdit = async (item) => {
    setNotice(''); setError(''); setBusyId(item.id)
    try {
      const data = await authRequest(`/api/hydro-bulletins/${item.id}`, { token })
      setEditing({ id: item.id, bulletin: toFreeBulletin(data.item.datos) })
    } catch (err) {
      setError(`No se pudo abrir el boletín: ${err.message}`)
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (item) => {
    if (!window.confirm(`¿Eliminar definitivamente el boletín "${item.titulo}"? Esta acción no se puede deshacer.`)) return
    setNotice(''); setError(''); setBusyId(item.id)
    try {
      const data = await authRequest(`/api/hydro-bulletins/${item.id}`, { token, method: 'DELETE' })
      setNotice(data.message || 'Boletín eliminado')
      onChanged?.()
      await loadItems()
    } catch (err) {
      setError(`No se pudo eliminar el boletín: ${err.message}`)
    } finally {
      setBusyId(null)
    }
  }

  const onSaved = async (message) => {
    setEditing(null)
    setNotice(message)
    onChanged?.()
    await loadItems()
  }

  if (editing) {
    return (
      <BulletinForm
        token={token}
        bulletinId={editing.id}
        initialBulletin={editing.bulletin}
        onSaved={onSaved}
        onCancel={() => setEditing(null)}
      />
    )
  }

  return (
    <main className="hydro-page">
      <div className="hydro-page-heading">
        <div>
          <span>Administración</span>
          <h1>Boletines del INAMHI</h1>
          <p>Boletines ingresados a mano para la sección "2. Situación Hidrometeorológica actual" del SITREP y la infografía.</p>
        </div>
        <div className="hydro-page-heading-actions">
          <button type="button" className="secondary" onClick={onBack}>← Volver a reportes</button>
          <button type="button" onClick={openNew}>+ Nuevo boletín</button>
        </div>
      </div>
      {error && <div className="auth-alert auth-alert-error users-page-alert">{error}</div>}
      {notice && <div className="auth-alert auth-alert-success users-page-alert">{notice}</div>}
      <section className="users-table-card">
        {loading ? <div className="users-empty">Cargando boletines…</div> : !items.length ? (
          <div className="users-empty">Todavía no hay boletines guardados. Usa "+ Nuevo boletín" para crear el primero.</div>
        ) : (
          <div className="users-table-wrap">
            <table className="users-table">
              <thead>
                <tr><th>Título</th><th>Amenaza</th><th>Vigencia</th><th>Creado</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.titulo}</strong></td>
                    <td>{item.amenaza}</td>
                    <td>{item.vigencia}</td>
                    <td>{formatDate(item.creado_en)}{item.creado_por && <small>{item.creado_por}</small>}</td>
                    <td>
                      <div className="user-actions">
                        <button type="button" onClick={() => onUse(item.id)} disabled={busyId === item.id}>Usar en SITREP</button>
                        <button type="button" onClick={() => openEdit(item)} disabled={busyId === item.id}>Editar</button>
                        <button type="button" className="danger" onClick={() => remove(item)} disabled={busyId === item.id}>Eliminar</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

// Formulario de creación / edición: editores libres tipo Word, uno para el SITREP y
// otro para la infografía (recuadro fijo), cada uno con su vista previa real (PDF).
const IMAGE_SIZES = [25, 33, 50, 75, 100]
const TABS = [
  { key: 'sitrep', label: 'SITREP' },
  { key: 'info', label: 'Infografía' },
]

// onMouseDown + preventDefault: el botón no le quita la selección al editor.
function ToolButton({ title, onPress, className, children }) {
  return (
    <button type="button" title={title} className={className} onMouseDown={(event) => { event.preventDefault(); onPress() }}>{children}</button>
  )
}

const hasContent = (blocks) => blocks.some((block) => block.type === 'images' || blockText(block))

// Dibuja el boletín con el mismo código del PDF y recorta la zona que ocupa.
async function renderPreview(tab, data) {
  const { renderPdfCrops } = await import('./utils/pdfPreview.js')
  if (tab === 'info') {
    const { buildInfographicHydroPreviewPdf } = await import('./utils/infographicPdf.js')
    const { doc, crop } = await buildInfographicHydroPreviewPdf(data)
    return renderPdfCrops(doc, [{ page: 1, ...crop }], 7)
  }
  if (!data.blocks.length) return []
  const { buildHydrometeorologyPreviewPdf } = await import('./utils/pdfReport.js')
  const { doc, endY, pages, page } = await buildHydrometeorologyPreviewPdf(data)
  const crops = []
  for (let number = 1; number <= pages; number += 1) {
    const top = page.top - 9
    const bottom = number === pages ? Math.min(page.bottom + 3, endY + 2) : page.bottom + 3
    crops.push({ page: number, x: page.left - 4, y: top, width: page.contentWidth + 8, height: Math.max(10, bottom - top) })
  }
  return renderPdfCrops(doc, crops, 4)
}

function BulletinForm({ token, bulletinId, initialBulletin, onSaved, onCancel }) {
  const sitrepRef = useRef(null)
  const infoRef = useRef(null)
  const [tab, setTab] = useState('sitrep')
  const [title, setTitle] = useState(initialBulletin.title)
  const [blocks, setBlocks] = useState(initialBulletin.blocks)
  const [infoBlocks, setInfoBlocks] = useState(initialBulletin.infoBlocks || [])
  // Imagen elegida con clic (elemento del editor) y su ancho actual, para la barra.
  const selectedImageRef = useRef(null)
  const [selectedWidth, setSelectedWidth] = useState(null)
  const [imageError, setImageError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState({ loading: true, images: [], error: '' })

  const editorRef = (key = tab) => (key === 'info' ? infoRef : sitrepRef)

  useEffect(() => {
    sitrepRef.current.innerHTML = blocksToHtml(initialBulletin.blocks)
    infoRef.current.innerHTML = blocksToHtml(initialBulletin.infoBlocks || [])
    try { document.execCommand('defaultParagraphSeparator', false, 'div') } catch { /* navegador sin soporte */ }
    // Solo al abrir el formulario: después cada editor maneja su propio contenido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Vista previa: se regenera medio segundo después del último cambio.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setPreview((current) => ({ ...current, loading: true }))
      try {
        const data = buildManualHydrometeorology({ version: 2, title, blocks, infoBlocks })
        const images = await renderPreview(tab, data)
        if (!cancelled) setPreview({ loading: false, images, error: '' })
      } catch (err) {
        if (!cancelled) setPreview({ loading: false, images: [], error: err.message || 'No se pudo generar la vista previa.' })
      }
    }, 500)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [tab, title, blocks, infoBlocks])

  const sync = (key = tab) => {
    const editor = editorRef(key).current
    if (!editor) return
    const parsed = htmlToBlocks(editor)
    if (key === 'info') setInfoBlocks(parsed)
    else setBlocks(parsed)
  }

  // Botones de la barra: se ejecutan sobre la selección actual del editor.
  const command = (name, value) => {
    document.execCommand(name, false, value)
    sync()
  }

  const selectionInEditor = () => {
    const selection = window.getSelection()
    if (!selection?.rangeCount) return null
    const range = selection.getRangeAt(0)
    return editorRef().current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null
  }

  // Inserta imágenes (PNG) donde está el cursor; si no hay cursor en el editor, al final.
  const insertImages = async (files, range = selectionInEditor()) => {
    setImageError('')
    const key = tab
    try {
      const converted = await Promise.all(files.map((file) => imageFileToPng(file)))
      const editor = editorRef(key).current
      if (!editor) return
      editor.focus()
      const selection = window.getSelection()
      selection.removeAllRanges()
      if (range) {
        selection.addRange(range)
      } else {
        const end = document.createRange()
        end.selectNodeContents(editor)
        end.collapse(false)
        selection.addRange(end)
      }
      const html = converted.map(({ image, aspectRatio }) => freeImageHtml({ src: image, aspectRatio, width: aspectRatio >= 1.2 ? 100 : 50 })).join(' ')
      document.execCommand('insertHTML', false, html)
      sync(key)
    } catch (err) {
      setImageError(err.message)
    }
  }

  const onPaste = (event) => {
    event.preventDefault()
    const files = [...(event.clipboardData?.files || [])].filter((file) => file.type.startsWith('image/'))
    if (files.length) {
      insertImages(files)
      return
    }
    // El texto se pega sin el formato de origen (Word, web, PDF) para que quede limpio.
    const text = event.clipboardData?.getData('text/plain') || ''
    if (text) command('insertText', text.replace(/\r\n?/g, '\n'))
  }

  const onDrop = (event) => {
    const files = [...(event.dataTransfer?.files || [])].filter((file) => file.type.startsWith('image/'))
    if (!files.length) return
    event.preventDefault()
    const range = document.caretRangeFromPoint?.(event.clientX, event.clientY) || null
    insertImages(files, range && editorRef().current.contains(range.startContainer) ? range : undefined)
  }

  const clearSelectedImage = () => {
    selectedImageRef.current = null
    setSelectedWidth(null)
  }

  const onEditorClick = (event) => {
    const target = event.target
    if (target instanceof HTMLImageElement && editorRef().current.contains(target)) {
      const range = document.createRange()
      range.selectNode(target)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      selectedImageRef.current = target
      setSelectedWidth(target.style.width || '100%')
    } else {
      clearSelectedImage()
    }
  }

  const resizeImage = (size) => {
    const image = selectedImageRef.current
    if (!image) return
    image.style.width = `${size}%`
    setSelectedWidth(`${size}%`)
    sync()
  }

  const removeImage = () => {
    selectedImageRef.current?.remove()
    clearSelectedImage()
    sync()
  }

  const changeTab = (key) => {
    clearSelectedImage()
    setTab(key)
  }

  // La infografía arranca con una copia del contenido del SITREP para ajustarla.
  const copyFromSitrep = () => {
    if (hasContent(infoBlocks) && !window.confirm('¿Reemplazar el contenido de la infografía por una copia del SITREP?')) return
    infoRef.current.innerHTML = blocksToHtml(htmlToBlocks(sitrepRef.current))
    sync('info')
  }

  const clearInfo = () => {
    if (!window.confirm('¿Vaciar el contenido de la infografía? Se usará el del SITREP.')) return
    infoRef.current.innerHTML = ''
    sync('info')
  }

  const save = async () => {
    const content = htmlToBlocks(sitrepRef.current)
    const infoContent = htmlToBlocks(infoRef.current)
    if (!title.trim()) return setFormError('Ingresa un título para identificar el boletín en la lista (ej: ADVERTENCIA # 92).')
    if (!hasContent(content)) {
      changeTab('sitrep')
      return setFormError('El contenido del SITREP está vacío: escribe el texto o pega una imagen.')
    }
    setFormError('')
    setSaving(true)
    try {
      // Si el servidor lo rechaza por tamaño (413), se reintenta con imágenes más livianas.
      const budgets = [800, 400, 220, 130].map((kb) => kb * 1024)
      let data = null
      let sentKb = 0
      for (const budget of budgets) {
        const [smallContent, smallInfo] = await shrinkBulletinImages([content, hasContent(infoContent) ? infoContent : []], budget)
        const datos = normalizeFreeBulletin({ title: title.trim(), blocks: smallContent, infoBlocks: smallInfo })
        const body = JSON.stringify({ datos })
        sentKb = Math.round(body.length / 1024)
        try {
          data = await authRequest(bulletinId ? `/api/hydro-bulletins/${bulletinId}` : '/api/hydro-bulletins', {
            token, method: bulletinId ? 'PUT' : 'POST', body,
          })
          break
        } catch (err) {
          if (err.status !== 413 || budget === budgets[budgets.length - 1]) {
            err.sentKb = sentKb
            throw err
          }
        }
      }
      await onSaved(data.message || 'Boletín guardado')
    } catch (err) {
      const tooLarge = err.status === 413
      const noReply = !err.status || err.status >= 500
      setFormError(tooLarge
        ? `El servidor rechaza el boletín por tamaño aun reducido a ${err.sentKb} KB: el servidor de producción tiene un límite de subida muy bajo y hay que pedir a sistemas que lo suba.`
        : noReply && err.message === 'No se pudo completar la solicitud'
          ? `El servidor no respondió al guardar el boletín${err.status ? ` (error ${err.status})` : ''}. Intenta de nuevo; si sigue, avisa a sistemas.`
          : err.message || 'No se pudo guardar el boletín.')
      setSaving(false)
    }
  }

  const currentBlocks = tab === 'info' ? infoBlocks : blocks
  const imageCount = currentBlocks.reduce((total, block) => total + (block.type === 'images' ? block.images.length : 0), 0)
  const infoUsesSitrep = tab === 'info' && !hasContent(infoBlocks)
  return (
    <main className="hydro-page">
      <div className="hydro-page-heading">
        <div>
          <span>Boletines del INAMHI</span>
          <h1>{bulletinId ? 'Editar boletín' : 'Nuevo boletín'}</h1>
          <p>Arma el contenido del SITREP y el de la infografía; a la derecha ves cómo queda en el PDF.</p>
        </div>
        <button type="button" className="secondary" onClick={onCancel} disabled={saving}>← Volver a la lista</button>
      </div>
      <div className="hydro-page-layout free-editor-layout">
        <section className="hydro-page-card hydro-editor">
          <label>
            Título (solo para identificarlo en la lista; no se imprime)
            <input type="text" value={title} placeholder="ADVERTENCIA # 92" onChange={(event) => setTitle(event.target.value)} />
          </label>

          <div className="free-editor-tabs" role="tablist">
            {TABS.map((item) => (
              <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} className={tab === item.key ? 'active' : ''} onClick={() => changeTab(item.key)}>
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'info' && (
            <div className="free-editor-info-note">
              <span>
                {infoUsesSitrep
                  ? 'Vacío: la infografía usa el contenido del SITREP reducido al recuadro.'
                  : 'Recuadro fijo y apaisado: el contenido se reduce para entrar. Conviene una fila de imágenes y poco texto.'}
              </span>
              <span className="free-editor-info-actions">
                <button type="button" className="secondary" onClick={copyFromSitrep}>Copiar del SITREP</button>
                {!infoUsesSitrep && <button type="button" className="secondary" onClick={clearInfo}>Vaciar</button>}
              </span>
            </div>
          )}

          <div className="free-editor-toolbar">
            <ToolButton title="Negrita (Ctrl+B)" onPress={() => command('bold')}><b>N</b></ToolButton>
            <ToolButton title="Cursiva (Ctrl+I)" onPress={() => command('italic')}><i>K</i></ToolButton>
            <span className="free-editor-separator" />
            <ToolButton title="Lista con viñetas" onPress={() => command('insertUnorderedList')}>• Viñetas</ToolButton>
            <span className="free-editor-separator" />
            <ToolButton title="Alinear a la izquierda" onPress={() => command('justifyLeft')}>Izq.</ToolButton>
            <ToolButton title="Centrar" onPress={() => command('justifyCenter')}>Centro</ToolButton>
            <ToolButton title="Alinear a la derecha" onPress={() => command('justifyRight')}>Der.</ToolButton>
            <ToolButton title="Justificar" onPress={() => command('justifyFull')}>Justif.</ToolButton>
            <span className="free-editor-separator" />
            <label className="hydro-file-button">
              Insertar imagen
              <input type="file" accept="image/*" multiple onChange={(event) => { const files = [...(event.target.files || [])]; event.target.value = ''; if (files.length) insertImages(files) }} />
            </label>
            {selectedWidth && (
              <span className="free-editor-image-tools">
                Imagen:
                {IMAGE_SIZES.map((size) => (
                  <ToolButton key={size} title={`Ancho ${size}%`} onPress={() => resizeImage(size)} className={selectedWidth === `${size}%` ? 'active' : ''}>{size}%</ToolButton>
                ))}
                <ToolButton title="Quitar la imagen" onPress={removeImage} className="danger">Quitar</ToolButton>
              </span>
            )}
          </div>

          <div
            ref={sitrepRef}
            className="free-editor"
            contentEditable={!saving}
            suppressContentEditableWarning
            spellCheck
            hidden={tab !== 'sitrep'}
            data-placeholder="Escribe aquí el texto del boletín y pega las imágenes con Ctrl+V (o arrástralas). Solo texto, solo imágenes o ambos, en el orden que quieras."
            onInput={() => sync('sitrep')}
            onPaste={onPaste}
            onDrop={onDrop}
            onClick={onEditorClick}
            onKeyUp={clearSelectedImage}
          />
          <div
            ref={infoRef}
            className="free-editor"
            contentEditable={!saving}
            suppressContentEditableWarning
            spellCheck
            hidden={tab !== 'info'}
            data-placeholder="Contenido para la infografía (opcional). Ej.: pega los mapas en una misma línea y, si quieres, una o dos líneas de texto."
            onInput={() => sync('info')}
            onPaste={onPaste}
            onDrop={onDrop}
            onClick={onEditorClick}
            onKeyUp={clearSelectedImage}
          />
          <small className="free-editor-hint">
            Haz clic en una imagen para cambiar su tamaño. Dos imágenes en la misma línea salen lado a lado.
            {imageCount ? ` Imágenes: ${imageCount}.` : ''}
          </small>
          {imageError && <small className="hydro-editor-error">{imageError}</small>}

          {formError && <p className="hydro-editor-error">{formError}</p>}
          <div className="hydro-page-actions">
            <button type="button" className="secondary" onClick={onCancel} disabled={saving}>Cancelar</button>
            <button type="button" onClick={save} disabled={saving}>{saving ? 'Guardando...' : bulletinId ? 'Guardar cambios' : 'Guardar boletín'}</button>
          </div>
        </section>
        <section className="hydro-page-card hydro-page-preview free-preview">
          <h2>Vista previa: {tab === 'info' ? 'infografía (recuadro "Situación meteorológica")' : 'SITREP (sección 2)'}{preview.loading && <small> · actualizando…</small>}</h2>
          {preview.error && <p className="hydro-editor-error">{preview.error}</p>}
          {!preview.error && !preview.images.length && !preview.loading && <p className="free-preview-empty">Sin contenido todavía.</p>}
          <div className={tab === 'info' ? 'free-preview-pages is-info' : 'free-preview-pages'}>
            {preview.images.map((src, index) => <img key={index} src={src} alt={`Vista previa ${index + 1}`} />)}
          </div>
        </section>
      </div>
    </main>
  )
}
