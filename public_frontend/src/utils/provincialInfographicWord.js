import { exportInfographicWord } from './infographicWord.js'

export function exportProvincialInfographicWord(options = {}) {
  return exportInfographicWord({
    ...options,
    report24h: false,
    reportScope: 'provincial',
  })
}
