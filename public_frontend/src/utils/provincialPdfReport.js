import { exportEventosLluviasPdf } from './pdfReport.js'

export function exportProvincialSitrepPdf(options = {}) {
  return exportEventosLluviasPdf({
    ...options,
    report24h: false,
    reportScope: 'provincial',
  })
}
