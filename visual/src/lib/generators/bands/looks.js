// Bands' built-in looks: partial settings over the defaults (see $lib/looks.js).
// Files you open are never part of a look; stock media (stock.js) is.

import { MOTION_PRESETS, copyMotion } from '$lib/motion.js'
import { MOTIONS } from './motions.js'
import { STOCK_BY_ID } from './stock.js'
import { PALETTE as C } from '$lib/palette.js'

// eased loop: hold, ease to b, hold, ease back (slow-in / slow-out reads calmer than a triangle)
const loop = (/** @type {any} */ a, /** @type {any} */ b, s = 12) =>
	[[0, a], [s * 0.1, a], [s * 0.4, b], [s * 0.6, b], [s * 0.9, a], [s, a]]

/** @type {Record<string, any>} */
const RAW = {
	Poster: {},
	'Poster photo': { bgMode: 'media', stock: 'woman-green' },
	'Golden portrait': {
		bgMode: 'media',
		stock: 'man-golden',
		top: 140,
		bottom: 260,
		blur: 80,
		band: C.gold,
		tracks: { blur: loop(60, 140, 12) }
	},
	'Forest profile': {
		bgMode: 'media',
		stock: 'woman-forest',
		top: 0,
		bottom: 380,
		band: C.green,
		blur: 120,
		tracks: { bottom: loop(300, 460, 12) }
	},
	'Beach walk': {
		bgMode: 'media',
		stock: 'v-beach-walk',
		motion: copyMotion(MOTION_PRESETS.Lull),
		band: C.sky,
		tracks: { top: loop(120, 220, 16), bottom: loop(260, 360, 16) }
	},
	'Sunset walk': {
		bgMode: 'media',
		stock: 'v-sunset-walk',
		top: 220,
		bottom: 220,
		band: C.yellow,
		blur: 100
	},
	'Crowd stripes': {
		...MOTIONS['Wide swell'],
		bgMode: 'media',
		stock: 'v-crossing',
		top: 0,
		bottom: 0,
		blur: 72
	},
	'Pendulum portrait': {
		...MOTIONS.Pendulum,
		bgMode: 'media',
		stock: 'man-grey',
		band: C.white,
		top: 0,
		bottom: 0,
		blur: 48
	},
	'Dancer drift': {
		...MOTIONS['Slow scroll'],
		bgMode: 'media',
		stock: 'v-dancer',
		top: 0,
		bottom: 0,
		blur: 20
	},
	Window: {
		band: C.ink,
		frameColor: C.white,
		bgMode: 'media',
		stock: 'v-window',
		top: 160,
		bottom: 300,
		frame: 28,
		blur: 60
	},
	Breathe: {
		tracks: { top: loop(140, 260), bottom: loop(280, 420) }
	},
	'Slide in': {
		tracks: {
			top: [[0, 0], [3, 200], [9, 200], [12, 0]],
			bottom: [[0, 0], [3, 340], [9, 340], [12, 0]]
		}
	},
	'Blur pulse': {
		motion: copyMotion(MOTION_PRESETS.Swell),
		tracks: { blur: loop(16, 140, 10) }
	},
	Scroll: {
		background: C.sky,
		band: C.white,
		...MOTIONS['Slow scroll'],
		top: 0,
		bottom: 0,
		blur: 60
	},
	Curtain: {
		background: C.ink,
		band: C.yellow,
		...MOTIONS['Fine lines'],
		top: 120,
		bottom: 120,
		blur: 28,
		tracks: { stripeHeight: loop(30, 90, 16) }
	},
	Heartbeat: {
		background: C.white,
		band: C.red,
		...MOTIONS.Heartbeat,
		top: 0,
		bottom: 0,
		blur: 40
	},
	Waltz: {
		background: C.green,
		band: C.pink,
		...MOTIONS.Waltz,
		top: 160,
		bottom: 160,
		blur: 36
	},
	'Soft frame': {
		top: 0,
		bottom: 0,
		frame: 36,
		frameColor: C.red,
		blur: 60,
		tracks: { frame: loop(24, 72) }
	},
	'Dusk bands': {
		motion: copyMotion(MOTION_PRESETS.Dusk),
		tracks: {
			band: loop(C.red, C.gold, 16),
			background: loop(C.pink, C.yellow, 16)
		}
	},
	Transparent: { bgMode: 'transparent' },
	'Transparent breathe': {
		bgMode: 'transparent',
		tracks: { top: loop(140, 260), bottom: loop(280, 420) }
	}
}

/** What's behind the bands, named up front: Colour, Photo, Video or Transparent. */
const kind = (/** @type {any} */ l) =>
	l.bgMode === 'media'
		? STOCK_BY_ID[l.stock]?.kind === 'video'
			? 'Video'
			: 'Photo'
		: l.bgMode === 'transparent'
			? 'Transparent'
			: 'Colour'
const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1)
const ORDER = ['Colour', 'Photo', 'Video', 'Transparent']

/** @type {Record<string, any>} */
export const LOOKS = Object.fromEntries(
	Object.entries(RAW)
		.map(([name, l]) => [`${kind(l)} · ${cap(name.replace(/^Transparent ?/, '')) || 'Plain'}`, l, ORDER.indexOf(kind(l))])
		.sort((a, b) => a[2] - b[2])
		.map(([n, l]) => [n, l])
)
