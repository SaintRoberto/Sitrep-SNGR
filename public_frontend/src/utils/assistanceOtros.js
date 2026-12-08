// Nota debajo de las tablas de Asistencia Humanitaria (SNGR y SNDGIRD): se
// muestra tal cual el campo "detalleOtros" que devuelve el servicio (2do
// conjunto de resultados del SP), p. ej. "La categoria Otros comprende: 582 Otro."

export function otrosNote(detail) {
  return String(detail ?? '').trim()
}
