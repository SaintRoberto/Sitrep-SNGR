import { exportEventosLluviasWord } from './wordReport.js'

export function exportProvincialSitrepWord(options = {}) {
  return exportEventosLluviasWord({
    ...options,
    report24h: false,
    reportScope: 'provincial',
  })
}
