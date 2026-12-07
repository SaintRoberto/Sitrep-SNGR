import { useEffect, useState } from 'react'
import { buildManualHydrometeorology, EMPTY_MANUAL_BULLETIN, imageFileToPng } from './utils/manualHydroBulletin.js'

export default function HydroBulletinEditor({ initialValue, onSave, onClear, onClose }) {
  const [bulletin, setBulletin] = useState(() => ({ ...EMPTY_MANUAL_BULLETIN, ...(initialValue || {}) }))
  const [imageError, setImageError] = useState('')
  const [formError, setFormError] = useState('')

  const update = (changes) => setBulletin((current) => ({ ...current, ...changes }))
  const updateRow = (index, changes) => setBulletin((current) => ({
    ...current,
    rows: current.rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...changes } : row)),
  }))

  const setMapFromFile = async (file) => {
    setImageError('')
    try {
      const { image, aspectRatio } = await imageFileToPng(file)
      update({ mapImage: image, mapAspectRatio: aspectRatio })
    } catch (err) {
      setImageError(err.message)
    }
  }

  // Ctrl+V en cualquier parte del editor (fuera de los campos de texto) pega el mapa.
  useEffect(() => {
    const onPaste = (event) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea')) return
      const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      setMapFromFile(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })

  const save = () => {
    if (!bulletin.title.trim()) return setFormError('Ingresa el título del boletín.')
    if (!bulletin.mapImage) return setFormError('Pega la imagen del mapa.')
    if (!bulletin.text.trim()) return setFormError('Ingresa el texto del boletín.')
    setFormError('')
    onSave(bulletin, buildManualHydrometeorology(bulletin))
  }

  return (
    <div className="whatsapp-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="whatsapp-modal hydro-editor" role="dialog" aria-modal="true" aria-labelledby="hydro-editor-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="whatsapp-modal-header">
          <h2 id="hydro-editor-title">Boletín del INAMHI</h2>
          <button type="button" className="whatsapp-modal-close" onClick={onClose} aria-label="Cerrar">×</button>
        </div>
        <p>Esto es lo que se mostrará en la sección "2. Situación Hidrometeorológica actual" del SITREP (PDF y Word).</p>

        <label>
          Título
          <input type="text" value={bulletin.title} placeholder="Ej: Advertencia meteorológica Nro. 045" onChange={(event) => update({ title: event.target.value })} />
        </label>

        <div className="hydro-editor-field">
          <span>Mapa</span>
          <div
            className={bulletin.mapImage ? 'hydro-paste-zone has-image' : 'hydro-paste-zone'}
            tabIndex={0}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              const file = [...(event.dataTransfer?.files || [])].find((item) => item.type.startsWith('image/'))
              if (file) setMapFromFile(file)
            }}
          >
            {bulletin.mapImage
              ? <img src={bulletin.mapImage} alt="Mapa del boletín" />
              : <span>Copia el mapa y presiona <strong>Ctrl+V</strong> aquí, o arrastra la imagen</span>}
          </div>
          <div className="hydro-editor-row-actions">
            <label className="hydro-file-button">
              Seleccionar imagen
              <input type="file" accept="image/*" onChange={(event) => { setMapFromFile(event.target.files?.[0]); event.target.value = '' }} />
            </label>
            {bulletin.mapImage && <button type="button" className="secondary" onClick={() => update({ mapImage: '', mapAspectRatio: 1 })}>Quitar mapa</button>}
          </div>
          {imageError && <small className="hydro-editor-error">{imageError}</small>}
        </div>

        <label>
          Texto (1 a 2 párrafos; deja una línea en blanco entre párrafos)
          <textarea rows={6} value={bulletin.text} onChange={(event) => update({ text: event.target.value })} />
        </label>

        <div className="hydro-editor-field">
          <span>Cuadro de rangos</span>
          <input type="text" value={bulletin.tableTitle} placeholder="Título del cuadro" onChange={(event) => update({ tableTitle: event.target.value })} />
          <table className="hydro-range-table">
            <thead>
              <tr>
                <th><input type="text" value={bulletin.zoneHeader} onChange={(event) => update({ zoneHeader: event.target.value })} /></th>
                <th><input type="text" value={bulletin.rangeHeader} onChange={(event) => update({ rangeHeader: event.target.value })} /></th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {bulletin.rows.map((row, index) => (
                <tr key={index}>
                  <td><input type="text" value={row.zone} onChange={(event) => updateRow(index, { zone: event.target.value })} /></td>
                  <td><input type="text" value={row.range} placeholder="Ej: 20 - 40 mm" onChange={(event) => updateRow(index, { range: event.target.value })} /></td>
                  <td>
                    <button type="button" className="secondary" aria-label="Quitar fila" onClick={() => update({ rows: bulletin.rows.filter((_, rowIndex) => rowIndex !== index) })}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="hydro-editor-row-actions">
            <button type="button" className="secondary" onClick={() => update({ rows: [...bulletin.rows, { zone: '', range: '' }] })}>+ Agregar fila</button>
          </div>
        </div>

        {formError && <p className="hydro-editor-error">{formError}</p>}
        <div className="whatsapp-modal-actions">
          <button type="button" className="secondary" onClick={onClear}>Limpiar boletín</button>
          <button type="button" onClick={save}>Usar en el SITREP</button>
        </div>
      </div>
    </div>
  )
}
