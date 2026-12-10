// Every Generator, in dropdown order.
import emme from './emme/index.js'
import bands from './bands/index.js'

export const GENERATORS = [emme, bands]
/** @type {Record<string, import('./types.js').Generator>} */
export const BY_ID = Object.fromEntries(GENERATORS.map((g) => [g.id, g]))
