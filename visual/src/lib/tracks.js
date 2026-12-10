// Keyframe tracks: any numeric or colour param animated over one loop.
// A track is [[time s, value], …]; first sits at 0, last at the loop length repeating the
// first value, so the loop stays seamless. Numbers and colours (in linear light) use the
// same monotone cubic as the speed curve.

import { curveOf, pchip } from './motion.js'

/** @typedef {[number, number | string, number?]} Key time, value, optional fixed slope */

/** @param {Key[]} keys @param {number} D loop length, s */
export function normalizeTrack(keys, D) {
	const inner = keys
		.slice(1, -1)
		.filter((k) => k[0] > 0.01 && k[0] < D - 0.01)
		.sort((a, b) => a[0] - b[0])
	const [, v0, ...tail] = keys[0]
	return /** @type {Key[]} */ ([[0, v0, ...tail], ...inner, [D, v0, ...tail]])
}

const lin = (/** @type {number} */ c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const srgb = (/** @type {number} */ l) =>
	l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055
const hexLin = (/** @type {string} */ h) => {
	const n = parseInt(h.replace('#', ''), 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => lin(c / 255))
}
const linHex = (/** @type {number[]} */ l) =>
	'#' +
	l
		.map((v) => Math.round(srgb(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0'))
		.join('')
		.toUpperCase()

/** @param {Key[]} keys @param {number} t @param {number} D */
export function valueAt(keys, t, D) {
	const k = normalizeTrack(keys, D)
	const ts = k.map((x) => x[0])
	if (typeof k[0][1] === 'string') {
		const ch = k.map((x) => hexLin(/** @type {string} */ (x[1])))
		return linHex([0, 1, 2].map((c) => pchip(ts, ch.map((v) => v[c]))(t)))
	}
	return curveOf(/** @type {import('./motion.js').Key[]} */ (k))(t)
}

/**
 * Set (or add) a key at time t. Keys within one frame are replaced; the ends move together.
 * @param {Key[]} keys @param {number} t @param {number | string} v @param {number} D @param {number} fps
 */
export function setKey(keys, t, v, D, fps) {
	const k = normalizeTrack(keys, D).map((x) => /** @type {Key} */ ([...x]))
	const eps = 0.5 / fps
	if (t < eps || t > D - eps) {
		k[0][1] = k[k.length - 1][1] = v
		return k
	}
	const hit = k.findIndex((x) => Math.abs(x[0] - t) < eps)
	if (hit >= 0) k[hit][1] = v
	else k.push([t, v])
	return normalizeTrack(k.sort((a, b) => a[0] - b[0]), D)
}

/**
 * Params with every track evaluated at time t.
 * @template {{ tracks: Record<string, Key[]>, motion: { duration: number } }} P
 * @param {P} p @param {number} t
 * @returns {P}
 */
export function resolve(p, t) {
	// loop phase 0…1, for settings that travel a whole pattern step per loop (column drift)
	const out = { ...p, phase: p.motion.duration > 0 ? t / p.motion.duration : 0 }
	for (const [key, keys] of Object.entries(p.tracks)) {
		/** @type {any} */ (out)[key] = valueAt(keys, t, p.motion.duration)
	}
	return out
}
