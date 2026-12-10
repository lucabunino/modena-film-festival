// Progression: consecutive Ms step one axis from its value to `to` over n rows (or columns)
// and back (ping-pong), so the pattern repeats every 2n − 2 rows and the loop stays seamless.

/** Axes that can progress, with labels. */
export const PROGRESSABLE = /** @type {const} */ ([
	['leftStem', 'Left stem'],
	['leftLeg', 'Left leg'],
	['apex', 'Apex x'],
	['rightLeg', 'Right leg'],
	['rightStem', 'Right stem'],
	['skew', 'Skew'],
	['rotation', 'Rotation']
])

export const MAX_N = 8

const cycleOf = (/** @type {number} */ n) => Math.max(1, 2 * Math.max(2, Math.min(MAX_N, n)) - 2)
const gcd = (/** @type {number} */ a, /** @type {number} */ b) => (b ? gcd(b, a % b) : a)

/**
 * Rows after which the whole pattern repeats (1 without row progressions).
 * @param {{ progressions: import('./params.js').Progression[] }} p
 */
export function rowCycle(p) {
	return p.progressions
		.filter((g) => g.along === 'rows')
		.reduce((c, g) => {
			const k = cycleOf(g.n)
			return (c * k) / gcd(c, k)
		}, 1)
}

/**
 * Params for the M at row r, column c.
 * @template {{ progressions: import('./params.js').Progression[] }} P
 * @param {P} p @param {number} r @param {number} c
 * @returns {P}
 */
export function progressed(p, r, c) {
	if (!p.progressions.length) return p
	const q = /** @type {any} */ ({ ...p })
	for (const g of p.progressions) {
		const n = Math.max(2, Math.min(MAX_N, g.n))
		const L = cycleOf(n)
		const i = (((g.along === 'rows' ? r : c) % L) + L) % L
		const f = (i < n ? i : L - i) / (n - 1)
		const from = /** @type {any} */ (p)[g.key]
		q[g.key] = from + (g.to - from) * f
	}
	return q
}
