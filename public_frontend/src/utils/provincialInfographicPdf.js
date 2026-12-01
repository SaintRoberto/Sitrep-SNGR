import { exportInfographicPdf } from './infographicPdf.js'

export function exportProvincialInfographicPdf(options = {}) {
  return exportInfographicPdf({
    ...options,
    report24h: false,
    reportScope: 'provincial',
  })
}
