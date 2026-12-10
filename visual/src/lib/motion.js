// Motion shared by every Generator: a speed curve in periods per frame, made seamless,
// plus held-frame fps modes and motion-blur length.

/**
 * @typedef {object} Motion
 * @property {number} fps output fps
 * @property {number} duration seconds
 * @property {'constant' | 'ramp' | 'inverted'} fpsMode
 * @property {number} minFps lowest effective fps in ramp/inverted
 * @property {Key[]} keys [time s, step periods/frame, slope?]; last repeats first
 * @property {number} shutter motion-blur length as a fraction of the step
 * @property {number} cap motion-blur cap, px
 * @property {1 | -1} direction 1 down, -1 up
 */

/** @typedef {[number, number, number?]} Key time, value, optional fixed slope (bezier handle) */

/**
 * @param {number} duration @param {Key[]} keys @param {Partial<Motion>} [extra]
 * @returns {Motion}
 */
const mk = (duration, keys, extra = {}) => ({
	fps: 24,
	duration,
	fpsMode: 'constant',
	minFps: 5,
	keys,
	shutter: 0.15,
	cap: 110,
	direction: 1,
	...extra
})

/**
 * Rescale a curve's speeds so one loop travels exactly `periods`: seamless at ×1,
 * whatever the shape. Keys are written as relative shapes, fit sets the pace.
 * @param {Motion} m @param {number} periods
 * @returns {Motion}
 */
export function fit(m, periods) {
	const p = buildMotion(m, 1)
	const sum = p.step.reduce((a, b) => a + b, 0) / p.scale
	const f = periods / sum
	return { ...m, keys: m.keys.map(([t, v, ...r]) => /** @type {Key} */ ([t, +(v * f).toPrecision(8), ...r])) }
}

// Calm presets stay under 0.5 periods/frame: no backward (wagon-wheel) illusion.
// Wheel presets push past it on purpose.
/** @type {Record<string, Motion>} */
export const MOTION_PRESETS = {
	// Calm: under ~0.3 periods/s, approachable for social feeds
	Tide: fit(mk(12, [[0, 1], [1.5, 1], [5, 4], [7, 4], [10.5, 1], [12, 1]]), 2),
	Lull: fit(mk(16, [[0, 1], [2, 1], [7, 2.2], [9, 2.2], [14, 1], [16, 1]]), 2),
	Swell: fit(mk(10, [[0, 1], [3.5, 5], [6.5, 5], [10, 1]]), 2),
	Pendulum: fit(mk(10, [[0, 1], [2.5, 4], [5, 1], [7.5, 4], [10, 1]]), 2),
	Waltz: fit(mk(12, [[0, 1], [2, 3.5], [4, 1], [6, 3.5], [8, 1], [10, 3.5], [12, 1]]), 2),
	Glide: fit(mk(12, [[0, 5], [3, 7], [6, 5], [9, 7], [12, 5]]), 2),
	Dusk: fit(mk(16, [[0, 3.5], [2, 3.5], [7, 1], [9, 1], [14, 3.5], [16, 3.5]]), 2),
	Rise: fit(mk(8, [[0, 1], [3.5, 8], [4.5, 8], [8, 1]]), 2),
	Breathe: fit(mk(6, [[0, 1], [0.8, 1], [2.6, 6], [3.4, 6], [5.2, 1], [6, 1]]), 1),
	Steady: fit(mk(6, [[0, 1], [6, 1]]), 1),
	Drift: fit(mk(12, [[0, 1], [12, 1]]), 1),
	// Livelier, still gentle: peaks under 1 period/s
	Surge: fit(mk(6, [[0, 1], [1.2, 12], [2.6, 2], [6, 1]]), 1),
	'Double pulse': fit(mk(8, [[0, 1], [1.6, 10], [3.2, 1.5], [4.8, 10], [6.4, 1.5], [8, 1]]), 2),
	Heartbeat: fit(mk(6, [[0, 1], [0.5, 6], [1, 1.5], [1.5, 4.5], [2.3, 1], [6, 1]]), 1),
	Sprint: fit(mk(6, [[0, 1], [1.5, 6], [4.5, 6], [6, 1]]), 2),
	Stutter: fit(mk(8, [[0, 1], [3.5, 8], [4.5, 8], [8, 1]], { fpsMode: 'ramp', minFps: 6 }), 2),
	Strobe: fit(mk(6, [[0, 1], [3, 5], [6, 1]], { fpsMode: 'inverted', minFps: 8 }), 1),
	// Wagon-wheel family: fast on purpose (near 1 period/frame reads as slow or backward)
	Wheel: mk(8, [[0, 0.03], [0.6, 0.05], [1.6, 0.45], [2.4, 0.92], [4, 0.99], [5.4, 1.06], [6.4, 0.45], [7.4, 0.05], [8, 0.03]]),
	Crawl: mk(7, [[0, 0.016], [2, 0.94], [5.2, 0.94], [7, 0.016]]),
	Freeze: mk(7, [[0, 0.03], [2, 1], [5, 1], [7, 0.03]]),
	Backspin: mk(7, [[0, 0.03], [2.5, 0.9], [4.5, 0.9], [7, 0.03]]),
	Flicker: mk(6, [[0, 0.03], [2, 0.5], [4, 0.5], [6, 0.03]]),
	'Flash ramp': mk(10, [[0, 0.01], [4, 0.5], [7, 0.5], [10, 0.01]], { fps: 60, fpsMode: 'ramp', shutter: 2, cap: 780 })
}

