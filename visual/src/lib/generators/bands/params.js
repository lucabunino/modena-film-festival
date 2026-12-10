// Bands parameters: soft-edged horizontal bands of colour (top, bottom, optional
// repeating stripes) over a colour, a photo/video, or transparency.

import { MOTION_PRESETS, copyMotion } from '$lib/motion.js'

/** @typedef {typeof DEFAULTS} BandsParams */

export const DEFAULTS = {
	generator: 'bands',
	width: 1080,
	height: 1440,

	// Edge bands (px): 0 = none
	top: 180,
	bottom: 320,
	band: '#FF5C40',
	blur: 48, // Figma layer blur of the inner edges, px (Gaussian sigma = blur / 2)

	// Repeating stripes scrolling on the speed curve
	stripes: false,
	stripeHeight: 120,
	stripeGap: 240,
	offsetY: 0,

	// Behind the bands
	bgMode: /** @type {'colour' | 'media' | 'transparent'} */ ('colour'),
	background: '#FF99E1',
	stock: '', // id from stock.js; '' = none or a file you opened (files never travel in looks)
	mediaScale: 1, // × cover size
	mediaX: 0, // px
	mediaY: 0, // px

	// Frame: a border over the canvas edges, blurred like the bands
	frame: 0,
	frameColor: '#FF5C40',

	motion: copyMotion(MOTION_PRESETS.Tide),
	/** @type {Record<string, import('$lib/tracks.js').Key[]>} */
	tracks: {},
	dither: true
}

/** The speed curve moves stripes by one stripe + gap per period. */
export const period = (/** @type {BandsParams} */ p) => Math.max(1, p.stripeHeight + p.stripeGap)

export function hexToRgb(/** @type {string} */ hex) {
	const n = parseInt(hex.replace('#', ''), 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255)
}
