// M axes → three polygons in box-local px.
// The M is only parallel lines: two vertical stems and two parallelogram legs
// (left leg leans right, right leg leans left) meeting at the bottom apex, no gaps.

/**
 * @param {import('./params.js').EmmeParams} p
 * @param {number} w shape-box width, px
 * @param {number} h shape height, px
 * @returns {number[][][]} [leftStem, middle, rightStem], each a list of [x, y]
 */
export function buildM(p, w, h) {
	// Parts never overlap: stems first, legs share whatever width is left.
	const ls = Math.min(p.leftStem, 1) * w
	const rs = Math.min(p.rightStem * w, w - ls)
	const free = w - ls - rs
	const k = p.leftLeg + p.rightLeg > 0 ? Math.min(1, free / ((p.leftLeg + p.rightLeg) * w)) : 1
	const a = p.leftLeg * w * k
	const b = p.rightLeg * w * k
	const l = ls + a // left leg, top-right
	const r = Math.max(l, w - rs - b) // right leg, top-left
	// apex: 0 = all the way left, 1 = all the way right, within the space between the legs
	const A = l + Math.min(1, Math.max(0, p.apex)) * (r - l)

	const parts = [
		[[0, 0], [ls, 0], [ls, h], [0, h]],
		[[ls, 0], [l, 0], [A, h], [r, 0], [w - rs, 0], [A + b, h], [A - a, h]],
		[[w - rs, 0], [w, 0], [w, h], [w - rs, h]]
	]

	return p.flip ? parts.map((poly) => poly.map(([x, y]) => [w - x, y])) : parts
}