export const copyMotion = (/** @type {Motion} */ m) => ({ ...m, keys: m.keys.map((k) => [...k]) })

/**
 * Monotone cubic (PCHIP), same derivatives as scipy's PchipInterpolator.
 * @param {number[]} x strictly increasing
 * @param {number[]} y
 * @param {(number | undefined)[]} [fixed] per-key slope overrides (bezier handles)
 * @returns {number[]} slope at each key
 */
export function slopes(x, y, fixed = []) {
	const n = x.length
	const h = x.slice(1).map((v, i) => v - x[i])
	const del = h.map((hk, i) => (y[i + 1] - y[i]) / hk)
	const d = new Array(n).fill(0)
	if (n === 2) d[0] = d[1] = del[0]
	else {
		for (let k = 1; k < n - 1; k++) {
			const a = del[k - 1]
			const b = del[k]
			if (a === 0 || b === 0 || Math.sign(a) !== Math.sign(b)) continue
			const w1 = 2 * h[k] + h[k - 1]
			const w2 = h[k] + 2 * h[k - 1]
			d[k] = (w1 + w2) / (w1 / a + w2 / b)
		}
		/** one-sided three-point end slope, shape preserving */
		const end = (/** @type {number} */ h0, /** @type {number} */ h1, /** @type {number} */ m0, /** @type {number} */ m1) => {
			let e = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1)
			if (Math.sign(e) !== Math.sign(m0)) e = 0
			else if (Math.sign(m0) !== Math.sign(m1) && Math.abs(e) > Math.abs(3 * m0)) e = 3 * m0
			return e
		}
		if (Math.abs(y[0] - y[n - 1]) < 1e-9) {
			// a loop (first = last): the seam is an interior point, last interval → first,
			// so both ends get one shared slope and the curve runs smooth across the loop
			const a = del[n - 2]
			const b = del[0]
			let e = 0
			if (a !== 0 && b !== 0 && Math.sign(a) === Math.sign(b)) {
				const w1 = 2 * h[0] + h[n - 2]
				const w2 = h[0] + 2 * h[n - 2]
				e = (w1 + w2) / (w1 / a + w2 / b)
			}
			d[0] = d[n - 1] = e
		} else {
			d[0] = end(h[0], h[1], del[0], del[1])
			d[n - 1] = end(h[n - 2], h[n - 3], del[n - 2], del[n - 3])
		}
	}
	fixed.forEach((f, i) => {
		if (typeof f === 'number' && Number.isFinite(f)) d[i] = f
	})
	// a handle set on either end drives both, so the seam stays smooth
	if (n > 1 && Math.abs(y[0] - y[n - 1]) < 1e-9) {
		const f0 = fixed[0]
		const f1 = fixed[n - 1]
		const f = typeof f0 === 'number' && Number.isFinite(f0) ? f0 : typeof f1 === 'number' && Number.isFinite(f1) ? f1 : undefined
		if (f !== undefined) d[0] = d[n - 1] = f
	}
	return d
}

/**
 * Cubic Hermite through the points; slopes are auto (monotone) unless fixed.
 * @param {number[]} x strictly increasing
 * @param {number[]} y
 * @param {(number | undefined)[]} [fixed]
 */
