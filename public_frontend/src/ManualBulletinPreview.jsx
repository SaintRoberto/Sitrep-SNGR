// Boletín del INAMHI ingresado a mano, con la diagramación del SITREP.
export default function ManualBulletinPreview({ data }) {
  const manual = data.manual
  return (
    <div className="manual-bulletin">
      <div className="manual-bulletin-header">
        <p><span className="manual-bulletin-dot" style={{ background: manual.alertHex }} />{manual.title || <span className="manual-bulletin-placeholder">Título del boletín</span>}</p>
        {manual.threat && <p>AMENAZA: {manual.threat}</p>}
        {manual.validity && <p>VIGENCIA: {manual.validity}</p>}
      </div>
      <div className="manual-bulletin-body">
        <div className="manual-bulletin-map">{data.mapImage ? <img src={data.mapImage} alt="Mapa del boletín del INAMHI" /> : <div className="manual-bulletin-map-empty">Mapa</div>}</div>
        <div className="manual-bulletin-text">
          {manual.paragraphs.map((paragraph, index) => <p key={`p-${index}`}>{paragraph}</p>)}
          {manual.zones.length > 0 && (
            <>
              <p>ZONAS AFECTADAS:</p>
              <ul>{manual.zones.map((zone, index) => <li key={`z-${index}`}>{zone}</li>)}</ul>
            </>
          )}
          {data.tableImage && <img className="manual-bulletin-table-image" src={data.tableImage} alt="Cantidad estimada de precipitación diaria" />}
        </div>
      </div>
    </div>
  )
}
