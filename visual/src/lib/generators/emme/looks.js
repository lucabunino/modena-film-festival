// Emme's built-in looks: partial settings over the defaults (see $lib/looks.js).

import { MOTION_PRESETS, copyMotion, fit } from '$lib/motion.js'
import { M_DEFAULTS } from './params.js'
import { PALETTE as C } from '$lib/palette.js'

const D = M_DEFAULTS
// Red's timing: one continuous swell, no holds at the slow end (holds read as steps).
// Long build-up from a crawl. Speed tops out at 8 s and holds to 9.6 s; the fill (stems, gaps,
// margins, blur) trails it and only closes to full red for 9.5–9.6 s, at the end of the top-speed
// stretch, then both release together back to the seam.
// `late` < 1 makes a track lead the fill curve (margins: the blur smear already fills the rows).
// `late` > 1 makes it lag (stems widen late and narrow early).
/** @param {any} a @param {any} b @param {number} [late] */
const fill = (a, b, late = 1) => {
	const at = (/** @type {number} */ k) => (typeof a === 'number' ? a + (b - a) * k ** late : k < 0.5 ? a : b)
	return [[0, a], [3.5, at(0.06)], [6, at(0.3)], [8.4, at(0.7)], [9.5, b], [9.6, b], [10.2, at(0.5)], [11, at(0.12)], [12, a]]
}
/** speed curve: reaches top speed before the fill completes */
const rush = (/** @type {number} */ a, /** @type {number} */ b) => {
	const at = (/** @type {number} */ k) => a + (b - a) * k
	return [[0, a], [3.5, at(0.12)], [5.6, at(0.45)], [7.2, at(0.85)], [8, b], [9.6, b], [10.3, at(0.55)], [11, at(0.15)], [12, a]]
}

const loop = (/** @type {any} */ a, /** @type {any} */ b, s = 8) =>
	[[0, a], [s * 0.1, a], [s * 0.4, b], [s * 0.6, b], [s * 0.9, a], [s, a]]

