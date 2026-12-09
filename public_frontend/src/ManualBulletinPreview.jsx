// Boletín libre (documento tipo Word): párrafos e imágenes en el orden ingresado.
function FreeBulletinBlocks({ blocks }) {
  const groups = []
  blocks.forEach((block) => {
    const last = groups[groups.length - 1]
    if (block.type === 'p' && block.bullet && block.runs.length) {
      if (last?.list) last.items.push(block)
      else groups.push({ list: true, items: [block] })
    } else {
      groups.push({ list: false, block })
    }
  })
  const runs = (block) => block.runs.map((run, index) => {
    let content = run.text
    if (run.italic) content = <i>{content}</i>
    if (run.bold) content = <b>{content}</b>
    return <span key={index}>{content}</span>
  })
  return (
    <div className="manual-bulletin free-bulletin">
      {groups.map((group, index) => {
        if (group.list) {
          return <ul key={index}>{group.items.map((item, itemIndex) => <li key={itemIndex} style={{ textAlign: item.align }}>{runs(item)}</li>)}</ul>
        }
        const { block } = group
        if (block.type === 'images') {
          return (
            <div key={index} className="free-bulletin-images" style={{ textAlign: block.align }}>
              {block.images.map((image, imageIndex) => <img key={imageIndex} src={image.src} alt="" style={{ width: `${image.width}%` }} />)}
            </div>
          )
        }
        return block.runs.length
          ? <p key={index} style={{ textAlign: block.align }}>{runs(block)}</p>
          : <p key={index} className="free-bulletin-blank">&nbsp;</p>
      })}
    </div>
  )
}

// Boletín del INAMHI ingresado a mano, con la diagramación del SITREP.
export default function ManualBulletinPreview({ data }) {
  if (Array.isArray(data.blocks)) return <FreeBulletinBlocks blocks={data.blocks} />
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
