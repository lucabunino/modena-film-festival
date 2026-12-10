// Bands motion presets: a speed curve plus the stripe layout it moves.
// Speeds are in periods (stripe + gap) per frame, so layout and curve go together.

import { MOTION_PRESETS as M, copyMotion } from '$lib/motion.js'

/** @param {string} curve @param {number} [h] stripe px @param {number} [gap] px */
const s = (curve, h, gap) =>
	h === undefined
		? { motion: copyMotion(M[curve]), stripes: false }
		: { motion: copyMotion(M[curve]), stripes: true, stripeHeight: h, stripeGap: gap }

/** @type {Record<string, { motion: any, [k: string]: any }>} */
export const MOTIONS = {
	'Still bands': s('Tide'),
	'Slow scroll': s('Tide', 160, 320),
	'Fine lines': s('Lull', 40, 160),
	'Wide swell': s('Swell', 360, 600),
	Pendulum: s('Pendulum', 120, 240),
	Waltz: s('Waltz', 80, 240),
	Dusk: s('Dusk', 200, 400),
	Rise: s('Rise', 90, 270),
	Heartbeat: s('Heartbeat', 140, 280),
	Surge: s('Surge', 220, 440),
	Strobe: s('Strobe', 80, 160),
	Wheel: s('Wheel', 100, 100),
	Backspin: s('Backspin', 120, 120),
	Freeze: s('Freeze', 160, 160)
}