/** @type {Record<string, any>} */
export const LOOKS = {
	// Soft red M, then the stems widen until the legs vanish, rows and margins close up:
	// the whole canvas turns red, holds, and opens back into the M.
	Red: {
		// slow drift → rush (~10 rows/s) whose long motion blur smears the rows into red
		motion: { ...copyMotion(MOTION_PRESETS.Tide), keys: rush(0.004, 0.4), shutter: 1, cap: 1200 },
		// frame 0 = the Open Call poster layout (1080 × 1440): 52 px sides, rows from y 389;
		// blur starts light and grows with the speed
		blur: 6,
		offsetY: 389,
		tracks: {
			blur: fill(6, 60, 2.5), // light start; grows late, with the stems
			leftStem: fill(D.leftStem, 0.5, 2.5),
			rightStem: fill(D.rightStem, 0.5, 2.5),
			rowGap: fill(44, 0),
			marginLeft: fill(52, 0, 0.5),
			marginRight: fill(52, 0, 0.5)
		}
	},
	Original: { motion: copyMotion(MOTION_PRESETS.Glide), blur: 30, marginLeft: 52, marginRight: 52 },
	Tide: { motion: copyMotion(MOTION_PRESETS.Tide), blur: 16, background: C.ink, shape: C.red },
	'Slow breath': {
		motion: copyMotion(MOTION_PRESETS.Lull),
		background: C.sky,
		shape: C.white,
		tracks: { leftLeg: loop(D.leftLeg, 0.17, 16), rightLeg: loop(D.rightLeg, 0.25, 16) }
	},
	'Soft pendulum': {
		motion: copyMotion(MOTION_PRESETS.Pendulum),
		blur: 12,
		tracks: { apex: [[0, 0.3], [2.5, 0.7], [5, 0.3], [7.5, 0.7], [10, 0.3]] }
	},
	'Quiet frame': {
		motion: copyMotion(MOTION_PRESETS.Glide),
		frame: 36,
		frameColor: C.pink,
		blur: 20,
		columns: true,
		columnGap: 44,
		tracks: { rowGap: loop(44, 120, 12) }
	},
	Waltz: {
		motion: copyMotion(MOTION_PRESETS.Waltz),
		columns: true,
		columnGap: 36,
		tracks: { skew: [[0, 0], [2, 6], [4, 0], [6, 6], [8, 0], [10, 6], [12, 0]] }
	},
	Dusk: {
		motion: copyMotion(MOTION_PRESETS.Dusk),
		tracks: {
			background: loop(C.pink, C.gold, 16),
			shape: loop(C.red, C.ink, 16)
		}
	},
	Sideways: {
		rotation: 90,
		frame: 36,
		background: C.sky,
		shape: C.pink,
		frameColor: C.pink,
		shapeHeight: 1008,
		rowGap: 160
	},
	'Breathing legs': {
		tracks: {
			leftLeg: loop(D.leftLeg, 0.12),
			rightLeg: loop(D.rightLeg, 0.3)
		}
	},
	'Apex swing': {
		motion: copyMotion(MOTION_PRESETS.Breathe),
		background: C.yellow,
		shape: C.green,
		tracks: { apex: loop(0.1, 0.9, 6) }
	},
	'Skew wave': {
		background: C.white,
		shape: C.ink,
		columns: true,
		columnGap: 36,
		tracks: { skew: loop(-14, 14) }
	},
	Tilt: {
		background: C.green,
		shape: C.yellow,
		columns: true,
		columnGap: 60,
		shapeHeight: 600,
		tracks: { rotation: loop(-18, 18) }
	},
	'Colour cycle': {
		motion: copyMotion(MOTION_PRESETS.Steady),
		tracks: {
			background: [[0, C.pink], [1.5, C.sky], [3, C.yellow], [4.5, C.white], [6, C.pink]],
			shape: [[0, C.red], [1.5, C.white], [3, C.green], [4.5, C.ink], [6, C.red]]
		}
	},
	'Blur pulse': {
		motion: copyMotion(MOTION_PRESETS.Surge),
		background: C.ink,
		shape: C.gold,
		tracks: { blur: [[0, 0], [1.2, 56], [3, 8], [6, 0]] }
	},
	'Progressive rows': {
		// a 4-row progression repeats every 6 rows: slow travel of 6 rows over 16 s
		motion: fit({ ...copyMotion(MOTION_PRESETS.Rise), duration: 16, keys: [[0, 1], [7, 8], [9, 8], [16, 1]] }, 6),
		shapeHeight: 420,
		rowGap: 24,
		progressions: [
			{ key: 'leftLeg', to: 0.06, along: 'rows', n: 4 },
			{ key: 'rightLeg', to: 0.36, along: 'rows', n: 4 }
		]
	},
	'Column cascade': {
		columns: true,
		columnGap: 24,
		marginLeft: 220,
		marginRight: 220,
		shapeHeight: 520,
		background: C.sky,
		shape: C.pink,
		progressions: [{ key: 'apex', to: 0.95, along: 'columns', n: 4 }],
		tracks: { offsetX: loop(-120, 120) }
	},
	'Stepped skew': {
		columns: true,
		columnGap: 30,
		shapeHeight: 380,
		rowGap: 20,
		progressions: [{ key: 'skew', to: 24, along: 'rows', n: 4 }],
		// 6 rows (one progression cycle) in 20 s
		motion: fit({ ...copyMotion(MOTION_PRESETS.Steady), duration: 20, keys: [[0, 1], [20, 1]] }, 6)
	},
	Framed: {
		frame: 36,
		frameColor: C.red,
		columns: true,
		columnGap: 44,
		tracks: { rowGap: loop(44, 180) }
	},
	'Colour drift': {
		motion: copyMotion(MOTION_PRESETS.Drift),
		blur: 20,
		tracks: { shape: loop(C.red, C.pink, 12) }
	},
}
