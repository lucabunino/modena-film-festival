// Bands: soft-edged bands of colour over a colour, a photo/video, or transparency.
import { DEFAULTS, period } from './params.js'
import { BandsRenderer } from './renderer.js'
import { ANIMATABLE, LABELS, createBandsPanel } from './panel.js'
import { LOOKS } from './looks.js'
import { bandsSource } from './export.js'

/** @type {import('../types.js').Generator} */
export default {
	id: 'bands',
	name: 'Bands',
	defaults: DEFAULTS,
	looks: LOOKS,
	defaultLook: 'Colour · Poster',
	animatable: ANIMATABLE,
	labels: LABELS,
	Renderer: BandsRenderer,
	createPanel: createBandsPanel,
	period,
	cycle: () => 1,
	format: () => undefined,
	source: bandsSource,
	media: true
}
