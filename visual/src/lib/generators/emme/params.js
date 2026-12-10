// Emme parameters. Shape defaults come from the approved v7 frame; motion starts on Rise.
// Horizontal M axes are fractions of the M's own width, so margins and canvas width
// scale the M without distorting it.

import { MOTION_PRESETS, copyMotion } from '$lib/motion.js'

const BOX = 976 // v7 shape-box width, px
const H = 736 // v7 shape height, px

/** M axes from the v7 SVG made parallel (v7's left leg was 246.7 → 213.4 wide: averaged). */
export const M_DEFAULTS = {
	leftStem: 262.55 / BOX,
	leftLeg: 230.07 / BOX,
	apex: 0.5328, // where the legs meet: 0 = left, 1 = right of the space between them
	rightLeg: 200.71 / BOX,
	rightStem: 103.45 / BOX,
	skew: 0, // degrees, slants the M; Duplicate columns fill the slanted gaps
	rotation: 0, // degrees, turns the M inside its box
	flip: false
}

/** Shape presets for the M (axes as fractions of the M's width). */
export const M_PRESETS = {
	Original: M_DEFAULTS,
	Logo: { ...M_DEFAULTS, leftStem: 0.3492, leftLeg: 0.2386, apex: 0.636, rightLeg: 0.1287, rightStem: 0.0608 },
	Even: { ...M_DEFAULTS, leftStem: 0.18, leftLeg: 0.2, apex: 0.5, rightLeg: 0.2, rightStem: 0.18 },
	'Heavy stems': { ...M_DEFAULTS, leftStem: 0.32, leftLeg: 0.14, apex: 0.5, rightLeg: 0.14, rightStem: 0.32 },
	Thin: { ...M_DEFAULTS, leftStem: 0.08, leftLeg: 0.12, apex: 0.5, rightLeg: 0.12, rightStem: 0.08 },
	'Bold legs': { ...M_DEFAULTS, leftStem: 0.12, leftLeg: 0.34, apex: 0.5, rightLeg: 0.34, rightStem: 0.12 },
	'Lean left': { ...M_DEFAULTS, leftStem: 0.4, leftLeg: 0.25, apex: 0.467, rightLeg: 0.15, rightStem: 0.05 },
	'No stems': { ...M_DEFAULTS, leftStem: 0, leftLeg: 0.3, apex: 0.5, rightLeg: 0.3, rightStem: 0 },
	Sideways: { ...M_DEFAULTS, rotation: 90 }
}

/** @typedef {{ key: string, to: number, along: 'rows' | 'columns', n: number }} Progression */

/** @typedef {typeof DEFAULTS} EmmeParams */

export const DEFAULTS = {
	generator: 'emme',

	// Canvas, size, margins (px)
	width: 1080,
	height: 1440,
	marginLeft: 36,
	marginRight: 36,
	marginTop: 0, // rows start here; above is background
	marginBottom: 0, // below H − this is background
	shapeHeight: H,
	rowGap: 44,

	// Frame: a border of flat colour over the edges of the canvas
	frame: 0, // px
	frameColor: '#FF5C40',

	...M_DEFAULTS,

	// Pattern offsets and duplicate columns
	offsetX: 0, // px
	offsetY: 0, // px, vertical start of the rows
	columns: false, // duplicate the M sideways so neighbours fill past the margins
	columnGap: 44, // px
	columnDrift: 0, // whole columns slid sideways per loop (seamless; + right, − left)

	/** @type {Progression[]} consecutive Ms step an axis to `to` over n rows/columns and back */
	progressions: [],

	// Motion (shared model, see $lib/motion.js)
	motion: copyMotion(MOTION_PRESETS.Rise),
	/** @type {Record<string, import('$lib/tracks.js').Key[]>} keyframed params */
	tracks: {},

	// Colour and blur
	background: '#FF99E1',
	shape: '#FF5C40',
	blur: 0, // Figma layer blur value, px (Gaussian sigma = blur / 2), sRGB space like Figma
	dither: true
}

/** Rows repeat every shapeHeight + rowGap px. */
export const period = (/** @type {EmmeParams} */ p) => p.shapeHeight + p.rowGap

/** @param {string} hex → [r,g,b] in 0–1 sRGB */
export function hexToRgb(hex) {
	const n = parseInt(hex.replace('#', ''), 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255)
}
