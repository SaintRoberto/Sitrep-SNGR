import { useCallback, useEffect, useRef, useState } from 'react'
import { authRequest } from './authApi.js'
import {
  blocksToHtml,
  blockText,
  EMPTY_FREE_BULLETIN,
  freeImageHtml,
  htmlToBlocks,
  imageFileToPng,
  normalizeFreeBulletin,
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

// Formulario de creación / edición: un editor libre tipo Word. Se escribe texto y se
// pegan imágenes (Ctrl+V) en el orden que se quiera; nada de secciones fijas.
const IMAGE_SIZES = [25, 33, 50, 75, 100]

// onMouseDown + preventDefault: el botón no le quita la selección al editor.
function ToolButton({ title, onPress, className, children }) {
  return (
    <button type="button" title={title} className={className} onMouseDown={(event) => { event.preventDefault(); onPress() }}>{children}</button>
  )
}

function BulletinForm({ token, bulletinId, initialBulletin, onSaved, onCancel }) {
  const editorRef = useRef(null)
  const [title, setTitle] = useState(initialBulletin.title)
  const [blocks, setBlocks] = useState(initialBulletin.blocks)
  // Imagen elegida con clic (elemento del editor) y su ancho actual, para la barra.
  const selectedImageRef = useRef(null)
  const [selectedWidth, setSelectedWidth] = useState(null)
  const [imageError, setImageError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    editorRef.current.innerHTML = blocksToHtml(initialBulletin.blocks)
    try { document.execCommand('defaultParagraphSeparator', false, 'div') } catch { /* navegador sin soporte */ }
    // Solo al abrir el formulario: después el editor maneja su propio contenido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sync = () => {
    if (editorRef.current) setBlocks(htmlToBlocks(editorRef.current))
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
    return editorRef.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null
  }

  // Inserta imágenes (PNG) donde está el cursor; si no hay cursor en el editor, al final.
  const insertImages = async (files, range = selectionInEditor()) => {
    setImageError('')
    try {
      const converted = await Promise.all(files.map((file) => imageFileToPng(file)))
      const editor = editorRef.current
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
      sync()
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
    insertImages(files, range && editorRef.current.contains(range.startContainer) ? range : undefined)
  }

  const onEditorClick = (event) => {
    const target = event.target
    if (target instanceof HTMLImageElement && editorRef.current.contains(target)) {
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

  const clearSelectedImage = () => {
    selectedImageRef.current = null
    setSelectedWidth(null)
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

  const save = async () => {
    const content = htmlToBlocks(editorRef.current)
    if (!title.trim()) return setFormError('Ingresa un título para identificar el boletín en la lista (ej: ADVERTENCIA # 92).')
    if (!content.some((block) => block.type === 'images' || blockText(block))) return setFormError('El boletín está vacío: escribe el texto o pega una imagen.')
    setFormError('')
    setSaving(true)
    try {
      const datos = normalizeFreeBulletin({ title: title.trim(), blocks: content })
      const data = await authRequest(bulletinId ? `/api/hydro-bulletins/${bulletinId}` : '/api/hydro-bulletins', {
        token, method: bulletinId ? 'PUT' : 'POST', body: JSON.stringify({ datos }),
      })
      await onSaved(data.message || 'Boletín guardado')
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar el boletín.')
      setSaving(false)
    }
  }

  const imageCount = blocks.reduce((total, block) => total + (block.type === 'images' ? block.images.length : 0), 0)

  return (
    <main className="hydro-page">
      <div className="hydro-page-heading">
        <div>
          <span>Boletines del INAMHI</span>
          <h1>{bulletinId ? 'Editar boletín' : 'Nuevo boletín'}</h1>
          <p>Se mostrará tal cual en la sección "2. Situación Hidrometeorológica actual" del SITREP.</p>
        </div>
        <button type="button" className="secondary" onClick={onCancel} disabled={saving}>← Volver a la lista</button>
      </div>
      <section className="hydro-page-card hydro-editor free-editor-card">
        <label>
          Título (solo para identificarlo en la lista; no se imprime)
          <input type="text" value={title} placeholder="ADVERTENCIA # 92" onChange={(event) => setTitle(event.target.value)} />
        </label>

        <div className="free-editor-toolbar">
          <ToolButton title={'Negrita (Ctrl+B)'} onPress={() => command('bold')}><b>N</b></ToolButton>
          <ToolButton title={'Cursiva (Ctrl+I)'} onPress={() => command('italic')}><i>K</i></ToolButton>
          <span className="free-editor-separator" />
          <ToolButton title={'Lista con viñetas'} onPress={() => command('insertUnorderedList')}>• Viñetas</ToolButton>
          <span className="free-editor-separator" />
          <ToolButton title={'Alinear a la izquierda'} onPress={() => command('justifyLeft')}>Izq.</ToolButton>
          <ToolButton title={'Centrar'} onPress={() => command('justifyCenter')}>Centro</ToolButton>
          <ToolButton title={'Alinear a la derecha'} onPress={() => command('justifyRight')}>Der.</ToolButton>
          <ToolButton title={'Justificar'} onPress={() => command('justifyFull')}>Justif.</ToolButton>
          <span className="free-editor-separator" />
          <label className="hydro-file-button">
            Insertar imagen
            <input type="file" accept="image/*" multiple onChange={(event) => { const files = [...(event.target.files || [])]; event.target.value = ''; if (files.length) insertImages(files) }} />
          </label>
          {selectedWidth && (
            <span className="free-editor-image-tools">
              Imagen:
              {IMAGE_SIZES.map((size) => (
                <ToolButton key={size} title={`Ancho ${size}% de la página`} onPress={() => resizeImage(size)} className={selectedWidth === `${size}%` ? 'active' : ''}>{size}%</ToolButton>
              ))}
              <ToolButton title="Quitar la imagen" onPress={removeImage} className="danger">Quitar</ToolButton>
            </span>
          )}
        </div>

        <div
          ref={editorRef}
          className="free-editor"
          contentEditable={!saving}
          suppressContentEditableWarning
          spellCheck
          data-placeholder="Escribe aquí el texto del boletín y pega las imágenes con Ctrl+V (o arrástralas). Puedes poner solo texto, solo imágenes o ambos, en el orden que quieras."
          onInput={sync}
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
    </main>
  )
}