export function pchip(x, y, fixed = []) {
	const n = x.length
	if (n < 2) return () => y[0] ?? 0
	const h = x.slice(1).map((v, i) => v - x[i])
	const d = slopes(x, y, fixed)
	return (/** @type {number} */ t) => {
		if (t <= x[0]) return y[0]
		if (t >= x[n - 1]) return y[n - 1]
		let k = 0
		while (t > x[k + 1]) k++
		const hk = h[k]
		const s = (t - x[k]) / hk
		const s2 = s * s
		const s3 = s2 * s
		return (
			(2 * s3 - 3 * s2 + 1) * y[k] +
			(s3 - 2 * s2 + s) * hk * d[k] +
			(-2 * s3 + 3 * s2) * y[k + 1] +
			(s3 - s2) * hk * d[k + 1]
		)
	}
}

/**
 * Keys sorted inside [0, duration], first at 0, last at duration repeating the first
 * step so the loop is smooth across the seam.
 * @param {Motion} m
 * @returns {[number, number][]}
 */
export function normalizeKeys(m) {
	const D = m.duration
	const inner = m.keys
		.slice(1, -1)
		.filter((k) => k[0] > 0.01 && k[0] < D - 0.01)
		.sort((a, b) => a[0] - b[0])
		.map((k) => /** @type {Key} */ ([k[0], Math.max(0, k[1]), ...k.slice(2)]))
	const first = m.keys[0] ?? [0, 0]
	const s0 = Math.max(0, first[1])
	const tail = first.length > 2 ? [first[2]] : []
	return /** @type {Key[]} */ ([[0, s0, ...tail], ...inner, [D, s0, ...tail]])
}

/** Curve through keys, honouring any fixed slopes. @param {Key[]} keys */
export function curveOf(keys) {
	return pchip(
		keys.map((k) => k[0]),
		keys.map((k) => k[1]),
		keys.map((k) => k[2])
	)
}

/**
 * Per-frame plan for one loop.
 * @param {Motion} m
 * @param {number} period px
 * @param {number} [cycle] periods after which the pattern repeats; travel is a multiple of it
 */
export function buildMotion(m, period, cycle = 1) {
	const N = Math.max(1, Math.round(m.fps * m.duration))
	const keys = normalizeKeys(m)
	const curve = curveOf(keys)
	const raw = Array.from({ length: N }, (_, i) => Math.max(0, curve(i / m.fps)))
	const sum = raw.reduce((a, b) => a + b, 0)
	// Whole number of periods of travel → frame N equals frame 0.
	const scale = sum > 0 ? (Math.max(1, Math.round(sum / cycle)) * cycle) / sum : 1
	const step = raw.map((d) => d * scale)
	const offset = new Float64Array(N)
	for (let i = 1; i < N; i++) offset[i] = offset[i - 1] + step[i - 1] * period

	// Held frames: which frame each output frame actually shows.
	const src = new Int32Array(N)
	const maxStep = Math.max(...step, 1e-9)
	let last = 0
	let lastT = -Infinity
	for (let i = 0; i < N; i++) {
		const t = i / m.fps
		const k = step[i] / maxStep
		const eff =
			m.fpsMode === 'ramp'
				? m.minFps + (m.fps - m.minFps) * k
				: m.fpsMode === 'inverted'
					? m.fps - (m.fps - m.minFps) * k
					: m.fps
		if (m.fpsMode === 'constant' || t - lastT >= 1 / eff - 1e-9) {
			last = i
			lastT = t
		}
		src[i] = last
	}

	return {
		N,
		step,
		scale,
		/** @param {number} i output frame → what the renderer draws */
		frame(i) {
			const j = src[((i % N) + N) % N]
			return {
				offset: offset[j],
				blurLen: Math.min(m.cap, step[j] * period * m.shutter),
				direction: m.direction,
				seed: j,
				// px above are at this period; renderers rescale to the frame's own period, so a
				// tracked row gap / stripe size keeps the scroll phase instead of jumping
				period
			}
		}
	}
}

/** What a step does to the eye (wagon-wheel zones). */
export function stepZone(/** @type {number} */ s) {
	const f = s % 1
	if (s < 0.02) return 'still'
	if (Math.abs(f - 0.5) < 0.04) return 'flicker'
	if (f > 0.985 || f < 0.015) return 'freeze'
	if (f > 0.5) return 'backward crawl'
	return s > 1 ? 'forward creep' : 'forward'
}
