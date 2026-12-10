// Emme: rows of the festival M, scrolling in a seamless loop.
import { DEFAULTS, period } from './params.js'
import { rowCycle } from './progression.js'
import { EmmeRenderer } from './renderer.js'
import { ANIMATABLE, LABELS, createEmmePanel } from './panel.js'
import { LOOKS } from './looks.js'
import { emmeSource } from './export.js'

const PX_AXES = ['leftStem', 'leftLeg', 'rightLeg', 'rightStem'] // stored as fractions of the M width

/** @type {import('../types.js').Generator} */
export default {
	id: 'emme',
	name: 'Emme',
	defaults: DEFAULTS,
	looks: LOOKS,
	defaultLook: 'Red',
	animatable: ANIMATABLE,
	labels: LABELS,
	Renderer: EmmeRenderer,
	createPanel: createEmmePanel,
	period,
	cycle: rowCycle,
	format: (key, p) =>
		PX_AXES.includes(key) ? (v) => (v * (p.width - p.marginLeft - p.marginRight)).toFixed(0) : undefined,
	source: emmeSource
}
