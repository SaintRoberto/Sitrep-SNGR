import { useEffect, useMemo, useState } from 'react'
import { authRequest } from './authApi.js'
import ManualBulletinPreview from './ManualBulletinPreview.jsx'
import {
  ALERT_COLORS,
  buildManualHydrometeorology,
  EMPTY_MANUAL_BULLETIN,
  imageFileToPng,
  loadStoredManualBulletin,
  normalizeManualBulletin,
} from './utils/manualHydroBulletin.js'

// Página de ingreso manual del boletín del INAMHI (solo administradores). Al
// guardar, el boletín se graba en la base de datos y se vuelve a Reportes con él elegido.
export default function HydroBulletinPage({ token, onSaved, onBack }) {
  const [bulletin, setBulletin] = useState(() => loadStoredManualBulletin() || normalizeManualBulletin(EMPTY_MANUAL_BULLETIN))
  const [imageError, setImageError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedBulletins, setSavedBulletins] = useState([])
  const [baseStatus, setBaseStatus] = useState('')
  const preview = useMemo(() => buildManualHydrometeorology(bulletin), [bulletin])

  useEffect(() => {
    authRequest('/api/hydro-bulletins', { token })
      .then((data) => setSavedBulletins(data.items || []))
      .catch((err) => setBaseStatus(`No se pudieron cargar los boletines guardados: ${err.message}`))
  }, [token])

  const loadBase = async (id) => {
    if (!id) return
    setBaseStatus('Cargando boletín...')
    try {
      const data = await authRequest(`/api/hydro-bulletins/${id}`, { token })
      setBulletin(normalizeManualBulletin(data.item.datos))
      setBaseStatus('')
    } catch (err) {
      setBaseStatus(`No se pudo cargar el boletín: ${err.message}`)
    }
  }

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
      const data = await authRequest('/api/hydro-bulletins', { token, method: 'POST', body: JSON.stringify({ datos: bulletin }) })
      onSaved(data.item.id)
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar el boletín.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="hydro-page">
      <div className="hydro-page-heading">
        <div>
          <span>Administración</span>
          <h1>Boletín del INAMHI</h1>
          <p>Se mostrará en la sección "2. Situación Hidrometeorológica actual" del SITREP y en la infografía. Al guardar queda registrado para elegirlo después.</p>
        </div>
        <button type="button" className="secondary" onClick={onBack}>← Volver a reportes</button>
      </div>
      <div className="hydro-page-layout">
      <section className="hydro-page-card hydro-editor">
        <label>
          Partir de un boletín guardado (opcional)
          <select value="" onChange={(event) => loadBase(event.target.value)}>
            <option value="">— Elegir para copiar sus datos —</option>
            {savedBulletins.map((item) => (
              <option key={item.id} value={String(item.id)}>
                {[item.titulo, item.amenaza, item.vigencia].filter(Boolean).join(' · ')} ({new Date(item.creado_en).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })})
              </option>
            ))}
          </select>
          {baseStatus && <small className="file-status">{baseStatus}</small>}
        </label>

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
          <button type="button" className="secondary" onClick={() => setBulletin(normalizeManualBulletin(EMPTY_MANUAL_BULLETIN))} disabled={saving}>Limpiar</button>
          <button type="button" onClick={save} disabled={saving}>{saving ? 'Guardando...' : 'Guardar y usar en el SITREP'}</button>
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
