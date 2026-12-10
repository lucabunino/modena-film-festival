// Where every M sits: rows × duplicate columns, each M progressed, rotated and skewed.
// Shared by the renderer (tile masks) and the SVG export, so both draw the same pattern.

import { buildM } from './geometry.js'
import { progressed } from './progression.js'

/**
 * @param {import('./params.js').EmmeParams} p resolved params
 * @param {number} rFrom first row index
 * @param {number} rTo last row index
 * @param {(r: number) => number} topOf y of row r's top edge
 * @returns {number[][][][]} one entry per M: its polygons in canvas px
 */
export function layoutMs(p, rFrom, rTo, topOf) {
	const W = p.width
	const sH = p.shapeHeight
	const boxW = W - p.marginLeft - p.marginRight
	const x0 = p.marginLeft + p.offsetX

	// Duplicate columns: enough to cover the canvas, blur and any skew/rotation overhang.
	const over = Math.hypot(boxW, sH) + 1.75 * p.blur
	/** @type {[number, number][]} column index, box left x */
	const cols = [[0, x0]]
	if (p.columns) {
		const step = Math.max(1, boxW + p.columnGap)
		for (let c = -1, x = x0 - step; x + boxW > -over; c--, x -= step) cols.push([c, x])
		for (let c = 1, x = x0 + step; x < W + over; c++, x += step) cols.push([c, x])
	}

	const out = []
	for (let r = rFrom; r <= rTo; r++) {
		for (const [c, bx] of cols) {
			const q = progressed(p, r, c)
			const th = (q.rotation * Math.PI) / 180
			const cs = Math.cos(th)
			const sn = Math.sin(th)
			// the M's own size blends with the turn, so quarter turns fill the box exactly
			const w = Math.abs(cs) * boxW + Math.abs(sn) * sH
			const h = Math.abs(cs) * sH + Math.abs(sn) * boxW
			const sk = Math.tan((Math.max(-80, Math.min(80, q.skew)) * Math.PI) / 180)
			const cx = bx + boxW / 2
			const cy = topOf(r) + sH / 2
			out.push(
				buildM(q, w, h).map((poly) =>
					poly.map(([px, py]) => {
						const X = px - w / 2
						const Y = py - h / 2
						const rx = X * cs - Y * sn
						const ry = X * sn + Y * cs
						return [cx + rx - ry * sk, cy + ry]
					})
				)
			)
		}
	}
	return out
}
