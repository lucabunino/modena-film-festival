<script>
	// Keyframe curve over one loop, shared by the Speed curve and every Track.
	// Keys: drag (time + value), double-click empty space to add, right-click to delete.
	// Bezier: click a key to show its handles, drag a handle to set its slope,
	// double-click the key to go back to the automatic smooth slope.
	// End keys are locked in time and share value and slope, so the loop is seamless.
	// Colour curves show a gradient; their keys move in time only.
	import { curveOf, slopes } from '$lib/motion.js'
	import { valueAt } from '$lib/tracks.js'

	/**
	 * @typedef {[number, any, number?]} Key
	 * @type {{
	 *   keys: Key[],
	 *   duration: number,
	 *   time: number,
	 *   height?: number,
	 *   speed?: boolean,
	 *   refs?: [number, string][],
	 *   format?: (v: number) => string,
	 *   locked?: boolean,
	 *   view?: [number, number],
	 *   fps?: number,
	 *   onseek?: (t: number) => void,
	 *   onchange: (keys: Key[]) => void
	 * }}
	 */
	let {
		keys,
		duration,
		time,
		height = 44,
		speed = false,
		refs = [],
		format = (v) => v.toFixed(1),
		locked = false,
		view = [0, duration],
		fps = 24,
		onseek,
		onchange
	} = $props()

	const PAD = { l: 34, r: 10, t: 6, b: 6 }
	let width = $state(600)
	/** @type {SVGSVGElement | undefined} */
	let svg = $state()
	/** @type {number | null} */
	let selected = $state(null)
	/** @type {{ kind: 'key' | 'in' | 'out', i: number, lo: number, hi: number } | null} */
	let drag = $state(null)

	const isColor = $derived(typeof keys[0][1] === 'string')
	const ts = $derived(keys.map((k) => k[0]))
	const vs = $derived(isColor ? [] : keys.map((k) => /** @type {number} */ (k[1])))
	const d = $derived(isColor ? [] : slopes(ts, vs, keys.map((k) => k[2])))

	// value range, frozen while dragging so the curve doesn't rescale under the pointer
	const span = $derived.by(() => {
		if (drag) return [drag.lo, drag.hi]
		if (isColor) return [0, 1]
		const lo = Math.min(...vs)
		const hi = Math.max(...vs)
		if (speed) return [0, Math.max(2.2, Math.ceil(hi * 11) / 10)]
		const pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.05, 0.01)
		return [lo - pad, hi + pad]
	})
	// visible time window (zoom), shared by every lane
	const x = (/** @type {number} */ t) => PAD.l + ((t - view[0]) / (view[1] - view[0])) * (width - PAD.l - PAD.r)
	const y = (/** @type {number} */ v) =>
		isColor ? height / 2 : PAD.t + (1 - (v - span[0]) / (span[1] - span[0])) * (height - PAD.t - PAD.b)

	const path = $derived.by(() => {
		if (isColor) return ''
		const f = curveOf(keys)
		const n = 240
		return Array.from({ length: n + 1 }, (_, i) => {
			const t = view[0] + (i / n) * (view[1] - view[0])
			const v = speed ? Math.max(0, f(t)) : f(t)
			return `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`
		}).join('')
	})
	const stops = $derived(
		isColor
			? Array.from({ length: 33 }, (_, i) => [i / 32, valueAt(keys, view[0] + (i / 32) * (view[1] - view[0]), duration)])
			: []
	)
	const gid = `g${Math.random().toString(36).slice(2)}`

	/** handle length in time: a third of the neighbouring interval */
	const reach = (/** @type {number} */ i, /** @type {1 | -1} */ dir) => {
		const j = i + dir
		return j < 0 || j >= keys.length ? 0 : Math.abs(keys[j][0] - keys[i][0]) / 3
	}
	const handles = $derived.by(() => {
		if (selected === null || isColor || !keys[selected]) return []
		const i = selected
		const [t, v] = /** @type {[number, number]} */ (keys[i])
		/** @type {{ kind: 'in' | 'out', hx: number, hy: number }[]} */
		const out = []
		for (const [kind, dir] of /** @type {const} */ ([['in', -1], ['out', 1]])) {
			const r = reach(i, dir)
			if (r) out.push({ kind, hx: x(t + dir * r), hy: y(v + dir * r * d[i]) })
		}
		return out
	})

	/** @param {MouseEvent} e */
	function toData(e) {
		const rect = /** @type {SVGSVGElement} */ (svg).getBoundingClientRect()
		const t = view[0] + ((e.clientX - rect.left - PAD.l) / (width - PAD.l - PAD.r)) * (view[1] - view[0])
		const v = span[0] + (1 - (e.clientY - rect.top - PAD.t) / (height - PAD.t - PAD.b)) * (span[1] - span[0])
		return [Math.min(duration, Math.max(0, t)), speed ? Math.max(0, Math.round(v * 1000) / 1000) : v]
	}

	const copy = () => keys.map((k) => /** @type {Key} */ ([...k]))
	const last = $derived(keys.length - 1)
	/** apply a change to key i, mirrored onto the other end key */
	const both = (/** @type {Key[]} */ next, /** @type {number} */ i, /** @type {(k: Key) => void} */ fn) => {
		if (i === 0 || i === last) {
			fn(next[0])
			fn(next[last])
		} else fn(next[i])
	}

	/** @param {PointerEvent} e @param {'key' | 'in' | 'out'} kind @param {number} i */
	function down(e, kind, i) {
		if (e.button !== 0 || locked) return
		e.stopPropagation()
		e.preventDefault()
		if (kind === 'key') {
			selected = i
			onseek?.(keys[i][0]) // playhead on the key, so panel edits change this key
		}
		drag = { kind, i, lo: span[0], hi: span[1] }
	}

	/** @param {PointerEvent} e */
	function move(e) {
		if (!drag) return
		const [t, v] = toData(e)
		const next = copy()
		const { kind, i } = drag
		if (kind === 'key') {
			if (i !== 0 && i !== last) {
				const lo = next[i - 1][0] + 0.02
				const hi = next[i + 1][0] - 0.02
				next[i][0] = Math.min(hi, Math.max(lo, Math.round(t * fps) / fps)) // snap to frames
				onseek?.(next[i][0])
			}
			if (!isColor) both(next, i, (k) => (k[1] = v))
		} else {
			// end keys: the in-handle lives on the last key, the out-handle on the first
			const k = next[i]
			const dt = t - k[0]
			const ok = kind === 'out' ? dt > 1e-3 : dt < -1e-3
			if (ok) {
				const slope = (v - /** @type {number} */ (k[1])) / dt
				both(next, i, (key) => (key[2] = slope))
			}
		}
		onchange(next)
	}

	/** @param {MouseEvent} e */
	function add(e) {
		if (locked) return
		const [t, v] = toData(e)
		const val = isColor ? valueAt(keys, t, duration) : v
		onchange([...copy(), /** @type {Key} */ ([t, val])].sort((a, b) => a[0] - b[0]))
		selected = null
	}

	/** @param {MouseEvent} e @param {number} i */
	function remove(e, i) {
		e.preventDefault()
		if (locked || i === 0 || i === last) return
		selected = null
		onchange(keys.filter((_, j) => j !== i))
	}

	/** @param {MouseEvent} e @param {number} i back to the automatic slope */
	function autoSlope(e, i) {
		e.stopPropagation()
		if (locked) return
		const next = copy()
		both(next, i, (k) => (k.length = 2))
		onchange(next)
	}
