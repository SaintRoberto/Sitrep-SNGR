import { useCallback, useEffect, useMemo, useState } from 'react'
import { authRequest } from './authApi.js'
import ManualBulletinPreview from './ManualBulletinPreview.jsx'
import {
  ALERT_COLORS,
  buildManualHydrometeorology,
  EMPTY_MANUAL_BULLETIN,
  imageFileToPng,
  normalizeManualBulletin,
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

  const openNew = () => { setNotice(''); setError(''); setEditing({ id: null, bulletin: normalizeManualBulletin(EMPTY_MANUAL_BULLETIN) }) }

  const openEdit = async (item) => {
    setNotice(''); setError(''); setBusyId(item.id)
    try {
      const data = await authRequest(`/api/hydro-bulletins/${item.id}`, { token })
      setEditing({ id: item.id, bulletin: normalizeManualBulletin(data.item.datos) })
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

// Formulario de creación / edición con vista previa.
function BulletinForm({ token, bulletinId, initialBulletin, onSaved, onCancel }) {
  const [bulletin, setBulletin] = useState(initialBulletin)
  const [imageError, setImageError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const preview = useMemo(() => buildManualHydrometeorology(bulletin), [bulletin])

  const update = (changes) => setBulletin((current) => ({ ...current, ...changes }))
  const updateZone = (index, value) => setBulletin((current) => ({
    ...current,
    zones: current.zones.map((zone, zoneIndex) => (zoneIndex === index ? value : zone)),
  }))
  // target: 'map' (mapa) o 'table' (cuadro de precipitación).
  const setImageFromFile = async (target, file) => {
    setImageError('')
    try {
      const { image, aspectRatio } = await imageFileToPng(file)
      update(target === 'table' ? { tableImage: image, tableAspectRatio: aspectRatio } : { mapImage: image, mapAspectRatio: aspectRatio })
    } catch (err) {
      setImageError(err.message)
    }
  }

  const pasteZone = (target, label, hint) => {
    const image = target === 'table' ? bulletin.tableImage : bulletin.mapImage
    return (
      <div className="hydro-editor-field">
        <span>{label}</span>
        <div
          className={image ? 'hydro-paste-zone has-image' : 'hydro-paste-zone'}
          data-paste-target={target}
          tabIndex={0}
          onClick={(event) => event.currentTarget.focus()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            const file = [...(event.dataTransfer?.files || [])].find((item) => item.type.startsWith('image/'))
            if (file) setImageFromFile(target, file)
          }}
        >
          {image ? <img src={image} alt={label} /> : <span>Haz clic aquí y presiona <strong>Ctrl+V</strong> para pegar {hint}, o arrastra la imagen</span>}
        </div>
        <div className="hydro-editor-row-actions">
          <label className="hydro-file-button">
            Seleccionar imagen
            <input type="file" accept="image/*" onChange={(event) => { setImageFromFile(target, event.target.files?.[0]); event.target.value = '' }} />
          </label>
          {image && (
            <button type="button" className="secondary" onClick={() => update(target === 'table' ? { tableImage: '', tableAspectRatio: 1 } : { mapImage: '', mapAspectRatio: 1 })}>
              Quitar imagen
            </button>
          )}
        </div>
      </div>
    )
  }

  // Ctrl+V pega en la zona elegida (mapa o cuadro). Sin zona elegida, va al mapa;
  // si el mapa ya está, va al cuadro.
  useEffect(() => {
    const onPaste = (event) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea')) return
      const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      const zone = target instanceof HTMLElement ? target.closest('[data-paste-target]') : null
      const destination = zone?.dataset.pasteTarget || (bulletin.mapImage && !bulletin.tableImage ? 'table' : 'map')
      setImageFromFile(destination, file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })

  const save = async () => {
    if (!bulletin.title.trim()) return setFormError('Ingresa el título (ej: ADVERTENCIA # 92).')
    if (!bulletin.mapImage) return setFormError('Pega la imagen del mapa.')
    if (!bulletin.text.trim()) return setFormError('Ingresa el texto del boletín.')
    setFormError('')
    setSaving(true)
    try {
      const data = await authRequest(bulletinId ? `/api/hydro-bulletins/${bulletinId}` : '/api/hydro-bulletins', {
        token, method: bulletinId ? 'PUT' : 'POST', body: JSON.stringify({ datos: bulletin }),
      })
      await onSaved(data.message || 'Boletín guardado')
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar el boletín.')
      setSaving(false)
    }
  }

  return (
    <main className="hydro-page">
      <div className="hydro-page-heading">
        <div>
          <span>Boletines del INAMHI</span>
          <h1>{bulletinId ? 'Editar boletín' : 'Nuevo boletín'}</h1>
          <p>Se mostrará en la sección "2. Situación Hidrometeorológica actual" del SITREP y en la infografía.</p>
        </div>
        <button type="button" className="secondary" onClick={onCancel} disabled={saving}>← Volver a la lista</button>
      </div>
      <div className="hydro-page-layout">
      <section className="hydro-page-card hydro-editor">
        <div className="hydro-editor-grid">
          <label>
            Color de la alerta
            <select value={bulletin.alertColor} onChange={(event) => update({ alertColor: event.target.value })}>
              {Object.entries(ALERT_COLORS).map(([key, color]) => <option key={key} value={key}>{color.label}</option>)}
            </select>
          </label>
          <label>
            Título
            <input type="text" value={bulletin.title} placeholder="ADVERTENCIA # 92" onChange={(event) => update({ title: event.target.value })} />
          </label>
          <label>
            Amenaza
            <input type="text" value={bulletin.threat} placeholder="LLUVIAS Y TORMENTAS" onChange={(event) => update({ threat: event.target.value })} />
          </label>
        </div>
        <label>
          Vigencia
          <input type="text" value={bulletin.validity} placeholder="Desde las 22H00 del 04 hasta las 22h00 del 07 de diciembre." onChange={(event) => update({ validity: event.target.value })} />
        </label>

        {pasteZone('map', 'Mapa', 'el mapa (con su leyenda)')}

        <label>
          Texto (1 a 2 párrafos; deja una línea en blanco entre párrafos)
          <textarea rows={6} value={bulletin.text} onChange={(event) => update({ text: event.target.value })} />
        </label>

        <div className="hydro-editor-field">
          <span>Zonas afectadas (una viñeta por zona)</span>
          {bulletin.zones.map((zone, index) => (
            <div className="hydro-zone-row" key={index}>
              <textarea rows={3} value={zone} onChange={(event) => updateZone(index, event.target.value)} />
              <button type="button" className="secondary" aria-label="Quitar zona" onClick={() => update({ zones: bulletin.zones.filter((_, zoneIndex) => zoneIndex !== index) })}>×</button>
            </div>
          ))}
          <div className="hydro-editor-row-actions">
            <button type="button" className="secondary" onClick={() => update({ zones: [...bulletin.zones, ''] })}>+ Agregar zona</button>
          </div>
        </div>

        {pasteZone('table', 'Cuadro "Cantidad estimada de precipitación diaria"', 'el cuadro (con su nota al pie)')}
        {imageError && <small className="hydro-editor-error">{imageError}</small>}

        {formError && <p className="hydro-editor-error">{formError}</p>}
        <div className="hydro-page-actions">
          <button type="button" className="secondary" onClick={onCancel} disabled={saving}>Cancelar</button>
          <button type="button" onClick={save} disabled={saving}>{saving ? 'Guardando...' : bulletinId ? 'Guardar cambios' : 'Guardar boletín'}</button>
        </div>
      </section>
      <section className="hydro-page-card hydro-page-preview">
        <h2>Vista previa</h2>
        <div className="manual-bulletin-section-title">2. Situación Hidrometeorológica actual</div>
        <ManualBulletinPreview data={preview} />
      </section>
      </div>
    </main>
  )
}
