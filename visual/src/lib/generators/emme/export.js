// Emme → export: frame sources for the shared encoders, 2× scaling, and SVG stills.

import { buildMotion } from '$lib/motion.js'
import { resolve } from '$lib/tracks.js'
import { layoutMs } from './layout.js'
import { period } from './params.js'
import { rowCycle } from './progression.js'

// Params measured in px: they scale with the output size.
const PX = ['marginLeft', 'marginRight', 'marginTop', 'marginBottom', 'shapeHeight', 'rowGap', 'frame', 'offsetX', 'offsetY', 'columnGap', 'blur']

/** Same look at k× the pixel size. @param {import('./params.js').EmmeParams} p @param {number} k */
export function scaleParams(p, k) {
	if (k === 1) return p
	const q = structuredClone(p)
	q.width = Math.round(p.width * k)
	q.height = Math.round(p.height * k)
	for (const key of PX) /** @type {any} */ (q)[key] *= k
	q.motion.cap *= k
	for (const [key, tr] of Object.entries(q.tracks)) {
		if (PX.includes(key)) q.tracks[key] = tr.map(([t, v, s]) => (s === undefined ? [t, Number(v) * k] : [t, Number(v) * k, s * k]))
	}
	return q
}

/**
 * Frames for the encoders, rendered offline through the preview renderer.
 * @param {import('./renderer.js').EmmeRenderer} renderer
 * @param {import('./params.js').EmmeParams} params snapshot
 * @param {{ loops?: number, scale?: number }} [o]
 */
export function emmeSource(renderer, params, { loops = 1, scale = 1 } = {}) {
	const p = scaleParams(params, scale)
	const plan = buildMotion(p.motion, period(p), rowCycle(p))
	const fps = p.motion.fps
	const prep = (/** @type {number} */ i) => {
		const f = plan.frame(i % plan.N)
		renderer.setParams(resolve(p, f.seed / fps))
		return f
	}
	return {
		w: p.width,
		h: p.height,
		fps,
		count: plan.N * loops,
		N: plan.N,
		channels: /** @type {3} */ (3),
		frame8(/** @type {number} */ i) {
			renderer.render(prep(i))
			return renderer.read8()
		},
		frame16(/** @type {number} */ i) {
			return renderer.render16(prep(i))
		},
		/** SVG of frame i: geometry, blur as a filter (no motion blur). */
		svg(/** @type {number} */ i) {
			const f = plan.frame(i % plan.N)
			return emmeSVG(resolve(p, f.seed / fps), f)
		}
	}
}

/**
 * @param {import('./params.js').EmmeParams} p resolved params
 * @param {{ offset: number, direction: number }} f
 */
export function emmeSVG(p, f) {
	const { width: W, height: H } = p
	const P = Math.max(1, Math.round(period(p)))
	const CP = rowCycle(p) * P
	const o = (((Math.floor(f.direction * f.offset + p.offsetY + p.marginTop)) % CP) + CP) % CP
	// row r's top sits at r · P + o (same mapping as the tile)
	const ms = layoutMs(p, Math.floor(-o / P) - 3, Math.ceil((H - o) / P) + 2, (r) => r * P + o)
	const n = (/** @type {number} */ v) => +v.toFixed(2)
	const d = ms
		.flat()
		.map((poly) => 'M' + poly.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + 'Z')
		.join('')
	const blur = p.blur > 0
	const fr = Math.round(p.frame)
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><clipPath id="c"><rect width="${W}" height="${H}"/></clipPath>${
		blur
			? `<filter id="b" filterUnits="userSpaceOnUse" x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n(p.blur / 2)}"/></filter>`
			: ''
	}</defs>
<g clip-path="url(#c)">
<rect width="${W}" height="${H}" fill="${p.background}"/>
<path fill="${p.shape}" fill-rule="evenodd"${blur ? ' filter="url(#b)"' : ''} d="${d}"/>
${p.marginTop > 0 ? `<rect x="${-W}" y="${-H}" width="${3 * W}" height="${H + p.marginTop}" fill="${p.background}"${blur ? ' filter="url(#b)"' : ''}/>` : ''}${p.marginBottom > 0 ? `<rect x="${-W}" y="${H - p.marginBottom}" width="${3 * W}" height="${2 * H}" fill="${p.background}"${blur ? ' filter="url(#b)"' : ''}/>` : ''}
${
		fr > 0
			? // extends past the canvas so the blur only softens its inner edge
				`\n<path fill="${p.frameColor}" fill-rule="evenodd"${blur ? ' filter="url(#b)"' : ''} d="M${-W} ${-H}H${2 * W}V${2 * H}H${-W}Z M${fr} ${fr}V${H - fr}H${W - fr}V${fr}Z"/>`
			: ''
	}
</g>
</svg>`
}