</script>

<svelte:window onpointermove={move} onpointerup={() => (drag = null)} />

<div class="curve" class:locked bind:clientWidth={width} title={locked ? 'Pause to edit' : undefined}>
	<svg
		bind:this={svg}
		{width}
		{height}
		role="application"
		aria-label="Curve"
		ondblclick={add}
		onpointerdown={(e) => {
			selected = null
			onseek?.(toData(e)[0])
		}}
	>
		<defs>
			<clipPath id={`${gid}c`}>
				<rect x={PAD.l - 6} y="0" width={width - PAD.l - PAD.r + 12} {height} />
			</clipPath>
		</defs>
		<g clip-path={`url(#${gid}c)`}>
		{#if isColor}
			<defs>
				<linearGradient id={gid}>
					{#each stops as [o, c] (o)}<stop offset={o} stop-color={c} />{/each}
				</linearGradient>
			</defs>
			<rect x={PAD.l} y={height / 2 - 8} width={width - PAD.l - PAD.r} height="16" fill={`url(#${gid})`} />
		{:else}
			{#each refs as [v, label] (v)}
				{#if v <= span[1]}
					<line class="ref" x1={PAD.l} x2={width - PAD.r} y1={y(v)} y2={y(v)} />
					<text class="label" x={width - PAD.r - 2} y={y(v) - 3} text-anchor="end">{label}</text>
				{/if}
			{/each}
			{#if speed}
				<line class="axis" x1={PAD.l} x2={width - PAD.r} y1={y(0)} y2={y(0)} />
			{:else}
			{/if}
			<path class="line" d={path} />
		{/if}
		<line class="head" x1={x(time)} x2={x(time)} y1="0" y2={height} />

		{#each handles as h (h.kind)}
			<line class="arm" x1={x(keys[/** @type {number} */ (selected)][0])} y1={y(keys[/** @type {number} */ (selected)][1])} x2={h.hx} y2={h.hy} />
			<circle
				class="handle"
				cx={h.hx}
				cy={h.hy}
				r="4"
				role="button"
				tabindex="-1"
				aria-label={`${h.kind} handle`}
				onpointerdown={(e) => down(e, h.kind, /** @type {number} */ (selected))}
			/>
		{/each}

		{#each keys as key, i (i)}
			<circle
				class="key"
				class:end={i === 0 || i === last}
				class:sel={i === selected}
				class:fixed={key.length > 2}
				cx={x(key[0])}
				cy={y(key[1])}
				r="5"
				style:fill={isColor ? key[1] : null}
				role="button"
				tabindex="-1"
				aria-label={`Key at ${key[0].toFixed(2)}s`}
				onpointerdown={(e) => down(e, 'key', i)}
				oncontextmenu={(e) => remove(e, i)}
				ondblclick={(e) => autoSlope(e, i)}
			/>
		{/each}
		</g>
		{#if speed}
			{#each [0, 1, 2] as v (v)}
				{#if v <= span[1]}<text class="label" x={PAD.l - 6} y={y(v) + 3} text-anchor="end">{v}</text>{/if}
			{/each}
		{:else if !isColor}
			<text class="label" x={PAD.l - 4} y={PAD.t + 8} text-anchor="end">{format(span[1])}</text>
			<text class="label" x={PAD.l - 4} y={height - PAD.b} text-anchor="end">{format(span[0])}</text>
		{/if}
	</svg>
</div>

<style lang="scss">
	.curve {
		width: 100%;
		min-width: 0;
		user-select: none;
	}
	svg {
		display: block;
		cursor: crosshair;
	}
	.locked svg,
	.locked .key {
		cursor: default;
	}
	.ref {
		stroke: #555;
		stroke-dasharray: 4 4;
	}
	.axis {
		stroke: #444;
	}
	.label {
		fill: #888;
		font-size: 10px;
	}
	.line {
		fill: none;
		stroke: #ff5c40;
		stroke-width: 2;
	}
	.head {
		stroke: #fff;
		opacity: 0.55;
	}
	.arm {
		stroke: #aaa;
	}
	.handle {
		fill: #111;
		stroke: #fff;
		cursor: grab;
	}
	.key {
		fill: #ff99e1;
		stroke: #111;
		cursor: grab;
		&.fixed {
			stroke: #ff5c40;
			stroke-width: 2;
		}
		&.end {
			fill: #fff;
		}
		&.sel {
			stroke: #fff;
			stroke-width: 2;
		}
	}
</style>
