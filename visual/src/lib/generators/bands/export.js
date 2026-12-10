// Bands → export: frame sources for the shared encoders (video backgrounds seek per frame).

import { buildMotion } from '$lib/motion.js'
import { resolve } from '$lib/tracks.js'
import { period } from './params.js'

const PX = ['top', 'bottom', 'blur', 'stripeHeight', 'stripeGap', 'offsetY', 'frame', 'mediaX', 'mediaY']

/** Same look at k× the pixel size. @param {any} p @param {number} k */
export function scaleParams(p, k) {
	if (k === 1) return p
	const q = structuredClone(p)
	q.width = Math.round(p.width * k)
	q.height = Math.round(p.height * k)
	for (const key of PX) q[key] *= k
	q.motion.cap *= k
	for (const [key, tr] of Object.entries(q.tracks)) {
		if (PX.includes(key)) q.tracks[key] = /** @type {any[]} */ (tr).map(([t, v, s]) => (s === undefined ? [t, v * k] : [t, v * k, s * k]))
	}
	return q
}

/** Seek a video and wait for the frame. */
export function seekVideo(/** @type {HTMLVideoElement} */ v, /** @type {number} */ t) {
	return new Promise((res) => {
		const target = v.duration ? t % v.duration : 0
		if (Math.abs(v.currentTime - target) < 1e-3 && v.readyState >= 2) return res(undefined)
		v.addEventListener('seeked', () => res(undefined), { once: true })
		v.currentTime = target
	})
}

/**
 * @param {import('./renderer.js').BandsRenderer} renderer
 * @param {import('./params.js').BandsParams} params snapshot
 * @param {{ loops?: number, scale?: number }} [o]
 */
export function bandsSource(renderer, params, { loops = 1, scale = 1 } = {}) {
	const p = scaleParams(params, scale)
	const plan = buildMotion(p.motion, period(p), 1)
	const fps = p.motion.fps
	const prep = async (/** @type {number} */ i) => {
		const f = plan.frame(i % plan.N)
		const t = f.seed / fps
		if (p.bgMode === 'media' && renderer.media instanceof HTMLVideoElement) await seekVideo(renderer.media, t)
		renderer.setParams(resolve(p, t))
		return f
	}
	return {
		w: p.width,
		h: p.height,
		fps,
		count: plan.N * loops,
		N: plan.N,
		channels: /** @type {3 | 4} */ (p.bgMode === 'transparent' ? 4 : 3),
		async frame8(/** @type {number} */ i) {
			renderer.render(await prep(i))
			return renderer.read8()
		},
		async frame16(/** @type {number} */ i) {
			return renderer.render16(await prep(i))
		}
	}
}
