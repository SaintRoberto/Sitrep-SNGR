// Límite de caracteres de los encabezados verticales de las tablas de asistencia.
// Lo que pasa de este largo se abrevia para que el encabezado no crezca.
export const MAX_HEADER_LENGTH = 26

// Abreviaturas fijas para los nombres de bienes más largos.
const KNOWN_LABELS = [
  [/^agua\s+en\s+recipiente\s+no\s+retornable/i, 'Agua Recip. No Ret. (gal)'],
  [/^agua\s+distribuida\s+en\s+tanqueros.*no\s+potable/i, 'Agua Tanq. No Pot. (gal)'],
  [/^agua\s+distribuida\s+en\s+tanqueros.*potable/i, 'Agua Tanq. Potable (gal)'],
  [/^saquillos\s+control\s+de\s+inundaciones/i, 'Saquillos Ctrl. Inund.'],
  [/^kit\s+de\s+alojamiento\s+o\s+herramientas\s+familiar/i, 'Kit Aloj. o Herr. Fam.'],
]

// Abreviaturas por palabra, para nombres nuevos que no estén en la lista.
const WORDS = [
  [/\bdistribuida\b/gi, 'Dist.'],
  [/\btanqueros?\b/gi, 'Tanq.'],
  [/\brecipientes?\b/gi, 'Recip.'],
  [/\bretornables?\b/gi, 'Ret.'],
  [/\bpotable\b/gi, 'Pot.'],
  [/\binundaciones\b/gi, 'Inund.'],
  [/\bcontrol\b/gi, 'Ctrl.'],
  [/\balojamiento\b/gi, 'Aloj.'],
  [/\bherramientas\b/gi, 'Herr.'],
  [/\bfamiliar(es)?\b/gi, 'Fam.'],
  [/\bbeneficiad([ao]s)\b/gi, 'Benef.'],
  [/\bpersonal\b/gi, 'Pers.'],
  [/\bpsicol[oó]gica\b/gi, 'Psic.'],
  [/\s+(de|en|del|la|los|las)\s+/gi, ' '],
]

export function shortHeaderLabel(label, max = MAX_HEADER_LENGTH) {
  const text = String(label ?? '').trim()
  if (text.length <= max) return text
  const known = KNOWN_LABELS.find(([pattern]) => pattern.test(text))
  if (known) return known[1]
  let short = text
  for (const [pattern, replacement] of WORDS) {
    short = short.replace(pattern, (match) => (/^\s/.test(match) ? ' ' : replacement)).replace(/\s+/g, ' ').trim()
    if (short.length <= max) return short
  }
  return `${short.slice(0, max - 1).trimEnd()}.`
}
